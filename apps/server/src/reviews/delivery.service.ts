import type { PostFindingsResultDto } from '@mergewise/shared';
import type { DataSource } from 'typeorm';

import { Finding } from '../db/entities/finding.entity.js';
import type { Review } from '../db/entities/review.entity.js';
import { ReviewComment } from '../db/entities/review-comment.entity.js';
import type { DiffSnapshot, MrRef, ScmProvider } from '../scm/index.js';

export type DeliveryContext = {
  dataSource: DataSource;
  scm: ScmProvider;
  mrRef: MrRef;
  snapshot: DiffSnapshot;
  review: Review;
};

const SUMMARY_MARKER = '<!-- mergewise:summary -->';

/** The text posted on GitLab: `tag: text`. */
export const commentBody = (finding: Pick<Finding, 'tag' | 'text'>) =>
  `${finding.tag}: ${finding.text}`;

/**
 * Posts findings as GitLab draft notes or published discussions and records each as a
 * {@link ReviewComment}. One failure doesn't stop the rest.
 */
export const postFindings = async (
  context: DeliveryContext,
  findings: Finding[],
  as: 'draft' | 'publish',
): Promise<PostFindingsResultDto> => {
  const { dataSource, scm, mrRef, snapshot, review } = context;
  const comments = dataSource.getRepository(ReviewComment);
  const findingRepo = dataSource.getRepository(Finding);
  const failed: PostFindingsResultDto['failed'] = [];
  let posted = 0;

  for (const finding of findings) {
    const comment = {
      body: commentBody(finding),
      anchor: finding.anchor ?? undefined,
      snapshot,
    };
    try {
      const ids =
        as === 'draft'
          ? { draftNoteId: await scm.createDraftNote(mrRef, comment) }
          : await scm.createDiscussion(mrRef, comment);
      await comments.save(
        comments.create({
          projectId: review.projectId,
          mrIid: review.mrIid,
          kind: 'finding',
          findingId: finding.id,
          tag: finding.tag,
          fingerprint: finding.fingerprint,
          ...ids,
        }),
      );
      finding.state = 'posted';
      finding.dropReason = null;
      posted += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      finding.dropReason = message;
      failed.push({ findingId: finding.id, error: message });
    }
    await findingRepo.save(finding);
  }
  return { posted, failed };
};

const countByTag = (findings: Finding[]) => {
  const counts = new Map<string, number>();
  for (const finding of findings) {
    counts.set(finding.tag, (counts.get(finding.tag) ?? 0) + 1);
  }
  return [...counts].map(([tag, count]) => `${count} ${tag}`).join(', ');
};

/**
 * Creates the MR's summary note, or edits the one from an earlier run.
 */
export const upsertSummaryNote = async (
  context: Omit<DeliveryContext, 'snapshot'>,
  posted: Finding[],
  partial = false,
) => {
  const { dataSource, scm, mrRef, review } = context;
  const comments = dataSource.getRepository(ReviewComment);
  const sha = review.headSha.slice(0, 8);
  const counts = posted.length
    ? `${posted.length} comment${posted.length === 1 ? '' : 's'} (${countByTag(posted)})`
    : partial
      ? 'no comments posted so far'
      : 'nothing to flag';
  const body = [
    `mergewise ${partial ? 'partially reviewed' : 'reviewed'} ${sha}: ${counts}.`,
    review.summary ?? '',
    SUMMARY_MARKER,
  ]
    .filter(Boolean)
    .join('\n\n');

  const existing = await comments.findOneBy({
    projectId: review.projectId,
    mrIid: review.mrIid,
    kind: 'summary',
  });
  if (existing?.noteId) {
    await scm.updateNote(mrRef, existing.noteId, body);
    return;
  }
  const noteId = await scm.createNote(mrRef, body);
  await comments.save(
    comments.create({
      projectId: review.projectId,
      mrIid: review.mrIid,
      kind: 'summary',
      noteId,
    }),
  );
};
