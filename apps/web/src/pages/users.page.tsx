import { Button, Group, Loader, Paper, Stack, Title } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import type { UserDto } from '@mergewise/shared';
import { IconPlus } from '@tabler/icons-react';
import { useState } from 'react';

import { useUsersQuery } from '../api';
import {
  SetPasswordModal,
  UserFormModal,
  UsersTable,
} from '../components/pages/users';

export default function UsersPage() {
  const users = useUsersQuery();
  const [isAddOpen, addModal] = useDisclosure();
  const [passwordUser, setPasswordUser] = useState<UserDto | null>(null);
  const closePasswordModal = () => setPasswordUser(null);

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2}>Users</Title>
        <Button leftSection={<IconPlus size={16} />} onClick={addModal.open}>
          Add user
        </Button>
      </Group>
      <Paper withBorder radius="md" p="xs">
        {users.data ? (
          <UsersTable users={users.data} onSetPassword={setPasswordUser} />
        ) : (
          <Loader m="md" />
        )}
      </Paper>
      <UserFormModal isOpen={isAddOpen} onClose={addModal.close} />
      <SetPasswordModal user={passwordUser} onClose={closePasswordModal} />
    </Stack>
  );
}
