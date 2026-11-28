import {
  ActionIcon,
  Button,
  CopyButton,
  Group,
  Select,
  Stack,
  Switch,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import type { DeliveryMode, ProjectDto } from '@mergewise/shared';
import { IconCheck, IconCopy } from '@tabler/icons-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';

import {
  useAiProvidersQuery,
  useDeleteProjectMutation,
  useUpdateProjectMutation,
} from '../../../../api';
import { DeliveryModeInput } from '../../../delivery-mode-input';

export type GeneralSettingsProps = {
  project: ProjectDto;
  canEdit: boolean;
};

export const GeneralSettings = (props: GeneralSettingsProps) => {
  const { project, canEdit } = props;
  const navigate = useNavigate();
  const providers = useAiProvidersQuery();
  const updateProject = useUpdateProjectMutation();
  const deleteProject = useDeleteProjectMutation();
  const [aiProviderId, setAiProviderId] = useState(
    project.aiProvider?.id ?? null,
  );
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>(
    project.deliveryMode,
  );
  const [isEnabled, setIsEnabled] = useState(project.isEnabled);

  const save = async () => {
    await updateProject.mutateAsync({
      id: project.id,
      aiProviderId,
      deliveryMode,
      isEnabled,
    });
    notifications.show({ color: 'green', message: 'Settings saved' });
  };

  const disconnect = async () => {
    await deleteProject.mutateAsync(project.id);
    navigate('/projects', { replace: true });
  };

  const confirmDisconnect = () =>
    modals.openConfirmModal({
      title: `Disconnect ${project.pathWithNamespace}?`,
      children: (
        <Text size="sm">
          The webhook is removed from GitLab and its merge requests stop getting
          reviewed. Comments already posted stay.
        </Text>
      ),
      labels: { confirm: 'Disconnect', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: disconnect,
    });

  return (
    <Stack maw={560}>
      <Switch
        label="Review merge requests"
        description="Pause to stop reacting to webhooks without disconnecting."
        checked={isEnabled}
        onChange={(event) => setIsEnabled(event.currentTarget.checked)}
        disabled={!canEdit}
      />
      <Select
        label="AI provider"
        placeholder="None: nothing gets reviewed"
        data={
          providers.data?.map((p) => ({ value: p.id, label: p.name })) ?? []
        }
        value={aiProviderId}
        onChange={setAiProviderId}
        clearable
        disabled={!canEdit || !providers.data}
      />
      <DeliveryModeInput value={deliveryMode} onChange={setDeliveryMode} />
      <TextInput
        label="Webhook URL"
        description="Added to the GitLab project when it was connected."
        value={project.webhookUrl}
        readOnly
        rightSection={
          <CopyButton value={project.webhookUrl}>
            {({ copied, copy }) => (
              <Tooltip label={copied ? 'Copied' : 'Copy'}>
                <ActionIcon
                  variant="subtle"
                  onClick={copy}
                  aria-label="Copy webhook URL"
                >
                  {copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
                </ActionIcon>
              </Tooltip>
            )}
          </CopyButton>
        }
      />
      {canEdit && (
        <Group justify="space-between" mt="md">
          <Button variant="subtle" color="red" onClick={confirmDisconnect}>
            Disconnect project
          </Button>
          <Button onClick={save} loading={updateProject.isPending}>
            Save
          </Button>
        </Group>
      )}
    </Stack>
  );
};
