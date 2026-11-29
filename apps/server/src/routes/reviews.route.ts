import {
  type ReviewDetailDto,
  type ReviewListDto,
  type ReviewListItemDto,
  reviewListQuerySchema,
  type ReviewThreadDto,
} from '@mergewise/shared';
import type { FastifyInstance } from 'fastify';
import type { DataSource } from 'typeorm';
import { z } from 'zod';

import { requireRole } from '../auth/index.js';
import { Finding } from '../db/entities/finding.entity.js';
import { Review } from '../db/entities/review.entity.js';
import { ReviewComment } from '../db/entities/review-comment.entity.js';
import { ReviewStep } from '../db/entities/review-step.entity.js';
import { toFindingDto } from './inbox.route.js';

export type ReviewsRouteOptions = {
  dataSource: DataSource;
};

const idParamsSchema = z.object({ id: z.uuid() });

/** Link to a published comment: the MR page plus the note anchor. */
export const noteUrl = (mrWebUrl: string, noteId: string | null) =>
  noteId ? `${mrWebUrl}#note_${noteId}` : null;

export const toThreadDto = (
  comment: ReviewComment,
  mrWebUrl: string,
): ReviewThreadDto => ({
  id: comment.id,
  tag: comment.tag,
  url: comment.discussionId ? noteUrl(mrWebUrl, comment.noteId) : null,
  isDraft: Boolean(comment.draftNoteId && !comment.discussionId),
  outcome: comment.threadOutcome,
  botReplyCount: comment.botReplyCount,
  needsHuman: comment.needsHuman,
});

const toListItem = (
  review: Review,
  findingCount: number,
): ReviewListItemDto => ({
  id: review.id,
  project: {
    id: review.project.id,
    pathWithNamespace: review.project.pathWithNamespace,
  },
  mrIid: review.mrIid,
  mrTitle: review.mrTitle,
  mrWebUrl: review.mrWebUrl,
  jobType: review.jobType,
  mode: review.mode,
  status: review.status,
  headSha: review.headSha,
  model: review.model,
  findingCount,
  inputTokens: review.inputTokens,
  outputTokens: review.outputTokens,
  costUsd: review.costUsd,
  createdAt: review.createdAt.toISOString(),
  finishedAt: review.finishedAt?.toISOString() ?? null,
});

/**
 * Registers `/api/reviews`: every job run (reviews, thread replies, autofill, questions) with
 * filters, and one run's findings, agent trace and the MR's bot threads.
 */
export const reviewsRoute = async (
  app: FastifyInstance,
  options: ReviewsRouteOptions,
) => {
  const { dataSource } = options;
  const reviews = dataSource.getRepository(Review);
  const viewer = { preHandler: requireRole('viewer') };

  const countFindings = async (ids: string[]) => {
    if (ids.length === 0) return new Map<string, number>();
    const rows: { reviewId: string; count: string }[] = await dataSource
      .getRepository(Finding)
      .createQueryBuilder('finding')
      .select('finding.reviewId', 'reviewId')
      .addSelect('COUNT(*)', 'count')
      .where('finding.reviewId IN (:...ids)', { ids })
      .andWhere("finding.state <> 'dropped'")
      .groupBy('finding.reviewId')
      .getRawMany();
    return new Map(rows.map((row) => [row.reviewId, Number(row.count)]));
  };

  app.get('/api/reviews', viewer, async (request): Promise<ReviewListDto> => {
    const query = reviewListQuerySchema.parse(request.query);
    const [items, total] = await reviews.findAndCount({
      where: {
        ...(query.projectId && { projectId: query.projectId }),
        ...(query.jobType && { jobType: query.jobType }),
        ...(query.status && { status: query.status }),
      },
      relations: { project: true },
      order: { createdAt: 'DESC' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });
    const counts = await countFindings(items.map((review) => review.id));
    return {
      items: items.map((review) =>
        toListItem(review, counts.get(review.id) ?? 0),
      ),
      total,
    };
  });

  app.get('/api/reviews/:id', viewer, async (request, reply) => {
    const { id } = idParamsSchema.parse(request.params);
    const review = await reviews.findOne({
      where: { id },
      relations: { project: true },
    });
    if (!review) return reply.code(404).send({ message: 'Review not found' });

    const [findings, steps, comments] = await Promise.all([
      dataSource
        .getRepository(Finding)
        .find({ where: { reviewId: id }, order: { createdAt: 'ASC' } }),
      dataSource
        .getRepository(ReviewStep)
        .find({ where: { reviewId: id }, order: { position: 'ASC' } }),
      dataSource.getRepository(ReviewComment).find({
        where: {
          projectId: review.projectId,
          mrIid: review.mrIid,
          kind: 'finding',
        },
        order: { createdAt: 'ASC' },
      }),
    ]);
    const detail: ReviewDetailDto = {
      ...toListItem(
        review,
        findings.filter((finding) => finding.state !== 'dropped').length,
      ),
      deliveryMode: review.deliveryMode,
      isDryRun: review.isDryRun,
      sinceSha: review.sinceSha,
      summary: review.summary,
      error: review.error,
      findings: findings.map(toFindingDto),
      steps: steps.map((step) => ({
        id: step.id,
        stepNumber: step.stepNumber,
        kind: step.kind,
        toolName: step.toolName,
        input: step.input,
        output: step.output,
        isError: step.isError,
        createdAt: step.createdAt.toISOString(),
      })),
      threads: comments.map((comment) => toThreadDto(comment, review.mrWebUrl)),
    };
    return detail;
  });
};
