import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { dataSource } from '../db/data-source.js';
import { createTestApp, type TestApp } from '../test/app.util.js';

type Call = { method: string; path: string; body: unknown };

/** Fake GitLab with one project (id 3, `group/app`) and a bot user 99. */
const stubGitlab = (options: { isHookRejected?: boolean } = {}) => {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', async (input: URL, init?: RequestInit) => {
    const url = new URL(input);
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path: url.pathname, body });
    const route = `${method} ${url.pathname}`;
    const project = {
      id: 3,
      path_with_namespace: 'group/app',
      web_url: 'https://gitlab.example.com/group/app',
      default_branch: 'main',
    };
    if (route === 'GET /api/v4/projects') return Response.json([project]);
    if (
      route === 'GET /api/v4/projects/3' ||
      route === 'GET /api/v4/projects/group%2Fapp'
    ) {
      return Response.json(project);
    }
    if (route === 'POST /api/v4/projects/3/hooks') {
      return options.isHookRejected
        ? new Response('{"message":"403 Forbidden"}', { status: 403 })
        : Response.json({ id: 77 });
    }
    if (route === 'DELETE /api/v4/projects/3/hooks/77') {
      return new Response(null, { status: 204 });
    }
    if (route === 'GET /api/v4/user') {
      return Response.json({ id: 99, username: 'review-bot' });
    }
    if (route === 'GET /api/v4/personal_access_tokens/self') {
      return Response.json({ scopes: ['api'] });
    }
    return new Response('{}', { status: 404 });
  });
  return calls;
};

const mrOpened = (userId = 5) => ({
  object_kind: 'merge_request',
  user: { id: userId },
  object_attributes: {
    iid: 12,
    action: 'open',
    state: 'opened',
    draft: false,
    title: 'Add login',
    description: '',
  },
});

describe('/api/projects and /webhooks/gitlab', () => {
  let t: TestApp;
  let connectionId: string;
  let projectId: string;
  let webhookToken: string;

  beforeAll(async () => {
    t = await createTestApp();
    const connection = await t.inject({
      method: 'POST',
      url: '/api/scm-connections',
      payload: {
        name: 'GitLab',
        kind: 'gitlab',
        baseUrl: 'https://gitlab.example.com',
        token: 'glpat-x',
      },
    });
    connectionId = connection.json().id;
    stubGitlab();
    await t.inject({
      method: 'POST',
      url: `/api/scm-connections/${connectionId}/test`,
    });
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    await t.app.close();
    await dataSource.destroy();
  });

  it('searches GitLab projects for the connect flow', async () => {
    stubGitlab();
    const response = await t.inject({
      url: `/api/scm-connections/${connectionId}/projects?search=app`,
    });
    expect(response.json()).toEqual([
      {
        externalId: '3',
        pathWithNamespace: 'group/app',
        webUrl: 'https://gitlab.example.com/group/app',
        isConnected: false,
      },
    ]);
  });

  it('removes the project again when GitLab refuses the webhook', async () => {
    stubGitlab({ isHookRejected: true });
    const response = await t.inject({
      method: 'POST',
      url: '/api/projects',
      payload: { scmConnectionId: connectionId, externalId: '3' },
    });
    expect(response.statusCode).toBe(502);
    expect(response.json().message).toContain('403 Forbidden');
    expect((await t.inject({ url: '/api/projects' })).json()).toEqual([]);
  });

  it('connects a project and registers a webhook pointing at it', async () => {
    const calls = stubGitlab();
    const response = await t.inject({
      method: 'POST',
      url: '/api/projects',
      payload: { scmConnectionId: connectionId, externalId: 'group/app' },
    });
    expect(response.statusCode).toBe(201);
    const project = response.json();
    projectId = project.id;
    expect(project).toMatchObject({
      pathWithNamespace: 'group/app',
      deliveryMode: 'draft',
      isEnabled: true,
      aiProvider: null,
      config: { skipLabel: 'skip-ai-review', commandPrefix: '/ai-review' },
      webhookUrl: `http://localhost:80/webhooks/gitlab/${projectId}`,
    });

    const hook = calls.find((c) => c.path === '/api/v4/projects/3/hooks');
    expect(hook?.body).toMatchObject({
      url: project.webhookUrl,
      merge_requests_events: true,
      note_events: true,
    });
    webhookToken = (hook?.body as { token: string }).token;
    expect(webhookToken.length).toBeGreaterThan(30);

    const [row] = await dataSource.query(
      'SELECT "webhookSecretHash", "hookId" FROM projects WHERE id = $1',
      [projectId],
    );
    expect(row.hookId).toBe('77');
    expect(row.webhookSecretHash).not.toContain(webhookToken);
  });

  it('refuses to connect the same project twice', async () => {
    stubGitlab();
    const response = await t.inject({
      method: 'POST',
      url: '/api/projects',
      payload: { scmConnectionId: connectionId, externalId: '3' },
    });
    expect(response.statusCode).toBe(409);
  });

  it('rejects webhook calls with a wrong or missing token', async () => {
    for (const headers of [{ 'x-gitlab-token': 'nope' }, {}]) {
      const response = await t.app.inject({
        method: 'POST',
        url: `/webhooks/gitlab/${projectId}`,
        headers: { 'x-gitlab-event': 'Merge Request Hook', ...headers },
        payload: mrOpened(),
      });
      expect(response.statusCode).toBe(401);
    }
    expect(t.sentJobs).toEqual([]);
  });

  it('answers 404 for unknown projects', async () => {
    const response = await t.app.inject({
      method: 'POST',
      url: '/webhooks/gitlab/00000000-0000-4000-8000-000000000000',
      payload: mrOpened(),
    });
    expect(response.statusCode).toBe(404);
  });

  it('enqueues a review for an opened MR with a dedupe key and answers 202', async () => {
    const response = await t.app.inject({
      method: 'POST',
      url: `/webhooks/gitlab/${projectId}`,
      headers: {
        'x-gitlab-token': webhookToken,
        'x-gitlab-event': 'Merge Request Hook',
      },
      payload: mrOpened(),
    });
    expect(response.statusCode).toBe(202);
    expect(response.json()).toEqual({ queued: ['review'] });
    expect(t.sentJobs).toEqual([
      {
        name: 'review',
        data: { projectId, mrIid: 12, mode: 'full' },
        singletonKey: `${projectId}:12:review`,
      },
    ]);
  });

  it("ignores the bot's own events using the tested bot user", async () => {
    t.sentJobs.length = 0;
    await t.app.inject({
      method: 'POST',
      url: `/webhooks/gitlab/${projectId}`,
      headers: {
        'x-gitlab-token': webhookToken,
        'x-gitlab-event': 'Merge Request Hook',
      },
      payload: mrOpened(99),
    });
    expect(t.sentJobs).toEqual([]);
  });

  it('stops enqueueing when the project is disabled, and applies config changes', async () => {
    const updated = await t.inject({
      method: 'PATCH',
      url: `/api/projects/${projectId}`,
      payload: {
        isEnabled: false,
        deliveryMode: 'approval',
        config: { skipLabel: 'no-bot' },
      },
    });
    expect(updated.json()).toMatchObject({
      isEnabled: false,
      deliveryMode: 'approval',
      config: { skipLabel: 'no-bot', commandPrefix: '/ai-review' },
    });

    t.sentJobs.length = 0;
    const response = await t.app.inject({
      method: 'POST',
      url: `/webhooks/gitlab/${projectId}`,
      headers: {
        'x-gitlab-token': webhookToken,
        'x-gitlab-event': 'Merge Request Hook',
      },
      payload: mrOpened(),
    });
    expect(response.statusCode).toBe(202);
    expect(t.sentJobs).toEqual([]);
  });

  it('keeps a connection with projects from being deleted', async () => {
    const response = await t.inject({
      method: 'DELETE',
      url: `/api/scm-connections/${connectionId}`,
    });
    expect(response.statusCode).toBe(409);
  });

  it('preserves trigger settings when only review settings are updated', async () => {
    const response = await t.inject({
      method: 'PATCH',
      url: `/api/projects/${projectId}`,
      payload: { config: { language: 'French' } },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().config).toMatchObject({
      language: 'French',
      skipLabel: 'no-bot',
    });
  });

  it('lets viewers read but not change projects', async () => {
    await t.inject({
      method: 'POST',
      url: '/api/users',
      payload: {
        email: 'viewer@example.com',
        name: 'Viewer',
        password: 'viewer password 123',
        role: 'viewer',
      },
    });
    const login = await t.inject({
      method: 'POST',
      url: '/api/auth/login',
      cookie: '',
      payload: { email: 'viewer@example.com', password: 'viewer password 123' },
    });
    const session = login.cookies.find((c) => c.name === 'mergewise_session')!;
    const cookie = `${session.name}=${session.value}`;

    expect((await t.inject({ url: '/api/projects', cookie })).statusCode).toBe(
      200,
    );
    const patch = await t.inject({
      method: 'PATCH',
      url: `/api/projects/${projectId}`,
      cookie,
      payload: { isEnabled: true },
    });
    expect(patch.statusCode).toBe(403);
  });

  it('disconnects a project and removes its webhook', async () => {
    const calls = stubGitlab();
    const response = await t.inject({
      method: 'DELETE',
      url: `/api/projects/${projectId}`,
    });
    expect(response.statusCode).toBe(204);
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'DELETE /api/v4/projects/3/hooks/77',
    ]);
  });
});
