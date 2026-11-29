import { ActionIcon, Menu, Select, Table, Text } from '@mantine/core';
import { modals } from '@mantine/modals';
import { type Role, ROLES, type UserDto } from '@mergewise/shared';
import { IconDots, IconKey, IconTrash } from '@tabler/icons-react';

import {
  useCurrentUser,
  useDeleteUserMutation,
  useUpdateUserMutation,
} from '../../../../api';

export type UsersTableProps = {
  users: UserDto[];
  onSetPassword: (user: UserDto) => void;
};

const DATE_FORMAT = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export const UsersTable = (props: UsersTableProps) => {
  const { users, onSetPassword } = props;
  const me = useCurrentUser();
  const updateUser = useUpdateUserMutation();
  const deleteUser = useDeleteUserMutation();

  const changeRole = (user: UserDto, role: string | null) => {
    if (role && role !== user.role) {
      updateUser.mutate({ id: user.id, role: role as Role });
    }
  };

  const confirmDelete = (user: UserDto) =>
    modals.openConfirmModal({
      title: `Delete ${user.name}?`,
      children: (
        <Text size="sm">
          They lose access right away. This can't be undone.
        </Text>
      ),
      labels: { confirm: 'Delete', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: () => deleteUser.mutate(user.id),
    });

  return (
    <Table.ScrollContainer minWidth={600}>
      <Table verticalSpacing="sm" highlightOnHover>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Name</Table.Th>
            <Table.Th>Email</Table.Th>
            <Table.Th w={160}>Role</Table.Th>
            <Table.Th>Added</Table.Th>
            <Table.Th w={48} />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {users.map((user) => {
            const isMe = user.id === me.id;
            return (
              <Table.Tr key={user.id}>
                <Table.Td>
                  {user.name}
                  {isMe && (
                    <Text span c="dimmed" size="sm">
                      {' '}
                      (you)
                    </Text>
                  )}
                </Table.Td>
                <Table.Td>
                  {user.email}
                  {!user.hasPassword && (
                    <Text span c="dimmed" size="xs">
                      {' '}
                      · single sign-on only
                    </Text>
                  )}
                </Table.Td>
                <Table.Td>
                  <Select
                    size="xs"
                    data={[...ROLES]}
                    value={user.role}
                    allowDeselect={false}
                    disabled={isMe}
                    aria-label={`Role of ${user.name}`}
                    onChange={(role) => changeRole(user, role)}
                  />
                </Table.Td>
                <Table.Td>
                  {DATE_FORMAT.format(new Date(user.createdAt))}
                </Table.Td>
                <Table.Td>
                  <Menu position="bottom-end">
                    <Menu.Target>
                      <ActionIcon
                        variant="subtle"
                        color="gray"
                        aria-label={`Actions for ${user.name}`}
                      >
                        <IconDots size={16} />
                      </ActionIcon>
                    </Menu.Target>
                    <Menu.Dropdown>
                      <Menu.Item
                        leftSection={<IconKey size={16} />}
                        onClick={() => onSetPassword(user)}
                      >
                        Set password
                      </Menu.Item>
                      <Menu.Item
                        color="red"
                        leftSection={<IconTrash size={16} />}
                        disabled={isMe}
                        onClick={() => confirmDelete(user)}
                      >
                        Delete
                      </Menu.Item>
                    </Menu.Dropdown>
                  </Menu>
                </Table.Td>
              </Table.Tr>
            );
          })}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
};
