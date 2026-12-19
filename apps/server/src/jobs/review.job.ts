import type { MemoryContent } from '@mergewise/shared';
import type { DataSource } from 'typeorm';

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
import type { ReviewJob } from './job.type.js';
import {
  describeError,
  type JobDeps,
  loadJobContext,
  PartialReviewError,
  startJobRun,
} from './job-run.util.js';

const STOP_TOOLS = ['finish_review'];

const followUpPrompt = (
  mrIid: number,
  sinceSha: string,
  changedSince: string[],
  openThreads: Discussion[],
) => {
  const threads = openThreads.map((thread) => ({
    discussionId: thread.id,
    anchor: thread.anchor,
    comment: wrapUntrusted('your earlier comment', thread.notes[0].body),
  }));
  return [
    `Review merge request !${mrIid}. This is a follow-up: you already reviewed it at ${sinceSha.slice(0, 8)}.`,
    `Only comment on changes in these files since then: ${changedSince.join(', ') || '(none)'}.`,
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
  const previous = await dataSource.getRepository(Review).findOne({
    where: {
      projectId: project.id,
      mrIid: job.mrIid,
      jobType: 'review',
      status: 'completed',
    },
    order: { createdAt: 'DESC' },
  });
  if (previous?.headSha === headSha && !job.runId && !job.isForced) return;

  const sinceSha = job.runId
    ? (
        await dataSource
          .getRepository(Review)
          .findOneByOrFail({ id: job.runId })
      ).sinceSha
    : job.mode === 'incremental' && previous
      ? previous.headSha
      : null;
  const {
    run: review,
    deliver,
    agent: execute,
    isStopped,
    recordSteps,
    finish,
  } = await startJobRun(dataSource, context, job, {
    jobType: 'review',
    mode: sinceSha ? 'incremental' : 'full',
    sinceSha,
  });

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
    const [changes, commits, changedSince, system, known, discussions] =
      await Promise.all([
        scm.listChanges(mrRef),
        scm.listCommits(mrRef),
        sinceSha ? scm.compareFiles(mrRef.projectId, sinceSha, headSha) : null,
        renderPrompt({ dataSource, scm, project, mr, kind: 'review' }),
        loadKnownFingerprints(dataSource, project.id, job.mrIid),
        sinceSha && botUsername ? scm.listDiscussions(mrRef) : [],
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
    const coverage = createReviewCoverage(snapshot, savedCoverage);
    const report: ReviewReport = { findings: [], summary: null };
    const openThreads =
      changedSince && botUsername
        ? openBotThreads(discussions, botUsername).filter(
            (thread) =>
              thread.anchor && changedSince.includes(thread.anchor.path),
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
    await execute(
      {
        model: createLanguageModel(project.aiProvider),
        system: fragments
          ? `${system.prompt}\n\n## From plugins\n\n${fragments}${memorySystem}`
          : system.prompt + memorySystem,
        prompt:
          sinceSha && changedSince
            ? followUpPrompt(job.mrIid, sinceSha, changedSince, openThreads)
            : `Review merge request !${job.mrIid}.`,
        tools: {
          ...createMrReadTools({
            visible: coverage.visible,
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
        prepareReviewStep: (messages, instructions) => {
          const outstanding = savedCoverage?.uncheckedFiles;
          if (outstanding) {
            const done = new Set(
              savedCoverage.groups.flatMap((group) => group.files),
            );
            const remaining = outstanding.filter((path) => !done.has(path));
            instructions += remaining.length
              ? '\n\nResume the partial review. Inspect these outstanding changes without repeating recorded findings.\n' +
                wrapUntrusted('unchecked files', JSON.stringify(remaining))
              : '\n\nAll groups have been reviewed. Submit any remaining verified findings and finish the review.';
          }
          return coverage.prepare(messages, instructions);
        },
      },
      { report, fixed, proposals },
    ).catch((error) => {
      if (!(error instanceof PartialReviewError)) throw error;
      reason = error.message;
    });
    if (memoryFailures.length)
      throw new Error(
        'Project memory could not be read; the run was stopped.',
        { cause: memoryFailures[0] },
      );
    const progress = review.progress?.coverage;
    const completed = new Set(progress?.groups.flatMap((group) => group.files));
    const unchecked = changes
      .filter(
        (change) =>
          (!changedSince ||
            changedSince.includes(change.newPath) ||
            changedSince.includes(change.oldPath)) &&
          !completed.has(change.newPath),
      )
      .map((change) => change.newPath);
    if (progress) progress.uncheckedFiles = unchecked;
    if (unchecked.length) reason ??= 'Some changed files remain unchecked.';
    if (!report.summary?.trim())
      reason ??= 'The reviewer did not submit a final summary.';
    const partial = reason !== null;
    review.summary = partial
      ? unchecked.length
        ? `Partial review. ${unchecked.length} ${unchecked.length === 1 ? 'file remains' : 'files remain'} unchecked.`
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
