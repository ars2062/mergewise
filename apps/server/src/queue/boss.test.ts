import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { JobRequest } from '../jobs/job.type.js';
import { boss, enqueueJobs, ensureQueues } from './boss.js';

describe('pg-boss queues', () => {
  beforeAll(async () => {
    await boss.start();
    await ensureQueues(boss);
  });

  afterAll(() => boss.stop({ graceful: false }));

  it('creates the queues once and keeps them on a second run', async () => {
    await ensureQueues(boss);
    expect(await boss.getQueue('review')).toMatchObject({ policy: 'stately' });
  });

  it('keeps one waiting review per MR and separate ones per MR', async () => {
    const projectId = randomUUID();
    const review = (mrIid: number): JobRequest => ({
      name: 'review',
      data: { projectId, mrIid, mode: 'incremental' },
    });
    await enqueueJobs(boss, [review(1), review(1), review(1), review(2)]);

    const jobs = await boss.fetch<{ projectId: string; mrIid: number }>(
      'review',
      { batchSize: 10 },
    );
    const mine = jobs.filter((job) => job.data.projectId === projectId);
    expect(mine.map((job) => job.data.mrIid).sort()).toEqual([1, 2]);
  });
});
