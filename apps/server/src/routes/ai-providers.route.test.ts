import { MockLanguageModelV4 } from 'ai/test';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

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
