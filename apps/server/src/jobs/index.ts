import type { PgBoss } from 'pg-boss';

import { Review } from '../db/entities/review.entity.js';
import { runAskJob } from './ask.job.js';
import type {
  AskJob,
  JobName,
  MrAutofillJob,
  ReviewJob,
  ThreadReplyJob,
} from './job.type.js';
import type { JobDeps } from './job-run.util.js';
import { loadJobContext } from './job-run.util.js';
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
        for (const job of jobs) {
          const data = job.data as ReviewJob;
          if (!data.runId) {
            await handler(deps, data);
            continue;
          }
          const repo = deps.dataSource.getRepository(Review),
            id = data.runId;
          if (
            !(
              await repo.update({ id, status: 'queued' }, { status: 'running' })
            ).affected
          )
            continue;
          try {
            const r = await repo.findOneByOrFail({ id });
            const ctx = await loadJobContext(
              deps.dataSource,
              data.projectId,
              data.mrIid,
            );
            if (
              !ctx ||
              ctx.mr.diffRefs.headSha !== r.headSha ||
              ctx.project.aiProvider?.model !== r.model ||
              ctx.config.dryRun !== r.isDryRun ||
              ctx.project.deliveryMode !== r.deliveryMode
            ) {
              await repo.update(id, {
                status: 'superseded',
                error: 'MR or project changed',
                finishedAt: new Date(),
                checkpoint: null,
              });
              continue;
            }
            await handler({ ...deps, context: ctx }, data);
          } finally {
            await repo.update(
              { id, status: 'running' },
              {
                status: 'failed',
                error: 'Run could not start or finish.',
                finishedAt: new Date(),
              },
            );
          }
        }
      },
    );
  }
};
