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

const GITLAB = {
  name: 'Company GitLab',
  kind: 'gitlab',
  baseUrl: 'https://gitlab.example.com/',
  token: 'glpat-secret-token',
};

const stubGitlab = (scopes: string[]) => {
  const fetchMock = vi.fn(async (url: URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    if (headers.get('PRIVATE-TOKEN') !== GITLAB.token) {
      return new Response('{}', { status: 401 });
    }
    if (url.pathname === '/api/v4/user') {
      return Response.json({ id: 42, username: 'review-bot' });
    }
    if (url.pathname === '/api/v4/personal_access_tokens/self') {
      return Response.json({ scopes });
    }
    return new Response('{}', { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

describe('/api/scm-connections', () => {
  let t: TestApp;
  let id: string;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    await t.app.close();
    await dataSource.destroy();
  });

  it('creates a connection without exposing the token', async () => {
    const response = await t.inject({
      method: 'POST',
      url: '/api/scm-connections',
      payload: GITLAB,
    });
    expect(response.statusCode).toBe(201);
    expect(response.body).not.toContain(GITLAB.token);
    id = response.json().id;

    const [row] = await dataSource.query(
      'SELECT token FROM scm_connections WHERE id = $1',
      [id],
    );
    expect(row.token).not.toContain(GITLAB.token);
  });

  it('passes the test and records the bot user', async () => {
    const fetchMock = stubGitlab(['api', 'read_user']);
    const response = await t.inject({
      method: 'POST',
      url: `/api/scm-connections/${id}/test`,
    });
    expect(response.json()).toEqual({
      ok: true,
      username: 'review-bot',
      scopes: ['api', 'read_user'],
      missingScopes: [],
    });
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      'https://gitlab.example.com/api/v4/user',
    );

    const list = await t.inject({ url: '/api/scm-connections' });
    expect(list.json()[0]).toMatchObject({ botUsername: 'review-bot' });
  });

  it('fails the test when the api scope is missing', async () => {
    stubGitlab(['read_api']);
    const response = await t.inject({
      method: 'POST',
      url: `/api/scm-connections/${id}/test`,
    });
    expect(response.json()).toMatchObject({
      ok: false,
      missingScopes: ['api'],
    });
  });

  it('forgets the bot user when the token changes and reports a rejected token', async () => {
    const updated = await t.inject({
      method: 'PATCH',
      url: `/api/scm-connections/${id}`,
      payload: { token: 'glpat-wrong' },
    });
    expect(updated.json()).toMatchObject({ botUsername: null });

    stubGitlab(['api']);
    const response = await t.inject({
      method: 'POST',
      url: `/api/scm-connections/${id}/test`,
    });
    expect(response.json()).toEqual({
      ok: false,
      error: expect.stringContaining('GitLab answered 401 for GET /api/v4/'),
    });
  });
});
