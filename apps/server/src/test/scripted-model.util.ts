import type { LanguageModelV4GenerateResult } from '@ai-sdk/provider';
import { MockLanguageModelV4 } from 'ai/test';

export type ScriptedCall = { tool: string; input: Record<string, unknown> };

export const reviewCompletion: ScriptedCall[][] = [
  [{ tool: 'get_file_diff', input: { path: 'src/a.ts' } }],
  [
    {
      tool: 'complete_review_task',
      input: {
        files: ['src/a.ts'],
        checks: ['correctness'],
        summary: 'Checked changes.',
      },
    },
    { tool: 'finish_review', input: { summary: 'ok' } },
  ],
];

const USAGE: LanguageModelV4GenerateResult['usage'] = {
  inputTokens: {
    total: 100,
    noCache: 100,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: 20, text: 20, reasoning: undefined },
};

/**
 * A model that answers each step with the next batch of tool calls, then with plain text.
 * @param steps One array of tool calls per model step.
 */
export const scriptedModel = (steps: ScriptedCall[][]) => {
  let callId = 0;
  const results: LanguageModelV4GenerateResult[] = steps.map((calls) => ({
    content: calls.map((call) => ({
      type: 'tool-call' as const,
      toolCallId: `call-${++callId}`,
      toolName: call.tool,
      input: JSON.stringify(call.input),
    })),
    finishReason: { unified: 'tool-calls', raw: undefined },
    usage: USAGE,
    warnings: [],
  }));
  results.push({
    content: [{ type: 'text', text: 'done' }],
    finishReason: { unified: 'stop', raw: undefined },
    usage: USAGE,
    warnings: [],
  });
  return new MockLanguageModelV4({ doGenerate: results });
};
