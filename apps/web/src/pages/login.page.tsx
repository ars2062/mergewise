import { Alert, Button, PasswordInput, Stack, TextInput } from '@mantine/core';
import { schemaResolver, useForm } from '@mantine/form';
import { type LoginBody, loginBodySchema } from '@mergewise/shared';
import {
  type Location,
  Navigate,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router';

import { useLoginMutation, useSetupStatusQuery } from '../api';
import { AuthCard } from '../components/auth-card';
import { SsoButtons } from '../components/sso-buttons';

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const ssoError = searchParams.get('error');
  const returnTo =
    (location.state as { from?: Location } | null)?.from?.pathname ?? '/';
  const setup = useSetupStatusQuery();
  const login = useLoginMutation();
  const form = useForm<LoginBody>({
    initialValues: { email: '', password: '' },
    validate: schemaResolver(loginBodySchema, { sync: true }),
  });

  const submit = async (values: LoginBody) => {
    await login.mutateAsync(values);
    navigate(returnTo, { replace: true });
  };

  if (setup.data?.needsSetup) return <Navigate to="/setup" replace />;

  return (
    <AuthCard title="Sign in">
      {ssoError && (
        <Alert color="red" title="Could not sign in">
          {ssoError}
        </Alert>
      )}
      <SsoButtons returnTo={returnTo} />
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
