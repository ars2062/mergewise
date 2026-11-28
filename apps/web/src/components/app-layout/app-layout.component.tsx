import {
  AppShell,
  Avatar,
  Burger,
  Group,
  Menu,
  NavLink,
  Text,
  UnstyledButton,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { hasRole } from '@mergewise/shared';
import {
  IconGauge,
  IconLogout,
  IconUsers,
  type TablerIcon,
} from '@tabler/icons-react';
import { NavLink as RouterNavLink, Outlet, useNavigate } from 'react-router';

import { useCurrentUser, useLogoutMutation } from '../../api';
import { ColorSchemeToggle } from '../color-scheme-toggle';

type NavItem = {
  label: string;
  to: string;
  icon: TablerIcon;
  isAdminOnly?: boolean;
};

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', to: '/', icon: IconGauge },
  { label: 'Users', to: '/settings/users', icon: IconUsers, isAdminOnly: true },
];

/**
 * Signed-in shell: header with the user menu, side navigation and the routed page.
 */
export const AppLayout = () => {
  const [isNavOpen, { toggle, close }] = useDisclosure();
  const user = useCurrentUser();
  const logout = useLogoutMutation();
  const navigate = useNavigate();
  const items = NAV_ITEMS.filter(
    (item) => !item.isAdminOnly || hasRole(user.role, 'admin'),
  );

  const signOut = async () => {
    await logout.mutateAsync();
    navigate('/login');
  };

  return (
    <AppShell
      header={{ height: 56 }}
      navbar={{
        width: 240,
        breakpoint: 'sm',
        collapsed: { mobile: !isNavOpen },
      }}
      padding="lg"
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between">
          <Group gap="sm">
            <Burger
              opened={isNavOpen}
              onClick={toggle}
              hiddenFrom="sm"
              size="sm"
              aria-label="Toggle navigation"
            />
            <Text fw={700} size="lg">
              mergewise
            </Text>
          </Group>
          <Group gap="sm">
            <ColorSchemeToggle />
            <Menu position="bottom-end" width={200}>
              <Menu.Target>
                <UnstyledButton aria-label="Account menu">
                  <Avatar name={user.name} color="initials" radius="xl" />
                </UnstyledButton>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Label>{user.email}</Menu.Label>
                <Menu.Item
                  leftSection={<IconLogout size={16} />}
                  onClick={signOut}
                >
                  Sign out
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Group>
        </Group>
      </AppShell.Header>
      <AppShell.Navbar p="sm">
        {items.map((item) => (
          <NavLink
            key={item.to}
            component={RouterNavLink}
            to={item.to}
            end
            label={item.label}
            leftSection={<item.icon size={18} />}
            onClick={close}
          />
        ))}
      </AppShell.Navbar>
      <AppShell.Main>
        <Outlet />
      </AppShell.Main>
    </AppShell>
  );
};
