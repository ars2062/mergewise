import type { LanguageModel } from 'ai';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { dataSource } from '../db/data-source.js';
import { Finding } from '../db/entities/finding.entity.js';
import type { Project } from '../db/entities/project.entity.js';
import { Review } from '../db/entities/review.entity.js';
import { ReviewComment } from '../db/entities/review-comment.entity.js';
import { createTestApp, type TestApp } from '../test/app.util.js';
import { fakeDiscussion, stubFakeGitlab } from '../test/fake-gitlab.util.js';
import { createJobFixtures } from '../test/job.util.js';
import { scriptedModel } from '../test/scripted-model.util.js';
import { runThreadReplyJob } from './thread-reply.job.js';

const model = vi.hoisted(() => ({ current: null as LanguageModel | null }));

vi.mock('../ai/ai-provider.service.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createLanguageModel: () => {
    if (!model.current) throw new Error('the model must not be called');
    return model.current;
  },
}));

const BOT_COMMENT = 'bug: a / 0 is Infinity, check the divisor';

const conclude = (outcome: string, message: string) =>
  scriptedModel([[{ tool: 'conclude_thread', input: { outcome, message } }]]);

describe('thread reply job', () => {
  let t: TestApp;
  let project: Project;

  const run = (discussionId = 'd1') =>
    runThreadReplyJob(
      { dataSource, queue: t.queue, logger: t.app.log },
      { projectId: project.id, mrIid: 12, discussionId, noteId: '11' },
    );
  const commentFor = (discussionId = 'd1') =>
    dataSource.getRepository(ReviewComment).findOneBy({ discussionId });
  const thread = (reply: string, options = {}) =>
    fakeDiscussion(
      'd1',
      [
        { author: 'review-bot', body: BOT_COMMENT },
        { author: 'dev', body: reply },
      ],
      options,
    );
  const writes = (gitlab: ReturnType<typeof stubFakeGitlab>) =>
    gitlab
      .writes()
      .map((c) => `${c.method} ${c.path.split('/merge_requests/12/')[1]}`);

  beforeAll(async () => {
    t = await createTestApp();
    project = await createJobFixtures();
  });

  beforeEach(async () => {
    await dataSource.query('TRUNCATE reviews, review_comments CASCADE');
    model.current = null;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    await t.app.close();
    await dataSource.destroy();
  });

  it('accepts a valid reason, replies and resolves', async () => {
    model.current = conclude(
      'accept_and_resolve',
      'ah right, the client retries. resolving.',
    );
    const gitlab = stubFakeGitlab({
      discussions: [thread('the client already retries on 5xx')],
    });
    await run();
    expect(writes(gitlab)).toEqual([
      'POST discussions/d1/notes',
      'PUT discussions/d1',
    ]);
    expect(gitlab.writes()[0].body).toEqual({
      body: 'ah right, the client retries. resolving.',
    });
    expect(gitlab.writes()[1].query.get('resolved')).toBe('true');
    expect(await commentFor()).toMatchObject({
      threadOutcome: 'accepted',
      botReplyCount: 1,
      tag: 'bug',
    });
    expect(
      await dataSource
        .getRepository(Review)
        .findOneBy({ jobType: 'threadReply' }),
    ).toMatchObject({
      status: 'completed',
      summary: expect.stringContaining('accept_and_resolve'),
    });
  });

  it('holds: replies and leaves the thread open', async () => {
    model.current = conclude(
      'hold',
      'still think so: values can be empty here.',
    );
    const gitlab = stubFakeGitlab({ discussions: [thread('nah, it is fine')] });
    await run();
    expect(writes(gitlab)).toEqual(['POST discussions/d1/notes']);
    expect(await commentFor()).toMatchObject({ threadOutcome: 'held' });
  });

  it('resolves a plain dismissal without asking the model', async () => {
    const gitlab = stubFakeGitlab({
      discussions: [thread('intentional, ignore')],
    });
    await run();
    expect(writes(gitlab)).toEqual(['PUT discussions/d1']);
    expect(await commentFor()).toMatchObject({
      threadOutcome: 'dismissed',
      botReplyCount: 0,
    });
  });

  it('stops replying after the limit and flags the thread', async () => {
    stubFakeGitlab({ discussions: [thread('are you sure?')] });
    await run();
    vi.unstubAllGlobals();
    const comment = await commentFor();
    await dataSource
      .getRepository(ReviewComment)
      .save({ ...comment!, botReplyCount: 3 });

    const gitlab = stubFakeGitlab({ discussions: [thread('are you sure?')] });
    await run();
    expect(gitlab.writes()).toEqual([]);
    expect(await commentFor()).toMatchObject({ needsHuman: true });
  });

  it("ignores threads the bot didn't start and threads it answered last", async () => {
    const gitlab = stubFakeGitlab({
      discussions: [
        fakeDiscussion('d1', [
          { author: 'dev', body: 'why this?' },
          { author: 'lead', body: 'ignore' },
        ]),
        fakeDiscussion('d2', [
          { author: 'review-bot', body: BOT_COMMENT },
          { author: 'dev', body: 'hmm' },
          { author: 'review-bot', body: 'it divides by zero' },
        ]),
      ],
    });
    await run('d1');
    await run('d2');
    expect(gitlab.writes()).toEqual([]);
    expect(await commentFor('d1')).toBeNull();
  });

  it('links a submitted draft note to its discussion instead of creating a second record', async () => {
    const review = await dataSource.getRepository(Review).save({
      projectId: project.id,
      mrIid: 12,
      mrTitle: 't',
      mrWebUrl: 'u',
      jobType: 'review',
      mode: 'full',
      status: 'completed',
      headSha: 'head1',
      deliveryMode: 'draft',
    });
    const finding = await dataSource.getRepository(Finding).save({
      reviewId: review.id,
      category: 'correctness',
      tag: 'bug',
      text: 'a / 0 is Infinity, check the divisor',
      anchor: { path: 'src/a.ts', line: 3 },
      fingerprint: 'fp',
      state: 'posted',
    });
    await dataSource.getRepository(ReviewComment).save({
      projectId: project.id,
      mrIid: 12,
      kind: 'finding',
      findingId: finding.id,
      tag: 'bug',
      fingerprint: 'fp',
      draftNoteId: '100',
    });

    stubFakeGitlab({ discussions: [thread('wontfix')] });
    await run();
    const comments = await dataSource.getRepository(ReviewComment).find();
    expect(comments).toHaveLength(1);
    expect(comments[0]).toMatchObject({
      draftNoteId: '100',
      discussionId: 'd1',
      threadOutcome: 'dismissed',
    });
  });
});
