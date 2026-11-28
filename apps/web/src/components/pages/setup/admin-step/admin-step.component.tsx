import { Button, PasswordInput, Stack, TextInput } from '@mantine/core';
import { schemaResolver, useForm } from '@mantine/form';
import { type SetupBody, setupBodySchema } from '@mergewise/shared';

import { useSetupMutation } from '../../../../api';

export type AdminStepProps = {
  onDone: () => void;
};

export const AdminStep = (props: AdminStepProps) => {
  const { onDone } = props;
  const setup = useSetupMutation();
  const form = useForm<SetupBody>({
    initialValues: { name: '', email: '', password: '' },
    validate: schemaResolver(setupBodySchema, { sync: true }),
  });

  const submit = async (values: SetupBody) => {
    await setup.mutateAsync(values);
    onDone();
  };

  return (
    <form onSubmit={form.onSubmit(submit)}>
      <Stack>
        <TextInput
          label="Name"
          autoComplete="name"
          autoFocus
          {...form.getInputProps('name')}
        />
        <TextInput
          label="Email"
          type="email"
          autoComplete="email"
          {...form.getInputProps('email')}
        />
        <PasswordInput
          label="Password"
          description="At least 12 characters"
          autoComplete="new-password"
          {...form.getInputProps('password')}
        />
        <Button type="submit" loading={setup.isPending}>
          Create admin
        </Button>
      </Stack>
    </form>
  );
};
