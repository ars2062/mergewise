import type {
  CreateMemoryBody,
  DeleteMemoryBody,
  KnowledgeStatusDto,
  MemoryActionBody,
  MemoryDto,
  MemoryListDto,
  MemoryRevisionDto,
  UpdateMemoryBody,
} from '@mergewise/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from './client.util';

const key = (projectId: string) => ['memory', projectId];
export const useMemoryQuery = (
  projectId: string,
  status: MemoryDto['status'],
  offset: number,
) =>
  useQuery({
    queryKey: [...key(projectId), status, offset],
    queryFn: () =>
      api<MemoryListDto>(
        `/projects/${projectId}/memory?status=${status}&offset=${offset}`,
      ),
  });
export const useMemoryRevisionsQuery = (
  projectId: string,
  id: string,
  isEnabled: boolean,
) =>
  useQuery({
    queryKey: [...key(projectId), id, 'revisions'],
    enabled: isEnabled,
    queryFn: () =>
      api<MemoryRevisionDto[]>(`/projects/${projectId}/memory/${id}/revisions`),
  });
const useInvalidateMemory = (projectId: string) => {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: key(projectId) });
};
export const useCreateMemoryMutation = (projectId: string) =>
  useMutation({
    mutationFn: (body: CreateMemoryBody) =>
      api<MemoryDto>(`/projects/${projectId}/memory`, { method: 'POST', body }),
    onSuccess: useInvalidateMemory(projectId),
  });
export const useUpdateMemoryMutation = (projectId: string) =>
  useMutation({
    mutationFn: ({ id, ...body }: UpdateMemoryBody & { id: string }) =>
      api<MemoryDto>(`/projects/${projectId}/memory/${id}`, {
        method: 'PATCH',
        body,
      }),
    onSuccess: useInvalidateMemory(projectId),
  });
export const useMemoryActionMutation = (projectId: string) =>
  useMutation({
    mutationFn: ({ id, ...body }: MemoryActionBody & { id: string }) =>
      api<MemoryDto>(`/projects/${projectId}/memory/${id}/actions`, {
        method: 'POST',
        body,
      }),
    onSuccess: useInvalidateMemory(projectId),
  });
export const useDeleteMemoryMutation = (projectId: string) =>
  useMutation({
    mutationFn: ({ id, revision }: DeleteMemoryBody & { id: string }) =>
      api<void>(`/projects/${projectId}/memory/${id}`, {
        method: 'DELETE',
        body: { revision },
      }),
    onSuccess: useInvalidateMemory(projectId),
  });

export const useKnowledgeQuery = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: ['knowledge', id],
    queryFn: () => api<KnowledgeStatusDto>('/projects/' + id + '/knowledge'),
    refetchInterval: enabled ? 15000 : false,
  });
export const useKnowledgeMutation = (id: string) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (action: 'delete' | 'rebuild') =>
      api('/projects/' + id + '/knowledge', {
        method: 'POST',
        body: { action },
      }),
    onSuccess: async () => {
      await Promise.all(
        ['knowledge', 'projects'].map((name) =>
          client.invalidateQueries({ queryKey: [name] }),
        ),
      );
    },
  });
};
