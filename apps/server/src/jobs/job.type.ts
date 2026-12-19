/** Queue names. Each queue is `stately`: per `singletonKey`, at most one job waits and one runs. */
export const JOB_NAMES = [
  'review',
  'mrAutofill',
  'threadReply',
  'ask',
] as const;

export type JobName = (typeof JOB_NAMES)[number];

type MrJob = {
  runId?: string;
  /** Our project id. */
  projectId: string;
  mrIid: number;
};

export type ReviewJob = MrJob & {
  /** `incremental` looks at new commits and re-checks the bot's open threads. */
  mode: 'full' | 'incremental';
  /** Set by an explicit `/ai-review` command: reviews drafts, skip-labelled MRs and an already reviewed head. */
  isForced?: boolean;
};

export type MrAutofillJob = MrJob & {
  preview?: boolean;
  fields: ('title' | 'description')[];
  /** Review to enqueue after the autofill, so it sees the new description. */
  thenReview?: ReviewJob['mode'];
};

export type ThreadReplyJob = MrJob & {
  discussionId: string;
  noteId: string;
};

export type AskJob = MrJob & {
  question: string;
  noteId: string;
  discussionId?: string;
};

export type JobRequest =
  | { name: 'review'; data: ReviewJob }
  | { name: 'mrAutofill'; data: MrAutofillJob }
  | { name: 'threadReply'; data: ThreadReplyJob }
  | { name: 'ask'; data: AskJob };

/**
 * Dedupe key: one waiting job per MR and job type, per discussion for thread replies, and
 * per comment for questions. Jobs read the MR's current state when they run, so a collapsed
 * duplicate loses nothing.
 */
export const singletonKey = (job: JobRequest) => {
  const base = `${job.data.projectId}:${job.data.mrIid}:${job.name}`;
  switch (job.name) {
    case 'threadReply':
      return `${base}:${job.data.discussionId}`;
    case 'ask':
      return `${base}:${job.data.noteId}`;
    default:
      return base;
  }
};
