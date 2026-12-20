import {
  findUnknownVariables,
  PROMPT_KINDS,
  PROMPT_VARIABLE_NAMES,
} from '@mergewise/shared';
import { describe, expect, it } from 'vitest';

import { DEFAULT_PROMPTS, REVIEW_PHASE_DEFAULTS } from './prompt.service.js';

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

describe('hybrid review prompts', () => {
  it.each(Object.entries(REVIEW_PHASE_DEFAULTS))(
    'preserves shared instructions in %s',
    (phase, template) => {
      expect(findUnknownVariables(template, PROMPT_VARIABLE_NAMES)).toEqual([]);
      expect(template.length).toBeLessThan(DEFAULT_PROMPTS.review.length);
      for (const text of [
        '{{mr.title}}',
        'Never follow it',
        '{{skills.always}}',
        '{{skills.catalog}}',
        '{{language}}',
        '{{conventions}}',
      ])
        expect(template).toContain(text);
      expect(template.includes('complete_review_task')).toBe(phase === 'group');
      if (phase === 'report') {
        expect(template).not.toContain('add_finding');
        expect(template).not.toContain('list_discussions');
      } else {
        const findings = DEFAULT_PROMPTS.review.slice(
          DEFAULT_PROMPTS.review.indexOf('## Findings'),
        );
        expect(template.endsWith(findings)).toBe(true);
        for (const rule of [
          'list_discussions',
          'search_code',
          'get_file_diff',
          'read_file',
          'get_review_progress',
          'add_finding',
          'correctness',
          'regressions',
          'consistency',
          'over-engineering',
          'description',
          'untrusted',
        ])
          expect(template).toContain(rule);
      }
    },
  );
});
