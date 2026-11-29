import type {
  PreviewPromptBody,
  PromptEditorDto,
  PromptKind,
  PromptPreviewDto,
  PromptScope,
  PromptVersionDto,
  SavePromptBody,
} from '@mergewise/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from './client.util';

const PROMPTS_KEY = ['prompts'];

export const usePromptQuery = (kind: PromptKind, projectId?: string) =>
  useQuery({
    queryKey: [...PROMPTS_KEY, kind, projectId ?? 'global'],
    queryFn: () =>
      api<PromptEditorDto>(
        `/prompts/${kind}${projectId ? `?projectId=${projectId}` : ''}`,
      ),
  });

export const usePromptHistoryQuery = (
  kind: PromptKind,
  scope: PromptScope,
  projectId: string | undefined,
  isEnabled: boolean,
) =>
  useQuery({
    queryKey: [...PROMPTS_KEY, kind, projectId ?? 'global', 'history', scope],
    queryFn: () =>
      api<PromptVersionDto[]>(
        `/prompts/${kind}/history?scope=${scope}${projectId ? `&projectId=${projectId}` : ''}`,
      ),
    enabled: isEnabled,
  });

export const useSavePromptMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SavePromptBody) =>
      api<PromptVersionDto>('/prompts', { method: 'PUT', body }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: PROMPTS_KEY }),
  });
};

export const usePreviewPromptMutation = () =>
  useMutation({
    mutationFn: (body: PreviewPromptBody) =>
      api<PromptPreviewDto>('/prompts/preview', { method: 'POST', body }),
  });
