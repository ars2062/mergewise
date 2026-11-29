import {
  Accordion,
  Alert,
  Badge,
  Button,
  Group,
  Loader,
  SegmentedControl,
  Stack,
  Text,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { modals } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import {
  findUnknownVariables,
  PROMPT_VARIABLE_NAMES,
  type PromptEditorDto,
  type PromptKind,
  type PromptMode,
  type PromptScope,
  type PromptVersionDto,
} from '@mergewise/shared';
import { useState } from 'react';

import { usePromptQuery, useSavePromptMutation } from '../../api';
import { PromptCodeEditor } from '../prompt-code-editor';
import { PromptHistoryDrawer } from './prompt-history-drawer';
import { PromptPreviewModal } from './prompt-preview-modal';

export type PromptEditorProps = {
  kind: PromptKind;
  scope: PromptScope;
  /** Required for `project` scope. */
  projectId?: string;
  canEdit: boolean;
  canPreview: boolean;
};

const BELOW: Record<PromptScope, string> = {
  global: 'the built-in default',
  project: 'the global prompt (or the built-in default)',
};

type FormProps = PromptEditorProps & { data: PromptEditorDto };

const PromptEditorForm = (props: FormProps) => {
  const { kind, scope, projectId, canEdit, canPreview, data } = props;
  const layer = scope === 'global' ? data.global : data.project;
  const savePrompt = useSavePromptMutation();
  const [body, setBody] = useState(layer?.body ?? '');
  const [mode, setMode] = useState<PromptMode>(layer?.mode ?? 'append');
  const [isHistoryOpen, history] = useDisclosure();
  const [isPreviewOpen, preview] = useDisclosure();

  const unknown = findUnknownVariables(body, PROMPT_VARIABLE_NAMES);
  const hasOverride = Boolean(layer?.body);
  const isChanged =
    body !== (layer?.body ?? '') || mode !== (layer?.mode ?? 'append');
  const draftBody = body.trim() ? body : null;

  const save = async (nextBody: string | null) => {
    await savePrompt.mutateAsync({
      kind,
      scope,
      projectId,
      mode,
      body: nextBody,
    });
    notifications.show({
      color: 'green',
      message: nextBody === null ? 'Back to the default' : 'Prompt saved',
    });
  };

  const confirmReset = () =>
    modals.openConfirmModal({
      title: 'Reset to default?',
      children: (
        <Text size="sm">
          This override stops applying. It stays in the history, so you can load
          it again.
        </Text>
      ),
      labels: { confirm: 'Reset', cancel: 'Cancel' },
      onConfirm: () => save(null),
    });

  const copyDefault = () => {
    setBody(data.defaultBody);
    setMode('replace');
  };

  const restore = (version: PromptVersionDto) => {
    setBody(version.body ?? '');
    setMode(version.mode);
  };

  return (
    <Stack>
      <Group justify="space-between">
        <SegmentedControl
          value={mode}
          onChange={(value) => setMode(value as PromptMode)}
          disabled={!canEdit}
          data={[
            { value: 'append', label: 'Add to' },
            { value: 'replace', label: 'Replace' },
          ]}
        />
        {layer?.body ? (
          <Text size="sm" c="dimmed">
            Version {layer.version}
            {layer.authorName && ` by ${layer.authorName}`}
          </Text>
        ) : (
          <Badge variant="light" color="gray">
            No override
          </Badge>
        )}
      </Group>
      <Text size="sm" c="dimmed">
        {mode === 'append'
          ? `This text is added after ${BELOW[scope]}.`
          : `This text is used instead of ${BELOW[scope]}.`}{' '}
        Type <code>{'{{'}</code> to insert a variable.
      </Text>
      <PromptCodeEditor value={body} onChange={setBody} isReadOnly={!canEdit} />
      {unknown.length > 0 && (
        <Alert color="yellow" title="Unknown variables">
          {unknown.map((name) => `{{${name}}}`).join(', ')} won't be filled in.
          Saving is blocked until they're fixed.
        </Alert>
      )}
      <Group justify="space-between">
        <Group gap="xs">
          <Button variant="default" onClick={history.open}>
            History
          </Button>
          {canPreview && (
            <Button variant="default" onClick={preview.open}>
              Preview
            </Button>
          )}
          {canEdit && !body.trim() && (
            <Button variant="subtle" onClick={copyDefault}>
              Start from the default
            </Button>
          )}
        </Group>
        {canEdit && (
          <Group gap="xs">
            {hasOverride && (
              <Button variant="subtle" color="red" onClick={confirmReset}>
                Reset to default
              </Button>
            )}
            <Button
              onClick={() => save(draftBody)}
              disabled={!isChanged || unknown.length > 0}
              loading={savePrompt.isPending}
            >
              Save
            </Button>
          </Group>
        )}
      </Group>
      <Accordion variant="contained">
        <Accordion.Item value="default">
          <Accordion.Control>Built-in default</Accordion.Control>
          <Accordion.Panel>
            <PromptCodeEditor value={data.defaultBody} isReadOnly />
          </Accordion.Panel>
        </Accordion.Item>
      </Accordion>
      <PromptHistoryDrawer
        isOpen={isHistoryOpen}
        onClose={history.close}
        kind={kind}
        scope={scope}
        projectId={projectId}
        currentBody={body}
        onRestore={restore}
      />
      <PromptPreviewModal
        isOpen={isPreviewOpen}
        onClose={preview.close}
        kind={kind}
        projectId={projectId}
        draft={{ scope, mode, body: draftBody }}
      />
    </Stack>
  );
};

/**
 * Editor for one prompt layer (global or project): mode, body with variable autocomplete,
 * save, reset, history with diffs and preview against a real MR.
 */
export const PromptEditor = (props: PromptEditorProps) => {
  const { kind, scope, projectId } = props;
  const prompt = usePromptQuery(kind, projectId);
  if (!prompt.data) return <Loader />;
  const layer = scope === 'global' ? prompt.data.global : prompt.data.project;
  return (
    <PromptEditorForm
      key={`${kind}:${scope}:${layer?.version ?? 0}`}
      {...props}
      data={prompt.data}
    />
  );
};
