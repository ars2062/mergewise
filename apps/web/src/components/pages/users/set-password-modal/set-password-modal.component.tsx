import { Button, Group, Modal, PasswordInput, Stack } from '@mantine/core';
import { schemaResolver, useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { passwordSchema, type UserDto } from '@mergewise/shared';
import { z } from 'zod';

import { useUpdateUserMutation } from '../../../../api';

export type SetPasswordModalProps = {
  user: UserDto | null;
  onClose: () => void;
};

const schema = z.object({ password: passwordSchema });

export const SetPasswordModal = (props: SetPasswordModalProps) => {
  const { user, onClose } = props;
  const updateUser = useUpdateUserMutation();
  const form = useForm({
    initialValues: { password: '' },
    validate: schemaResolver(schema, { sync: true }),
  });

  const close = () => {
    form.reset();
    onClose();
  };

  const submit = async (values: { password: string }) => {
    if (!user) return;
    await updateUser.mutateAsync({ id: user.id, password: values.password });
    notifications.show({
      color: 'green',
      message: `Password changed. ${user.name} was signed out everywhere.`,
    });
    close();
  };

  return (
    <Modal
      opened={user !== null}
      onClose={close}
      title={`Set a new password for ${user?.name ?? ''}`}
    >
      <form onSubmit={form.onSubmit(submit)}>
        <Stack>
          <PasswordInput
            label="New password"
            autoComplete="new-password"
            data-autofocus
            {...form.getInputProps('password')}
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" loading={updateUser.isPending}>
              Save
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
};
