import type { PromptKind } from '@mergewise/shared';

import {
  type AutofillResult,
  createAutofillTools,
} from '../agent/tools/autofill.tool.js';
import { createMrReadTools } from '../agent/tools/mr-read.tool.js';
import { createLanguageModel } from '../ai/ai-provider.service.js';
import {
  fillDescription,
  fillTitle,
  refreshDescription,
} from '../autofill/autofill.util.js';
import { renderPrompt } from '../prompts/prompt.service.js';
import { enqueueJobs } from '../queue/boss.js';
import type { MrAutofillJob } from './job.type.js';
import {
  describeError,
  type JobDeps,
  loadJobContext,
  startJobRun,
} from './job-run.util.js';

const MAX_AUTOFILL_STEPS = 12;

const FIELDS = {
  title: { kind: 'mr-title', stopTool: 'set_mr_title' },
  description: { kind: 'mr-description', stopTool: 'set_mr_description' },
} as const satisfies Record<string, { kind: PromptKind; stopTool: string }>;

/**
 * Writes the MR title and/or description. Markers are replaced in place and the author's other
 * text stays; a `Draft:` prefix stays; a generated block someone edited is never overwritten.
 * Then enqueues the review the webhook asked for, so it sees the new text.
 */
export const runMrAutofillJob = async (deps: JobDeps, job: MrAutofillJob) => {
  const { dataSource, queue, logger } = deps;
  const context =
    deps.context ??
    (await loadJobContext(dataSource, job.projectId, job.mrIid));
  if (!context) return;
  const { project, config, scm, mrRef, mr } = context;
  const enqueueReview = () =>
    job.thenReview
      ? enqueueJobs(queue, [
          {
            name: 'review',
            data: {
              projectId: project.id,
              mrIid: job.mrIid,
              mode: job.thenReview,
            },
          },
        ])
      : Promise.resolve();

  const fields = job.fields.filter(
    (field) =>
      job.preview || field !== 'title' || mr.title.includes(config.titleMarker),
  );
  if (fields.length === 0 || !project.aiProvider) {
    await enqueueReview();
    return;
  }

  const {
    deliver,
    agent: execute,
    isStopped,
    recordSteps,
    finish,
  } = await startJobRun(dataSource, context, job, {
    jobType: 'mrAutofill',
  });
  const usage = { inputTokens: 0, outputTokens: 0 };
  const result: AutofillResult = { title: null, description: null };
  try {
    const [changes, commits] = await Promise.all([
      scm.listChanges(mrRef),
      scm.listCommits(mrRef),
    ]);
    const readTools = createMrReadTools({
      ...context,
      snapshot: { diffRefs: mr.diffRefs, changes },
      commits,
      changedSinceLastReview: null,
    });
    const autofillTools = createAutofillTools(result);
    for (const field of fields) {
      const { kind, stopTool } = FIELDS[field];
      const system = await renderPrompt({ ...context, dataSource, kind });
      const run = await execute(
        {
          model: createLanguageModel(project.aiProvider),
          system: system.prompt,
          prompt: `Write the ${field} of merge request !${job.mrIid}.`,
          tools: { ...readTools, [stopTool]: autofillTools[stopTool] },
          budget: {
            maxSteps: Math.min(config.maxSteps, MAX_AUTOFILL_STEPS),
            maxTotalTokens: config.maxTotalTokens,
            timeoutMs: config.timeoutMinutes * 60_000,
          },
          stopTools: [stopTool],
          requireStopTool: true,
          onStep: recordSteps,
        },
        { result },
        field,
        field === fields.at(-1),
      );
      usage.inputTokens += run.usage.inputTokens;
      usage.outputTokens += run.usage.outputTokens;
      if (!result[field]) {
        throw new Error(
          `No ${field} generated: the model did not submit it within the step budget.`,
        );
      }
    }

    const update: { title?: string; description?: string } = {};
    let isEditedByHand = false;
    if (result.title) {
      update.title = fillTitle(mr.title, config.titleMarker, result.title);
    }
    if (result.description) {
      const headSha = mr.diffRefs.headSha;
      if (mr.description.includes(config.descriptionMarker)) {
        update.description = fillDescription(
          mr.description,
          config.descriptionMarker,
          result.description,
          headSha,
        );
      } else {
        const refreshed = refreshDescription(
          mr.description,
          result.description,
          headSha,
        );
        if ('description' in refreshed)
          update.description = refreshed.description;
        else isEditedByHand = true;
      }
    }

    if (job.preview) {
      const field = fields[0];
      if (field === 'title' && !mr.title.includes(config.titleMarker))
        update.title = fillTitle(
          (mr.isDraft ? 'Draft: ' : '') + config.titleMarker,
          config.titleMarker,
          result.title!,
        );
      const value = update[field];
      if (!value)
        throw new Error(
          'The generated block was edited by hand. Add the description marker to regenerate.',
        );
      await finish({
        status: 'completed',
        summary: 'Preview ready',
        preview: { field, original: mr[field], value },
      });
      return;
    }
    if (!config.dryRun) {
      if (Object.keys(update).length > 0) {
        await deliver('update', () => scm.updateMergeRequest(mrRef, update));
      }
      if (isEditedByHand) {
        await deliver('note', () =>
          scm.createNote(
            mrRef,
            `the generated part of the description was edited by hand, so I left it. put ${config.descriptionMarker} where you want a new one.`,
          ),
        );
      }
    }
    await finish({
      status: 'completed',
      summary:
        [
          update.title && `title: ${update.title}`,
          update.description && 'description updated',
          isEditedByHand && 'description edited by hand, left alone',
        ]
          .filter(Boolean)
          .join('; ') || 'Nothing generated.',
      ...usage,
    });
  } catch (error) {
    if (isStopped()) return;
    logger.error({ error, mrIid: job.mrIid }, 'autofill failed');
    await finish({ status: 'failed', error: describeError(error), ...usage });
  }
  await enqueueReview();
};
