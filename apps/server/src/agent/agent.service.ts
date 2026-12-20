import {
  generateText,
  hasToolCall,
  type LanguageModel,
  type ToolSet,
  wrapLanguageModel,
} from 'ai';

import { compactReview } from './compact-review.util.js';

export type AgentBudget = {
  reviewCompactAtTokens?: number;
  maxSteps: number;
  maxTotalTokens: number;
  timeoutMs: number;
};

export type AgentStepRecord = {
  stepNumber: number;
  kind: 'tool' | 'text';
  toolName: string | null;
  input: unknown;
  output: unknown;
  isError: boolean;
};

export type Snapshot = {
  forceCompact?: boolean;
  contextFull?: boolean;
  compaction?: { before: number; after: number; summarized: boolean };
  messages: import('ai').ModelMessage[];
  system: string;
  done: boolean;
  text: string;
};
export type RunAgentOptions = {
  prepareReviewStep?: (
    messages: import('ai').ModelMessage[],
    system: string,
    recovering: boolean,
  ) =>
    | { system: string; activeTools?: string[]; toolChoice?: 'required' }
    | undefined;
  protectAllowance?: boolean;
  reportingOnly?: boolean;
  snapshot?: Snapshot;
  offset?: number;
  save?: (
    snap: Snapshot,
    usage: { inputTokens: number; outputTokens: number },
    steps: number,
    records: AgentStepRecord[],
  ) => Promise<void>;

  model: LanguageModel;
  system: string;
  prompt: string;
  tools: ToolSet;
  budget: AgentBudget;
  /** Tools that end the run once called. */
  stopTools: string[];
  /** Requires tool calls and reserves the final step for a stop tool. */
  requireStopTool?: boolean;
  /** Called after every model step with its tool calls and text, e.g. to store the trace. */
  onStep: (records: AgentStepRecord[]) => Promise<void>;
};

export class AgentBudgetError extends Error {}

const isErrorOutput = (output: unknown) =>
  typeof output === 'object' && output !== null && 'error' in output;

/**
 * Runs the tool loop until a stop tool is called, the model stops, or a budget runs out.
 * Tool input that fails validation is returned to the model as a tool error, so it can retry.
 * @throws {AgentBudgetError} When the token or time budget is exceeded.
 */
export const runAgent = async (options: RunAgentOptions) => {
  const { model, system, prompt, tools, budget, stopTools, onStep } = options;
  const history = options.snapshot?.messages ?? [
    { role: 'user' as const, content: prompt },
  ];
  let transcript = [...history];
  let recovering = !!options.snapshot;
  const prior = options.offset ?? 0;
  const started = Date.now();
  const controller = new AbortController();
  let saveError: unknown;
  const timer = setTimeout(
    () =>
      controller.abort(
        new AgentBudgetError(
          `Time budget of ${budget.timeoutMs / 60_000} min used up`,
        ),
      ),
    budget.timeoutMs,
  );
  const usage = { inputTokens: 0, outputTokens: 0 };
  let stepNumber = 0;

  try {
    const result = await generateText({
      model:
        options.protectAllowance &&
        typeof model !== 'string' &&
        model.specificationVersion === 'v4'
          ? wrapLanguageModel({
              model,
              middleware: {
                transformParams: async ({ params }) => {
                  const input = Math.ceil(
                    Buffer.byteLength(
                      JSON.stringify([params.prompt, params.tools]),
                    ) / 3,
                  );
                  const remaining =
                    budget.maxTotalTokens -
                    usage.inputTokens -
                    usage.outputTokens -
                    input;
                  if (remaining < 128)
                    throw new AgentBudgetError(
                      'Insufficient phase budget for the next request.',
                    );
                  return {
                    ...params,
                    maxOutputTokens: Math.min(
                      remaining,
                      params.maxOutputTokens ?? 4096,
                    ),
                  };
                },
              },
            })
          : model,
      system: options.snapshot?.system ?? system,
      messages: history,
      tools,
      toolChoice: options.requireStopTool ? 'required' : undefined,
      prepareStep: async ({ steps, messages }) => {
        const remaining =
          budget.maxTotalTokens - usage.inputTokens - usage.outputTokens;
        const lastInput = steps.at(-1)?.usage.inputTokens ?? 0;
        const needsReporting = () =>
          !!options.prepareReviewStep &&
          (stepNumber + 1 >= budget.maxSteps ||
            budget.maxTotalTokens - usage.inputTokens - usage.outputTokens <=
              Math.max(budget.maxTotalTokens * 0.1, lastInput * 2) ||
            Date.now() - started >= budget.timeoutMs * 0.9);
        const force = !!options.snapshot?.forceCompact && stepNumber === 0;
        const compacted =
          force || budget.reviewCompactAtTokens
            ? await compactReview({
                messages,
                hasCoverage: !!options.prepareReviewStep,
                threshold: budget.reviewCompactAtTokens || 32000,
                force,
                includeLatest: force && options.snapshot?.contextFull,
                previousInput: steps.at(-1)?.usage.inputTokens,
                model,
                signal: controller.signal,
                remainingTokens:
                  !needsReporting() && stepNumber + 1 < budget.maxSteps
                    ? remaining
                    : 0,
              })
            : undefined;
        if (compacted) {
          recovering = true;
          transcript = [...compacted.messages];
          if (compacted.usage) {
            stepNumber++;
            usage.inputTokens += compacted.usage.inputTokens ?? 0;
            usage.outputTokens += compacted.usage.outputTokens ?? 0;
          }
          await options.save?.(
            {
              compaction: compacted.stats,
              messages: transcript,
              system: options.snapshot?.system ?? system,
              done: false,
              text: '',
            },
            usage,
            stepNumber,
            [],
          );
          if (usage.inputTokens + usage.outputTokens >= budget.maxTotalTokens)
            throw new AgentBudgetError(
              'Token budget used up during compaction',
            );
        }
        const baseSystem = options.snapshot?.system ?? system;
        const prepared = options.prepareReviewStep?.(
          compacted?.messages ?? messages,
          baseSystem,
          recovering,
        );
        const reportingTools = [
          'add_finding',
          'complete_review_task',
          'finish_review',
        ].filter(
          (name) =>
            !prepared?.activeTools || prepared.activeTools.includes(name),
        );
        return {
          messages: compacted?.messages,
          ...prepared,
          ...(needsReporting() &&
            !options.reportingOnly && {
              system:
                (prepared?.system ?? baseSystem) +
                (reportingTools.includes('complete_review_task')
                  ? '\n\nReporting budget reached. Submit verified findings and completed groups now.'
                  : '\n\nReporting budget reached. Submit verified findings now.') +
                ' Call finish_review with a concise summary, including any unchecked work. Do not invent findings.',
              activeTools: reportingTools,
              toolChoice: 'required' as const,
            }),
          ...(options.requireStopTool &&
            stepNumber >= budget.maxSteps - 1 && {
              activeTools: stopTools,
              toolChoice: 'required' as const,
            }),
        };
      },
      stopWhen: [
        () => stepNumber >= budget.maxSteps,
        hasToolCall(...stopTools),
      ],
      abortSignal: controller.signal,
      maxRetries: 2,
      onStepFinish: async (step) => {
        stepNumber += 1;
        usage.inputTokens += step.usage.inputTokens ?? 0;
        usage.outputTokens += step.usage.outputTokens ?? 0;
        const calls = new Map(
          step.toolCalls.map((call) => [call.toolCallId, call.input]),
        );
        const records: AgentStepRecord[] = [];
        if (step.text.trim()) {
          records.push({
            stepNumber: prior + stepNumber,
            kind: 'text',
            toolName: null,
            input: null,
            output: step.text,
            isError: false,
          });
        }
        for (const part of step.content) {
          if (part.type !== 'tool-result' && part.type !== 'tool-error')
            continue;
          const output =
            part.type === 'tool-result' ? part.output : String(part.error);
          records.push({
            stepNumber: prior + stepNumber,
            kind: 'tool',
            toolName: part.toolName,
            input: calls.get(part.toolCallId) ?? part.input,
            output,
            isError: part.type === 'tool-error' || isErrorOutput(output),
          });
        }
        if (options.save) {
          const done =
            step.toolCalls.some((c) => stopTools.includes(c.toolName)) ||
            !step.toolCalls.length;
          transcript = [...transcript, ...step.response.messages];
          try {
            await options.save(
              {
                messages: transcript,
                system: options.snapshot?.system ?? system,
                done,
                text: step.text,
              },
              usage,
              stepNumber,
              records,
            );
          } catch (error) {
            saveError = error;
            controller.abort(error);
          }
        } else await onStep(records);
        if (usage.inputTokens + usage.outputTokens > budget.maxTotalTokens) {
          controller.abort(
            new AgentBudgetError(
              `Token budget of ${budget.maxTotalTokens} used up`,
            ),
          );
        }
      },
    });
    if (saveError) throw saveError;
    return { usage, text: result.text, steps: stepNumber };
  } catch (error) {
    if (saveError) throw saveError;
    if (controller.signal.reason instanceof AgentBudgetError) {
      throw controller.signal.reason;
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
};
