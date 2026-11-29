import type { PgBoss } from 'pg-boss';

import type { ReviewJob } from './job.type.js';
import { type JobDeps, runReviewJob } from './review.job.js';

export * from './job.type.js';
export * from './review.job.js';

const REVIEW_CONCURRENCY = 2;

/**
 * Starts the queue workers in this process.
 */
export const registerWorkers = async (boss: PgBoss, deps: JobDeps) => {
  await boss.work<ReviewJob>(
    'review',
    { localConcurrency: REVIEW_CONCURRENCY },
    async (jobs) => {
      for (const job of jobs) await runReviewJob(deps, job.data);
    },
  );
};
