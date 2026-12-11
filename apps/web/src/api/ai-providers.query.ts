import type {
  AiProviderDto,
  AiProviderTestResultDto,
  CompleteSubscriptionLoginBody,
  CreateAiProviderBody,
  StartSubscriptionDraftBody,
  SubscriptionDraftDto,
  SubscriptionDraftStartDto,
  SubscriptionLoginDto,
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

const subscriptionLoginKey = (id: string) => [...AI_PROVIDERS_KEY, id, 'login'];

export const useSubscriptionLoginQuery = (id: string) =>
  useQuery({
    queryKey: subscriptionLoginKey(id),
    enabled: !!id,
    queryFn: () =>
      api<SubscriptionLoginDto | null>(
        `/ai-providers/${id}/subscription/login`,
      ),
  });

export const useStartSubscriptionLoginMutation = (id: string) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api<SubscriptionLoginDto>(`/ai-providers/${id}/subscription/login`, {
        method: 'POST',
      }),
    onSuccess: (login) => client.setQueryData(subscriptionLoginKey(id), login),
  });
};

export const useCompleteSubscriptionLoginMutation = (id: string) =>
  useMutation({
    mutationFn: (body: CompleteSubscriptionLoginBody) =>
      api<AiProviderDto>(`/ai-providers/${id}/subscription/complete`, {
        method: 'POST',
        body,
      }),
    onSuccess: useInvalidateAiProviders(),
  });

export const useCancelSubscriptionLoginMutation = (id: string) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (attemptId: string) =>
      api<void>(`/ai-providers/${id}/subscription/cancel`, {
        method: 'POST',
        body: { attemptId },
      }),
    onSuccess: () => client.setQueryData(subscriptionLoginKey(id), null),
  });
};

export const useDisconnectSubscriptionMutation = (id: string) =>
  useMutation({
    mutationFn: () =>
      api<void>(`/ai-providers/${id}/subscription/disconnect`, {
        method: 'POST',
      }),
    onSuccess: useInvalidateAiProviders(),
  });

export const useStartSubscriptionDraftMutation = () =>
  useMutation({
    mutationFn: (body: StartSubscriptionDraftBody) =>
      api<SubscriptionDraftStartDto>('/subscription-logins', {
        method: 'POST',
        body,
      }),
  });

export const useCompleteSubscriptionDraftMutation = () =>
  useMutation({
    mutationFn: ({
      id,
      ...body
    }: CompleteSubscriptionLoginBody & { id: string }) =>
      api<SubscriptionDraftDto>(`/subscription-logins/${id}/complete`, {
        method: 'POST',
        body,
      }),
  });

export const useDiscardSubscriptionDraftMutation = () =>
  useMutation({
    mutationFn: (id: string) =>
      api<void>(`/subscription-logins/${id}`, { method: 'DELETE' }),
  });
