import { describe, expect, it } from 'vitest';

import type { AiProvider } from '../db/entities/ai-provider.entity.js';
import { costOf } from './job-run.util.js';

describe('costOf', () => {
  it('does not estimate API billing for a subscription', () => {
    expect(
      costOf(
        {
          kind: 'openai-subscription',
          inputPricePerMillion: 3,
          outputPricePerMillion: 15,
        } as AiProvider,
        1000,
        1000,
      ),
    ).toBeNull();
  });
  const provider = (input: number | null, output: number | null) =>
    ({
      inputPricePerMillion: input,
      outputPricePerMillion: output,
    }) as AiProvider;

  it('prices input and output tokens per million', () => {
    expect(costOf(provider(3, 15), 200_000, 10_000)).toBeCloseTo(0.75);
  });

  it('is unknown without both prices or a provider', () => {
    expect(costOf(provider(3, null), 1, 1)).toBeNull();
    expect(costOf(null, 1, 1)).toBeNull();
  });

  it('accepts a free model', () => {
    expect(costOf(provider(0, 0), 1_000, 1_000)).toBe(0);
  });
});
