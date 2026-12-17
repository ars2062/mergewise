import { z } from 'zod';

export const MEMORY_STATUSES = ['pending', 'active', 'archived'] as const;
export const memoryContentSchema = z.object({
  title: z.string().trim().min(1).max(200),
  explanation: z.string().trim().min(1).max(4_000),
  paths: z.array(z.string().trim().min(1).max(500)).max(20).default([]),
});
export const createMemoryBodySchema = memoryContentSchema.extend({
  findingId: z.uuid().optional(),
});
export const updateMemoryBodySchema = memoryContentSchema.extend({
  revision: z.number().int().positive(),
});
export const deleteMemoryBodySchema = z.object({
  revision: z.number().int().positive(),
});
export type DeleteMemoryBody = z.infer<typeof deleteMemoryBodySchema>;
export const memoryActionBodySchema = z.object({
  revision: z.number().int().positive(),
  action: z.enum(['approve', 'reject', 'archive', 'confirm']),
});
export type MemoryContent = z.infer<typeof memoryContentSchema>;
export type CreateMemoryBody = z.input<typeof createMemoryBodySchema>;
export type UpdateMemoryBody = z.input<typeof updateMemoryBodySchema>;
export type MemoryActionBody = z.infer<typeof memoryActionBodySchema>;
export type MemorySource = {
  reviewId: string;
  mrIid: number;
  mrWebUrl: string;
  headSha: string;
  discussionId?: string;
  findingId?: string;
};
export type MemoryDto = MemoryContent & {
  id: string;
  projectId: string;
  status: (typeof MEMORY_STATUSES)[number];
  revision: number;
  source: MemorySource | null;
  createdById: string | null;
  approvedById: string | null;
  verifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
};
export type MemoryRevisionDto = MemoryContent & {
  revision: number;
  actorId: string | null;
  createdAt: string;
};

export type MemoryListDto = { items: MemoryDto[]; total: number };

export type KnowledgeStatusDto = {
  available: boolean;
  files: number;
  done: number;
  total: number;
  synced: string | null;
  error: string | null;
};
export const knowledgeActionSchema = z.object({
  action: z.enum(['rebuild', 'delete']),
});
