import { z } from 'zod';

export const DELIVERY_MODES = ['draft', 'publish', 'approval'] as const;

export const deliveryModeSchema = z.enum(DELIVERY_MODES);

export type DeliveryMode = z.infer<typeof deliveryModeSchema>;

const markerSchema = z.string().trim().min(1).max(100);

/** Per-project trigger settings. Every field has a default, so `{}` is a valid config. */
export const projectConfigSchema = z.object({
  /** Enable approved project memory retrieval and agent proposals. */
  memoryEnabled: z.boolean().default(false),
  semanticEnabled: z.boolean().default(false),
  indexCode: z.boolean().default(false),
  /** MRs with this label are never reviewed. */
  skipLabel: markerSchema.default('skip-ai-review'),
  /** Title marker that asks for a generated title. */
  titleMarker: markerSchema.default('ai-auto-subject'),
  /** Description marker that asks for a generated description. */
  descriptionMarker: markerSchema.default('ai-auto-description'),
  /** Comment prefix for commands (`/ai-review`, `/ai-review describe`, `/ai-review ask …`). */
  commandPrefix: markerSchema.default('/ai-review'),
  /** Language the bot writes comments, titles and descriptions in. */
  language: markerSchema.default('English'),
  /** Most comments one review posts; the rest are dropped by severity. */
  maxComments: z.number().int().min(1).max(100).default(15),
  /** Folders with convention docs the review reads when they're relevant. */
  conventionPaths: z.array(markerSchema).max(10).default(['docs/conventions']),
  /**
   * Lets `.ai-review/<kind>.md` on the target branch change the prompts. Read from the target
   * branch, never the MR's own head, so an MR can't rewrite its own review.
   */
  allowRepoPrompts: z.boolean().default(false),
  titleStyle: z.enum(['conventional', 'plain']).default('conventional'),
  /** Most bot replies in one thread; after that the thread waits for a person. */
  maxBotReplies: z.number().int().min(0).max(20).default(3),
  /** A short reply containing one of these resolves the bot's thread without asking the model. */
  dismissKeywords: z
    .array(markerSchema)
    .max(20)
    .default(['ignore', 'wontfix', "won't fix", 'intentional', 'by design']),
  /** Run reviews and store findings without posting anything to GitLab. */
  dryRun: z.boolean().default(false),
  /** Agent budget per job: model steps, total tokens and wall time. */
  maxSteps: z.number().int().min(5).max(200).default(40),
  maxTotalTokens: z
    .number()
    .int()
    .min(10_000)
    .max(10_000_000)
    .default(1_000_000),
  reviewCompactAtTokens: z.number().int().min(0).max(10_000_000).default(0),
  timeoutMinutes: z.number().int().min(1).max(60).default(10),
});

export type ProjectConfig = z.infer<typeof projectConfigSchema>;

const projectConfigPatchSchema = z.object(
  Object.fromEntries(
    Object.entries(projectConfigSchema.shape).map(([name, schema]) => [
      name,
      schema.removeDefault().optional(),
    ]),
  ),
) as z.ZodType<Partial<ProjectConfig>, Partial<ProjectConfig>>;

export const connectProjectBodySchema = z.object({
  scmConnectionId: z.uuid(),
  externalId: z.string().trim().min(1).max(200),
  aiProviderId: z.uuid().nullable().default(null),
  deliveryMode: deliveryModeSchema.default('draft'),
});

export const updateProjectBodySchema = z.object({
  aiProviderId: z.uuid().nullable().optional(),
  deliveryMode: deliveryModeSchema.optional(),
  isEnabled: z.boolean().optional(),
  config: projectConfigPatchSchema.optional(),
});

export type ConnectProjectBody = z.input<typeof connectProjectBodySchema>;
export type UpdateProjectBody = z.input<typeof updateProjectBodySchema>;

export type ProjectDto = {
  id: string;
  pathWithNamespace: string;
  webUrl: string;
  scmConnection: { id: string; name: string };
  aiProvider: { id: string; name: string } | null;
  deliveryMode: DeliveryMode;
  isEnabled: boolean;
  config: ProjectConfig;
  webhookUrl: string;
  createdAt: string;
};

export type ScmProjectDto = {
  externalId: string;
  pathWithNamespace: string;
  webUrl: string;
  isConnected: boolean;
};
