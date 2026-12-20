import type { MemoryContent } from '@mergewise/shared';
import { type DataSource, In } from 'typeorm';

import { selectFindingsToPost } from '../agent/guardrail.util.js';
import { wrapUntrusted } from '../agent/model-input.util.js';
import {
  createMemoryTools,
  MEMORY_GUIDANCE,
} from '../agent/tools/memory.tool.js';
import { createMrReadTools } from '../agent/tools/mr-read.tool.js';
import { createReviewCoverage } from '../agent/tools/review-coverage.tool.js';
import {
  createReviewReportTools,
  type ReviewReport,
} from '../agent/tools/review-report.tool.js';
import {
  createResolveFixedThreadTool,
  type FixedThread,
} from '../agent/tools/thread.tool.js';
import { createLanguageModel } from '../ai/ai-provider.service.js';
import { Finding } from '../db/entities/finding.entity.js';
import { Review } from '../db/entities/review.entity.js';
import { ReviewComment } from '../db/entities/review-comment.entity.js';
import { persistMemoryProposals } from '../memory/index.js';
import { activeCodePlugins } from '../plugins/plugin-registry.service.js';
import { createLoadSkillTool } from '../plugins/skill.service.js';
import { renderPrompt } from '../prompts/prompt.service.js';
import { enqueueJobs } from '../queue/boss.js';
import {
  postFindings,
  upsertSummaryNote,
} from '../reviews/delivery.service.js';
import type { Discussion } from '../scm/index.js';
import { linkBotThreads } from '../threads/thread.service.js';
import { openBotThreads } from '../threads/thread.util.js';
import { runHybridReview } from './hybrid-review.service.js';
import type { ReviewJob } from './job.type.js';
import {
  describeError,
  type JobDeps,
  loadJobContext,
  PartialReviewError,
  startJobRun,
} from './job-run.util.js';
import { carriedReviewGroups } from './review-continuation.util.js';
import { planReview } from './review-plan.util.js';

const STOP_TOOLS = ['finish_review'];

const reviewPrompt = (
  mrIid: number,
  sinceSha: string | null,
  scopePaths: ReadonlySet<string>,
  openThreads: Discussion[],
  pending: Pick<Finding, 'anchor' | 'text' | 'tag'>[],
) => {
  const threads = openThreads.map((thread) => ({
    discussionId: thread.id,
    anchor: thread.anchor,
    comment: wrapUntrusted('your earlier comment', thread.notes[0].body),
  }));
  return [
    `Review merge request !${mrIid}.`,
    sinceSha
      ? `Continue from ${sinceSha.slice(0, 8)}. Review outstanding files, changes and affected groups in this scope only.\n` +
        wrapUntrusted('review scope', JSON.stringify([...scopePaths]))
      : '',
    pending.length
      ? 'Recheck these pending findings against the current revision. Report only confirmed issues with fresh anchors. Avoid repeating existing comments.\n' +
        wrapUntrusted('pending findings', JSON.stringify(pending))
      : '',
    threads.length
      ? `These threads you started are still open, on files that changed. For each one the new code fixes, call resolve_fixed_thread. Leave the others alone.\n${JSON.stringify(threads, null, 2)}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');
};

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
 * move, stores the findings and delivers them according to the project's mode. Incremental
 * reviews also resolve the bot's threads that new commits fixed. Never throws for expected
 * failures; they end up on the `Review` row.
 */
export const runReviewJob = async (deps: JobDeps, job: ReviewJob) => {
  const { dataSource, queue, logger } = deps;
  const context =
    deps.context ??
    (await loadJobContext(dataSource, job.projectId, job.mrIid));
  if (!context) return;
  const { project, config, scm, mrRef, mr } = context;
  const isSkipped =
    !job.runId &&
    !job.isForced &&
    (mr.isDraft || mr.labels.includes(config.skipLabel));
  if (isSkipped) return;

  const headSha = mr.diffRefs.headSha;
  const previous = job.runId
    ? null
    : await dataSource.getRepository(Review).findOne({
        where: {
          projectId: project.id,
          mrIid: job.mrIid,
          jobType: 'review',
          status: In(['completed', 'partial']),
        },
        select: { id: true, headSha: true, progress: true, isDryRun: true },
        order: { createdAt: 'DESC' },
      });
  if (
    previous?.headSha === headSha &&
    !job.isForced &&
    (!previous.progress?.coverage ||
      previous.progress.coverage.baseSha === mr.diffRefs.baseSha)
  )
    return;

  const baseline = previous?.progress?.coverage;
  const sinceSha =
    !job.isForced &&
    job.mode === 'incremental' &&
    previous &&
    baseline &&
    baseline.headSha === previous.headSha &&
    baseline.baseSha === mr.diffRefs.baseSha &&
    previous.isDryRun === config.dryRun
      ? previous.headSha
      : null;
  const runner = await startJobRun(dataSource, context, job, {
    jobType: 'review',
    mode: sinceSha ? 'incremental' : 'full',
    sinceSha,
  });

  const {
    run: review,
    deliver,
    agent: execute,
    isStopped,
    recordSteps,
    finish,
  } = runner;
  if (!project.aiProvider) {
    await finish({
      status: 'failed',
      error: 'The project has no AI provider.',
    });
    return;
  }

  try {
    const savedCoverage = review.progress?.coverage;
    if (
      review.headSha !== headSha ||
      (savedCoverage &&
        (savedCoverage.headSha !== headSha ||
          savedCoverage.baseSha !== mr.diffRefs.baseSha))
    ) {
      await finish({
        status: 'superseded',
        error: 'The review revision changed. Start a fresh review.',
      });
      return;
    }
    const botUsername = project.scmConnection.botUsername;
    const [changes, commits, comparison, system, known, earlier] =
      await Promise.all([
        scm.listChanges(mrRef),
        scm.listCommits(mrRef),
        sinceSha
          ? scm
              .compareFiles(mrRef.projectId, sinceSha, headSha)
              .catch(() => null)
          : null,
        renderPrompt({ dataSource, scm, project, mr, kind: 'review' }),
        loadKnownFingerprints(dataSource, project.id, job.mrIid),
        sinceSha && previous
          ? dataSource.getRepository(Finding).find({
              where: { reviewId: previous.id, state: 'pending' },
              select: { anchor: true, text: true, tag: true },
            })
          : [],
      ]);
    const plugins = await activeCodePlugins(
      dataSource,
      { projectId: project.id, projectPath: project.pathWithNamespace, mr },
      logger,
    );
    const skipReason = await plugins?.beforeReview();
    if (skipReason) {
      await finish({ status: 'skipped', error: `Skipped by ${skipReason}` });
      return;
    }
    const fragments = (await plugins?.promptFragments()) ?? '';
    const snapshot = { diffRefs: mr.diffRefs, changes };
    const report: ReviewReport = { findings: [], summary: null };
    let carried = savedCoverage?.carriedGroups;
    if (baseline && comparison?.length) {
      const paths = earlier.flatMap((f) => (f.anchor ? [f.anchor.path] : []));
      carried =
        paths.length === earlier.length
          ? carriedReviewGroups(snapshot, baseline, [...comparison, ...paths])
          : [];
    }
    if (review.sinceSha && !carried) {
      review.sinceSha = null;
      review.mode = 'full';
      await dataSource
        .getRepository(Review)
        .update(review.id, { mode: 'full', sinceSha: null });
    }
    const coverage = createReviewCoverage(
      snapshot,
      report,
      carried ?? [],
      savedCoverage,
    );
    const reviewScope = review.sinceSha ? coverage.scope : undefined;

    const openThreads =
      reviewScope && botUsername
        ? openBotThreads(await scm.listDiscussions(mrRef), botUsername).filter(
            (thread) => thread.anchor && coverage.scope.has(thread.anchor.path),
          )
        : [];
    const fixed: FixedThread[] = [];

    const proposals: MemoryContent[] = [];
    const memoryFailures: unknown[] = [];
    const memorySystem = config.memoryEnabled
      ? `\n\n${MEMORY_GUIDANCE}${config.semanticEnabled && config.indexCode ? ' Use search_project_knowledge to locate related implementations and check their context before drawing conclusions.' : ''}`
      : '';
    const findingRepo = dataSource.getRepository(Finding);
    const saved = await findingRepo.find({
      where: { reviewId: review.id },
      order: { createdAt: 'ASC' },
    });
    const recorded = new Set(saved.map((f) => f.fingerprint));
    let reason: string | null = null;
    const extensions =
      (fragments ? '\n\n## From plugins\n\n' + fragments : '') + memorySystem;
    const options: Parameters<typeof execute>[0] = {
      model: createLanguageModel(project.aiProvider),
      system: system.prompt + extensions,
      prompt: reviewPrompt(
        job.mrIid,
        review.sinceSha,
        coverage.scope,
        openThreads,
        earlier,
      ),
      tools: {
        ...createMrReadTools({
          visible: coverage.visible,
          scm,
          mrRef,
          mr,
          snapshot,
          commits,
          changedSinceLastReview: comparison,
          reviewScope,
        }),
        ...createReviewReportTools({
          snapshot,
          knownFingerprints: known,
          scope: reviewScope,
          report,
        }),
        ...createLoadSkillTool(system.skills),
        ...(config.memoryEnabled
          ? createMemoryTools({
              ...(config.semanticEnabled && config.indexCode
                ? {
                    headSha: context.mr.diffRefs.headSha,
                    readHead: (path: string) =>
                      scm.getFile(
                        project.externalId,
                        path,
                        context.mr.diffRefs.headSha,
                      ),
                  }
                : {}),
              dataSource,
              projectId: project.id,
              proposals,
              onFailure: (error) => memoryFailures.push(error),
            })
          : {}),
        ...(await plugins?.tools()),
        complete_review_task: coverage.complete,
        get_review_progress: coverage.progress,
        ...(openThreads.length > 0 &&
          createResolveFixedThreadTool({
            openThreadIds: new Set(openThreads.map((thread) => thread.id)),
            fixed,
          })),
      },
      budget: {
        maxSteps: config.maxSteps,
        reviewCompactAtTokens: config.reviewCompactAtTokens,
        maxTotalTokens: config.maxTotalTokens,
        timeoutMs: config.timeoutMinutes * 60_000,
      },
      stopTools: STOP_TOOLS,
      onStep: recordSteps,
      recordCoverage: coverage.record,
      saveFindings: async (manager) => {
        const fresh = report.findings.filter(
          (f) => !recorded.has(f.fingerprint),
        );
        if (!fresh.length) return;
        const rows = await manager.save(
          Finding,
          fresh.map((f) =>
            findingRepo.create({
              ...f,
              reviewId: review.id,
              state: 'pending',
            }),
          ),
        );
        for (const row of rows) recorded.add(row.fingerprint);
        saved.push(...rows);
      },
      prepareReviewStep: coverage.prepare,
    };
    const state = { report, fixed, proposals, notes: coverage.notes };
    const planningStart = Date.now();
    const batches = planReview(changes, coverage.scope);
    const hybrid = batches.length > 0 && runner.checkpoint.phase !== 'main';
    if (hybrid) {
      review.progress ??= {
        steps: 0,
        elapsed: 0,
        maxSteps: config.maxSteps,
        maxTotalTokens: config.maxTotalTokens,
        timeoutMinutes: config.timeoutMinutes,
      };
      review.progress.elapsed += Date.now() - planningStart;
    }
    await (
      hybrid
        ? runHybridReview(
            runner,
            options,
            state,
            coverage,
            batches,
            (phase) => system.reviewPhase(phase) + extensions,
          )
        : execute(options, state)
    ).catch((error) => {
      if (!(error instanceof PartialReviewError)) throw error;
      reason = error.message;
    });
    if (memoryFailures.length)
      throw new Error(
        'Project memory could not be read; the run was stopped.',
        { cause: memoryFailures[0] },
      );
    const unchecked = review.progress?.coverage?.uncheckedFiles ?? [];
    if (unchecked.length) reason ??= 'Some changed files remain unchecked.';
    if (!report.summary?.trim())
      reason ??= 'The reviewer did not submit a final summary.';
    const partial = reason !== null;
    review.summary = partial
      ? unchecked.length
        ? `Partial review. ${unchecked.length} ${unchecked.length === 1 ? 'file remains' : 'files remain'} unchecked.`
        : review.progress?.coverage?.crossGroupPending
          ? 'Partial review. Cross-group verification is incomplete.'
          : 'Partial review. All file groups were checked, but final reporting is incomplete.'
      : report.summary;
    if (partial) report.summary = null;

    const current = await scm.getMergeRequest(mrRef);
    if (current.state !== 'opened') {
      await finish({ status: 'superseded', error: 'MR closed' });
      return;
    }
    if (
      current.diffRefs.headSha !== headSha ||
      current.diffRefs.baseSha !== mr.diffRefs.baseSha
    ) {
      await finish({
        status: 'superseded',
        error: `The MR revision changed during the review. Current head: ${current.diffRefs.headSha.slice(0, 8)}.`,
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

    const alreadyPosted = job.runId
      ? await loadKnownFingerprints(dataSource, project.id, job.mrIid)
      : new Set<string>();
    const pending = saved.filter((f) => f.state === 'pending');
    const slots = Math.max(
      0,
      config.maxComments - saved.filter((f) => f.state === 'posted').length,
    );
    const { drop } = selectFindingsToPost(
      pending.filter((f) => !alreadyPosted.has(f.fingerprint)),
      slots,
    );
    for (const finding of pending) {
      if (alreadyPosted.has(finding.fingerprint)) {
        finding.state = 'dropped';
        finding.dropReason = 'Already posted or dismissed';
      } else if (drop.includes(finding)) {
        finding.state = 'dropped';
        finding.dropReason = `Over the limit of ${config.maxComments} comments`;
      }
    }
    await findingRepo.save(pending.filter((f) => f.state === 'dropped'));
    const toPost = saved.filter((f) => f.state === 'pending');

    if (!config.dryRun && !review.isDryRun) {
      if (!partial && fixed.length > 0 && botUsername) {
        const linked = await linkBotThreads(
          dataSource,
          { projectId: project.id, mrIid: job.mrIid, botUsername },
          openThreads,
        );
        for (const { discussionId } of fixed) {
          if (!openThreads.some((thread) => thread.id === discussionId))
            continue;
          await deliver('reply:' + discussionId, () =>
            scm.replyToDiscussion(
              mrRef,
              discussionId,
              `fixed in ${headSha.slice(0, 8)}.`,
            ),
          );
          await deliver('resolve:' + discussionId, () =>
            scm.setDiscussionResolved(mrRef, discussionId, true),
          );
          const comment = linked.get(discussionId);
          if (comment) {
            await dataSource
              .getRepository(ReviewComment)
              .save({ ...comment, threadOutcome: 'fixed' });
          }
        }
      }
      if (project.deliveryMode !== 'approval') {
        const delivery = { dataSource, scm, mrRef, snapshot, review };
        for (const finding of toPost)
          await deliver('finding:' + finding.id, () =>
            postFindings(
              delivery,
              [finding],
              project.deliveryMode === 'draft' ? 'draft' : 'publish',
            ),
          );
        if (project.deliveryMode === 'publish') {
          await deliver(
            partial ? 'partial-summary:' + review.progress?.steps : 'summary',
            () =>
              upsertSummaryNote(
                delivery,
                saved.filter((f) => f.state === 'posted'),
                partial,
              ),
          );
        }
      }
    }
    const status = partial ? 'partial' : 'completed';
    await finish({ status, error: reason }, async (manager) => {
      if (partial) return;
      await persistMemoryProposals({
        dataSource,
        manager,
        projectId: project.id,
        source: {
          reviewId: review.id,
          mrIid: mr.iid,
          mrWebUrl: mr.webUrl,
          headSha,
        },
        proposals,
        isDryRun: config.dryRun,
      });
    });
    await plugins?.afterReview({
      status,
      summary: review.summary,
      findings: saved.map((finding) => ({
        tag: finding.tag,
        text: finding.text,
        path: finding.anchor?.path,
        line: finding.anchor?.line,
        oldLine: finding.anchor?.oldLine,
        state: finding.state,
      })),
    });
  } catch (error) {
    if (isStopped()) return;
    logger.error({ error, reviewId: review.id }, 'review failed');
    await finish({ status: 'failed', error: describeError(error) });
  }
};

/**
 * Recover safe checkpoints and flag runs interrupted during an unconfirmed write.
 */
// ponytail: assumes one server process; with several, scope this to runs this node started.
export const failInterruptedReviews = async (dataSource: DataSource) => {
  await dataSource.query(
    "UPDATE reviews SET status='paused',error='Interrupted by restart' WHERE status IN ('running','pausing') AND checkpoint IS NOT NULL",
  );
  return;
  dataSource.getRepository(Review).update(
    { status: 'running' },
    {
      status: 'failed',
      error:
        'The server restarted without a safe checkpoint. Check GitLab for partial delivery before retrying.',
      finishedAt: new Date(),
    },
  );
};
