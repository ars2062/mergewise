import {
  isSubscriptionProvider,
  type ProjectConfig,
  projectConfigSchema,
  type ReviewCoverage,
} from '@mergewise/shared';
import type { FastifyBaseLogger } from 'fastify';
import type { DataSource, EntityManager } from 'typeorm';

import type { AgentStepRecord } from '../agent/agent.service.js';
import {
  AgentBudgetError,
  runAgent,
  type RunAgentOptions,
  type Snapshot,
} from '../agent/agent.service.js';
import { canCompact } from '../agent/compact-review.util.js';
import { redactMemoryTrace } from '../agent/model-input.util.js';
import { FINALIZE_AFTER } from '../agent/review-loop.util.js';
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
import type { Capacity } from './review-plan.util.js';

export class PartialReviewError extends Error {}

export type JobDeps = {
  context?: JobContext;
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
  job: import('./job.type.js').JobRequest['data'],
  fields: { jobType: JobName; mode?: Review['mode']; sinceSha?: string | null },
) => {
  const reviews = dataSource.getRepository(Review);
  const steps = dataSource.getRepository(ReviewStep);
  const { project, config, mr } = context;
  const run = job.runId
    ? await reviews.findOneByOrFail({ id: job.runId })
    : await reviews.save(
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
  let position = await steps.countBy({ reviewId: run.id });
  const cp: {
    version: number;
    job: typeof job;
    mr: MergeRequest;
    state?: Record<string, object>;
    snap?: Snapshot;
    phase?: string;
    delivered?: string[];
  } = run.checkpoint ? JSON.parse(run.checkpoint) : { version: 1, job, mr };
  let stopped = false;
  const stop = async (
    status: 'paused' | 'exhausted' | 'superseded',
    error: string,
  ) => {
    await reviews.update(run.id, {
      status,
      error,
      checkpoint: status === 'superseded' ? null : run.checkpoint,
    });
    stopped = true;
    throw new Error(error);
  };
  const agent = async (
    options: RunAgentOptions & {
      allowance?: Capacity;
      recordCoverage?: (records: AgentStepRecord[]) => ReviewCoverage;
      saveFindings?: (manager: EntityManager) => Promise<void>;
    },
    state: Record<string, object>,
    phase = 'main',
    last = true,
  ) => {
    for (const [key, value] of Object.entries(cp.state ?? {}))
      if (state[key]) Object.assign(state[key], value);
    if (cp.phase === 'description' && phase === 'title')
      return { usage: { inputTokens: 0, outputTokens: 0 }, steps: 0, text: '' };
    if (cp.phase !== phase) {
      cp.phase = phase;
      delete cp.snap;
    }
    cp.state = state;
    const progress = run.progress ?? {
      maxSteps: options.budget.maxSteps,
      maxTotalTokens: config.maxTotalTokens,
      timeoutMinutes: config.timeoutMinutes,
      steps: 0,
      elapsed: 0,
    };
    const base = { ...progress },
      input = run.inputTokens,
      output = run.outputTokens,
      start = Date.now();
    const allowance = options.allowance;
    const save = async (
      snap?: Snapshot,
      usage = { inputTokens: 0, outputTokens: 0 },
      count = 0,
      records: AgentStepRecord[] = [],
    ) => {
      if (snap) cp.snap = snap;
      if (options.recordCoverage)
        progress.coverage = options.recordCoverage(records);
      const stalled =
        records.length > 0 &&
        (progress.coverage?.stalledSteps ?? 0) >= FINALIZE_AFTER;
      if (stalled && snap) snap.done = false;
      if (snap?.compaction) progress.lastCompaction = snap.compaction;
      run.checkpoint = JSON.stringify(cp);
      run.inputTokens = input + usage.inputTokens;
      run.outputTokens = output + usage.outputTokens;
      progress.steps = base.steps + count;
      progress.elapsed = base.elapsed + Date.now() - start;
      run.progress = progress;
      run.costUsd = costOf(
        project.aiProvider,
        run.inputTokens,
        run.outputTokens,
      );
      await dataSource.transaction(async (manager) => {
        await recordSteps(records, manager);
        await options.saveFindings?.(manager);
        await manager.update(Review, run.id, {
          checkpoint: run.checkpoint,
          progress,
          inputTokens: run.inputTokens,
          outputTokens: run.outputTokens,
          costUsd: run.costUsd,
        });
      });
      if (await reviews.existsBy({ id: run.id, status: 'pausing' }))
        await stop('paused', 'Paused by request');
      if (stalled && !allowance)
        throw new PartialReviewError(
          'Review stalled after repeated steps without new evidence.',
        );
      if (
        allowance &&
        (stalled ||
          count >= allowance.steps ||
          usage.inputTokens + usage.outputTokens >= allowance.tokens)
      )
        throw new AgentBudgetError('Phase allowance reached');
      if (last && cp.snap?.done && fields.jobType === 'review') return;
      const exhausted = async (reason: string) => {
        if (fields.jobType === 'review') throw new PartialReviewError(reason);
        await stop('exhausted', reason);
      };
      if (run.inputTokens + run.outputTokens >= progress.maxTotalTokens)
        await exhausted('Token budget used up');
      if (progress.elapsed >= progress.timeoutMinutes * 60000)
        await exhausted('Time budget used up');
      if (progress.steps >= progress.maxSteps && !(last && cp.snap?.done))
        await exhausted('Step budget used up');
    };
    await save();
    let text = cp.snap?.text ?? '';
    if (!cp.snap?.done) {
      try {
        const result = await runAgent({
          ...options,
          snapshot: cp.snap,
          offset: base.steps,
          save,
          budget: {
            reviewCompactAtTokens: options.budget.reviewCompactAtTokens,
            maxSteps: Math.min(
              allowance?.steps ?? Infinity,
              progress.maxSteps - base.steps,
            ),
            maxTotalTokens: Math.min(
              allowance?.tokens ?? Infinity,
              progress.maxTotalTokens - input - output,
            ),
            timeoutMs: Math.min(
              allowance?.ms ?? Infinity,
              progress.timeoutMinutes * 60000 - progress.elapsed,
            ),
          },
        });
        text = result.text;
      } catch (e) {
        if (
          !stopped &&
          fields.jobType === 'review' &&
          cp.snap &&
          e instanceof Error &&
          /context_length_exceeded|maximum context length|context (window|length).*(exceed|too (long|large)|full)|prompt is too long|input is too long/i.test(
            e.message,
          ) &&
          canCompact({ ...cp.snap, contextFull: true })
        ) {
          cp.snap.contextFull = true;
          run.checkpoint = JSON.stringify(cp);
          await stop(
            'paused',
            'The model reached its context limit. Compact and resume to retry with less history.',
          );
        }
        if (e instanceof AgentBudgetError) {
          if (allowance) {
            progress.elapsed = base.elapsed + Date.now() - start;
            await reviews.update(run.id, { progress });
            return {
              usage: {
                inputTokens: run.inputTokens,
                outputTokens: run.outputTokens,
              },
              text,
              steps: progress.steps,
            };
          }
          progress.elapsed = progress.timeoutMinutes * 60000;
          await reviews.update(run.id, { progress });
          if (fields.jobType === 'review')
            throw new PartialReviewError(e.message);
          await stop('exhausted', e.message);
        }
        throw e;
      }
    }
    if (last) {
      const current =
        fields.jobType === 'review'
          ? mr
          : await context.scm.getMergeRequest(context.mrRef);
      if (
        current.state !== 'opened' ||
        current.diffRefs.headSha !== run.headSha ||
        (fields.jobType === 'mrAutofill' &&
          (current.title !== cp.mr.title ||
            current.description !== cp.mr.description))
      )
        await stop('superseded', 'MR changed or closed');
      if (
        !(
          await reviews.update(
            { id: run.id, status: 'running' },
            { checkpoint: run.checkpoint },
          )
        ).affected
      )
        await stop('paused', 'Paused by request');
      if (cp.snap) cp.snap.done = true;
    }
    return {
      usage: { inputTokens: run.inputTokens, outputTokens: run.outputTokens },
      text,
      steps: progress.steps,
    };
  };

  const recordSteps = async (
    records: AgentStepRecord[],
    manager = dataSource.manager,
  ) => {
    await manager.getRepository(ReviewStep).save(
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
  };
  return {
    run,
    agent,
    checkpoint: cp,
    recordSteps,
    isStopped: () => stopped,
    deliver: async (key: string, write: () => Promise<unknown>) => {
      if (cp.delivered?.includes(key)) return;
      if (
        !(
          await reviews.update(
            { id: run.id, status: 'running' },
            { checkpoint: null },
          )
        ).affected
      )
        await stop('paused', 'Paused before delivery');
      await write();
      cp.delivered = [...(cp.delivered ?? []), key];
      run.checkpoint = JSON.stringify(cp);
      await reviews.update(run.id, { checkpoint: run.checkpoint });
    },

    finish: (
      changes: Partial<Review>,
      beforeFinish?: (manager: EntityManager) => Promise<void>,
    ) => {
      if (stopped) return Promise.resolve(run);
      const partial = changes.status === 'partial';
      if (partial && cp.state?.schedule) {
        delete cp.state.schedule;
        delete cp.phase;
        delete cp.snap;
      }
      if (partial && cp.snap) {
        cp.snap.done = false;
        if (cp.snap.messages.at(-1)?.role === 'assistant')
          cp.snap.messages.push({
            role: 'user',
            content:
              'Continue the unfinished review and submit the result through the review tools.',
          });
      }
      const done = {
        ...run,
        ...changes,
        checkpoint: partial ? JSON.stringify(cp) : null,
        inputTokens: run.inputTokens,
        outputTokens: run.outputTokens,
      };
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
