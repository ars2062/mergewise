import { Center, Loader, Text, Title } from '@mantine/core';
import { hasRole, type Role } from '@mergewise/shared';
import { Navigate, Outlet, useLocation } from 'react-router';

import { ApiError, useMeQuery, useSetupStatusQuery } from '../../api';

export type RequireAuthProps = {
  role?: Role;
};

/**
 * Renders the child routes for a signed-in user with at least `role`.
 * Redirects to `/setup` on a fresh install and to `/login` without a session.
 */
export const RequireAuth = (props: RequireAuthProps) => {
  const { role = 'viewer' } = props;
  const location = useLocation();
  const setup = useSetupStatusQuery();
  const me = useMeQuery();

  if (setup.data?.needsSetup) return <Navigate to="/setup" replace />;
  if (me.error instanceof ApiError && me.error.status === 401) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  if (!me.data) {
    return (
      <Center h="100vh">
        <Loader />
      </Center>
    );
  }
  if (!hasRole(me.data.role, role)) {
    return (
      <Center h="60vh" style={{ flexDirection: 'column' }}>
        <Title order={3}>Not allowed</Title>
        <Text c="dimmed">This page needs the {role} role.</Text>
      </Center>
    );
  }
  return <Outlet />;
};
