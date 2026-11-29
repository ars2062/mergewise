import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { dataSource } from '../db/data-source.js';
import { Finding } from '../db/entities/finding.entity.js';
import type { Project } from '../db/entities/project.entity.js';
import { Review } from '../db/entities/review.entity.js';
import { ReviewComment } from '../db/entities/review-comment.entity.js';
import { ReviewStep } from '../db/entities/review-step.entity.js';
import { createTestApp, type TestApp } from '../test/app.util.js';
import { createJobFixtures } from '../test/job.util.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const MR_URL = 'https://gitlab.example.com/group/app/-/merge_requests/12';

describe('reviews and dashboard', () => {
  let t: TestApp;
  let project: Project;
  let reviewId: string;

  const run = (overrides: Partial<Review>) =>
    dataSource.getRepository(Review).save({
      projectId: project.id,
      mrIid: 12,
      mrTitle: 'Change constants',
      mrWebUrl: MR_URL,
      jobType: 'review',
      mode: 'full',
      status: 'completed',
      headSha: 'head1',
      deliveryMode: 'publish',
      inputTokens: 1000,
      outputTokens: 100,
      ...overrides,
    });

  const finding = (
    reviewId: string,
    tag: Finding['tag'],
    state: Finding['state'],
  ) =>
    dataSource.getRepository(Finding).save({
      reviewId,
      category: 'correctness',
      tag,
      text: `${tag} text`,
      anchor: { path: 'src/a.ts', line: 3 },
      fingerprint: `${tag}-${state}-${Math.random()}`,
      state,
    });

  const comment = (overrides: Partial<ReviewComment>) =>
    dataSource.getRepository(ReviewComment).save({
      projectId: project.id,
      mrIid: 12,
      kind: 'finding',
      tag: 'bug',
      discussionId: `d${Math.random()}`,
      noteId: '500',
      ...overrides,
    });

  beforeAll(async () => {
    t = await createTestApp();
    project = await createJobFixtures();

    const today = await run({ costUsd: 0.5 });
    reviewId = today.id;
    await finding(today.id, 'bug', 'posted');
    await finding(today.id, 'bug', 'posted');
    await finding(today.id, 'nit', 'posted');
    await finding(today.id, 'nit', 'dropped');
    await dataSource.getRepository(ReviewStep).save([
      {
        reviewId: today.id,
        position: 0,
        stepNumber: 1,
        kind: 'tool',
        toolName: 'get_file_diff',
        input: { path: 'src/a.ts' },
        output: { diff: '…' },
      },
      {
        reviewId: today.id,
        position: 1,
        stepNumber: 2,
        kind: 'tool',
        toolName: 'add_finding',
        input: {},
        output: { error: 'no tag' },
        isError: true,
      },
    ]);

    await run({
      status: 'failed',
      error: 'boom',
      costUsd: null,
      createdAt: new Date(Date.now() - 2 * DAY_MS),
    });
    await run({
      jobType: 'threadReply',
      mode: null,
      costUsd: 0.1,
      inputTokens: 10,
      outputTokens: 5,
    });
    await run({ createdAt: new Date(Date.now() - 40 * DAY_MS), costUsd: 9 });

    for (const threadOutcome of [
      'accepted',
      'fixed',
      'dismissed',
      'held',
    ] as const) {
      await comment({ threadOutcome });
    }
    await comment({ needsHuman: true, noteId: '777' });
    await comment({ discussionId: null, noteId: null, draftNoteId: '9' });
  });

  afterAll(async () => {
    await t.app.close();
    await dataSource.destroy();
  });

  it('lists runs newest first with filters and pages', async () => {
    const all = (await t.inject({ url: '/api/reviews?pageSize=2' })).json();
    expect(all.total).toBe(4);
    expect(all.items).toHaveLength(2);

    const failed = (
      await t.inject({ url: '/api/reviews?status=failed' })
    ).json();
    expect(
      failed.items.map((r: { error?: string; status: string }) => r.status),
    ).toEqual(['failed']);

    const threads = (
      await t.inject({ url: '/api/reviews?jobType=threadReply' })
    ).json();
    expect(threads.total).toBe(1);

    const reviewRow = all.items.find((r: { id: string }) => r.id === reviewId);
    expect(reviewRow).toMatchObject({ findingCount: 3, costUsd: 0.5 });
  });

  it('shows a run with its findings, trace and the MR threads', async () => {
    const detail = (await t.inject({ url: `/api/reviews/${reviewId}` })).json();
    expect(detail.findings).toHaveLength(4);
    expect(
      detail.steps.map((s: { toolName: string; isError: boolean }) => [
        s.toolName,
        s.isError,
      ]),
    ).toEqual([
      ['get_file_diff', false],
      ['add_finding', true],
    ]);
    expect(detail.threads).toHaveLength(6);
    expect(
      detail.threads.find((th: { needsHuman: boolean }) => th.needsHuman),
    ).toMatchObject({
      url: `${MR_URL}#note_777`,
      isDraft: false,
    });
    expect(
      detail.threads.find((th: { isDraft: boolean }) => th.isDraft),
    ).toMatchObject({
      url: null,
    });
  });

  it('answers 404 for an unknown run', async () => {
    const response = await t.inject({
      url: '/api/reviews/00000000-0000-4000-8000-000000000000',
    });
    expect(response.statusCode).toBe(404);
  });

  it('sums the dashboard over the window', async () => {
    const dashboard = (
      await t.inject({ url: '/api/dashboard?days=30' })
    ).json();
    expect(dashboard.totals).toEqual({
      reviews: 2,
      failedReviews: 1,
      findingsPosted: 3,
      costUsd: 0.6,
    });
    expect(dashboard.reviewsPerDay).toHaveLength(30);
    expect(dashboard.reviewsPerDay.at(-1).reviews).toBe(1);
    expect(dashboard.reviewsPerDay.at(-3).reviews).toBe(1);
    expect(dashboard.findingsByTag).toEqual([
      { tag: 'bug', count: 2 },
      { tag: 'suggested', count: 0 },
      { tag: 'question', count: 0 },
      { tag: 'nit', count: 1 },
    ]);
    expect(dashboard.outcomes).toEqual({
      accepted: 1,
      fixed: 1,
      dismissed: 1,
      held: 1,
      open: 1,
    });
    expect(dashboard.resolutionRate).toBe(0.75);
    expect(dashboard.costByProject).toEqual([
      {
        project: { id: project.id, pathWithNamespace: 'group/app' },
        reviews: 3,
        tokens: 1100 + 1100 + 15,
        costUsd: 0.6,
      },
    ]);
    expect(dashboard.threadsNeedingHuman).toEqual([
      expect.objectContaining({
        mrTitle: 'Change constants',
        tag: 'bug',
        url: `${MR_URL}#note_777`,
      }),
    ]);
  });

  it('has empty-but-valid numbers for a window without data', async () => {
    const other = await createJobFixtures();
    const dashboard = (
      await t.inject({ url: `/api/dashboard?days=7&projectId=${other.id}` })
    ).json();
    expect(dashboard.totals).toEqual({
      reviews: 0,
      failedReviews: 0,
      findingsPosted: 0,
      costUsd: null,
    });
    expect(dashboard.resolutionRate).toBeNull();
    expect(dashboard.reviewsPerDay).toHaveLength(7);
  });
});
