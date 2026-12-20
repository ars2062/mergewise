import type { FileChange } from '../scm/index.js';

export type ReviewBatch = { files: string[]; weight: number };
export type Capacity = { steps: number; tokens: number; ms: number };

const TARGET = 12000;

/** Packs adjacent paths by estimated diff tokens and per-file investigation cost. */
export const planReview = (
  changes: FileChange[],
  scope: ReadonlySet<string>,
) => {
  const files = changes
    .filter((c) => scope.has(c.newPath))
    .map((c) => ({
      path: c.newPath,
      weight:
        400 +
        (c.isTooLarge ? TARGET : Math.ceil(c.diff.length / 4)) +
        (c.isRenamed || c.isDeleted ? 400 : 0),
    }))
    .sort((a, b) => a.path.localeCompare(b.path));
  const total = files.reduce((sum, c) => sum + c.weight, 0);
  if (files.length < 2 || total < 2 * TARGET) return [];
  const batches: ReviewBatch[] = [];
  for (const file of files) {
    let batch = batches.at(-1);
    if (!batch || batch.weight + file.weight > TARGET) {
      batch = { files: [], weight: 0 };
      batches.push(batch);
    }
    batch.files.push(file.path);
    batch.weight += file.weight;
  }
  return batches;
};

export const subtractCapacity = (pool: Capacity, used: Capacity): Capacity => ({
  steps: pool.steps - used.steps,
  tokens: pool.tokens - used.tokens,
  ms: pool.ms - used.ms,
});

const share = (pool: Capacity, fraction: number): Capacity => ({
  steps: Math.floor(pool.steps * fraction),
  tokens: Math.floor(pool.tokens * fraction),
  ms: Math.floor(pool.ms * fraction),
});

/** Cumulative rounding preserves the pool across uneven groups. */
export const allocateBatches = (pool: Capacity, batches: ReviewBatch[]) => {
  if (!batches.length) return [];
  const total = batches.reduce((sum, b) => sum + b.weight, 0);
  let weight = 0;
  const shares = batches.map((batch) => {
    const before = share(pool, weight / total);
    weight += batch.weight;
    return subtractCapacity(share(pool, weight / total), before);
  });
  const minimum = Math.min(2, Math.floor(pool.steps / batches.length));
  if (minimum > 0) {
    let donor = 0;
    for (const share of shares) {
      while (share.steps < minimum) {
        while (shares[donor].steps <= minimum) donor++;
        shares[donor].steps--;
        share.steps++;
      }
    }
  }
  return shares;
};

export const investigationPool = (budget: Capacity) => share(budget, 0.75);
export const verificationPool = (budget: Capacity) => share(budget, 0.9);
