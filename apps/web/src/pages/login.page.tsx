import { Button, PasswordInput, Stack, TextInput } from '@mantine/core';
import { schemaResolver, useForm } from '@mantine/form';
import { type LoginBody, loginBodySchema } from '@mergewise/shared';
import {
  type Location,
  Navigate,
  useLocation,
  useNavigate,
} from 'react-router';

import { useLoginMutation, useSetupStatusQuery } from '../api';
import { AuthCard } from '../components/auth-card';

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const setup = useSetupStatusQuery();
  const login = useLoginMutation();
  const form = useForm<LoginBody>({
    initialValues: { email: '', password: '' },
    validate: schemaResolver(loginBodySchema, { sync: true }),
  });

  const submit = async (values: LoginBody) => {
    await login.mutateAsync(values);
    const from = (location.state as { from?: Location } | null)?.from;
    navigate(from?.pathname ?? '/', { replace: true });
  };

  if (setup.data?.needsSetup) return <Navigate to="/setup" replace />;

  return (
    <AuthCard title="Sign in">
      <form onSubmit={form.onSubmit(submit)}>
        <Stack>
          <TextInput
            label="Email"
            type="email"
            autoComplete="email"
            autoFocus
            {...form.getInputProps('email')}
          />
          <PasswordInput
            label="Password"
            autoComplete="current-password"
            {...form.getInputProps('password')}
          />
          <Button type="submit" loading={login.isPending} fullWidth>
            Sign in
          </Button>
        </Stack>
      </form>
    </AuthCard>
  );
}
