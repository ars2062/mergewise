import {
  Button,
  Group,
  Loader,
  Modal,
  Paper,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import type { ScmConnectionDto } from '@mergewise/shared';
import { IconPlus } from '@tabler/icons-react';
import { useState } from 'react';

import { useScmConnectionsQuery } from '../api';
import { EmptyState } from '../components/empty-state';
import { ScmConnectionsTable } from '../components/pages/scm-connections';
import { ScmConnectionForm } from '../components/scm-connection-form';

export default function ScmConnectionsPage() {
  const connections = useScmConnectionsQuery();
  const [editing, setEditing] = useState<ScmConnectionDto | 'new' | null>(null);
  const close = () => setEditing(null);
  const openNew = () => setEditing('new');
  const connection = editing === 'new' ? undefined : (editing ?? undefined);

  return (
    <Stack>
      <Group justify="space-between">
        <Stack gap={0}>
          <Title order={2}>GitLab connections</Title>
          <Text c="dimmed" size="sm">
            GitLab instances and the bot user that comments on merge requests.
          </Text>
        </Stack>
        <Button leftSection={<IconPlus size={16} />} onClick={openNew}>
          Add connection
        </Button>
      </Group>
      <Paper withBorder radius="md" p="xs">
        {!connections.data && <Loader m="md" />}
        {connections.data?.length === 0 && (
          <EmptyState
            title="No GitLab connections yet"
            description="Create a bot user on your GitLab, give it a token with the api scope, and add it here."
            action={<Button onClick={openNew}>Add connection</Button>}
          />
        )}
        {!!connections.data?.length && (
          <ScmConnectionsTable
            connections={connections.data}
            onEdit={setEditing}
          />
        )}
      </Paper>
      <Modal
        opened={editing !== null}
        onClose={close}
        title={connection ? `Edit ${connection.name}` : 'Add GitLab connection'}
      >
        <ScmConnectionForm
          key={connection?.id ?? 'new'}
          connection={connection}
          onSaved={close}
          onCancel={close}
        />
      </Modal>
    </Stack>
  );
}
