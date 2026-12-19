import { tool } from 'ai';
import { z } from 'zod';

import { wrapUntrusted } from '../agent/model-input.util.js';
import { createMrReadTools } from '../agent/tools/mr-read.tool.js';
import { createLanguageModel } from '../ai/ai-provider.service.js';
import { renderPrompt } from '../prompts/prompt.service.js';
import type { AskJob } from './job.type.js';
import {
  describeError,
  type JobDeps,
  loadJobContext,
  startJobRun,
} from './job-run.util.js';

const MAX_ASK_STEPS = 15;

/**
 * Answers an `/ai-review ask …` comment in the same thread.
 */
export const runAskJob = async (deps: JobDeps, job: AskJob) => {
  const { dataSource, logger } = deps;
  const context =
    deps.context ??
    (await loadJobContext(dataSource, job.projectId, job.mrIid));
  const aiProvider = context?.project.aiProvider;
  if (!context || !aiProvider) return;
  const { config, scm, mrRef, mr } = context;

  const {
    deliver,
    agent: execute,
    isStopped,
    recordSteps,
    finish,
  } = await startJobRun(dataSource, context, job, {
    jobType: 'ask',
  });
  try {
    const [changes, commits, system] = await Promise.all([
      scm.listChanges(mrRef),
      scm.listCommits(mrRef),
      renderPrompt({ ...context, dataSource, kind: 'ask' }),
    ]);
    const result: { answer: string | null } = { answer: null };
    const run = await execute(
      {
        model: createLanguageModel(aiProvider),
        system: system.prompt,
        prompt: `Answer this question about merge request !${job.mrIid}:\n\n${wrapUntrusted('question', job.question)}`,
        tools: {
          ...createMrReadTools({
            ...context,
            snapshot: { diffRefs: mr.diffRefs, changes },
            commits,
            changedSinceLastReview: null,
          }),
          answer: tool({
            description: 'Posts your answer. Call it once.',
            inputSchema: z.object({
              text: z.string().trim().min(1).max(8_000),
            }),
            execute: async ({ text }) => {
              result.answer = text;
              return { done: true };
            },
          }),
        },
        budget: {
          maxSteps: Math.min(config.maxSteps, MAX_ASK_STEPS),
          maxTotalTokens: config.maxTotalTokens,
          timeoutMs: config.timeoutMinutes * 60_000,
        },
        stopTools: ['answer'],
        onStep: recordSteps,
      },
      { result },
    );

    if (result.answer && !config.dryRun) {
      const answer = result.answer;
      await deliver('answer', async () => {
        if (job.discussionId) {
          await scm.replyToDiscussion(mrRef, job.discussionId, answer);
        } else {
          await scm.createNote(mrRef, answer);
        }
      });
    }
    await finish({
      status: 'completed',
      summary: result.answer?.slice(0, 500) ?? 'The model did not answer.',
      inputTokens: run.usage.inputTokens,
      outputTokens: run.usage.outputTokens,
    });
  } catch (error) {
    if (isStopped()) return;
    logger.error({ error, mrIid: job.mrIid }, 'question failed');
    await finish({ status: 'failed', error: describeError(error) });
  }
};
