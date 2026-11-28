import type {
  ConnectProjectBody,
  ProjectDto,
  ScmProjectDto,
  UpdateProjectBody,
} from '@mergewise/shared';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { api } from './client.util';

const PROJECTS_KEY = ['projects'];

export const useProjectsQuery = () =>
  useQuery({
    queryKey: PROJECTS_KEY,
    queryFn: () => api<ProjectDto[]>('/projects'),
  });

export const useProjectQuery = (id: string) =>
  useQuery({
    queryKey: [...PROJECTS_KEY, id],
    queryFn: () => api<ProjectDto>(`/projects/${id}`),
  });

export const useScmProjectSearchQuery = (
  connectionId: string | null,
  search: string,
) =>
  useQuery({
    queryKey: ['scm-connections', connectionId, 'projects', search],
    queryFn: () =>
      api<ScmProjectDto[]>(
        `/scm-connections/${connectionId}/projects?search=${encodeURIComponent(search)}`,
      ),
    enabled: connectionId !== null,
    placeholderData: keepPreviousData,
  });

const useInvalidateProjects = () => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: PROJECTS_KEY });
};

export const useConnectProjectMutation = () =>
  useMutation({
    mutationFn: (body: ConnectProjectBody) =>
      api<ProjectDto>('/projects', { method: 'POST', body }),
    onSuccess: useInvalidateProjects(),
  });

export const useUpdateProjectMutation = () =>
  useMutation({
    mutationFn: ({ id, ...body }: UpdateProjectBody & { id: string }) =>
      api<ProjectDto>(`/projects/${id}`, { method: 'PATCH', body }),
    onSuccess: useInvalidateProjects(),
  });

export const useDeleteProjectMutation = () =>
  useMutation({
    mutationFn: (id: string) =>
      api<void>(`/projects/${id}`, { method: 'DELETE' }),
    onSuccess: useInvalidateProjects(),
  });
