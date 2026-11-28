import {
  Button,
  Group,
  Modal,
  PasswordInput,
  Select,
  Stack,
  TextInput,
} from '@mantine/core';
import { schemaResolver, useForm } from '@mantine/form';
import {
  type CreateUserBody,
  createUserBodySchema,
  ROLES,
} from '@mergewise/shared';

import { useCreateUserMutation } from '../../../../api';

export type UserFormModalProps = {
  isOpen: boolean;
  onClose: () => void;
};

const INITIAL_VALUES: CreateUserBody = {
  name: '',
  email: '',
  password: '',
  role: 'viewer',
};

export const UserFormModal = (props: UserFormModalProps) => {
  const { isOpen, onClose } = props;
  const createUser = useCreateUserMutation();
  const form = useForm<CreateUserBody>({
    initialValues: INITIAL_VALUES,
    validate: schemaResolver(createUserBodySchema, { sync: true }),
  });

  const close = () => {
    form.reset();
    onClose();
  };

  const submit = async (values: CreateUserBody) => {
    await createUser.mutateAsync(values);
    close();
  };

  return (
    <Modal opened={isOpen} onClose={close} title="Add user">
      <form onSubmit={form.onSubmit(submit)}>
        <Stack>
          <TextInput
            label="Name"
            data-autofocus
            {...form.getInputProps('name')}
          />
          <TextInput
            label="Email"
            type="email"
            {...form.getInputProps('email')}
          />
          <PasswordInput
            label="Password"
            description="Share it with them; they can't reset it themselves yet."
            autoComplete="new-password"
            {...form.getInputProps('password')}
          />
          <Select
            label="Role"
            data={[...ROLES]}
            allowDeselect={false}
            {...form.getInputProps('role')}
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" loading={createUser.isPending}>
              Add user
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
};
