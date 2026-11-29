import { tool } from 'ai';
import { z } from 'zod';

export type AutofillResult = {
  title: string | null;
  description: string | null;
};

/**
 * `set_mr_title` and `set_mr_description`: the model hands over the text; the job decides how it
 * is merged into the MR.
 */
export const createAutofillTools = (result: AutofillResult) => ({
  set_mr_title: tool({
    description: 'Sets the generated MR title. Call it once.',
    inputSchema: z.object({ title: z.string().trim().min(3).max(200) }),
    execute: async ({ title }) => {
      result.title = title;
      return { done: true };
    },
  }),
  set_mr_description: tool({
    description:
      'Sets the generated description text that replaces the marker. Call it once.',
    inputSchema: z.object({
      description: z.string().trim().min(10).max(20_000),
    }),
    execute: async ({ description }) => {
      result.description = description;
      return { done: true };
    },
  }),
});
