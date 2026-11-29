import {
  AppShell,
  Avatar,
  Badge,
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
  IconBrandGitlab,
  IconFolders,
  IconGauge,
  IconHistory,
  IconInbox,
  IconListCheck,
  IconLogin2,
  IconLogout,
  IconMessageCode,
  IconPuzzle,
  IconSparkles,
  IconUsers,
  type TablerIcon,
} from '@tabler/icons-react';
import { NavLink as RouterNavLink, Outlet, useNavigate } from 'react-router';

import { useCurrentUser, useInboxQuery, useLogoutMutation } from '../../api';
import { ColorSchemeToggle } from '../color-scheme-toggle';

type NavItem = {
  label: string;
  to: string;
  icon: TablerIcon;
};

const MAIN_ITEMS: NavItem[] = [
  { label: 'Dashboard', to: '/', icon: IconGauge },
  { label: 'Inbox', to: '/inbox', icon: IconInbox },
  { label: 'Reviews', to: '/reviews', icon: IconListCheck },
  { label: 'Projects', to: '/projects', icon: IconFolders },
  { label: 'Prompts', to: '/prompts', icon: IconMessageCode },
];

/** Admin-only. */
const SETTINGS_ITEMS: NavItem[] = [
  { label: 'AI providers', to: '/settings/ai-providers', icon: IconSparkles },
  { label: 'GitLab', to: '/settings/connections', icon: IconBrandGitlab },
  { label: 'Plugins', to: '/settings/plugins', icon: IconPuzzle },
  { label: 'Users', to: '/settings/users', icon: IconUsers },
  { label: 'Sign-in', to: '/settings/sign-in', icon: IconLogin2 },
  { label: 'Audit log', to: '/settings/audit-log', icon: IconHistory },
];

/**
 * Signed-in shell: header with the user menu, side navigation and the routed page.
 */
export const AppLayout = () => {
  const [isNavOpen, { toggle, close }] = useDisclosure();
  const user = useCurrentUser();
  const logout = useLogoutMutation();
  const navigate = useNavigate();
  const isAdmin = hasRole(user.role, 'admin');
  const inbox = useInboxQuery();
  const inboxCount =
    inbox.data?.reduce((sum, review) => sum + review.findings.length, 0) ?? 0;

  const renderItem = (item: NavItem) => (
    <NavLink
      key={item.to}
      component={RouterNavLink}
      to={item.to}
      end
      label={item.label}
      leftSection={<item.icon size={18} />}
      rightSection={
        item.to === '/inbox' && inboxCount > 0 ? (
          <Badge size="sm" circle>
            {inboxCount}
          </Badge>
        ) : null
      }
      onClick={close}
    />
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
        {MAIN_ITEMS.map(renderItem)}
        {isAdmin && (
          <>
            <Text
              size="xs"
              fw={600}
              c="dimmed"
              tt="uppercase"
              mt="lg"
              mb={4}
              px="sm"
            >
              Settings
            </Text>
            {SETTINGS_ITEMS.map(renderItem)}
          </>
        )}
      </AppShell.Navbar>
      <AppShell.Main>
        <Outlet />
      </AppShell.Main>
    </AppShell>
  );
};
