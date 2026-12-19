import type { MemoryContent } from '@mergewise/shared';

import {
  diffContext,
  numberLines,
  wrapUntrusted,
} from '../agent/model-input.util.js';
import {
  createMemoryTools,
  MEMORY_GUIDANCE,
} from '../agent/tools/memory.tool.js';
import { createMrReadTools } from '../agent/tools/mr-read.tool.js';
import {
  createConcludeThreadTool,
  type ThreadConclusion,
} from '../agent/tools/thread.tool.js';
import { createLanguageModel } from '../ai/ai-provider.service.js';
import {
  ReviewComment,
  type ThreadOutcome,
} from '../db/entities/review-comment.entity.js';
import { persistMemoryProposals } from '../memory/index.js';
import { createLoadSkillTool } from '../plugins/skill.service.js';
import { renderPrompt } from '../prompts/prompt.service.js';
import type { Discussion, FileChange, ScmProvider } from '../scm/index.js';
import { linkBotThreads } from '../threads/thread.service.js';
import { isExplicitDismissal } from '../threads/thread.util.js';
import type { ThreadReplyJob } from './job.type.js';
import {
  describeError,
  type JobContext,
  type JobDeps,
  loadJobContext,
  startJobRun,
} from './job-run.util.js';

const MAX_THREAD_STEPS = 15;
const CODE_RADIUS = 15;

const OUTCOMES: Record<ThreadConclusion['outcome'], ThreadOutcome | null> = {
  reply: null,
  accept_and_resolve: 'accepted',
  fixed_and_resolve: 'fixed',
  hold: 'held',
};

/**
 * The MR diff around the comment's line, plus the file around it at the current head when it can
 * be read, so the model can check the reply against the code.
 */
const codeAroundAnchor = async (
  scm: ScmProvider,
  context: JobContext,
  discussion: Discussion,
  changes: FileChange[],
) => {
  const anchor = discussion.anchor;
  if (!anchor) return null;
  const change = changes.find(
    (c) => c.newPath === anchor.path || c.oldPath === anchor.path,
  );
  const diff = change && diffContext(change.diff, anchor, 6);
  const parts = [
    diff
      ? wrapUntrusted(`diff of ${anchor.path} around the comment`, diff)
      : '',
  ];
  if (anchor.line) {
    const text = await scm.getFile(
      context.mrRef.projectId,
      anchor.path,
      context.mr.diffRefs.headSha,
    );
    if (text !== null) {
      const start = Math.max(1, anchor.line - CODE_RADIUS);
      const end = anchor.line + CODE_RADIUS;
      parts.push(
        wrapUntrusted(
          `${anchor.path} lines ${start}-${end} at the current head`,
          numberLines(text, start, end),
        ),
      );
    }
  }
  return parts.filter(Boolean).join('\n\n') || null;
};

const threadPrompt = (
  discussion: Discussion,
  tag: string | null,
  code: string | null,
) =>
  [
    `Your comment${tag ? ` (tag: ${tag})` : ''}${discussion.anchor ? ` on ${discussion.anchor.path}:${discussion.anchor.line ?? discussion.anchor.oldLine}` : ''} got a reply. The thread so far, oldest first:`,
    ...discussion.notes
      .filter((note) => !note.isSystem)
      .map((note) =>
        wrapUntrusted(`comment by @${note.authorUsername}`, note.body),
      ),
    code ? `The code there now:\n${code}` : '',
    'Decide with conclude_thread.',
  ]
    .filter(Boolean)
    .join('\n\n');

/**
 * Handles a reply in a bot-started thread: plain dismissals resolve it right away, past the reply
 * limit the thread is flagged for a person, and otherwise the agent replies, accepts, confirms a
 * fix or holds. Only the bot's own threads are ever resolved.
 */
export const runThreadReplyJob = async (deps: JobDeps, job: ThreadReplyJob) => {
  const { dataSource, logger } = deps;
  const context =
    deps.context ??
    (await loadJobContext(dataSource, job.projectId, job.mrIid));
  const botUsername = context?.project.scmConnection.botUsername;
  if (!context || !botUsername) return;
  const { project, config, scm, mrRef } = context;

  const discussions = await scm.listDiscussions(mrRef);
  const discussion = discussions.find((d) => d.id === job.discussionId);
  if (!discussion || discussion.isResolved) return;
  const linked = await linkBotThreads(
    dataSource,
    { projectId: project.id, mrIid: job.mrIid, botUsername },
    [discussion],
  );
  const comment = linked.get(discussion.id);
  const lastNote = discussion.notes.filter((n) => !n.isSystem).at(-1);
  if (!comment || !lastNote || lastNote.authorUsername === botUsername) return;

  if (job.runId && lastNote.id !== job.noteId) return;
  const comments = dataSource.getRepository(ReviewComment);
  if (isExplicitDismissal(lastNote.body, config.dismissKeywords)) {
    if (!config.dryRun) {
      await scm.setDiscussionResolved(mrRef, discussion.id, true);
    }
    await comments.save({ ...comment, threadOutcome: 'dismissed' });
    return;
  }
  if (comment.botReplyCount >= config.maxBotReplies) {
    await comments.save({ ...comment, needsHuman: true });
    return;
  }
  if (!project.aiProvider) return;

  const {
    run,
    deliver,
    agent: execute,
    isStopped,
    recordSteps,
    finish,
  } = await startJobRun(dataSource, context, job, {
    jobType: 'threadReply',
  });
  try {
    const [changes, commits, system] = await Promise.all([
      scm.listChanges(mrRef),
      scm.listCommits(mrRef),
      renderPrompt({ ...context, dataSource, kind: 'thread-reply' }),
    ]);
    const code = await codeAroundAnchor(scm, context, discussion, changes);
    const result: { conclusion: ThreadConclusion | null } = {
      conclusion: null,
    };
    const proposals: MemoryContent[] = [];
    const memoryFailures: unknown[] = [];
    const agent = await execute(
      {
        model: createLanguageModel(project.aiProvider),
        system:
          system.prompt +
          (config.memoryEnabled
            ? `\n\n${MEMORY_GUIDANCE}${config.semanticEnabled && config.indexCode ? ' Use search_project_knowledge to locate related implementations and check their context before drawing conclusions.' : ''}`
            : ''),
        prompt: threadPrompt(discussion, comment.tag, code),
        tools: {
          ...createMrReadTools({
            ...context,
            snapshot: { diffRefs: context.mr.diffRefs, changes },
            commits,
            changedSinceLastReview: null,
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
          ...createConcludeThreadTool(result),
        },
        budget: {
          maxSteps: Math.min(config.maxSteps, MAX_THREAD_STEPS),
          maxTotalTokens: config.maxTotalTokens,
          timeoutMs: config.timeoutMinutes * 60_000,
        },
        stopTools: ['conclude_thread'],
        onStep: recordSteps,
      },
      { result, proposals },
    );

    if (memoryFailures.length)
      throw new Error(
        'Project memory could not be read; the run was stopped.',
        { cause: memoryFailures[0] },
      );
    const { conclusion } = result;
    if (conclusion && !config.dryRun) {
      await deliver('thread', async () => {
        await scm.replyToDiscussion(mrRef, discussion.id, conclusion.message);
        if (conclusion.outcome.endsWith('_resolve')) {
          await scm.setDiscussionResolved(mrRef, discussion.id, true);
        }
        await comments.save({
          ...comment,
          botReplyCount: comment.botReplyCount + 1,
          threadOutcome: OUTCOMES[conclusion.outcome] ?? comment.threadOutcome,
        });
      });
    }
    await finish(
      {
        status: 'completed',
        summary: conclusion
          ? `${conclusion.outcome}: ${conclusion.message}`.slice(0, 500)
          : 'The model did not conclude the thread.',
        inputTokens: agent.usage.inputTokens,
        outputTokens: agent.usage.outputTokens,
      },
      async (manager) => {
        if (conclusion)
          await persistMemoryProposals({
            dataSource,
            manager,
            projectId: project.id,
            source: {
              reviewId: run.id,
              mrIid: job.mrIid,
              mrWebUrl: context.mr.webUrl,
              headSha: context.mr.diffRefs.headSha,
              discussionId: discussion.id,
            },
            proposals,
            isDryRun: config.dryRun,
          });
      },
    );
  } catch (error) {
    if (isStopped()) return;
    logger.error({ error, discussionId: discussion.id }, 'thread reply failed');
    await finish({ status: 'failed', error: describeError(error) });
  }
};
