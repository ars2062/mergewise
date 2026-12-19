import { tool } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { expect, it } from 'vitest';
import { z } from 'zod';

import { scriptedModel } from '../test/scripted-model.util.js';
import {
  type AgentStepRecord,
  runAgent,
  type Snapshot,
} from './agent.service.js';

it.each([0, 500, 10000])(
  'manages review history with threshold %i',
  async (reviewCompactAtTokens) => {
    const model = scriptedModel([
      [
        { tool: 'read_file', input: { path: 'a' } },
        { tool: 'report', input: {} },
      ],
      [{ tool: 'read_file', input: { path: 'b' } }],
      [{ tool: 'report', input: {} }],
    ]);
    const records: AgentStepRecord[] = [];
    const result = await runAgent({
      model,
      system: 'Review',
      prompt: 'Check the changes',
      tools: {
        read_file: tool({
          inputSchema: z.object({ path: z.string() }),
          execute: async ({ path }) => ({ content: path.repeat(3000) }),
        }),
        report: tool({
          inputSchema: z.object({}),
          execute: async () => ({ finding: 'saved' }),
        }),
      },
      stopTools: ['finish'],
      budget: {
        maxSteps: 4,
        maxTotalTokens: 10000,
        timeoutMs: 5000,
        reviewCompactAtTokens,
      },
      onStep: async (step) => {
        records.push(...step);
      },
    });
    const prompts = model.doGenerateCalls.map((call) =>
      JSON.stringify(call.prompt),
    );
    expect(prompts[1]).toContain('a'.repeat(3000));
    expect(prompts[2]).toContain('b'.repeat(3000));
    for (const prompt of prompts.slice(2)) {
      expect(prompt.includes('a'.repeat(3000))).toBe(
        reviewCompactAtTokens !== 500,
      );
      expect(prompt).toContain('saved');
      expect(prompt).toContain('call-1');
    }
    expect(JSON.stringify(records)).toContain('a'.repeat(3000));
    expect(result.usage).toEqual({ inputTokens: 400, outputTokens: 80 });
  },
);

it.each([true, false])(
  'checkpoints compacted history when summary succeeds = %s',
  async (success) => {
    const review = scriptedModel(
      ['a', 'b'].map((path) => [{ tool: 'read_file', input: { path } }]),
    );
    const summary = scriptedModel([]);
    const model = new MockLanguageModelV4({
      doGenerate: async (request) => {
        if (request.tools?.length) return review.doGenerate(request);
        if (!success) throw new Error('unavailable');
        const response = await summary.doGenerate(request);
        return {
          ...response,
          content: [
            { type: 'text', text: 'Remaining checks: verify caller in b' },
          ],
        };
      },
    });
    const snapshots: Snapshot[] = [];
    const options = {
      model,
      system: 'Review',
      prompt: 'Check changes',
      tools: {
        read_file: tool({
          inputSchema: z.object({ path: z.string() }),
          execute: async ({ path }) => ({
            content: path.repeat(path === 'a' ? 3000 : 6500),
          }),
        }),
      },
      stopTools: ['finish'],
      budget: {
        maxSteps: 4,
        maxTotalTokens: 20000,
        timeoutMs: 5000,
        reviewCompactAtTokens: 2000,
      },
      onStep: async () => {},
      save: async (snapshot: Snapshot) => {
        snapshots.push(snapshot);
      },
    };
    const result = await runAgent(options);
    expect(result.steps).toBe(success ? 4 : 3);
    expect(result.usage.inputTokens).toBe(result.steps * 100);
    expect(result.usage.outputTokens).toBe(result.steps * 20);
    expect(JSON.stringify(model.doGenerateCalls[2]?.prompt)).toContain(
      'a'.repeat(3000),
    );
    const last = JSON.stringify(review.doGenerateCalls.at(-1)?.prompt);
    expect(last).not.toContain('a'.repeat(3000));
    expect(last).toContain('b'.repeat(6500));
    expect(last.includes('verify caller')).toBe(success);
    expect(JSON.stringify(snapshots.at(-1))).not.toContain('a'.repeat(3000));
    if (success) {
      const manual = scriptedModel([[], []]);
      const saved: Snapshot[] = [];
      await runAgent({
        ...options,
        model: manual,
        budget: { ...options.budget, reviewCompactAtTokens: 0 },
        snapshot: { ...snapshots[1]!, forceCompact: true },
        save: async (snapshot) => {
          saved.push(snapshot);
        },
      });
      expect(saved[0]?.compaction?.after).toBeLessThan(
        saved[0]!.compaction!.before,
      );
      expect(saved[0]?.forceCompact).toBeUndefined();
      expect(JSON.stringify(saved[0])).toContain('b'.repeat(6500));
      const resumed = scriptedModel([]);
      await runAgent({ ...options, model: resumed, snapshot: snapshots[2] });
      expect(resumed.doGenerateCalls).toHaveLength(1);
      expect(JSON.stringify(resumed.doGenerateCalls[0]?.prompt)).toContain(
        'verify caller',
      );
    }
  },
);
