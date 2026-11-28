import type {
  LoginBody,
  SetupBody,
  SetupStatusDto,
  UserDto,
} from '@mergewise/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from './client.util';

export const ME_KEY = ['auth', 'me'];
const SETUP_KEY = ['setup'];

export const useMeQuery = () =>
  useQuery({ queryKey: ME_KEY, queryFn: () => api<UserDto>('/auth/me') });

/**
 * Returns the signed-in user. Only use below `RequireAuth`.
 */
export const useCurrentUser = () => {
  const { data } = useMeQuery();
  if (!data) throw new Error('useCurrentUser used outside RequireAuth');
  return data;
};

export const useSetupStatusQuery = () =>
  useQuery({
    queryKey: SETUP_KEY,
    queryFn: () => api<SetupStatusDto>('/setup'),
  });

export const useLoginMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: LoginBody) =>
      api<UserDto>('/auth/login', { method: 'POST', body }),
    onSuccess: (user) => queryClient.setQueryData(ME_KEY, user),
  });
};

export const useSetupMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SetupBody) =>
      api<UserDto>('/setup', { method: 'POST', body }),
    onSuccess: (user) => {
      queryClient.setQueryData(ME_KEY, user);
      queryClient.setQueryData<SetupStatusDto>(SETUP_KEY, {
        needsSetup: false,
      });
    },
  });
};

export const useLogoutMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>('/auth/logout', { method: 'POST' }),
    onSuccess: () => queryClient.clear(),
  });
};
