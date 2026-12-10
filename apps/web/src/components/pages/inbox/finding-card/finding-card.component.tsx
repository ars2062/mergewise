import {
  Badge,
  Button,
  Checkbox,
  Group,
  Modal,
  Paper,
  Select,
  Stack,
  Text,
  Textarea,
} from '@mantine/core';
import {
  type FindingDto,
  type MemoryContent,
  REVIEW_TAGS,
  type ReviewTag,
} from '@mergewise/shared';
import { useState } from 'react';

import {
  useCreateMemoryMutation,
  useUpdateFindingMutation,
} from '../../../../api';
import { DiffSnippet } from '../../../diff-snippet';
import { MemoryEditor } from '../../../memory-editor';

export type FindingCardProps = {
  finding: FindingDto;
  projectId: string;
  isSelected: boolean;
  onSelectedChange: (isSelected: boolean) => void;
  canEdit: boolean;
};

const TAG_OPTIONS = REVIEW_TAGS.map((t) => ({
  value: t.tag,
  label: `${t.tag}:`,
}));

const anchorLabel = (finding: FindingDto) => {
  if (!finding.anchor) return 'General note';
  const line = finding.anchor.line ?? finding.anchor.oldLine;
  return `${finding.anchor.path}:${line}${finding.anchor.line ? '' : ' (deleted line)'}`;
};

/**
 * One inbox finding: select it, change its tag and edit its text. Edits save on change of tag
 * and when the text field loses focus.
 */
export const FindingCard = (props: FindingCardProps) => {
  const { finding, projectId, isSelected, onSelectedChange, canEdit } = props;
  const createMemory = useCreateMemoryMutation(projectId);
  const [isSavingMemory, setIsSavingMemory] = useState(false);
  const saveMemory = async (content: MemoryContent) => {
    await createMemory.mutateAsync({ ...content, findingId: finding.id });
    setIsSavingMemory(false);
  };
  const updateFinding = useUpdateFindingMutation();
  const [text, setText] = useState(finding.text);

  const changeTag = (tag: string | null) => {
    if (tag && tag !== finding.tag) {
      updateFinding.mutate({ id: finding.id, tag: tag as ReviewTag });
    }
  };

  const saveText = () => {
    const trimmed = text.trim();
    if (trimmed && trimmed !== finding.text) {
      updateFinding.mutate({ id: finding.id, text: trimmed });
    }
  };

  return (
    <Paper withBorder p="sm" radius="md" opacity={isSelected ? 1 : 0.6}>
      <Group align="flex-start" wrap="nowrap">
        <Checkbox
          mt={6}
          checked={isSelected}
          onChange={(event) => onSelectedChange(event.currentTarget.checked)}
          disabled={!canEdit || finding.state === 'rejected'}
          aria-label={`Post this finding on ${anchorLabel(finding)}`}
        />
        <Stack gap="xs" style={{ flex: 1, minWidth: 0 }}>
          {finding.state === 'rejected' && (
            <Group>
              <Badge color="gray">Dismissed</Badge>
              {canEdit && (
                <Button
                  size="xs"
                  variant="light"
                  onClick={() => setIsSavingMemory(true)}
                >
                  Save as memory
                </Button>
              )}
            </Group>
          )}
          <Group gap="xs">
            <Select
              size="xs"
              w={130}
              data={TAG_OPTIONS}
              value={finding.tag}
              onChange={changeTag}
              allowDeselect={false}
              disabled={!canEdit || finding.state === 'rejected'}
              aria-label="Tag"
            />
            <Text size="sm" ff="monospace" c="dimmed" truncate>
              {anchorLabel(finding)}
            </Text>
          </Group>
          {finding.context && <DiffSnippet diff={finding.context} />}
          <Textarea
            autosize
            minRows={2}
            value={text}
            onChange={(event) => setText(event.currentTarget.value)}
            onBlur={saveText}
            readOnly={!canEdit || finding.state === 'rejected'}
            aria-label="Comment text"
          />
        </Stack>
      </Group>
      <Modal
        opened={isSavingMemory}
        onClose={() => setIsSavingMemory(false)}
        title="Remember why this finding was wrong"
      >
        <MemoryEditor
          initialValues={{
            title: '',
            explanation: '',
            paths: finding.anchor ? [finding.anchor.path] : [],
          }}
          isPending={createMemory.isPending}
          onSave={saveMemory}
          onCancel={() => setIsSavingMemory(false)}
        />
      </Modal>
    </Paper>
  );
};
