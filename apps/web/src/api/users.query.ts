import type {
  CreateUserBody,
  UpdateUserBody,
  UserDto,
} from '@mergewise/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from './client.util';

const USERS_KEY = ['users'];

export const useUsersQuery = () =>
  useQuery({ queryKey: USERS_KEY, queryFn: () => api<UserDto[]>('/users') });

const useInvalidateUsers = () => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: USERS_KEY });
};

export const useCreateUserMutation = () =>
  useMutation({
    mutationFn: (body: CreateUserBody) =>
      api<UserDto>('/users', { method: 'POST', body }),
    onSuccess: useInvalidateUsers(),
  });

export const useUpdateUserMutation = () =>
  useMutation({
    mutationFn: ({ id, ...body }: UpdateUserBody & { id: string }) =>
      api<UserDto>(`/users/${id}`, { method: 'PATCH', body }),
    onSuccess: useInvalidateUsers(),
  });

export const useDeleteUserMutation = () =>
  useMutation({
    mutationFn: (id: string) => api<void>(`/users/${id}`, { method: 'DELETE' }),
    onSuccess: useInvalidateUsers(),
  });
