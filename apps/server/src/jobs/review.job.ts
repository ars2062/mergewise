import { projectConfigSchema } from '@mergewise/shared';
import type { FastifyBaseLogger } from 'fastify';
import type { DataSource } from 'typeorm';

import { runAgent } from '../agent/agent.service.js';
import { selectFindingsToPost } from '../agent/guardrail.util.js';
import { createMrReadTools } from '../agent/tools/mr-read.tool.js';
import {
  createReviewReportTools,
  type ReviewReport,
} from '../agent/tools/review-report.tool.js';
import { createLanguageModel } from '../ai/ai-provider.service.js';
import { Finding } from '../db/entities/finding.entity.js';
import { Project } from '../db/entities/project.entity.js';
import { Review } from '../db/entities/review.entity.js';
import { ReviewComment } from '../db/entities/review-comment.entity.js';
import { ReviewStep } from '../db/entities/review-step.entity.js';
import { renderPrompt } from '../prompts/prompt.service.js';
import { enqueueJobs, type JobQueue } from '../queue/boss.js';
import {
  postFindings,
  upsertSummaryNote,
} from '../reviews/delivery.service.js';
import { createScmProvider, type MrRef } from '../scm/index.js';
import type { ReviewJob } from './job.type.js';

export type JobDeps = {
  dataSource: DataSource;
  queue: JobQueue;
  logger: FastifyBaseLogger;
};

const STOP_TOOLS = ['finish_review'];

/** A readable one-line reason; some SDK errors have an empty message. */
const describeError = (error: unknown) => {
  if (!(error instanceof Error)) return String(error);
  const status =
    'statusCode' in error && error.statusCode
      ? ` (HTTP ${String(error.statusCode)})`
      : '';
  return `${error.message || error.name}${status}`;
};

const userPrompt = (
  mrIid: number,
  changedSince: string[] | null,
  sinceSha: string | null,
) =>
  changedSince
    ? `Review merge request !${mrIid}. This is a follow-up: you already reviewed it at ${sinceSha?.slice(0, 8)}. Only comment on changes in these files since then: ${changedSince.join(', ') || '(none)'}. Your earlier comments are in list_discussions.`
    : `Review merge request !${mrIid}.`;

/**
 * Fingerprints the review must not repeat: comments already on GitLab and findings someone
 * dismissed in the inbox.
 */
const loadKnownFingerprints = async (
  dataSource: DataSource,
  projectId: string,
  mrIid: number,
) => {
  const [comments, dismissed] = await Promise.all([
    dataSource.getRepository(ReviewComment).find({
      where: { projectId, mrIid, kind: 'finding' },
      select: { fingerprint: true },
    }),
    dataSource.getRepository(Finding).find({
      where: { state: 'rejected', review: { projectId, mrIid } },
      select: { fingerprint: true },
    }),
  ]);
  return new Set(
    [...comments, ...dismissed].flatMap((row) =>
      row.fingerprint ? [row.fingerprint] : [],
    ),
  );
};

/**
 * Runs one review: loads the MR, runs the agent with the review tools, checks the head didn't
 * move, stores the findings and delivers them according to the project's mode. Never throws for
 * expected failures; they end up on the `Review` row.
 */
export const runReviewJob = async (deps: JobDeps, job: ReviewJob) => {
  const { dataSource, queue, logger } = deps;
  const project = await dataSource.getRepository(Project).findOne({
    where: { id: job.projectId },
    relations: { scmConnection: true, aiProvider: true },
  });
  if (!project?.isEnabled) return;

  const config = projectConfigSchema.parse(project.config);
  const scm = createScmProvider(project.scmConnection);
  const mrRef: MrRef = { projectId: project.externalId, iid: job.mrIid };
  const mr = await scm.getMergeRequest(mrRef);
  const isSkipped =
    !job.isForced && (mr.isDraft || mr.labels.includes(config.skipLabel));
  if (mr.state !== 'opened' || isSkipped) return;

  const reviews = dataSource.getRepository(Review);
  const headSha = mr.diffRefs.headSha;
  const previous = await reviews.findOne({
    where: { projectId: project.id, mrIid: job.mrIid, status: 'completed' },
    order: { createdAt: 'DESC' },
  });
  if (previous?.headSha === headSha && !job.isForced) return;

  const sinceSha =
    job.mode === 'incremental' && previous ? previous.headSha : null;
  const review = await reviews.save(
    reviews.create({
      projectId: project.id,
      mrIid: job.mrIid,
      mrTitle: mr.title,
      mrWebUrl: mr.webUrl,
      mode: sinceSha ? 'incremental' : 'full',
      status: 'running',
      headSha,
      sinceSha,
      deliveryMode: project.deliveryMode,
      isDryRun: config.dryRun,
      model: project.aiProvider?.model ?? null,
    }),
  );
  const finish = (changes: Partial<Review>) =>
    reviews.save({ ...review, ...changes, finishedAt: new Date() });

  if (!project.aiProvider) {
    await finish({
      status: 'failed',
      error: 'The project has no AI provider.',
    });
    return;
  }

  try {
    const [changes, commits, changedSince, system, known] = await Promise.all([
      scm.listChanges(mrRef),
      scm.listCommits(mrRef),
      sinceSha ? scm.compareFiles(mrRef.projectId, sinceSha, headSha) : null,
      renderPrompt({ dataSource, scm, project, mr, kind: 'review' }),
      loadKnownFingerprints(dataSource, project.id, job.mrIid),
    ]);
    const snapshot = { diffRefs: mr.diffRefs, changes };
    const report: ReviewReport = { findings: [], summary: null };
    const steps = dataSource.getRepository(ReviewStep);
    let position = 0;

    const result = await runAgent({
      model: createLanguageModel(project.aiProvider),
      system: system.prompt,
      prompt: userPrompt(job.mrIid, changedSince, sinceSha),
      tools: {
        ...createMrReadTools({
          scm,
          mrRef,
          mr,
          snapshot,
          commits,
          changedSinceLastReview: changedSince,
        }),
        ...createReviewReportTools({
          snapshot,
          knownFingerprints: known,
          report,
        }),
      },
      budget: {
        maxSteps: config.maxSteps,
        maxTotalTokens: config.maxTotalTokens,
        timeoutMs: config.timeoutMinutes * 60_000,
      },
      stopTools: STOP_TOOLS,
      onStep: async (records) => {
        await steps.save(
          records.map((record) => ({
            ...record,
            reviewId: review.id,
            position: position++,
          })),
        );
      },
    });
    review.inputTokens = result.usage.inputTokens;
    review.outputTokens = result.usage.outputTokens;
    review.summary =
      report.summary ?? (result.text.trim().slice(0, 500) || null);

    const current = await scm.getMergeRequest(mrRef);
    if (current.diffRefs.headSha !== headSha) {
      await finish({
        status: 'superseded',
        error: `The MR head moved to ${current.diffRefs.headSha.slice(0, 8)} during the review.`,
      });
      await enqueueJobs(queue, [
        {
          name: 'review',
          data: {
            projectId: project.id,
            mrIid: job.mrIid,
            mode: 'incremental',
          },
        },
      ]);
      return;
    }

    const findingRepo = dataSource.getRepository(Finding);
    const { keep, drop } = selectFindingsToPost(
      report.findings,
      config.maxComments,
    );
    const saved = await findingRepo.save([
      ...keep.map((f) =>
        findingRepo.create({ ...f, reviewId: review.id, state: 'pending' }),
      ),
      ...drop.map((f) =>
        findingRepo.create({
          ...f,
          reviewId: review.id,
          state: 'dropped',
          dropReason: `Over the limit of ${config.maxComments} comments`,
        }),
      ),
    ]);
    const toPost = saved.filter((f) => f.state === 'pending');

    if (!config.dryRun && project.deliveryMode !== 'approval') {
      const context = { dataSource, scm, mrRef, snapshot, review };
      await postFindings(
        context,
        toPost,
        project.deliveryMode === 'draft' ? 'draft' : 'publish',
      );
      if (project.deliveryMode === 'publish') {
        await upsertSummaryNote(
          context,
          toPost.filter((f) => f.state === 'posted'),
        );
      }
    }
    await finish({ status: 'completed' });
  } catch (error) {
    const message = describeError(error);
    logger.error({ error, reviewId: review.id }, 'review failed');
    await finish({ status: 'failed', error: message });
  }
};

/**
 * Marks reviews left `running` by a crashed process as failed, so they don't look stuck.
 */
// ponytail: assumes one server process; with several, scope this to reviews this node started.
export const failInterruptedReviews = (dataSource: DataSource) =>
  dataSource.getRepository(Review).update(
    { status: 'running' },
    {
      status: 'failed',
      error: 'The server restarted during the review.',
      finishedAt: new Date(),
    },
  );
