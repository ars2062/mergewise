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
import { Project } from '../db/entities/project.entity.js';
import { createTestApp, type TestApp } from '../test/app.util.js';

const MR_PATH = '/api/v4/projects/3/merge_requests/12';

/** Fake GitLab: one MR from `feature` into `main`, plus files that exist only on `main`. */
const stubGitlab = (repoPrompt?: string) => {
  const refs: string[] = [];
  vi.stubGlobal('fetch', async (input: URL) => {
    const url = new URL(input);
    const ref = url.searchParams.get('ref');
    if (ref) refs.push(`${decodeURIComponent(url.pathname)}@${ref}`);
    const file = (text: string) =>
      ref === 'main' ? new Response(text) : new Response('{}', { status: 404 });

    switch (decodeURIComponent(url.pathname)) {
      case MR_PATH:
        return Response.json({
          iid: 12,
          title: 'Add login',
          description: 'Adds login.',
          source_branch: 'feature',
          target_branch: 'main',
          state: 'opened',
          draft: false,
          labels: [],
          author: { username: 'dev' },
          web_url: 'u',
          diff_refs: { base_sha: 'b', start_sha: 's', head_sha: 'head' },
        });
      case '/api/v4/projects/3/repository/files/AGENTS.md/raw':
        return file('Use pnpm. Never call fetch directly.');
      case '/api/v4/projects/3/repository/tree':
        return ref === 'main'
          ? Response.json([
              { path: 'docs/conventions/code.md', type: 'blob' },
              { path: 'docs/conventions/img.png', type: 'blob' },
            ])
          : new Response('{}', { status: 404 });
      case '/api/v4/projects/3/repository/files/.ai-review/prompt.md/raw':
        return repoPrompt === undefined
          ? new Response('{}', { status: 404 })
          : file(repoPrompt);
      default:
        return new Response('{}', { status: 404 });
    }
  });
  return refs;
};

describe('/api/prompts', () => {
  let t: TestApp;
  let projectId: string;

  const preview = (draft?: object) =>
    t.inject({
      method: 'POST',
      url: '/api/prompts/preview',
      payload: { kind: 'review', projectId, mrIid: 12, draft },
    });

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
    const project = await dataSource.getRepository(Project).save({
      scmConnectionId: connection.json().id,
      externalId: '3',
      pathWithNamespace: 'group/app',
      webUrl: 'https://gitlab.example.com/group/app',
      webhookSecretHash: 'x',
    });
    projectId = project.id;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    await t.app.close();
    await dataSource.destroy();
  });

  it('returns the built-in default and no overrides at first', async () => {
    const response = await t.inject({ url: '/api/prompts/review' });
    expect(response.json()).toMatchObject({
      kind: 'review',
      global: null,
      project: null,
    });
    expect(response.json().defaultBody).toContain('{{tags}}');
  });

  it('rejects unknown variables', async () => {
    const response = await t.inject({
      method: 'PUT',
      url: '/api/prompts',
      payload: {
        kind: 'review',
        scope: 'global',
        mode: 'append',
        body: 'Check {{mr.titel}}.',
      },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().message).toBe('Unknown variables: {{mr.titel}}');
  });

  it('saves numbered versions and lists them newest first', async () => {
    for (const body of ['Global rule one.', 'Global rule.']) {
      await t.inject({
        method: 'PUT',
        url: '/api/prompts',
        payload: { kind: 'review', scope: 'global', mode: 'append', body },
      });
    }
    const history = await t.inject({
      url: '/api/prompts/review/history?scope=global',
    });
    expect(
      history
        .json()
        .map((v: { version: number; body: string; authorName: string }) => [
          v.version,
          v.body,
          v.authorName,
        ]),
    ).toEqual([
      [2, 'Global rule.', 'Admin'],
      [1, 'Global rule one.', 'Admin'],
    ]);
  });

  it('previews the default plus the global layer with context from the target branch', async () => {
    const refs = stubGitlab();
    const response = await preview();
    expect(response.statusCode).toBe(200);
    const { prompt, sources } = response.json();
    expect(sources).toEqual(['default', 'global']);
    expect(prompt).toContain('"Add login" by @dev');
    expect(prompt).toContain('### AGENTS.md\n\nUse pnpm.');
    expect(prompt).toContain('- docs/conventions/code.md');
    expect(prompt).not.toContain('img.png');
    expect(prompt).toContain('- `bug:` Broken behaviour');
    expect(prompt).toContain('at most 15 comments');
    expect(prompt).not.toContain('{{');
    expect(prompt.endsWith('Global rule.')).toBe(true);
    expect(refs.length).toBeGreaterThan(2);
    expect(refs.every((ref) => ref.endsWith('@main'))).toBe(true);
  });

  it('previews an unsaved project draft in place of the stored layer', async () => {
    stubGitlab();
    const response = await preview({
      scope: 'project',
      mode: 'replace',
      body: 'Only review SQL in "{{mr.title}}".',
    });
    expect(response.json()).toEqual({
      prompt: 'Only review SQL in "Add login".',
      sources: ['project'],
    });
  });

  it('adds the repo prompt only when the project allows it', async () => {
    stubGitlab('---\nmode: append\n---\nCheck the i18n keys.');
    expect((await preview()).json().sources).toEqual(['default', 'global']);

    await t.inject({
      method: 'PATCH',
      url: `/api/projects/${projectId}`,
      payload: { config: { allowRepoPrompts: true } },
    });
    const { prompt, sources } = (await preview()).json();
    expect(sources).toEqual(['default', 'global', 'repo']);
    expect(prompt.endsWith('Check the i18n keys.')).toBe(true);
  });

  it('resets a layer with a null body and keeps the history', async () => {
    await t.inject({
      method: 'PUT',
      url: '/api/prompts',
      payload: { kind: 'review', scope: 'global', mode: 'append', body: null },
    });
    const editor = (await t.inject({ url: '/api/prompts/review' })).json();
    expect(editor.global).toMatchObject({ version: 3, body: null });

    stubGitlab();
    await t.inject({
      method: 'PATCH',
      url: `/api/projects/${projectId}`,
      payload: { config: { allowRepoPrompts: false } },
    });
    expect((await preview()).json().sources).toEqual(['default']);
  });

  it('requires projectId exactly for project prompts', async () => {
    const response = await t.inject({
      method: 'PUT',
      url: '/api/prompts',
      payload: { kind: 'review', scope: 'project', mode: 'append', body: 'x' },
    });
    expect(response.statusCode).toBe(400);
  });

  it('keeps viewers from saving', async () => {
    const response = await t.inject({
      method: 'PUT',
      url: '/api/prompts',
      cookie: '',
      payload: { kind: 'review', scope: 'global', mode: 'append', body: 'x' },
    });
    expect(response.statusCode).toBe(401);
  });
});
