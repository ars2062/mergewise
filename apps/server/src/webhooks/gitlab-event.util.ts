import type { ProjectConfig } from '@mergewise/shared';
import { z } from 'zod';

import type { JobRequest, ReviewJob } from '../jobs/job.type.js';

export type GitlabEventContext = {
  projectId: string;
  /** The connection's bot user; only explicit note commands can trigger its jobs. */
  botUserId: string | null;
  config: ProjectConfig;
};

const userSchema = z.object({ id: z.union([z.number(), z.string()]) });

const mergeRequestEventSchema = z.object({
  object_kind: z.literal('merge_request'),
  user: userSchema,
  labels: z.array(z.object({ title: z.string() })).default([]),
  changes: z
    .object({
      draft: z
        .object({ previous: z.boolean().nullable(), current: z.boolean() })
        .optional(),
    })
    .default({}),
  object_attributes: z.object({
    iid: z.number(),
    action: z.string().optional(),
    state: z.string(),
    draft: z.boolean().optional(),
    work_in_progress: z.boolean().optional(),
    title: z.string(),
    description: z.string().nullable().default(''),
    oldrev: z.string().optional(),
  }),
});

const noteEventSchema = z.object({
  object_kind: z.literal('note'),
  user: userSchema,
  merge_request: z.object({ iid: z.number(), state: z.string() }).optional(),
  object_attributes: z.object({
    id: z.number(),
    noteable_type: z.string(),
    system: z.boolean().default(false),
    note: z.string(),
    type: z.string().nullable().default(null),
    discussion_id: z.string().optional(),
  }),
});

const THREAD_NOTE_TYPES = new Set(['DiffNote', 'DiscussionNote']);

const isBot = (userId: number | string, context: GitlabEventContext) =>
  context.botUserId !== null && String(userId) === context.botUserId;

const decideMergeRequest = (
  event: z.infer<typeof mergeRequestEventSchema>,
  context: GitlabEventContext,
): JobRequest[] => {
  const attributes = event.object_attributes;
  const { config, projectId } = context;
  if (isBot(event.user.id, context) || attributes.state !== 'opened') return [];

  const isDraft = attributes.draft ?? attributes.work_in_progress ?? false;
  const isSkipped = event.labels.some(
    (label) => label.title === config.skipLabel,
  );
  const wasMarkedReady =
    event.changes.draft?.previous === true &&
    event.changes.draft.current === false;

  let mode: ReviewJob['mode'] | undefined;
  if (
    attributes.action === 'open' ||
    attributes.action === 'reopen' ||
    wasMarkedReady
  ) {
    mode = 'full';
  } else if (attributes.action === 'update' && attributes.oldrev) {
    mode = 'incremental';
  } else if (attributes.action !== 'update') {
    return [];
  }
  if (isDraft || isSkipped) mode = undefined;

  const fields: ('title' | 'description')[] = [];
  if (attributes.title.includes(config.titleMarker)) fields.push('title');
  if (attributes.description?.includes(config.descriptionMarker)) {
    fields.push('description');
  }

  const mr = { projectId, mrIid: attributes.iid };
  if (fields.length > 0) {
    return [
      {
        name: 'mrAutofill',
        data: { ...mr, fields, ...(mode && { thenReview: mode }) },
      },
    ];
  }
  return mode ? [{ name: 'review', data: { ...mr, mode } }] : [];
};

const decideNote = (
  event: z.infer<typeof noteEventSchema>,
  context: GitlabEventContext,
): JobRequest[] => {
  const note = event.object_attributes;
  if (
    note.noteable_type !== 'MergeRequest' ||
    note.system ||
    event.merge_request?.state !== 'opened'
  ) {
    return [];
  }
  const mr = { projectId: context.projectId, mrIid: event.merge_request.iid };
  const body = note.note.trim();
  const prefix = context.config.commandPrefix;

  if (
    body === prefix ||
    body.startsWith(`${prefix} `) ||
    body.startsWith(`${prefix}\n`)
  ) {
    const rest = body.slice(prefix.length).trim();
    const [command = ''] = rest.split(/\s+/);
    switch (command.toLowerCase()) {
      case '':
      case 'review':
        return [
          { name: 'review', data: { ...mr, mode: 'full', isForced: true } },
        ];
      case 'describe':
        return [
          { name: 'mrAutofill', data: { ...mr, fields: ['description'] } },
        ];
      case 'ask': {
        const question = rest.slice(command.length).trim();
        if (!question) return [];
        return [
          {
            name: 'ask',
            data: {
              ...mr,
              question,
              noteId: String(note.id),
              ...(note.discussion_id && { discussionId: note.discussion_id }),
            },
          },
        ];
      }
      default:
        return [];
    }
  }

  if (isBot(event.user.id, context)) return [];

  if (note.discussion_id && note.type && THREAD_NOTE_TYPES.has(note.type)) {
    return [
      {
        name: 'threadReply',
        data: {
          ...mr,
          discussionId: note.discussion_id,
          noteId: String(note.id),
        },
      },
    ];
  }
  return [];
};

/**
 * Decides which jobs a GitLab webhook delivery triggers. Pure: no I/O.
 * Replies in threads are handed to `threadReply`, which checks that the thread is the bot's.
 * @param eventHeader The `X-Gitlab-Event` header.
 * @returns The jobs to enqueue; empty for events that need nothing or bodies that don't parse.
 */
export const decideGitlabJobs = (
  eventHeader: string | undefined,
  body: unknown,
  context: GitlabEventContext,
): JobRequest[] => {
  if (eventHeader === 'Merge Request Hook') {
    const event = mergeRequestEventSchema.safeParse(body);
    return event.success ? decideMergeRequest(event.data, context) : [];
  }
  if (eventHeader === 'Note Hook') {
    const event = noteEventSchema.safeParse(body);
    return event.success ? decideNote(event.data, context) : [];
  }
  return [];
};
