import {
  Badge,
  Button,
  Group,
  Loader,
  Radio,
  ScrollArea,
  Select,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import type { DeliveryMode, ProjectDto } from '@mergewise/shared';
import { IconSearch } from '@tabler/icons-react';
import { useState } from 'react';

import {
  useAiProvidersQuery,
  useConnectProjectMutation,
  useScmConnectionsQuery,
  useScmProjectSearchQuery,
} from '../../api';
import { DeliveryModeInput } from '../delivery-mode-input';

export type ConnectProjectFormProps = {
  onConnected: (project: ProjectDto) => void;
  onCancel?: () => void;
};

/**
 * Picks a GitLab project and connects it: saves it and registers the webhook.
 */
export const ConnectProjectForm = (props: ConnectProjectFormProps) => {
  const { onConnected, onCancel } = props;
  const connections = useScmConnectionsQuery();
  const providers = useAiProvidersQuery();
  const connect = useConnectProjectMutation();
  const [chosenConnectionId, setConnectionId] = useState<string | null>(null);
  const [chosenProviderId, setProviderId] = useState<string | null>();
  const [search, setSearch] = useState('');
  const [externalId, setExternalId] = useState<string | null>(null);
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>('draft');
  const [debouncedSearch] = useDebouncedValue(search, 300);

  const connectionId = chosenConnectionId ?? connections.data?.[0]?.id ?? null;
  const aiProviderId =
    chosenProviderId === undefined
      ? (providers.data?.[0]?.id ?? null)
      : chosenProviderId;
  const results = useScmProjectSearchQuery(connectionId, debouncedSearch);

  const changeConnection = (id: string | null) => {
    setConnectionId(id);
    setExternalId(null);
  };

  const submit = async () => {
    if (!connectionId || !externalId) return;
    onConnected(
      await connect.mutateAsync({
        scmConnectionId: connectionId,
        externalId,
        aiProviderId,
        deliveryMode,
      }),
    );
  };

  if (connections.data?.length === 0) {
    return (
      <Text c="dimmed" size="sm">
        Add a GitLab connection first (Settings → GitLab).
      </Text>
    );
  }

  return (
    <Stack>
      {(connections.data?.length ?? 0) > 1 && (
        <Select
          label="GitLab"
          data={connections.data?.map((c) => ({ value: c.id, label: c.name }))}
          value={connectionId}
          onChange={changeConnection}
          allowDeselect={false}
        />
      )}
      <TextInput
        label="Project"
        placeholder="Search projects the bot can see"
        leftSection={<IconSearch size={16} />}
        rightSection={results.isFetching ? <Loader size="xs" /> : null}
        value={search}
        onChange={(event) => setSearch(event.currentTarget.value)}
        data-autofocus
      />
      <Radio.Group value={externalId} onChange={setExternalId}>
        <ScrollArea.Autosize mah={240}>
          <Stack gap={6}>
            {results.data?.map((project) => (
              <Radio.Card
                key={project.externalId}
                value={project.externalId}
                disabled={project.isConnected}
                p="xs"
                radius="md"
                bd={
                  externalId === project.externalId
                    ? '1px solid var(--mantine-primary-color-filled)'
                    : undefined
                }
                bg={
                  externalId === project.externalId
                    ? 'var(--mantine-primary-color-light)'
                    : undefined
                }
              >
                <Group justify="space-between" wrap="nowrap">
                  <Group wrap="nowrap">
                    <Radio.Indicator />
                    <Text size="sm" truncate>
                      {project.pathWithNamespace}
                    </Text>
                  </Group>
                  {project.isConnected && (
                    <Badge size="xs" variant="light">
                      Connected
                    </Badge>
                  )}
                </Group>
              </Radio.Card>
            ))}
            {results.data?.length === 0 && (
              <Text c="dimmed" size="sm">
                No projects found. The bot user must be a member of the project,
                with at least the Developer role.
              </Text>
            )}
          </Stack>
        </ScrollArea.Autosize>
      </Radio.Group>
      <Select
        label="AI provider"
        placeholder="Add one under Settings → AI providers"
        data={providers.data?.map((p) => ({ value: p.id, label: p.name }))}
        value={aiProviderId}
        onChange={setProviderId}
        clearable
      />
      <DeliveryModeInput value={deliveryMode} onChange={setDeliveryMode} />
      <Group justify="flex-end">
        {onCancel && (
          <Button variant="default" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button
          onClick={submit}
          disabled={!externalId}
          loading={connect.isPending}
        >
          Connect project
        </Button>
      </Group>
    </Stack>
  );
};
