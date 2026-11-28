import { z } from 'zod';

import { nameSchema } from './form.schema.js';

export const SCM_KINDS = ['gitlab'] as const;

export const scmKindSchema = z.enum(SCM_KINDS);

export type ScmKind = z.infer<typeof scmKindSchema>;

/** Token scopes the bot needs: `api` covers MR notes, draft notes, discussions, MR edits and webhooks. */
export const REQUIRED_GITLAB_SCOPES = ['api'];

export const createScmConnectionBodySchema = z.object({
  name: nameSchema,
  kind: scmKindSchema,
  baseUrl: z.url(),
  token: z.string().trim().min(1).max(500),
});

/** `token`: omit to keep the stored token. */
export const updateScmConnectionBodySchema = z.object({
  name: nameSchema.optional(),
  baseUrl: z.url().optional(),
  token: z.string().trim().min(1).max(500).optional(),
});

export type CreateScmConnectionBody = z.input<
  typeof createScmConnectionBodySchema
>;
export type UpdateScmConnectionBody = z.input<
  typeof updateScmConnectionBodySchema
>;

export type ScmConnectionDto = {
  id: string;
  name: string;
  kind: ScmKind;
  baseUrl: string;
  botUsername: string | null;
  createdAt: string;
};

export type ScmConnectionTestResultDto = {
  ok: boolean;
  username?: string;
  scopes?: string[];
  missingScopes?: string[];
  error?: string;
};
