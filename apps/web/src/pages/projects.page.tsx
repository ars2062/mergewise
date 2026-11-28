import {
  Anchor,
  Badge,
  Button,
  Group,
  Loader,
  Modal,
  Paper,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { hasRole, type ProjectDto } from '@mergewise/shared';
import { IconPlus } from '@tabler/icons-react';
import { Link, useNavigate } from 'react-router';

import { useCurrentUser, useProjectsQuery } from '../api';
import { ConnectProjectForm } from '../components/connect-project-form';
import { DELIVERY_MODE_INFO } from '../components/delivery-mode-input';
import { EmptyState } from '../components/empty-state';

export default function ProjectsPage() {
  const user = useCurrentUser();
  const projects = useProjectsQuery();
  const navigate = useNavigate();
  const [isConnectOpen, connectModal] = useDisclosure();
  const canManage = hasRole(user.role, 'maintainer');

  const openProject = (project: ProjectDto) => {
    connectModal.close();
    navigate(`/projects/${project.id}`);
  };

  const connectButton = canManage && (
    <Button leftSection={<IconPlus size={16} />} onClick={connectModal.open}>
      Connect project
    </Button>
  );

  return (
    <Stack>
      <Group justify="space-between">
        <Stack gap={0}>
          <Title order={2}>Projects</Title>
          <Text c="dimmed" size="sm">
            Repositories whose merge requests get reviewed.
          </Text>
        </Stack>
        {connectButton}
      </Group>
      <Paper withBorder radius="md" p="xs">
        {!projects.data && <Loader m="md" />}
        {projects.data?.length === 0 && (
          <EmptyState
            title="No projects yet"
            description="Connect a GitLab project. A webhook is added for you, and the next merge request gets reviewed."
            action={connectButton}
          />
        )}
        {!!projects.data?.length && (
          <Table.ScrollContainer minWidth={640}>
            <Table verticalSpacing="sm" highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Project</Table.Th>
                  <Table.Th>AI provider</Table.Th>
                  <Table.Th>Delivery</Table.Th>
                  <Table.Th>Status</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {projects.data.map((project) => (
                  <Table.Tr key={project.id}>
                    <Table.Td>
                      <Anchor component={Link} to={`/projects/${project.id}`}>
                        {project.pathWithNamespace}
                      </Anchor>
                      <Text size="xs" c="dimmed">
                        {project.scmConnection.name}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      {project.aiProvider?.name ?? (
                        <Badge color="yellow" variant="light">
                          None
                        </Badge>
                      )}
                    </Table.Td>
                    <Table.Td>
                      {DELIVERY_MODE_INFO[project.deliveryMode].label}
                    </Table.Td>
                    <Table.Td>
                      <Badge
                        variant="light"
                        color={project.isEnabled ? 'green' : 'gray'}
                      >
                        {project.isEnabled ? 'Active' : 'Paused'}
                      </Badge>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Paper>
      <Modal
        opened={isConnectOpen}
        onClose={connectModal.close}
        title="Connect project"
        size="lg"
      >
        <ConnectProjectForm
          onConnected={openProject}
          onCancel={connectModal.close}
        />
      </Modal>
    </Stack>
  );
}
