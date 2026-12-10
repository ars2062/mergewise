import { describe, expect, it } from 'vitest';

import {
  createAiProviderBodySchema,
  updateAiProviderBodySchema,
} from './ai-provider.schema.js';

const issuePaths = (input: unknown) => {
  const result = createAiProviderBodySchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((i) => i.path[0]);
};

describe('createAiProviderBodySchema', () => {
  it('accepts an OpenAI-compatible server without a key and turns blanks into null', () => {
    const result = createAiProviderBodySchema.parse({
      name: 'LiteLLM',
      kind: 'openai-compatible',
      model: 'gpt-4.1',
      baseUrl: 'http://litellm:4000/v1',
      region: '',
      apiKey: '  ',
    });
    expect(result.apiKey).toBeNull();
    expect(result.region).toBeNull();
  });

  it('requires a base URL for OpenAI-compatible and Azure', () => {
    const base = { name: 'x', model: 'm', apiKey: 'k' };
    expect(issuePaths({ ...base, kind: 'openai-compatible' })).toEqual([
      'baseUrl',
    ]);
    expect(issuePaths({ ...base, kind: 'azure', baseUrl: '' })).toEqual([
      'baseUrl',
    ]);
  });

  it('requires a region for Bedrock but no key', () => {
    expect(issuePaths({ name: 'x', model: 'm', kind: 'bedrock' })).toEqual([
      'region',
    ]);
  });

  it('requires an API key for hosted providers', () => {
    expect(issuePaths({ name: 'x', model: 'm', kind: 'anthropic' })).toEqual([
      'apiKey',
    ]);
  });
});

describe('updateAiProviderBodySchema', () => {
  it('keeps omitted fields undefined and clears blank ones', () => {
    const result = updateAiProviderBodySchema.parse({ apiKey: '', name: 'x' });
    expect(result).toEqual({ name: 'x', apiKey: null });
  });
});

describe('token prices', () => {
  const base = { name: 'x', kind: 'openai', model: 'm', apiKey: 'k' };

  it('reads blank as unknown and text as a number', () => {
    expect(
      createAiProviderBodySchema.parse({
        ...base,
        inputPricePerMillion: '',
        outputPricePerMillion: '2.5',
      }),
    ).toMatchObject({ inputPricePerMillion: null, outputPricePerMillion: 2.5 });
  });

  it('rejects negative prices', () => {
    expect(
      createAiProviderBodySchema.safeParse({
        ...base,
        inputPricePerMillion: -1,
      }).success,
    ).toBe(false);
  });
});

describe('subscription providers', () => {
  it.each(['openai-subscription', 'anthropic-subscription'])(
    'allows %s without an API key',
    (kind) => {
      expect(
        createAiProviderBodySchema.safeParse({
          name: 'Subscription',
          model: 'model',
          kind,
        }).success,
      ).toBe(true);
    },
  );
  it.each([
    { baseUrl: 'https://proxy.example' },
    { apiKey: 'key' },
    { region: 'us-east-1' },
    { inputPricePerMillion: 0 },
    { outputPricePerMillion: 1 },
  ])('rejects API-only settings: %j', (setting) => {
    expect(
      createAiProviderBodySchema.safeParse({
        name: 'Subscription',
        model: 'model',
        kind: 'openai-subscription',
        ...setting,
      }).success,
    ).toBe(false);
  });
});
