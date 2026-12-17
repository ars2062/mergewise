import {
  isSubscriptionProvider,
  type ProjectConfig,
  projectConfigSchema,
} from '@mergewise/shared';
import type { FastifyBaseLogger } from 'fastify';
import type { DataSource, EntityManager } from 'typeorm';

import type { AgentStepRecord } from '../agent/agent.service.js';
import { redactMemoryTrace } from '../agent/model-input.util.js';
import type { AiProvider } from '../db/entities/ai-provider.entity.js';
import { Project } from '../db/entities/project.entity.js';
import { Review } from '../db/entities/review.entity.js';
import { ReviewStep } from '../db/entities/review-step.entity.js';
import type { JobQueue } from '../queue/boss.js';
import {
  createScmProvider,
  type MergeRequest,
  type MrRef,
  type ScmProvider,
} from '../scm/index.js';
import type { JobName } from './job.type.js';

export type JobDeps = {
  dataSource: DataSource;
  queue: JobQueue;
  logger: FastifyBaseLogger;
};

export type JobContext = {
  project: Project;
  config: ProjectConfig;
  scm: ScmProvider;
  mrRef: MrRef;
  mr: MergeRequest;
};

/**
 * Loads what every job needs: the project with its connection and provider, its config, the SCM
 * client and the MR as it is now.
 * @returns `null` when the project is gone or paused, or the MR isn't open.
 */
export const loadJobContext = async (
  dataSource: DataSource,
  projectId: string,
  mrIid: number,
): Promise<JobContext | null> => {
  const project = await dataSource.getRepository(Project).findOne({
    where: { id: projectId },
    relations: { scmConnection: true, aiProvider: true },
  });
  if (!project?.isEnabled) return null;
  const scm = createScmProvider(project.scmConnection);
  const mrRef: MrRef = { projectId: project.externalId, iid: mrIid };
  const mr = await scm.getMergeRequest(mrRef);
  if (mr.state !== 'opened') return null;
  return {
    project,
    config: projectConfigSchema.parse(project.config),
    scm,
    mrRef,
    mr,
  };
};

/**
 * Creates the `Review` row for a job run and returns helpers to store its trace and finish it.
 */
export const startJobRun = async (
  dataSource: DataSource,
  context: JobContext,
  fields: { jobType: JobName; mode?: Review['mode']; sinceSha?: string | null },
) => {
  const reviews = dataSource.getRepository(Review);
  const steps = dataSource.getRepository(ReviewStep);
  const { project, config, mr } = context;
  const run = await reviews.save(
    reviews.create({
      projectId: project.id,
      mrIid: mr.iid,
      mrTitle: mr.title,
      mrWebUrl: mr.webUrl,
      jobType: fields.jobType,
      mode: fields.mode ?? null,
      sinceSha: fields.sinceSha ?? null,
      status: 'running',
      headSha: mr.diffRefs.headSha,
      deliveryMode: project.deliveryMode,
      isDryRun: config.dryRun,
      model: project.aiProvider?.model ?? null,
    }),
  );
  let position = 0;

  return {
    run,
    recordSteps: async (records: AgentStepRecord[]) => {
      await steps.save(
        records.map((record) => ({
          ...record,
          ...([
            'search_project_knowledge',
            'search_memory',
            'read_memory',
            'propose_memory',
          ].includes(record.toolName ?? '')
            ? {
                input: redactMemoryTrace(record.input),
                output: redactMemoryTrace(record.output),
              }
            : {}),
          reviewId: run.id,
          position: position++,
        })),
      );
    },
    finish: (
      changes: Partial<Review>,
      beforeFinish?: (manager: EntityManager) => Promise<void>,
    ) => {
      const done = { ...run, ...changes };
      const values = {
        ...done,
        costUsd: costOf(
          project.aiProvider,
          done.inputTokens,
          done.outputTokens,
        ),
        finishedAt: new Date(),
      };
      if (!beforeFinish) return reviews.save(values);
      return dataSource.transaction(async (manager) => {
        await beforeFinish(manager);
        return manager.getRepository(Review).save(values);
      });
    },
  };
};

/**
 * Cost of a run in USD from the provider's per-million prices.
 * @returns `null` when either price is unknown.
 */
export const costOf = (
  provider: AiProvider | null,
  inputTokens: number,
  outputTokens: number,
) =>
  (provider && isSubscriptionProvider(provider.kind)) ||
  provider?.inputPricePerMillion == null ||
  provider.outputPricePerMillion == null
    ? null
    : (inputTokens * provider.inputPricePerMillion +
        outputTokens * provider.outputPricePerMillion) /
      1_000_000;

/** A readable one-line reason; some SDK errors have an empty message. */
export const describeError = (error: unknown) => {
  if (!(error instanceof Error)) return String(error);
  const status =
    'statusCode' in error && error.statusCode
      ? ` (HTTP ${String(error.statusCode)})`
      : '';
  return `${error.message || error.name}${status}`;
};
