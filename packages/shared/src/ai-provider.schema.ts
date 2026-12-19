import { z } from 'zod';

import {
  nameSchema,
  nullableTextSchema,
  nullableUrlSchema,
} from './form.schema.js';

/** USD per million tokens. Blank means unknown. */
const pricePerMillionSchema = z.preprocess(
  (value) => (value === '' || value === undefined ? null : value),
  z.coerce.number().min(0).max(10_000).nullable(),
);

export const AI_PROVIDER_KINDS = [
  'openai-compatible',
  'openai',
  'azure',
  'anthropic',
  'google',
  'bedrock',
  'openai-subscription',
  'anthropic-subscription',
] as const;

export const aiProviderKindSchema = z.enum(AI_PROVIDER_KINDS);

export type AiProviderKind = z.infer<typeof aiProviderKindSchema>;

/** Kinds that can't work without a base URL (Azure takes `https://<resource>.openai.azure.com/openai`). */
const NEEDS_BASE_URL: AiProviderKind[] = ['openai-compatible', 'azure'];

/** Kinds that can run without an API key (local servers, AWS credentials from the environment). */
export const isSubscriptionProvider = (kind: AiProviderKind) =>
  kind === 'openai-subscription' || kind === 'anthropic-subscription';

const API_KEY_OPTIONAL: AiProviderKind[] = [
  'openai-compatible',
  'bedrock',
  'openai-subscription',
  'anthropic-subscription',
];

export const createAiProviderBodySchema = z
  .object({
    name: nameSchema,
    kind: aiProviderKindSchema,
    subscriptionLoginId: z.uuid().optional(),
    model: z.string().trim().min(1).max(200),
    baseUrl: nullableUrlSchema,
    region: nullableTextSchema,
    apiKey: nullableTextSchema,
    inputPricePerMillion: pricePerMillionSchema,
    outputPricePerMillion: pricePerMillionSchema,
  })
  .superRefine((value, context) => {
    if (value.subscriptionLoginId && !isSubscriptionProvider(value.kind))
      context.addIssue({
        code: 'custom',
        path: ['subscriptionLoginId'],
        message: 'OAuth sign-in is only available for subscription connections',
      });
    if (isSubscriptionProvider(value.kind)) {
      for (const field of [
        'baseUrl',
        'apiKey',
        'region',
        'inputPricePerMillion',
        'outputPricePerMillion',
      ] as const) {
        if (value[field] != null)
          context.addIssue({
            code: 'custom',
            path: [field],
            message: 'Subscription connections do not use this setting',
          });
      }
    }
    if (NEEDS_BASE_URL.includes(value.kind) && !value.baseUrl) {
      context.addIssue({
        code: 'custom',
        path: ['baseUrl'],
        message: 'This provider needs a base URL',
      });
    }
    if (value.kind === 'bedrock' && !value.region) {
      context.addIssue({
        code: 'custom',
        path: ['region'],
        message: 'Bedrock needs a region',
      });
    }
    if (!API_KEY_OPTIONAL.includes(value.kind) && !value.apiKey) {
      context.addIssue({
        code: 'custom',
        path: ['apiKey'],
        message: 'This provider needs an API key',
      });
    }
  });

/** `apiKey`: omit to keep the stored key, `null` to remove it. */
export const updateAiProviderBodySchema = z.object({
  kind: aiProviderKindSchema.optional(),
  subscriptionLoginId: z.uuid().optional(),
  name: nameSchema.optional(),
  model: z.string().trim().min(1).max(200).optional(),
  baseUrl: nullableUrlSchema.optional(),
  region: nullableTextSchema.optional(),
  apiKey: nullableTextSchema.optional(),
  inputPricePerMillion: pricePerMillionSchema.optional(),
  outputPricePerMillion: pricePerMillionSchema.optional(),
});

export type CreateAiProviderBody = z.input<typeof createAiProviderBodySchema>;
export type UpdateAiProviderBody = z.input<typeof updateAiProviderBodySchema>;

export type AiProviderDto = {
  id: string;
  name: string;
  kind: AiProviderKind;
  model: string;
  baseUrl: string | null;
  region: string | null;
  hasApiKey: boolean;
  connectionStatus: 'disconnected' | 'connected' | 'reconnect-required';
  accountLabel: string | null;
  /** USD per million tokens; `null` when unknown, so cost isn't shown. */
  inputPricePerMillion: number | null;
  outputPricePerMillion: number | null;
  createdAt: string;
};

export type AiProviderTestResultDto = {
  ok: boolean;
  latencyMs: number;
  error?: string;
};

export const completeSubscriptionLoginBodySchema = z.object({
  attemptId: z.uuid(),
  response: z.string().trim().min(1).max(8192),
});
export const subscriptionAttemptBodySchema = z.object({ attemptId: z.uuid() });
export type CompleteSubscriptionLoginBody = z.infer<
  typeof completeSubscriptionLoginBodySchema
>;
export type SubscriptionLoginDto = {
  attemptId: string;
  authorizationUrl: string;
  expiresAt: string;
  instructions: string;
};

export const startSubscriptionDraftBodySchema = z.object({
  kind: z.enum(['openai-subscription', 'anthropic-subscription']),
});
export type StartSubscriptionDraftBody = z.infer<
  typeof startSubscriptionDraftBodySchema
>;
export type SubscriptionDraftStartDto = SubscriptionLoginDto & {
  draftId: string;
};
export type SubscriptionDraftDto = {
  id: string;
  kind: AiProviderKind;
  accountLabel: string | null;
  expiresAt: string;
};

/** The provider selector represents a service; its authentication is chosen in the form. */
export const aiProviderFamily = (kind: AiProviderKind): AiProviderKind =>
  kind === 'openai-subscription'
    ? 'openai'
    : kind === 'anthropic-subscription'
      ? 'anthropic'
      : kind;

export const modelDiscoveryKindSchema = aiProviderKindSchema.extract([
  'openai',
  'openai-compatible',
  'anthropic',
  'google',
]);

export const discoverModelsBodySchema = z
  .object({
    kind: modelDiscoveryKindSchema,
    providerId: z.uuid().optional(),
    baseUrl: nullableUrlSchema,
    apiKey: nullableTextSchema,
  })
  .refine(({ kind, baseUrl }) => kind !== 'openai-compatible' || !!baseUrl)
  .refine(({ kind, baseUrl }) => kind !== 'google' || !baseUrl)
  .refine(({ baseUrl }) => !baseUrl || /^https?:\/\//i.test(baseUrl));

export type DiscoverModelsBody = z.infer<typeof discoverModelsBodySchema>;
export type DiscoverModelsDto = { models: string[] };
