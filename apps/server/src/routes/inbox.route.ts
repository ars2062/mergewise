import {
  type FindingDto,
  type InboxReviewDto,
  postFindingsBodySchema,
  updateFindingBodySchema,
} from '@mergewise/shared';
import type { FastifyInstance } from 'fastify';
import { type DataSource, In } from 'typeorm';
import { z } from 'zod';

import { requireRole } from '../auth/index.js';
import { Finding } from '../db/entities/finding.entity.js';
import { Review } from '../db/entities/review.entity.js';
import { postFindings } from '../reviews/delivery.service.js';
import { createScmProvider } from '../scm/index.js';

export type InboxRouteOptions = {
  dataSource: DataSource;
};

const idParamsSchema = z.object({ id: z.uuid() });

export const toFindingDto = (finding: Finding): FindingDto => ({
  id: finding.id,
  category: finding.category,
  tag: finding.tag,
  text: finding.text,
  anchor: finding.anchor,
  context: finding.context,
  state: finding.state,
  dropReason: finding.dropReason,
});

/**
 * Registers the review inbox for approval-mode projects: list pending findings of the latest
 * review per MR, edit them, and post the chosen ones as drafts or discussions.
 */
export const inboxRoute = async (
  app: FastifyInstance,
  options: InboxRouteOptions,
) => {
  const { dataSource } = options;
  const reviews = dataSource.getRepository(Review);
  const findings = dataSource.getRepository(Finding);

  app.get(
    '/api/inbox',
    { preHandler: requireRole('viewer') },
    async (request): Promise<InboxReviewDto[]> => {
      const { includeRejected } = z
        .object({ includeRejected: z.enum(['true', 'false']).default('false') })
        .parse(request.query);
      const completed = await reviews.find({
        where: {
          jobType: 'review',
          deliveryMode: 'approval',
          isDryRun: false,
          status: In(['completed', 'partial']),
        },
        relations: { project: true },
        order: { createdAt: 'DESC' },
        take: 200,
      });
      const latest = new Map<string, Review>();
      for (const review of completed) {
        const key = `${review.projectId}:${review.mrIid}`;
        if (!latest.has(key)) latest.set(key, review);
      }
      const ids = [...latest.values()].map((review) => review.id);
      const pending = ids.length
        ? await findings.find({
            where: {
              reviewId: In(ids),
              state:
                includeRejected === 'true'
                  ? In(['pending', 'rejected'])
                  : 'pending',
            },
            order: { createdAt: 'ASC' },
          })
        : [];
      return [...latest.values()]
        .map((review) => ({
          isPartial: review.status === 'partial',
          id: review.id,
          project: {
            id: review.project.id,
            pathWithNamespace: review.project.pathWithNamespace,
          },
          mrIid: review.mrIid,
          mrTitle: review.mrTitle,
          mrWebUrl: review.mrWebUrl,
          headSha: review.headSha,
          createdAt: review.createdAt.toISOString(),
          findings: pending
            .filter((finding) => finding.reviewId === review.id)
            .map(toFindingDto),
        }))
        .filter((item) => item.findings.length > 0);
    },
  );

  app.patch(
    '/api/findings/:id',
    { preHandler: requireRole('maintainer') },
    async (request, reply) => {
      const { id } = idParamsSchema.parse(request.params);
      const body = updateFindingBodySchema.parse(request.body);
      const finding = await findings.findOneBy({
        id,
        review: { status: In(['completed', 'partial']) },
      });
      if (!finding)
        return reply.code(404).send({ message: 'Finding not found' });
      if (finding.state !== 'pending' && finding.state !== 'rejected') {
        return reply.code(409).send({
          message: 'Only findings that are not posted yet can change',
        });
      }
      return toFindingDto(await findings.save(findings.merge(finding, body)));
    },
  );

  app.post(
    '/api/reviews/:id/post',
    { preHandler: requireRole('maintainer') },
    async (request, reply) => {
      const { id } = idParamsSchema.parse(request.params);
      const body = postFindingsBodySchema.parse(request.body);
      const review = await reviews.findOne({
        where: { id },
        relations: { project: { scmConnection: true } },
      });
      if (!review) return reply.code(404).send({ message: 'Review not found' });
      if (review.isDryRun || !['completed', 'partial'].includes(review.status))
        return reply.code(409).send({
          message: 'Only finalized, non-dry reviews can post findings.',
        });
      const chosen = await findings.findBy({
        id: In(body.findingIds),
        reviewId: review.id,
        state: 'pending',
      });
      if (chosen.length !== body.findingIds.length) {
        return reply
          .code(409)
          .send({ message: 'Some findings were already posted or dismissed' });
      }

      const scm = createScmProvider(review.project.scmConnection);
      const mrRef = { projectId: review.project.externalId, iid: review.mrIid };
      const mr = await scm.getMergeRequest(mrRef);
      if (mr.diffRefs.headSha !== review.headSha) {
        return reply.code(409).send({
          message:
            'The MR has new commits since this review. Its findings may point at old lines; re-run the review.',
        });
      }
      const snapshot = {
        diffRefs: mr.diffRefs,
        changes: await scm.listChanges(mrRef),
      };
      return postFindings(
        { dataSource, scm, mrRef, snapshot, review },
        chosen,
        body.as,
      );
    },
  );
};
