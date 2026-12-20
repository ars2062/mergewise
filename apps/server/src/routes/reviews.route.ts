import {
  type ReviewDetailDto,
  type ReviewListDto,
  type ReviewListItemDto,
  reviewListQuerySchema,
  type ReviewThreadDto,
} from '@mergewise/shared';
import {
  limitsSchema,
  manualActionSchema,
  projectConfigSchema,
} from '@mergewise/shared';
import type { FastifyInstance } from 'fastify';
import type { DataSource } from 'typeorm';
import { In } from 'typeorm';
import { z } from 'zod';

import { canCompact } from '../agent/compact-review.util.js';
import { recordAudit } from '../audit/audit.service.js';
import { requireRole } from '../auth/index.js';
import { currentUser } from '../auth/index.js';
import { Finding } from '../db/entities/finding.entity.js';
import { Project } from '../db/entities/project.entity.js';
import { Review } from '../db/entities/review.entity.js';
import { ReviewComment } from '../db/entities/review-comment.entity.js';
import { ReviewStep } from '../db/entities/review-step.entity.js';
import { type JobRequest, singletonKey } from '../jobs/job.type.js';
import type { JobQueue } from '../queue/boss.js';
import { createScmProvider } from '../scm/index.js';
import { toFindingDto } from './inbox.route.js';
export type ReviewsRouteOptions = { queue: JobQueue; dataSource: DataSource };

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

  const operator = { preHandler: requireRole('maintainer') };
  const projectFor = (id: string) =>
    dataSource.getRepository(Project).findOne({
      where: { id },
      relations: { scmConnection: true, aiProvider: true },
    });
  app.get('/api/projects/:id/mrs', viewer, async (req, reply) => {
    const { id } = idParamsSchema.parse(req.params);
    const project = await projectFor(id);
    if (!project) return reply.code(404).send({ message: 'Project missing' });
    const { page } = z
      .object({ page: z.coerce.number().int().positive().default(1) })
      .parse(req.query);
    const list = await createScmProvider(project.scmConnection).listOpen(
      project.externalId,
      page,
    );
    const runs = await reviews
      .createQueryBuilder('r')
      .select(['r.id', 'r.status', 'r.mrIid'])
      .distinctOn(['r.mrIid'])
      .where({ projectId: id, mrIid: In(list.map((m) => m.iid)) })
      .orderBy('r.mrIid')
      .addOrderBy('r.createdAt', 'DESC')
      .getMany();
    return list.map((m) => ({
      ...m,
      latest: runs.find((r) => r.mrIid === m.iid),
    }));
  });
  const send = async (
    manager: import('typeorm').EntityManager,
    job: JobRequest,
  ) => {
    const key = singletonKey(job);
    return options.queue.send(job.name, job.data, {
      singletonKey: key,
      db: {
        executeSql: async (sql, params) => ({
          rows: await manager.query(sql, params),
        }),
      },
    });
  };
  app.post('/api/projects/:id/mrs/:iid', operator, async (req, reply) => {
    const { id, iid } = idParamsSchema
      .extend({ iid: z.coerce.number().int().positive() })
      .parse(req.params);
    const action = manualActionSchema.parse(req.body);
    const p = await projectFor(id);
    if (!p?.isEnabled || !p.aiProvider)
      return reply.code(409).send({
        message: 'Enable this project and select an AI provider first.',
      });
    const mr = await createScmProvider(p.scmConnection).getMergeRequest({
      projectId: p.externalId,
      iid,
    });
    if (mr.state !== 'opened')
      return reply.code(409).send({ message: 'MR closed' });
    return dataSource.transaction(async (manager) => {
      const base = { projectId: id, mrIid: iid, runId: crypto.randomUUID() };
      const job: JobRequest =
        action === 'review'
          ? { name: 'review', data: { ...base, mode: 'full', isForced: true } }
          : {
              name: 'mrAutofill',
              data: { ...base, fields: [action], preview: true },
            };
      if (!(await send(manager, job)))
        return reply
          .code(409)
          .send({ message: 'A job is already waiting for this MR.' });
      await manager.save(Review, {
        ...base,
        id: base.runId,
        jobType: job.name,
        mode: action === 'review' ? 'full' : null,
        status: 'queued',
        headSha: mr.diffRefs.headSha,
        mrTitle: mr.title,
        mrWebUrl: mr.webUrl,
        deliveryMode: p.deliveryMode,
        isDryRun: projectConfigSchema.parse(p.config).dryRun,
        model: p.aiProvider?.model,
      });
      await recordAudit(manager, {
        actorId: currentUser(req).id,
        action: 'manual.' + action,
        target: base.runId,
      });
      return { id: base.runId };
    });
  });
  app.post('/api/reviews/:id/:action', operator, async (req, reply) => {
    const { id, action } = idParamsSchema
      .extend({
        action: z.enum(['pause', 'resume', 'compact', 'continue', 'apply']),
      })
      .parse(req.params);
    const user = currentUser(req);
    if (action === 'continue' && user.role !== 'admin')
      return reply.code(403).send({ message: 'Only admins may raise limits.' });
    const conflict = (message: string) => reply.code(409).send({ message });
    return dataSource.transaction(async (manager) => {
      const r = await manager.findOne(Review, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!r) return reply.code(404).send({ message: 'Run missing' });
      if (action === 'pause') {
        if (r.status !== 'running' || !r.checkpoint)
          return conflict('No active agent step to pause.');
        r.status = 'pausing';
      } else {
        const p = await projectFor(r.projectId);
        if (!p?.isEnabled || !p.aiProvider)
          return conflict('Project disabled or provider missing.');
        const scm = createScmProvider(p.scmConnection),
          ref = { projectId: p.externalId, iid: r.mrIid };
        const mr = await scm.getMergeRequest(ref);
        if (action === 'apply') {
          const v = r.preview;
          if (
            !v ||
            r.isDryRun ||
            projectConfigSchema.parse(p.config).dryRun ||
            mr.state !== 'opened' ||
            mr.diffRefs.headSha !== r.headSha ||
            mr[v.field] !== v.original
          )
            return conflict(
              'Preview unavailable or stale. Regenerate it on an enabled, live project.',
            );
          await scm.updateMergeRequest(ref, { [v.field]: v.value });
          r.preview = null;
          r.summary = 'Applied ' + v.field;
        } else {
          if (
            !r.checkpoint ||
            !r.progress ||
            !['paused', 'exhausted', 'partial'].includes(r.status)
          )
            return conflict('No saved run to resume.');
          if (mr.state !== 'opened' || mr.diffRefs.headSha !== r.headSha) {
            await manager.update(Review, id, {
              status: 'superseded',
              finishedAt: new Date(),
              checkpoint: null,
              error: 'MR closed or changed. Start a fresh run.',
            });
            return conflict('MR closed or changed. Start a fresh run.');
          }
          if (action === 'continue') {
            const limits = limitsSchema.parse(req.body),
              old = r.progress;
            if (
              limits.maxSteps < old.maxSteps ||
              limits.maxTotalTokens < old.maxTotalTokens ||
              limits.timeoutMinutes < old.timeoutMinutes
            )
              return conflict('Limits can only increase.');
            Object.assign(old, limits);
          }
          const cp = JSON.parse(r.checkpoint);
          const compact =
            action === 'compact' ||
            (action === 'continue' &&
              z.object({ compact: z.boolean().optional() }).parse(req.body)
                .compact);
          if (compact && (r.jobType !== 'review' || !canCompact(cp.snap)))
            return conflict('There are no saved review reads to compact.');
          if (cp.snap) cp.snap.forceCompact = !!compact;
          r.checkpoint = JSON.stringify(cp);
          const b = r.progress;
          if (
            (b.maxSteps <= b.steps && !cp.snap?.done) ||
            b.maxTotalTokens <= r.inputTokens + r.outputTokens ||
            b.timeoutMinutes * 60000 <= b.elapsed
          )
            return conflict('Increase the exhausted limits before continuing.');
          const job = {
            name: r.jobType,
            data: { ...cp.job, runId: id },
          } as JobRequest;
          if (!(await send(manager, job)))
            return conflict('A job is already waiting. Try again shortly.');
          r.status = 'queued';
          r.finishedAt = null;
          r.error = null;
        }
      }
      await manager.save(r);
      await recordAudit(manager, {
        actorId: user.id,
        action: 'run.' + action,
        target: id,
        details: { limits: r.progress },
      });
      return { id };
    });
  });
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
      canCompact:
        review.jobType === 'review' &&
        ['paused', 'exhausted', 'partial'].includes(review.status) &&
        !!review.checkpoint &&
        canCompact(JSON.parse(review.checkpoint).snap),
      progress: review.progress,
      preview: review.preview,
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
