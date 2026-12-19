import { projectConfigSchema } from '@mergewise/shared';
import { describe, expect, it } from 'vitest';

import { decideGitlabJobs } from './gitlab-event.util.js';

const context = {
  projectId: 'p1',
  botUserId: '99',
  config: projectConfigSchema.parse({}),
};

const mrEvent = (
  attributes: Record<string, unknown>,
  extra: Record<string, unknown> = {},
) => ({
  object_kind: 'merge_request',
  user: { id: 5 },
  labels: [],
  changes: {},
  ...extra,
  object_attributes: {
    iid: 12,
    action: 'open',
    state: 'opened',
    draft: false,
    title: 'Add login',
    description: 'Adds login.',
    ...attributes,
  },
});

const noteEvent = (
  attributes: Record<string, unknown>,
  extra: Record<string, unknown> = {},
) => ({
  object_kind: 'note',
  user: { id: 5 },
  merge_request: { iid: 12, state: 'opened' },
  ...extra,
  object_attributes: {
    id: 300,
    noteable_type: 'MergeRequest',
    system: false,
    note: 'looks fine to me',
    type: null,
    discussion_id: 'abc',
    ...attributes,
  },
});

const decide = (event: unknown, header = 'Merge Request Hook') =>
  decideGitlabJobs(header, event, context);

const review = (mode: 'full' | 'incremental') => [
  { name: 'review', data: { projectId: 'p1', mrIid: 12, mode } },
];

describe('decideGitlabJobs: merge request events', () => {
  it('reviews a newly opened or reopened MR in full', () => {
    expect(decide(mrEvent({}))).toEqual(review('full'));
    expect(decide(mrEvent({ action: 'reopen' }))).toEqual(review('full'));
  });

  it('reviews new commits incrementally', () => {
    expect(decide(mrEvent({ action: 'update', oldrev: 'aaa' }))).toEqual(
      review('incremental'),
    );
  });

  it('ignores updates without new commits', () => {
    expect(decide(mrEvent({ action: 'update' }))).toEqual([]);
  });

  it('reviews in full when a draft is marked ready', () => {
    const event = mrEvent(
      { action: 'update' },
      { changes: { draft: { previous: true, current: false } } },
    );
    expect(decide(event)).toEqual(review('full'));
  });

  it('skips drafts, the skip label, closed MRs and other actions', () => {
    expect(decide(mrEvent({ draft: true }))).toEqual([]);
    expect(
      decide(mrEvent({}, { labels: [{ title: 'skip-ai-review' }] })),
    ).toEqual([]);
    expect(decide(mrEvent({ state: 'merged', action: 'merge' }))).toEqual([]);
    expect(decide(mrEvent({ action: 'approved' }))).toEqual([]);
  });

  it("ignores the bot's own MR edits", () => {
    expect(
      decide(mrEvent({ action: 'update', oldrev: 'a' }, { user: { id: 99 } })),
    ).toEqual([]);
  });

  it('runs autofill first and passes the review on to it', () => {
    const event = mrEvent({
      title: 'Draft: ai-auto-subject',
      description: 'Context.\n\nai-auto-description',
    });
    expect(decide(event)).toEqual([
      {
        name: 'mrAutofill',
        data: {
          projectId: 'p1',
          mrIid: 12,
          fields: ['title', 'description'],
          thenReview: 'full',
        },
      },
    ]);
  });

  it('still autofills drafts and skip-labelled MRs, without a review', () => {
    const event = mrEvent(
      { draft: true, description: 'ai-auto-description' },
      { labels: [{ title: 'skip-ai-review' }] },
    );
    expect(decide(event)).toEqual([
      {
        name: 'mrAutofill',
        data: { projectId: 'p1', mrIid: 12, fields: ['description'] },
      },
    ]);
  });

  it('uses the configured markers', () => {
    const custom = {
      ...context,
      config: projectConfigSchema.parse({ titleMarker: '[auto-title]' }),
    };
    const event = mrEvent({ title: '[auto-title]' });
    expect(
      decideGitlabJobs('Merge Request Hook', event, custom)[0],
    ).toMatchObject({
      name: 'mrAutofill',
      data: { fields: ['title'] },
    });
  });
});

describe('decideGitlabJobs: comment events', () => {
  const decideNote = (event: unknown) => decide(event, 'Note Hook');

  it('runs commands', () => {
    const forced = [
      {
        name: 'review',
        data: { projectId: 'p1', mrIid: 12, mode: 'full', isForced: true },
      },
    ];
    expect(decideNote(noteEvent({ note: '/ai-review', type: null }))).toEqual(
      forced,
    );
    expect(decideNote(noteEvent({ note: '/ai-review review' }))).toEqual(
      forced,
    );
    expect(decideNote(noteEvent({ note: '/ai-review Describe' }))).toEqual([
      {
        name: 'mrAutofill',
        data: { projectId: 'p1', mrIid: 12, fields: ['description'] },
      },
    ]);
    expect(
      decideNote(noteEvent({ note: '/ai-review ask why a Map here?\nthanks' })),
    ).toEqual([
      {
        name: 'ask',
        data: {
          projectId: 'p1',
          mrIid: 12,
          question: 'why a Map here?\nthanks',
          noteId: '300',
          discussionId: 'abc',
        },
      },
    ]);
  });

  it('ignores unknown commands and lookalike prefixes', () => {
    expect(decideNote(noteEvent({ note: '/ai-review dance' }))).toEqual([]);
    expect(decideNote(noteEvent({ note: '/ai-reviewer please' }))).toEqual([]);
    expect(decideNote(noteEvent({ note: '/ai-review ask' }))).toEqual([]);
  });

  it.each([99, '99'])('runs explicit bot commands with user id %s', (id) => {
    const commands = [
      '/ai-review',
      '/ai-review review',
      '/ai-review Describe',
      '/ai-review ask why a Map here?\nthanks',
    ];
    for (const note of commands) {
      const expected = decideNote(noteEvent({ note }));
      expect(expected).not.toEqual([]);
      expect(decideNote(noteEvent({ note }, { user: { id } }))).toEqual(
        expected,
      );
    }
  });

  it('uses the configured command prefix for bot commands', () => {
    const custom = {
      ...context,
      config: projectConfigSchema.parse({ commandPrefix: '/review' }),
    };
    expect(
      decideGitlabJobs(
        'Note Hook',
        noteEvent({ note: '/review' }, { user: { id: 99 } }),
        custom,
      ),
    ).toEqual([
      {
        name: 'review',
        data: { projectId: 'p1', mrIid: 12, mode: 'full', isForced: true },
      },
    ]);
  });

  it.each([
    'bug: Handle failed requests.',
    'Use `/ai-review` to request another review.',
    '> /ai-review',
    '```\n/ai-review\n```',
    '/ai-reviewer please',
    '/ai-review dance',
    '/ai-review ask',
  ])('ignores automatic bot notes and invalid commands: %s', (note) => {
    for (const type of [null, 'DiffNote', 'DiscussionNote']) {
      expect(
        decideNote(noteEvent({ note, type }, { user: { id: 99 } })),
      ).toEqual([]);
    }
  });

  it('ignores bot commands on system notes, other noteables and closed MRs', () => {
    const bot = { user: { id: 99 } };
    expect(
      decideNote(noteEvent({ note: '/ai-review', system: true }, bot)),
    ).toEqual([]);
    expect(
      decideNote(
        noteEvent({ note: '/ai-review', noteable_type: 'Issue' }, bot),
      ),
    ).toEqual([]);
    expect(
      decideNote(
        noteEvent(
          { note: '/ai-review' },
          { ...bot, merge_request: { iid: 12, state: 'merged' } },
        ),
      ),
    ).toEqual([]);
  });

  it('hands replies in threads to threadReply', () => {
    expect(
      decideNote(noteEvent({ type: 'DiffNote', note: 'intentional, ignore' })),
    ).toEqual([
      {
        name: 'threadReply',
        data: {
          projectId: 'p1',
          mrIid: 12,
          discussionId: 'abc',
          noteId: '300',
        },
      },
    ]);
  });

  it('ignores top-level comments, bot notes, system notes, other noteables and closed MRs', () => {
    expect(decideNote(noteEvent({ type: null }))).toEqual([]);
    expect(
      decideNote(noteEvent({ type: 'DiffNote' }, { user: { id: 99 } })),
    ).toEqual([]);
    expect(
      decideNote(noteEvent({ type: 'DiscussionNote', system: true })),
    ).toEqual([]);
    expect(
      decideNote(noteEvent({ type: 'DiffNote', noteable_type: 'Issue' })),
    ).toEqual([]);
    expect(
      decideNote(
        noteEvent(
          { type: 'DiffNote' },
          { merge_request: { iid: 12, state: 'merged' } },
        ),
      ),
    ).toEqual([]);
  });
});

describe('decideGitlabJobs: other input', () => {
  it('ignores other event types and malformed bodies', () => {
    expect(decide({ object_kind: 'push' }, 'Push Hook')).toEqual([]);
    expect(decide({ nope: true })).toEqual([]);
    expect(decide('not json')).toEqual([]);
  });
});
