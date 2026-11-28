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
import type { ScmConnectionDto } from '@mergewise/shared';
import { IconDots, IconPencil, IconTrash } from '@tabler/icons-react';

import {
  useDeleteScmConnectionMutation,
  useTestScmConnectionMutation,
} from '../../../../api';
import { describeScmConnectionTest } from '../../../test-result-alert';

export type ScmConnectionsTableProps = {
  connections: ScmConnectionDto[];
  onEdit: (connection: ScmConnectionDto) => void;
};

export const ScmConnectionsTable = (props: ScmConnectionsTableProps) => {
  const { connections, onEdit } = props;
  const testConnection = useTestScmConnectionMutation();
  const deleteConnection = useDeleteScmConnectionMutation();

  const runTest = async (connection: ScmConnectionDto) => {
    const result = describeScmConnectionTest(
      await testConnection.mutateAsync(connection.id),
    );
    notifications.show({
      color: result.ok ? 'green' : 'red',
      title: connection.name,
      message: result.message,
    });
  };

  const confirmDelete = (connection: ScmConnectionDto) =>
    modals.openConfirmModal({
      title: `Delete ${connection.name}?`,
      children: (
        <Text size="sm">
          Projects on this GitLab will stop getting reviews.
        </Text>
      ),
      labels: { confirm: 'Delete', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: () => deleteConnection.mutate(connection.id),
    });

  return (
    <Table.ScrollContainer minWidth={640}>
      <Table verticalSpacing="sm" highlightOnHover>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Name</Table.Th>
            <Table.Th>URL</Table.Th>
            <Table.Th>Bot user</Table.Th>
            <Table.Th w={140} />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {connections.map((connection) => (
            <Table.Tr key={connection.id}>
              <Table.Td>{connection.name}</Table.Td>
              <Table.Td>{connection.baseUrl}</Table.Td>
              <Table.Td>
                {connection.botUsername ? (
                  `@${connection.botUsername}`
                ) : (
                  <Badge variant="light" color="yellow">
                    Not tested
                  </Badge>
                )}
              </Table.Td>
              <Table.Td>
                <Group gap="xs" justify="flex-end" wrap="nowrap">
                  <Button
                    size="xs"
                    variant="light"
                    loading={
                      testConnection.isPending &&
                      testConnection.variables === connection.id
                    }
                    onClick={() => runTest(connection)}
                  >
                    Test
                  </Button>
                  <Menu position="bottom-end">
                    <Menu.Target>
                      <ActionIcon
                        variant="subtle"
                        color="gray"
                        aria-label={`Actions for ${connection.name}`}
                      >
                        <IconDots size={16} />
                      </ActionIcon>
                    </Menu.Target>
                    <Menu.Dropdown>
                      <Menu.Item
                        leftSection={<IconPencil size={16} />}
                        onClick={() => onEdit(connection)}
                      >
                        Edit
                      </Menu.Item>
                      <Menu.Item
                        color="red"
                        leftSection={<IconTrash size={16} />}
                        onClick={() => confirmDelete(connection)}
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
