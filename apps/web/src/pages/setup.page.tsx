import { Button, PasswordInput, Stack, TextInput } from '@mantine/core';
import { schemaResolver, useForm } from '@mantine/form';
import { type SetupBody, setupBodySchema } from '@mergewise/shared';
import { Navigate, useNavigate } from 'react-router';

import { useSetupMutation, useSetupStatusQuery } from '../api';
import { AuthCard } from '../components/auth-card';

export default function SetupPage() {
  const navigate = useNavigate();
  const status = useSetupStatusQuery();
  const setup = useSetupMutation();
  const form = useForm<SetupBody>({
    initialValues: { name: '', email: '', password: '' },
    validate: schemaResolver(setupBodySchema, { sync: true }),
  });

  const submit = async (values: SetupBody) => {
    await setup.mutateAsync(values);
    navigate('/', { replace: true });
  };

  if (status.data && !status.data.needsSetup && !setup.isSuccess) {
    return <Navigate to="/login" replace />;
  }

  return (
    <AuthCard
      title="Welcome"
      description="Create the admin account. You can invite the rest of your team afterwards."
    >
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
          <Button type="submit" loading={setup.isPending} fullWidth>
            Create admin
          </Button>
        </Stack>
      </form>
    </AuthCard>
  );
}
