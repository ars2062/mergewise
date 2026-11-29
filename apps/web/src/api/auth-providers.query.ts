import type {
  AuthProviderDto,
  CreateAuthProviderBody,
  LoginProviderDto,
  UpdateAuthProviderBody,
} from '@mergewise/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from './client.util';

const AUTH_PROVIDERS_KEY = ['auth-providers'];

export const useLoginProvidersQuery = () =>
  useQuery({
    queryKey: ['login-providers'],
    queryFn: () => api<LoginProviderDto[]>('/auth/providers'),
  });

export const useAuthProvidersQuery = () =>
  useQuery({
    queryKey: AUTH_PROVIDERS_KEY,
    queryFn: () => api<AuthProviderDto[]>('/auth-providers'),
  });

const useInvalidateAuthProviders = () => {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: AUTH_PROVIDERS_KEY });
    void queryClient.invalidateQueries({ queryKey: ['login-providers'] });
  };
};

export const useCreateAuthProviderMutation = () =>
  useMutation({
    mutationFn: (body: CreateAuthProviderBody) =>
      api<AuthProviderDto>('/auth-providers', { method: 'POST', body }),
    onSuccess: useInvalidateAuthProviders(),
  });

export const useUpdateAuthProviderMutation = () =>
  useMutation({
    mutationFn: ({ id, ...body }: UpdateAuthProviderBody & { id: string }) =>
      api<AuthProviderDto>(`/auth-providers/${id}`, { method: 'PATCH', body }),
    onSuccess: useInvalidateAuthProviders(),
  });

export const useDeleteAuthProviderMutation = () =>
  useMutation({
    mutationFn: (id: string) =>
      api<void>(`/auth-providers/${id}`, { method: 'DELETE' }),
    onSuccess: useInvalidateAuthProviders(),
  });

/** Starts a sign-in with a provider; a full page navigation, not a fetch. */
export const ssoStartUrl = (slug: string, returnTo: string) =>
  `/api/auth/sso/${slug}/start?returnTo=${encodeURIComponent(returnTo)}`;
