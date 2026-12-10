import { describe, expect, it } from 'vitest';

import {
  projectConfigSchema,
  updateProjectBodySchema,
} from './project.schema.js';

describe('project configuration updates', () => {
  it('only includes submitted settings while normalizing their values', () => {
    expect(
      updateProjectBodySchema.parse({ config: { language: ' French ' } }),
    ).toEqual({ config: { language: 'French' } });
    expect(updateProjectBodySchema.parse({ config: {} })).toEqual({
      config: {},
    });
    expect(updateProjectBodySchema.parse({ isEnabled: false })).toEqual({
      isEnabled: false,
    });
    expect(projectConfigSchema.parse({}).skipLabel).toBe('skip-ai-review');
  });

  it('validates provided settings without inserting defaults', () => {
    expect(
      updateProjectBodySchema.safeParse({ config: { maxComments: 0 } }).success,
    ).toBe(false);
    expect(
      updateProjectBodySchema.safeParse({ config: { allowRepoPrompts: 'yes' } })
        .success,
    ).toBe(false);
    expect(
      updateProjectBodySchema.parse({
        config: { dryRun: false, maxBotReplies: 0 },
      }),
    ).toEqual({ config: { dryRun: false, maxBotReplies: 0 } });
  });
});
