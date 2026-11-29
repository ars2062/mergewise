import {
  Badge,
  Button,
  Drawer,
  Group,
  Loader,
  NavLink,
  Stack,
  Text,
} from '@mantine/core';
import type {
  PromptKind,
  PromptScope,
  PromptVersionDto,
} from '@mergewise/shared';
import { useState } from 'react';

import { usePromptHistoryQuery } from '../../../api';
import { PromptCodeEditor } from '../../prompt-code-editor';

export type PromptHistoryDrawerProps = {
  isOpen: boolean;
  onClose: () => void;
  kind: PromptKind;
  scope: PromptScope;
  projectId?: string;
  /** The editor's text, compared with the selected version. */
  currentBody: string;
  onRestore: (version: PromptVersionDto) => void;
};

const DATE_FORMAT = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/**
 * Lists saved versions and shows what changed between one and the editor's text.
 */
export const PromptHistoryDrawer = (props: PromptHistoryDrawerProps) => {
  const { isOpen, onClose, kind, scope, projectId, currentBody, onRestore } =
    props;
  const history = usePromptHistoryQuery(kind, scope, projectId, isOpen);
  const [selected, setSelected] = useState<PromptVersionDto | null>(null);

  const restore = () => {
    if (!selected) return;
    onRestore(selected);
    onClose();
  };

  return (
    <Drawer
      opened={isOpen}
      onClose={onClose}
      title="Version history"
      position="right"
      size="xl"
    >
      <Stack>
        {!history.data && <Loader />}
        {history.data?.length === 0 && (
          <Text c="dimmed" size="sm">
            Nothing saved yet. The built-in default applies.
          </Text>
        )}
        {history.data?.map((version) => (
          <NavLink
            key={version.id}
            active={selected?.id === version.id}
            onClick={() => setSelected(version)}
            label={
              <Group gap="xs">
                <Text size="sm" fw={500}>
                  Version {version.version}
                </Text>
                {version.body === null ? (
                  <Badge size="xs" variant="light" color="gray">
                    Reset to default
                  </Badge>
                ) : (
                  <Badge size="xs" variant="light">
                    {version.mode}
                  </Badge>
                )}
              </Group>
            }
            description={`${version.authorName ?? 'Deleted user'} · ${DATE_FORMAT.format(new Date(version.createdAt))}`}
          />
        ))}
        {selected && (
          <Stack gap="xs">
            <Text size="sm" c="dimmed">
              Changes from version {selected.version} to the editor's text:
            </Text>
            <PromptCodeEditor
              value={currentBody}
              compareTo={selected.body ?? ''}
              isReadOnly
              height="360px"
            />
            <Group justify="flex-end">
              <Button variant="light" onClick={restore}>
                Load version {selected.version} into the editor
              </Button>
            </Group>
          </Stack>
        )}
      </Stack>
    </Drawer>
  );
};
