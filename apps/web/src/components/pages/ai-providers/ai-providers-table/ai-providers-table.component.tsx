import {
  ActionIcon,
  Badge,
  Button,
  Group,
  Menu,
  Table,
  Text,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import { type AiProviderDto, isSubscriptionProvider } from '@mergewise/shared';
import { IconDots, IconPencil, IconTrash } from '@tabler/icons-react';

import {
  useDeleteAiProviderMutation,
  useTestAiProviderMutation,
} from '../../../../api';
import { AI_PROVIDER_KIND_INFO } from '../../../ai-provider-form';
import { describeAiProviderTest } from '../../../test-result-alert';

export type AiProvidersTableProps = {
  providers: AiProviderDto[];
  onEdit: (provider: AiProviderDto) => void;
};

export const AiProvidersTable = (props: AiProvidersTableProps) => {
  const { providers, onEdit } = props;
  const testProvider = useTestAiProviderMutation();
  const deleteProvider = useDeleteAiProviderMutation();

  const runTest = async (provider: AiProviderDto) => {
    const result = describeAiProviderTest(
      await testProvider.mutateAsync(provider.id),
    );
    notifications.show({
      color: result.ok ? 'green' : 'red',
      title: provider.name,
      message: result.message,
    });
  };

  const confirmDelete = (provider: AiProviderDto) =>
    modals.openConfirmModal({
      title: `Delete ${provider.name}?`,
      children: (
        <Text size="sm">Projects using it will stop getting reviews.</Text>
      ),
      labels: { confirm: 'Delete', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: () => deleteProvider.mutate(provider.id),
    });

  return (
    <Table.ScrollContainer minWidth={640}>
      <Table verticalSpacing="sm" highlightOnHover>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Name</Table.Th>
            <Table.Th>Provider</Table.Th>
            <Table.Th>Model</Table.Th>
            <Table.Th>Connection</Table.Th>
            <Table.Th w={140} />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {providers.map((provider) => (
            <Table.Tr key={provider.id}>
              <Table.Td>{provider.name}</Table.Td>
              <Table.Td>{AI_PROVIDER_KIND_INFO[provider.kind].label}</Table.Td>
              <Table.Td>
                <Text ff="monospace" size="sm">
                  {provider.model}
                </Text>
              </Table.Td>
              <Table.Td>
                <Badge
                  variant="light"
                  color={
                    (
                      isSubscriptionProvider(provider.kind)
                        ? provider.connectionStatus === 'connected'
                        : provider.hasApiKey
                    )
                      ? 'green'
                      : 'gray'
                  }
                >
                  {isSubscriptionProvider(provider.kind)
                    ? `OAuth: ${provider.connectionStatus.replaceAll('-', ' ')}`
                    : provider.hasApiKey
                      ? 'Stored'
                      : 'None'}
                </Badge>
              </Table.Td>
              <Table.Td>
                <Group gap="xs" justify="flex-end" wrap="nowrap">
                  <Button
                    size="xs"
                    variant="light"
                    loading={
                      testProvider.isPending &&
                      testProvider.variables === provider.id
                    }
                    onClick={() => runTest(provider)}
                  >
                    Test
                  </Button>
                  <Menu position="bottom-end">
                    <Menu.Target>
                      <ActionIcon
                        variant="subtle"
                        color="gray"
                        aria-label={`Actions for ${provider.name}`}
                      >
                        <IconDots size={16} />
                      </ActionIcon>
                    </Menu.Target>
                    <Menu.Dropdown>
                      <Menu.Item
                        leftSection={<IconPencil size={16} />}
                        onClick={() => onEdit(provider)}
                      >
                        Edit
                      </Menu.Item>
                      <Menu.Item
                        color="red"
                        leftSection={<IconTrash size={16} />}
                        onClick={() => confirmDelete(provider)}
                      >
                        Delete
                      </Menu.Item>
                    </Menu.Dropdown>
                  </Menu>
                </Group>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
};
