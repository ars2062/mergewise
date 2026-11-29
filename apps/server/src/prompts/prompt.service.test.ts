import {
  findUnknownVariables,
  PROMPT_KINDS,
  PROMPT_VARIABLE_NAMES,
} from '@mergewise/shared';
import { describe, expect, it } from 'vitest';

import { DEFAULT_PROMPTS } from './prompt.service.js';

describe('DEFAULT_PROMPTS', () => {
  it.each(PROMPT_KINDS)('%s exists and only uses known variables', (kind) => {
    expect(DEFAULT_PROMPTS[kind].length).toBeGreaterThan(200);
    expect(
      findUnknownVariables(DEFAULT_PROMPTS[kind], PROMPT_VARIABLE_NAMES),
    ).toEqual([]);
  });

  it('keeps the review rules the guardrails rely on', () => {
    const review = DEFAULT_PROMPTS.review;
    for (const text of [
      '{{tags}}',
      '{{maxComments}}',
      'add_finding',
      'list_discussions',
      'oldLine',
    ]) {
      expect(review).toContain(text);
    }
  });
});
