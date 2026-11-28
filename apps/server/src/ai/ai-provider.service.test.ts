import type { LanguageModelV4GenerateResult } from '@ai-sdk/provider';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';

import type { AiProvider } from '../db/entities/ai-provider.entity.js';
import {
  createLanguageModel,
  testLanguageModel,
} from './ai-provider.service.js';

const result = (
  content: LanguageModelV4GenerateResult['content'],
): LanguageModelV4GenerateResult => ({
  content,
  finishReason: { unified: 'stop', raw: undefined },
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
});

describe('testLanguageModel', () => {
  it('passes when the model calls the test tool', async () => {
    const model = new MockLanguageModelV4({
      doGenerate: result([
        {
          type: 'tool-call',
          toolCallId: '1',
          toolName: 'report_status',
          input: '{"status":"ok"}',
        },
      ]),
    });
    expect(await testLanguageModel(model)).toMatchObject({
      ok: true,
    });
  });

  it('fails when the model answers with text only', async () => {
    const model = new MockLanguageModelV4({
      doGenerate: result([{ type: 'text', text: 'ok' }]),
    });
    expect(await testLanguageModel(model)).toMatchObject({
      ok: false,
      error: expect.stringContaining('did not contain a tool call'),
    });
  });

  it('reports the provider error', async () => {
    const model = new MockLanguageModelV4({
      doGenerate: async () => {
        throw new Error('401 invalid api key');
      },
    });
    expect(await testLanguageModel(model)).toMatchObject({
      ok: false,
      error: '401 invalid api key',
    });
  });
});

describe('createLanguageModel', () => {
  const provider = (overrides: Partial<AiProvider>) =>
    ({
      model: 'some-model',
      apiKey: 'key',
      baseUrl: null,
      region: null,
      ...overrides,
    }) as AiProvider;

  it.each([
    [
      'openai-compatible',
      { baseUrl: 'http://litellm:4000/v1' },
      'openai-compatible',
    ],
    ['openai', {}, 'openai'],
    ['azure', { baseUrl: 'https://res.openai.azure.com/openai' }, 'azure'],
    ['anthropic', {}, 'anthropic'],
    ['google', {}, 'google'],
    ['bedrock', { region: 'eu-west-1' }, 'bedrock'],
  ] as const)('builds a %s model', (kind, overrides, providerPrefix) => {
    const model = createLanguageModel(provider({ kind, ...overrides }));
    if (typeof model === 'string') throw new Error('expected a model object');
    expect(model.modelId).toBe('some-model');
    expect(model.provider).toContain(providerPrefix);
  });

  it('refuses an OpenAI-compatible provider without a base URL', () => {
    expect(() =>
      createLanguageModel(provider({ kind: 'openai-compatible' })),
    ).toThrow('Base URL is required');
  });
});
