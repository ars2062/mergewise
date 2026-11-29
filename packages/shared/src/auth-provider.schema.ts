import { z } from 'zod';

import { nameSchema, nullableUrlSchema } from './form.schema.js';
import { roleSchema } from './role.schema.js';

/** `gitlab` is OIDC against the GitLab instance; `github` is GitHub's own OAuth. */
export const AUTH_PROVIDER_KINDS = ['oidc', 'gitlab', 'github'] as const;

export const authProviderKindSchema = z.enum(AUTH_PROVIDER_KINDS);

export type AuthProviderKind = z.infer<typeof authProviderKindSchema>;

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{0,39}$/, 'Lowercase letters, digits and dashes');

const domainsSchema = z
  .array(
    z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/, 'A domain like example.com'),
  )
  .max(20);

export const createAuthProviderBodySchema = z
  .object({
    kind: authProviderKindSchema,
    /** Shown on the login button. */
    name: nameSchema,
    /** Part of the callback URL. */
    slug: slugSchema,
    /** OIDC issuer; for GitLab and GitHub Enterprise, the instance URL (blank for the public site). */
    issuerUrl: nullableUrlSchema,
    clientId: z.string().trim().min(1).max(500),
    clientSecret: z.string().trim().min(1).max(2000),
    defaultRole: roleSchema.default('viewer'),
    /** New people get an account on first sign-in; otherwise an admin creates them first. */
    allowSignup: z.boolean().default(true),
    /** Only these email domains may sign in; empty allows any. */
    allowedEmailDomains: domainsSchema.default([]),
    isEnabled: z.boolean().default(true),
  })
  .refine((value) => value.kind !== 'oidc' || value.issuerUrl, {
    message: 'OIDC needs the issuer URL',
    path: ['issuerUrl'],
  });

/** `clientSecret`: omit to keep the stored one. */
export const updateAuthProviderBodySchema = z.object({
  name: nameSchema.optional(),
  issuerUrl: nullableUrlSchema.optional(),
  clientId: z.string().trim().min(1).max(500).optional(),
  clientSecret: z.string().trim().min(1).max(2000).optional(),
  defaultRole: roleSchema.optional(),
  allowSignup: z.boolean().optional(),
  allowedEmailDomains: domainsSchema.optional(),
  isEnabled: z.boolean().optional(),
});

export type CreateAuthProviderBody = z.input<
  typeof createAuthProviderBodySchema
>;
export type UpdateAuthProviderBody = z.input<
  typeof updateAuthProviderBodySchema
>;

export type AuthProviderDto = {
  id: string;
  kind: AuthProviderKind;
  name: string;
  slug: string;
  issuerUrl: string | null;
  clientId: string;
  hasClientSecret: boolean;
  defaultRole: z.infer<typeof roleSchema>;
  allowSignup: boolean;
  allowedEmailDomains: string[];
  isEnabled: boolean;
  /** The redirect URI to register with the provider. */
  callbackUrl: string;
  createdAt: string;
};

/** What the login page needs to draw a button. */
export type LoginProviderDto = {
  slug: string;
  name: string;
  kind: AuthProviderKind;
};
