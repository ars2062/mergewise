import { z } from 'zod';

import { REVIEW_TAGS, type ReviewTag } from './prompt.schema.js';

export const FINDING_CATEGORIES = [
  'correctness',
  'consistency',
  'over-engineering',
  'description',
] as const;

export type FindingCategory = (typeof FINDING_CATEGORIES)[number];

export const REVIEW_TAG_NAMES = REVIEW_TAGS.map((t) => t.tag) as [
  ReviewTag,
  ...ReviewTag[],
];

export const reviewTagSchema = z.enum(REVIEW_TAG_NAMES);

export type ReviewStatus =
  | 'queued'
  | 'pausing'
  | 'paused'
  | 'exhausted'
  | 'partial'
  | 'running'
  | 'completed'
  | 'failed'
  | 'superseded'
  | 'skipped';

/** `pending`: waits in the inbox; `dropped`: removed by a guardrail or the comment limit. */
export type FindingState = 'pending' | 'rejected' | 'posted' | 'dropped';

export type AnchorDto = { path: string; line?: number; oldLine?: number };

export type FindingDto = {
  id: string;
  category: FindingCategory;
  tag: ReviewTag;
  /** Comment text without the tag prefix. */
  text: string;
  anchor: AnchorDto | null;
  /** A few diff lines around the anchor, for the inbox. */
  context: string | null;
  state: FindingState;
  dropReason: string | null;
};

export type InboxReviewDto = {
  isPartial: boolean;
  id: string;
  project: { id: string; pathWithNamespace: string };
  mrIid: number;
  mrTitle: string;
  mrWebUrl: string;
  headSha: string;
  createdAt: string;
  findings: FindingDto[];
};

export const updateFindingBodySchema = z.object({
  tag: reviewTagSchema.optional(),
  text: z.string().trim().min(1).max(10_000).optional(),
  state: z.enum(['pending', 'rejected']).optional(),
});

export const postFindingsBodySchema = z.object({
  findingIds: z.array(z.uuid()).min(1).max(100),
  as: z.enum(['draft', 'publish']),
});

export type UpdateFindingBody = z.input<typeof updateFindingBodySchema>;
export type PostFindingsBody = z.input<typeof postFindingsBodySchema>;

export type PostFindingsResultDto = {
  posted: number;
  failed: { findingId: string; error: string }[];
};

export const JOB_TYPES = [
  'review',
  'threadReply',
  'mrAutofill',
  'ask',
] as const;

export type JobType = (typeof JOB_TYPES)[number];

export const REVIEW_STATUSES = [
  'queued',
  'pausing',
  'paused',
  'exhausted',
  'partial',
  'running',
  'completed',
  'failed',
  'superseded',
  'skipped',
] as const;

export const reviewListQuerySchema = z.object({
  projectId: z.uuid().optional(),
  jobType: z.enum(JOB_TYPES).optional(),
  status: z.enum(REVIEW_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export type ReviewListQuery = z.input<typeof reviewListQuerySchema>;

export type ReviewListItemDto = {
  id: string;
  project: { id: string; pathWithNamespace: string };
  mrIid: number;
  mrTitle: string;
  mrWebUrl: string;
  jobType: JobType;
  mode: 'full' | 'incremental' | null;
  status: ReviewStatus;
  headSha: string;
  model: string | null;
  findingCount: number;
  inputTokens: number;
  outputTokens: number;
  /** `null` when the provider has no prices set. */
  costUsd: number | null;
  createdAt: string;
  finishedAt: string | null;
};

export type ReviewListDto = {
  items: ReviewListItemDto[];
  total: number;
};

export type ReviewStepDto = {
  id: string;
  stepNumber: number;
  kind: 'tool' | 'text';
  toolName: string | null;
  input: unknown;
  output: unknown;
  isError: boolean;
  createdAt: string;
};

export type ThreadOutcomeName = 'accepted' | 'dismissed' | 'fixed' | 'held';

export type ReviewThreadDto = {
  id: string;
  tag: ReviewTag | null;
  /** Link to the comment on GitLab, when it's published. */
  url: string | null;
  isDraft: boolean;
  outcome: ThreadOutcomeName | null;
  botReplyCount: number;
  needsHuman: boolean;
};

export type ReviewDetailDto = ReviewListItemDto & {
  deliveryMode: string;
  canCompact?: boolean;
  progress?: RunProgress | null;
  preview?: RunPreview | null;
  isDryRun: boolean;
  sinceSha: string | null;
  summary: string | null;
  error: string | null;
  findings: FindingDto[];
  steps: ReviewStepDto[];
  /** The bot's threads on this MR (all runs), with their outcome. */
  threads: ReviewThreadDto[];
};

export const dashboardQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).default(30),
  projectId: z.uuid().optional(),
});

export type DashboardDto = {
  days: number;
  totals: {
    reviews: number;
    failedReviews: number;
    findingsPosted: number;
    costUsd: number | null;
  };
  /** One entry per day, oldest first, including days without reviews. */
  reviewsPerDay: { date: string; reviews: number }[];
  findingsByTag: { tag: ReviewTag; count: number }[];
  outcomes: Record<ThreadOutcomeName | 'open', number>;
  /** Share of concluded threads that ended fixed, accepted or dismissed; `null` with none. */
  resolutionRate: number | null;
  costByProject: {
    project: { id: string; pathWithNamespace: string };
    reviews: number;
    tokens: number;
    costUsd: number | null;
  }[];
  threadsNeedingHuman: {
    id: string;
    project: { id: string; pathWithNamespace: string };
    mrIid: number;
    mrTitle: string;
    tag: ReviewTag | null;
    url: string | null;
  }[];
};

export const limitsSchema = z.object({
  maxSteps: z.number().int().min(5).max(200),
  maxTotalTokens: z.number().int().min(10000).max(10000000),
  timeoutMinutes: z.number().int().min(1).max(60),
});
export type RunLimits = z.infer<typeof limitsSchema>;
export type ReviewGroup = { files: string[]; dependencies?: string[] };
export type ReviewCoverage = {
  crossGroupPending?: boolean;
  carriedGroups?: ReviewGroup[];
  uncheckedFiles?: string[];
  stalledSteps?: number;
  headSha: string;
  baseSha: string;
  inspections: {
    path: string;
    diffRead: boolean;
    ranges: { start: number; end: number }[];
    totalLines?: number;
  }[];
  groups: (ReviewGroup & { stepNumber: number })[];
};

export type RunProgress = RunLimits & {
  coverage?: ReviewCoverage;
  steps: number;
  elapsed: number;
  lastCompaction?: { before: number; after: number; summarized: boolean };
};
export type RunPreview = {
  field: 'title' | 'description';
  original: string;
  value: string;
};
export const manualActionSchema = z.enum(['review', 'title', 'description']);
export type OpenMrDto = {
  iid: number;
  title: string;
  webUrl: string;
  isDraft: boolean;
  latest?: { id: string; status: ReviewStatus };
};
