import type {
  CreateScmConnectionBody,
  ScmConnectionDto,
  ScmConnectionTestResultDto,
  UpdateScmConnectionBody,
} from '@mergewise/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from './client.util';

const SCM_CONNECTIONS_KEY = ['scm-connections'];

export const useScmConnectionsQuery = () =>
  useQuery({
    queryKey: SCM_CONNECTIONS_KEY,
    queryFn: () => api<ScmConnectionDto[]>('/scm-connections'),
  });

const useInvalidateScmConnections = () => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: SCM_CONNECTIONS_KEY });
};

export const useCreateScmConnectionMutation = () =>
  useMutation({
    mutationFn: (body: CreateScmConnectionBody) =>
      api<ScmConnectionDto>('/scm-connections', { method: 'POST', body }),
    onSuccess: useInvalidateScmConnections(),
  });

export const useUpdateScmConnectionMutation = () =>
  useMutation({
    mutationFn: ({ id, ...body }: UpdateScmConnectionBody & { id: string }) =>
      api<ScmConnectionDto>(`/scm-connections/${id}`, {
        method: 'PATCH',
        body,
      }),
    onSuccess: useInvalidateScmConnections(),
  });

export const useDeleteScmConnectionMutation = () =>
  useMutation({
    mutationFn: (id: string) =>
      api<void>(`/scm-connections/${id}`, { method: 'DELETE' }),
    onSuccess: useInvalidateScmConnections(),
  });

export const useTestScmConnectionMutation = () =>
  useMutation({
    mutationFn: (id: string) =>
      api<ScmConnectionTestResultDto>(`/scm-connections/${id}/test`, {
        method: 'POST',
      }),
    onSuccess: useInvalidateScmConnections(),
  });
