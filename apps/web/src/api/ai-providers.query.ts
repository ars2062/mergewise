import type {
  AiProviderDto,
  AiProviderKind,
  AiProviderTestResultDto,
  CompleteSubscriptionLoginBody,
  CreateAiProviderBody,
  DiscoverModelsDto,
  StartSubscriptionDraftBody,
  SubscriptionDraftDto,
  SubscriptionDraftStartDto,
  SubscriptionLoginDto,
  UpdateAiProviderBody,
} from '@mergewise/shared';
import { discoverModelsBodySchema } from '@mergewise/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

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

// Keep credentials out of query keys and the shared query cache.
export const useDiscoverModelsQuery = (options: {
  kind: AiProviderKind;
  baseUrl: string;
  apiKey: string;
  provider?: AiProviderDto;
}) => {
  const { kind, baseUrl, apiKey, provider } = options;
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{
    models: string[];
    message?: string;
    token: symbol;
    revision: number;
  }>();
  const request = useMemo(() => {
    const saved =
      provider?.kind === kind &&
      provider.baseUrl === (baseUrl.trim() || null) &&
      provider.hasApiKey;
    if (!apiKey.trim() && !saved && kind !== 'openai-compatible') return;
    const body = discoverModelsBodySchema.safeParse({
      kind,
      baseUrl,
      apiKey,
      providerId: saved && !apiKey.trim() ? provider.id : undefined,
    }).data;
    return body ? { body, token: Symbol() } : undefined;
  }, [kind, baseUrl, apiKey, provider]);

  useEffect(() => {
    if (!request) return;
    const { body, token } = request;
    const controller = new AbortController();
    const { signal } = controller;
    const load = async () => {
      try {
        const { models } = await api<DiscoverModelsDto>(
          '/ai-providers/models',
          { method: 'POST', body, signal },
        );
        if (!signal.aborted)
          setResult({
            models,
            token,
            revision,
            message: models.length
              ? undefined
              : 'No models found. Enter a model manually.',
          });
      } catch {
        if (!signal.aborted)
          setResult({
            models: [],
            token,
            revision,
            message: 'Could not load models. Enter a model manually or retry.',
          });
      }
    };
    const timer = setTimeout(load, 600);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [request, revision]);
  const current =
    result && result.token === request?.token && result.revision === revision
      ? result
      : undefined;
  return {
    models: current?.models ?? [],
    message: current?.message,
    isLoading: !!request && !current,
    canRefresh: !!request,
    refresh: () => setRevision((value) => value + 1),
  };
};
