import {
  ActionIcon,
  Badge,
  Button,
  Code,
  CopyButton,
  Group,
  Loader,
  Menu,
  Modal,
  Paper,
  Stack,
  Table,
  Text,
  Title,
  Tooltip,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import type { AuthProviderDto } from '@mergewise/shared';
import {
  IconCheck,
  IconCopy,
  IconDots,
  IconPencil,
  IconPlus,
  IconTrash,
} from '@tabler/icons-react';
import { useState } from 'react';

import { useAuthProvidersQuery, useDeleteAuthProviderMutation } from '../api';
import { EmptyState } from '../components/empty-state';
import { AuthProviderForm } from '../components/pages/auth-providers';

export default function AuthProvidersPage() {
  const providers = useAuthProvidersQuery();
  const deleteProvider = useDeleteAuthProviderMutation();
  const [editing, setEditing] = useState<AuthProviderDto | 'new' | null>(null);
  const close = () => setEditing(null);
  const openNew = () => setEditing('new');
  const provider = editing === 'new' ? undefined : (editing ?? undefined);

  const confirmDelete = (item: AuthProviderDto) =>
    modals.openConfirmModal({
      title: `Remove ${item.name}?`,
      children: (
        <Text size="sm">
          Its button disappears from the login page. People who only signed in
          with it can't sign in until an admin sets them a password.
        </Text>
      ),
      labels: { confirm: 'Remove', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: () => deleteProvider.mutate(item.id),
    });

  return (
    <Stack>
      <Group justify="space-between">
        <Stack gap={0}>
          <Title order={2}>Sign-in</Title>
          <Text c="dimmed" size="sm">
            Let people sign in with your identity provider, GitLab or GitHub.
            Passwords keep working.
          </Text>
        </Stack>
        <Button leftSection={<IconPlus size={16} />} onClick={openNew}>
          Add sign-in option
        </Button>
      </Group>
      <Paper withBorder radius="md" p="xs">
        {!providers.data && <Loader m="md" />}
        {providers.data?.length === 0 && (
          <EmptyState
            title="Only passwords for now"
            description="Add an OpenID Connect provider (Keycloak, Authentik, Entra ID, Google), GitLab or GitHub. Register the callback URL shown here with it."
            action={<Button onClick={openNew}>Add sign-in option</Button>}
          />
        )}
        {!!providers.data?.length && (
          <Table.ScrollContainer minWidth={720}>
            <Table verticalSpacing="sm">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Name</Table.Th>
                  <Table.Th>Callback URL</Table.Th>
                  <Table.Th>New people</Table.Th>
                  <Table.Th w={48} />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {providers.data.map((item) => (
                  <Table.Tr key={item.id}>
                    <Table.Td>
                      <Group gap="xs">
                        <Text size="sm" fw={500}>
                          {item.name}
                        </Text>
                        {!item.isEnabled && (
                          <Badge size="xs" color="gray" variant="light">
                            Hidden
                          </Badge>
                        )}
                      </Group>
                      <Text size="xs" c="dimmed">
                        {item.kind}
                        {item.allowedEmailDomains.length > 0 &&
                          ` · ${item.allowedEmailDomains.join(', ')}`}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Group gap={4} wrap="nowrap">
                        <Code>{item.callbackUrl}</Code>
                        <CopyButton value={item.callbackUrl}>
                          {({ copied, copy }) => (
                            <Tooltip label={copied ? 'Copied' : 'Copy'}>
                              <ActionIcon
                                variant="subtle"
                                onClick={copy}
                                aria-label="Copy callback URL"
                              >
                                {copied ? (
                                  <IconCheck size={14} />
                                ) : (
                                  <IconCopy size={14} />
                                )}
                              </ActionIcon>
                            </Tooltip>
                          )}
                        </CopyButton>
                      </Group>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">
                        {item.allowSignup
                          ? `Join as ${item.defaultRole}`
                          : 'Admin adds them'}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Menu position="bottom-end">
                        <Menu.Target>
                          <ActionIcon
                            variant="subtle"
                            color="gray"
                            aria-label={`Actions for ${item.name}`}
                          >
                            <IconDots size={16} />
                          </ActionIcon>
                        </Menu.Target>
                        <Menu.Dropdown>
                          <Menu.Item
                            leftSection={<IconPencil size={16} />}
                            onClick={() => setEditing(item)}
                          >
                            Edit
                          </Menu.Item>
                          <Menu.Item
                            color="red"
                            leftSection={<IconTrash size={16} />}
                            onClick={() => confirmDelete(item)}
                          >
                            Remove
                          </Menu.Item>
                        </Menu.Dropdown>
                      </Menu>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Paper>
      <Modal
        opened={editing !== null}
        onClose={close}
        title={provider ? `Edit ${provider.name}` : 'Add sign-in option'}
        size="lg"
      >
        <AuthProviderForm
          key={provider?.id ?? 'new'}
          provider={provider}
          onSaved={close}
          onCancel={close}
        />
      </Modal>
    </Stack>
  );
}
