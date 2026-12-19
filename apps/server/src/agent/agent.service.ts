import {
  generateText,
  hasToolCall,
  isStepCount,
  type LanguageModel,
  type ToolSet,
} from 'ai';

export type AgentBudget = {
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

export type RunAgentOptions = {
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
  const controller = new AbortController();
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
      model,
      system,
      prompt,
      tools,
      toolChoice: options.requireStopTool ? 'required' : undefined,
      prepareStep: options.requireStopTool
        ? ({ stepNumber }) =>
            stepNumber >= budget.maxSteps - 1
              ? { activeTools: stopTools, toolChoice: 'required' }
              : undefined
        : undefined,
      stopWhen: [isStepCount(budget.maxSteps), hasToolCall(...stopTools)],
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
            stepNumber,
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
            stepNumber,
            kind: 'tool',
            toolName: part.toolName,
            input: calls.get(part.toolCallId) ?? part.input,
            output,
            isError: part.type === 'tool-error' || isErrorOutput(output),
          });
        }
        await onStep(records);
        if (usage.inputTokens + usage.outputTokens > budget.maxTotalTokens) {
          controller.abort(
            new AgentBudgetError(
              `Token budget of ${budget.maxTotalTokens} used up`,
            ),
          );
        }
      },
    });
    return { usage, text: result.text, steps: stepNumber };
  } catch (error) {
    if (controller.signal.reason instanceof AgentBudgetError) {
      throw controller.signal.reason;
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
};
