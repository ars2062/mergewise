import { describe, expect, it } from 'vitest';

import {
  allocateBatches,
  investigationPool,
  planReview,
  verificationPool,
} from './review-plan.util.js';

describe('review planning', () => {
  it('keeps small and single-file changes together and excludes carried files', () => {
    const file = (path: string, size: number) => ({
      oldPath: path,
      newPath: path,
      diff: 'x'.repeat(size),
      isNew: true,
      isDeleted: false,
      isRenamed: false,
      isTooLarge: false,
    });
    const scope = new Set(['a', 'b']);
    expect(
      planReview([file('a', 100), file('b', 200), file('c', 100000)], scope),
    ).toEqual([]);
    expect(planReview([file('a', 100000)], scope)).toEqual([]);
    expect(
      planReview([file('b', 50000), file('a', 50000)], scope).map(
        (b) => b.files,
      ),
    ).toEqual([['a'], ['b']]);
  });
  it('leaves room for inspection and completion in a small batch beside a large one', () => {
    const shares = allocateBatches({ steps: 9, tokens: 1000000, ms: 60000 }, [
      { files: ['large'], weight: 100 },
      { files: ['small'], weight: 1 },
    ]);
    expect(shares.map((s) => s.steps)).toEqual([7, 2]);
  });

  it('preserves step, time and token reserves across weighted allocations', () => {
    const budget = { steps: 40, tokens: 100000, ms: 60000 };
    const pool = investigationPool(budget);
    expect(pool).toEqual({ steps: 30, tokens: 75000, ms: 45000 });
    expect(verificationPool(budget)).toEqual({
      steps: 36,
      tokens: 90000,
      ms: 54000,
    });
    expect(
      allocateBatches(pool, [
        { files: ['a'], weight: 1 },
        { files: ['b'], weight: 2 },
      ]),
    ).toEqual([
      { steps: 10, tokens: 25000, ms: 15000 },
      { steps: 20, tokens: 50000, ms: 30000 },
    ]);
  });
});
