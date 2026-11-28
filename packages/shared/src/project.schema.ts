import { z } from 'zod';

export const DELIVERY_MODES = ['draft', 'publish', 'approval'] as const;

export const deliveryModeSchema = z.enum(DELIVERY_MODES);

export type DeliveryMode = z.infer<typeof deliveryModeSchema>;

const markerSchema = z.string().trim().min(1).max(100);

/** Per-project trigger settings. Every field has a default, so `{}` is a valid config. */
export const projectConfigSchema = z.object({
  /** MRs with this label are never reviewed. */
  skipLabel: markerSchema.default('skip-ai-review'),
  /** Title marker that asks for a generated title. */
  titleMarker: markerSchema.default('ai-auto-subject'),
  /** Description marker that asks for a generated description. */
  descriptionMarker: markerSchema.default('ai-auto-description'),
  /** Comment prefix for commands (`/ai-review`, `/ai-review describe`, `/ai-review ask …`). */
  commandPrefix: markerSchema.default('/ai-review'),
});

export type ProjectConfig = z.infer<typeof projectConfigSchema>;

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
  config: projectConfigSchema.partial().optional(),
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
