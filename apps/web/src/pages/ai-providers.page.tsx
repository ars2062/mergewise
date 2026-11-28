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
import type { AiProviderDto } from '@mergewise/shared';
import { IconPlus } from '@tabler/icons-react';
import { useState } from 'react';

import { useAiProvidersQuery } from '../api';
import { AiProviderForm } from '../components/ai-provider-form';
import { EmptyState } from '../components/empty-state';
import { AiProvidersTable } from '../components/pages/ai-providers';

export default function AiProvidersPage() {
  const providers = useAiProvidersQuery();
  const [editing, setEditing] = useState<AiProviderDto | 'new' | null>(null);
  const close = () => setEditing(null);
  const openNew = () => setEditing('new');
  const provider = editing === 'new' ? undefined : (editing ?? undefined);

  return (
    <Stack>
      <Group justify="space-between">
        <Stack gap={0}>
          <Title order={2}>AI providers</Title>
          <Text c="dimmed" size="sm">
            Models that write the reviews. Each project picks one.
          </Text>
        </Stack>
        <Button leftSection={<IconPlus size={16} />} onClick={openNew}>
          Add provider
        </Button>
      </Group>
      <Paper withBorder radius="md" p="xs">
        {!providers.data && <Loader m="md" />}
        {providers.data?.length === 0 && (
          <EmptyState
            title="No AI providers yet"
            description="Add one to start reviewing. LiteLLM or any OpenAI-compatible server works, as do OpenAI, Azure, Anthropic, Gemini and Bedrock."
            action={<Button onClick={openNew}>Add provider</Button>}
          />
        )}
        {!!providers.data?.length && (
          <AiProvidersTable providers={providers.data} onEdit={setEditing} />
        )}
      </Paper>
      <Modal
        opened={editing !== null}
        onClose={close}
        title={provider ? `Edit ${provider.name}` : 'Add AI provider'}
      >
        <AiProviderForm
          key={provider?.id ?? 'new'}
          provider={provider}
          onSaved={close}
          onCancel={close}
        />
      </Modal>
    </Stack>
  );
}
