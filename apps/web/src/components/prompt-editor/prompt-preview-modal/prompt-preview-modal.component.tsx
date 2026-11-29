import {
  Badge,
  Button,
  Group,
  Modal,
  NumberInput,
  Select,
  Stack,
  Text,
} from '@mantine/core';
import type { PromptKind, PromptMode, PromptScope } from '@mergewise/shared';
import { useState } from 'react';

import { usePreviewPromptMutation, useProjectsQuery } from '../../../api';
import { PromptCodeEditor } from '../../prompt-code-editor';

export type PromptPreviewModalProps = {
  isOpen: boolean;
  onClose: () => void;
  kind: PromptKind;
  /** Fixed for project prompts; picked in the modal for global ones. */
  projectId?: string;
  draft: { scope: PromptScope; mode: PromptMode; body: string | null };
};

/**
 * Renders the prompt, including the unsaved draft, for a real merge request.
 */
export const PromptPreviewModal = (props: PromptPreviewModalProps) => {
  const { isOpen, onClose, kind, projectId: fixedProjectId, draft } = props;
  const projects = useProjectsQuery();
  const preview = usePreviewPromptMutation();
  const [chosenProjectId, setProjectId] = useState<string | null>(null);
  const [mrIid, setMrIid] = useState<number | string>('');
  const projectId =
    fixedProjectId ?? chosenProjectId ?? projects.data?.[0]?.id ?? null;
  const canRun = projectId !== null && Number(mrIid) > 0;

  const run = () => {
    if (!projectId) return;
    preview.mutate({ kind, projectId, mrIid: Number(mrIid), draft });
  };

  return (
    <Modal
      opened={isOpen}
      onClose={onClose}
      title="Preview against a merge request"
      size="xl"
    >
      <Stack>
        <Group align="flex-end">
          {!fixedProjectId && (
            <Select
              label="Project"
              data={projects.data?.map((p) => ({
                value: p.id,
                label: p.pathWithNamespace,
              }))}
              value={projectId}
              onChange={setProjectId}
              allowDeselect={false}
              style={{ flex: 1 }}
            />
          )}
          <NumberInput
            label="MR number"
            placeholder="12"
            min={1}
            value={mrIid}
            onChange={setMrIid}
            w={140}
          />
          <Button onClick={run} disabled={!canRun} loading={preview.isPending}>
            Preview
          </Button>
        </Group>
        {projects.data?.length === 0 && !fixedProjectId && (
          <Text c="dimmed" size="sm">
            Connect a project first to preview against one of its MRs.
          </Text>
        )}
        {preview.data && (
          <Stack gap="xs">
            <Group gap="xs">
              <Text size="sm" c="dimmed">
                Made of:
              </Text>
              {preview.data.sources.map((source) => (
                <Badge key={source} variant="light">
                  {source}
                </Badge>
              ))}
            </Group>
            <PromptCodeEditor value={preview.data.prompt} isReadOnly />
          </Stack>
        )}
      </Stack>
    </Modal>
  );
};
