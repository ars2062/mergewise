import type {
  AiProviderDto,
  AiProviderTestResultDto,
  CreateAiProviderBody,
  UpdateAiProviderBody,
} from '@mergewise/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from './client.util';

const AI_PROVIDERS_KEY = ['ai-providers'];

export const useAiProvidersQuery = () =>
  useQuery({
    queryKey: AI_PROVIDERS_KEY,
    queryFn: () => api<AiProviderDto[]>('/ai-providers'),
  });

const useInvalidateAiProviders = () => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: AI_PROVIDERS_KEY });
};

export const useCreateAiProviderMutation = () =>
  useMutation({
    mutationFn: (body: CreateAiProviderBody) =>
      api<AiProviderDto>('/ai-providers', { method: 'POST', body }),
    onSuccess: useInvalidateAiProviders(),
  });

export const useUpdateAiProviderMutation = () =>
  useMutation({
    mutationFn: ({ id, ...body }: UpdateAiProviderBody & { id: string }) =>
      api<AiProviderDto>(`/ai-providers/${id}`, { method: 'PATCH', body }),
    onSuccess: useInvalidateAiProviders(),
  });

export const useDeleteAiProviderMutation = () =>
  useMutation({
    mutationFn: (id: string) =>
      api<void>(`/ai-providers/${id}`, { method: 'DELETE' }),
    onSuccess: useInvalidateAiProviders(),
  });

export const useTestAiProviderMutation = () =>
  useMutation({
    mutationFn: (id: string) =>
      api<AiProviderTestResultDto>(`/ai-providers/${id}/test`, {
        method: 'POST',
      }),
  });
