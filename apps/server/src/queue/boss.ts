import { PgBoss } from 'pg-boss';

import { env } from '../env.js';
import { JOB_NAMES, type JobRequest, singletonKey } from '../jobs/job.type.js';

export const boss = new PgBoss(env.DATABASE_URL);

/** The part of pg-boss the HTTP layer uses, so tests can pass a fake. */
export type JobQueue = Pick<PgBoss, 'send'>;

/**
 * Creates the job queues that don't exist yet, all with the `stately` policy.
 */
export const ensureQueues = async (instance: PgBoss) => {
  for (const name of JOB_NAMES) {
    if (!(await instance.getQueue(name))) {
      await instance.createQueue(name, { policy: 'stately' });
    }
  }
};

/**
 * Sends jobs with their dedupe key. A job whose key already has a waiting job is dropped by pg-boss.
 */
export const enqueueJobs = async (queue: JobQueue, jobs: JobRequest[]) => {
  for (const job of jobs) {
    await queue.send(job.name, job.data, { singletonKey: singletonKey(job) });
  }
};
