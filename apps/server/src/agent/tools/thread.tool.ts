import { tool } from 'ai';
import { z } from 'zod';

export const THREAD_OUTCOMES = [
  'reply',
  'accept_and_resolve',
  'fixed_and_resolve',
  'hold',
] as const;

export type ThreadConclusion = {
  outcome: (typeof THREAD_OUTCOMES)[number];
  message: string;
};

/**
 * `conclude_thread`: the model's single decision for a thread reply.
 */
export const createConcludeThreadTool = (result: {
  conclusion: ThreadConclusion | null;
}) => ({
  conclude_thread: tool({
    description:
      'Decides what happens to the thread and gives the reply to post. Call it exactly once.',
    inputSchema: z.object({
      outcome: z.enum(THREAD_OUTCOMES),
      message: z.string().trim().min(1).max(4_000),
    }),
    execute: async (conclusion) => {
      result.conclusion = conclusion;
      return { done: true };
    },
  }),
});

export type FixedThread = { discussionId: string; reason: string };

/**
 * `resolve_fixed_thread` for incremental reviews. Only the bot's own open threads listed in the
 * prompt can be resolved; anything else is refused.
 */
export const createResolveFixedThreadTool = (context: {
  openThreadIds: Set<string>;
  fixed: FixedThread[];
}) => ({
  resolve_fixed_thread: tool({
    description:
      'Marks one of your open threads as fixed by the new commits. It gets a short "fixed in <sha>" reply and is resolved.',
    inputSchema: z.object({
      discussionId: z.string(),
      reason: z.string().max(300).describe('What in the new code fixes it.'),
    }),
    execute: async ({ discussionId, reason }) => {
      if (!context.openThreadIds.has(discussionId)) {
        return {
          error:
            'That is not one of your open threads. Only the ids listed in the prompt can be resolved.',
        };
      }
      if (!context.fixed.some((f) => f.discussionId === discussionId)) {
        context.fixed.push({ discussionId, reason });
      }
      return { recorded: true };
    },
  }),
});
