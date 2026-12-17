import type { PgBoss } from 'pg-boss';

import { runAskJob } from './ask.job.js';
import type {
  AskJob,
  JobName,
  MrAutofillJob,
  ReviewJob,
  ThreadReplyJob,
} from './job.type.js';
import type { JobDeps } from './job-run.util.js';
import { registerKnowledgeWorker } from './knowledge.job.js';
import { runMrAutofillJob } from './mr-autofill.job.js';
import { runReviewJob } from './review.job.js';
import { runThreadReplyJob } from './thread-reply.job.js';

export * from './ask.job.js';
export * from './job.type.js';
export * from './job-run.util.js';
export * from './mr-autofill.job.js';
export * from './review.job.js';
export * from './thread-reply.job.js';

type Handlers = {
  review: (deps: JobDeps, job: ReviewJob) => Promise<void>;
  mrAutofill: (deps: JobDeps, job: MrAutofillJob) => Promise<void>;
  threadReply: (deps: JobDeps, job: ThreadReplyJob) => Promise<void>;
  ask: (deps: JobDeps, job: AskJob) => Promise<void>;
};

const HANDLERS: Handlers = {
  review: runReviewJob,
  mrAutofill: runMrAutofillJob,
  threadReply: runThreadReplyJob,
  ask: runAskJob,
};

/** Workers per queue in this process. */
const CONCURRENCY: Record<JobName, number> = {
  review: 2,
  mrAutofill: 2,
  threadReply: 4,
  ask: 2,
};

/**
 * Starts a worker for every queue in this process.
 */
export const registerWorkers = async (boss: PgBoss, deps: JobDeps) => {
  await registerKnowledgeWorker(boss, deps);
  for (const name of Object.keys(HANDLERS) as JobName[]) {
    const handler = HANDLERS[name] as (
      deps: JobDeps,
      job: unknown,
    ) => Promise<void>;
    await boss.work(
      name,
      { localConcurrency: CONCURRENCY[name] },
      async (jobs) => {
        for (const job of jobs) await handler(deps, job.data);
      },
    );
  }
};
