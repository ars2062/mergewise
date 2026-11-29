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
  'running' | 'completed' | 'failed' | 'superseded' | 'skipped';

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
