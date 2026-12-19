import { MockLanguageModelV4 } from 'ai/test';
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

vi.mock('../ai/ai-provider.service.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createLanguageModel: () =>
    new MockLanguageModelV4({
      doGenerate: async () => ({
        content: [
          {
            type: 'tool-call',
            toolCallId: '1',
            toolName: 'report_status',
            input: '{"status":"ok"}',
          },
        ],
        finishReason: { unified: 'tool-calls', raw: undefined },
        usage: {
          inputTokens: {
            total: 1,
            noCache: 1,
            cacheRead: undefined,
            cacheWrite: undefined,
          },
          outputTokens: { total: 1, text: 1, reasoning: undefined },
        },
        warnings: [],
      }),
    }),
}));

const LITELLM = {
  name: 'LiteLLM',
  kind: 'openai-compatible',
  model: 'gpt-4.1',
  baseUrl: 'http://litellm:4000/v1',
  apiKey: 'sk-litellm-secret',
};

describe('/api/ai-providers', () => {
  let t: TestApp;
  let id: string;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t.app.close();
    await dataSource.destroy();
  });

  it('creates a provider, hides the key and stores it encrypted', async () => {
    const response = await t.inject({
      method: 'POST',
      url: '/api/ai-providers',
      payload: LITELLM,
    });
    expect(response.statusCode).toBe(201);
    const body = response.json();
    expect(body).toMatchObject({ name: 'LiteLLM', hasApiKey: true });
    expect(response.body).not.toContain('sk-litellm-secret');
    id = body.id;

    const [row] = await dataSource.query(
      'SELECT "apiKey" FROM ai_providers WHERE id = $1',
      [id],
    );
    expect(row.apiKey).toMatch(/^v1\./);
    expect(row.apiKey).not.toContain('sk-litellm-secret');
  });

  describe('model discovery', () => {
    const url = '/api/ai-providers/models';
    const list = (payload: Record<string, unknown>) =>
      t.inject({ method: 'POST', url, payload });
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('only uses stored credentials for the saved kind and URL', async () => {
      const fetch = vi
        .fn()
        .mockResolvedValue(
          Response.json({ data: [{ id: 'z' }, { id: 'a/b' }, { id: 'z' }] }),
        );
      vi.stubGlobal('fetch', fetch);
      const body = {
        providerId: id,
        kind: LITELLM.kind,
        baseUrl: LITELLM.baseUrl,
      };
      expect(
        (await t.inject({ method: 'POST', url, payload: body, cookie: '' }))
          .statusCode,
      ).toBe(401);
      expect(
        (await list({ ...body, baseUrl: 'https://example.org/v1' })).statusCode,
      ).toBe(400);
      expect((await list({ ...body, kind: 'openai' })).statusCode).toBe(400);
      expect(
        (
          await t.inject({
            method: 'PATCH',
            url: '/api/ai-providers/' + id,
            payload: { baseUrl: 'https://example.org/v1' },
          })
        ).statusCode,
      ).toBe(400);
      expect(fetch).not.toHaveBeenCalled();
      expect((await list(body)).json()).toEqual({ models: ['a/b', 'z'] });
      expect(fetch).toHaveBeenCalledWith(
        LITELLM.baseUrl + '/models',
        expect.objectContaining({
          redirect: 'error',
          headers: { Authorization: 'Bearer ' + LITELLM.apiKey },
        }),
      );
    });

    it('supports keyless gateways and unsaved OpenAI keys', async () => {
      const fetch = vi
        .fn()
        .mockResolvedValueOnce(Response.json({ data: [] }))
        .mockResolvedValueOnce(Response.json({ data: [{ id: 'chat' }] }));
      vi.stubGlobal('fetch', fetch);
      expect(
        (await list({ kind: LITELLM.kind, baseUrl: LITELLM.baseUrl })).json(),
      ).toEqual({ models: [] });
      expect(fetch.mock.calls[0][1].headers).toEqual({});
      expect((await list({ kind: 'openai', apiKey: 'key' })).json()).toEqual({
        models: ['chat'],
      });
      expect(fetch).toHaveBeenCalledWith(
        'https://api.openai.com/v1/models',
        expect.objectContaining({ headers: { Authorization: 'Bearer key' } }),
      );
    });

    it('paginates Anthropic model IDs', async () => {
      const fetch = vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({
            data: [{ id: 'first' }],
            has_more: true,
            last_id: 'first',
          }),
        )
        .mockResolvedValueOnce(Response.json({ data: [{ id: 'second' }] }));
      vi.stubGlobal('fetch', fetch);
      expect((await list({ kind: 'anthropic', apiKey: 'key' })).json()).toEqual(
        { models: ['first', 'second'] },
      );
      expect(fetch).toHaveBeenLastCalledWith(
        'https://api.anthropic.com/v1/models?after_id=first',
        expect.objectContaining({
          headers: { 'x-api-key': 'key', 'anthropic-version': '2023-06-01' },
        }),
      );
    });

    it('filters Gemini models across pages', async () => {
      const fetch = vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({
            models: [
              {
                name: 'models/embed',
                supportedGenerationMethods: ['embedContent'],
              },
            ],
            nextPageToken: 'next',
          }),
        )
        .mockResolvedValueOnce(
          Response.json({
            models: [
              {
                name: 'models/chat',
                supportedGenerationMethods: ['generateContent'],
              },
            ],
          }),
        );
      vi.stubGlobal('fetch', fetch);
      expect((await list({ kind: 'google', apiKey: 'key' })).json()).toEqual({
        models: ['chat'],
      });
      expect(fetch).toHaveBeenLastCalledWith(
        'https://generativelanguage.googleapis.com/v1beta/models?pageToken=next',
        expect.objectContaining({ headers: { 'x-goog-api-key': 'key' } }),
      );
    });

    it('sanitizes authentication failures and timeouts', async () => {
      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockResolvedValueOnce(new Response('secret', { status: 401 }))
          .mockRejectedValueOnce(new DOMException('secret', 'TimeoutError')),
      );
      for (let i = 0; i < 2; i++) {
        const response = await list({ kind: 'openai', apiKey: 'secret' });
        expect(response.statusCode).toBe(502);
        expect(response.body).not.toContain('secret');
      }
    });
  });

  it('rejects a duplicate name', async () => {
    const response = await t.inject({
      method: 'POST',
      url: '/api/ai-providers',
      payload: LITELLM,
    });
    expect(response.statusCode).toBe(409);
  });

  it('keeps the key when omitted and clears it when null', async () => {
    const renamed = await t.inject({
      method: 'PATCH',
      url: `/api/ai-providers/${id}`,
      payload: { name: 'LiteLLM prod' },
    });
    expect(renamed.json()).toMatchObject({
      name: 'LiteLLM prod',
      hasApiKey: true,
    });

    const cleared = await t.inject({
      method: 'PATCH',
      url: `/api/ai-providers/${id}`,
      payload: { apiKey: null },
    });
    expect(cleared.json()).toMatchObject({ hasApiKey: false });
  });

  it('validates the merged settings on update', async () => {
    const response = await t.inject({
      method: 'PATCH',
      url: `/api/ai-providers/${id}`,
      payload: { baseUrl: '' },
    });
    expect(response.statusCode).toBe(400);
  });

  it('runs the provider test', async () => {
    const response = await t.inject({
      method: 'POST',
      url: `/api/ai-providers/${id}/test`,
    });
    expect(response.json()).toMatchObject({ ok: true });
  });

  it('is admin-only', async () => {
    const response = await t.inject({
      url: '/api/ai-providers',
      cookie: '',
    });
    expect(response.statusCode).toBe(401);
  });

  it('deletes a provider', async () => {
    const response = await t.inject({
      method: 'DELETE',
      url: `/api/ai-providers/${id}`,
    });
    expect(response.statusCode).toBe(204);
    const list = await t.inject({ url: '/api/ai-providers' });
    expect(list.json()).toEqual([]);
  });
});
