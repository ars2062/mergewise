import type {
  AuditLogDto,
  InstallCodePluginBody,
  InstallSkillPackBody,
  PluginDto,
  PluginsDto,
  ProjectSkillDto,
  SetSkillModeBody,
  UpdatePluginBody,
} from '@mergewise/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from './client.util';

const PLUGINS_KEY = ['plugins'];

export const usePluginsQuery = () =>
  useQuery({
    queryKey: PLUGINS_KEY,
    queryFn: () => api<PluginsDto>('/plugins'),
  });

export const useProjectSkillsQuery = (projectId: string) =>
  useQuery({
    queryKey: [...PLUGINS_KEY, 'project', projectId],
    queryFn: () => api<ProjectSkillDto[]>(`/projects/${projectId}/skills`),
  });

export const useAuditLogQuery = () =>
  useQuery({
    queryKey: ['audit-log'],
    queryFn: () => api<AuditLogDto[]>('/audit-log'),
  });

const useInvalidatePlugins = () => {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: PLUGINS_KEY });
    void queryClient.invalidateQueries({ queryKey: ['audit-log'] });
  };
};

export const useInstallSkillPackMutation = () =>
  useMutation({
    mutationFn: (body: InstallSkillPackBody) =>
      api<PluginDto>('/plugins/skill-packs', { method: 'POST', body }),
    onSuccess: useInvalidatePlugins(),
  });

export const useInstallPresetMutation = () =>
  useMutation({
    mutationFn: (presetId: string) =>
      api<PluginDto>(`/plugins/presets/${presetId}`, { method: 'POST' }),
    onSuccess: useInvalidatePlugins(),
  });

export const useInstallCodePluginMutation = () =>
  useMutation({
    mutationFn: (body: InstallCodePluginBody) =>
      api<PluginDto>('/plugins/code', { method: 'POST', body }),
    onSuccess: useInvalidatePlugins(),
  });

export const useUpdatePluginSourceMutation = () =>
  useMutation({
    mutationFn: (id: string) =>
      api<PluginDto>(`/plugins/${id}/update`, { method: 'POST' }),
    onSuccess: useInvalidatePlugins(),
  });

export const useUpdatePluginMutation = () =>
  useMutation({
    mutationFn: ({ id, ...body }: UpdatePluginBody & { id: string }) =>
      api<PluginDto>(`/plugins/${id}`, { method: 'PATCH', body }),
    onSuccess: useInvalidatePlugins(),
  });

export const useDeletePluginMutation = () =>
  useMutation({
    mutationFn: (id: string) =>
      api<void>(`/plugins/${id}`, { method: 'DELETE' }),
    onSuccess: useInvalidatePlugins(),
  });

export const useSetSkillModeMutation = () =>
  useMutation({
    mutationFn: ({
      skillId,
      ...body
    }: SetSkillModeBody & { skillId: string }) =>
      api<void>(`/skills/${skillId}/mode`, { method: 'PUT', body }),
    onSuccess: useInvalidatePlugins(),
  });
