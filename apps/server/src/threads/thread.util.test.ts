import { describe, expect, it } from 'vitest';

import { isExplicitDismissal } from './thread.util.js';

const KEYWORDS = ['ignore', 'wontfix', "won't fix", 'intentional', 'by design'];

describe('isExplicitDismissal', () => {
  it.each([
    'ignore',
    'Intentional, ignore.',
    "won't fix",
    'this is by design',
    'wontfix 👍',
  ])('dismisses %j', (text) => {
    expect(isExplicitDismissal(text, KEYWORDS)).toBe(true);
  });

  it.each([
    "don't ignore this, it's a real bug",
    'should I ignore it?',
    'is this intentional?',
    'ignoring the cache here would break the login flow for every user who signed in before the last deploy, so no',
    'fixed it',
    'ignored-files.ts handles it',
  ])('leaves %j to the model', (text) => {
    expect(isExplicitDismissal(text, KEYWORDS)).toBe(false);
  });
});
