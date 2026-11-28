import {
  Button,
  Group,
  Paper,
  Stack,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core';
import { IconCheck, IconCircleDashed } from '@tabler/icons-react';
import { Link } from 'react-router';

import {
  useAiProvidersQuery,
  useProjectsQuery,
  useScmConnectionsQuery,
} from '../../../../api';

type Task = {
  label: string;
  hint: string;
  isDone: boolean;
  to: string;
};

/**
 * Admin checklist of the setup steps that are still missing. Renders nothing once all are done.
 */
export const GettingStarted = () => {
  const providers = useAiProvidersQuery();
  const connections = useScmConnectionsQuery();
  const projects = useProjectsQuery();
  if (!providers.data || !connections.data || !projects.data) return null;

  const tasks: Task[] = [
    {
      label: 'Add an AI provider',
      hint: 'The model that writes the reviews.',
      isDone: providers.data.length > 0,
      to: '/settings/ai-providers',
    },
    {
      label: 'Connect GitLab',
      hint: 'A bot user token, tested so we know who the bot is.',
      isDone: connections.data.some((c) => c.botUsername !== null),
      to: '/settings/connections',
    },
    {
      label: 'Connect a project',
      hint: 'Adds the webhook. The next merge request gets reviewed.',
      isDone: projects.data.length > 0,
      to: '/projects',
    },
  ];
  if (tasks.every((task) => task.isDone)) return null;

  return (
    <Paper withBorder p="lg" radius="md">
      <Stack>
        <Title order={4}>Getting started</Title>
        {tasks.map((task) => (
          <Group key={task.label} justify="space-between" wrap="nowrap">
            <Group wrap="nowrap">
              <ThemeIcon
                variant="light"
                radius="xl"
                color={task.isDone ? 'green' : 'gray'}
              >
                {task.isDone ? (
                  <IconCheck size={16} />
                ) : (
                  <IconCircleDashed size={16} />
                )}
              </ThemeIcon>
              <Stack gap={0}>
                <Text fw={500} td={task.isDone ? 'line-through' : undefined}>
                  {task.label}
                </Text>
                <Text size="sm" c="dimmed">
                  {task.hint}
                </Text>
              </Stack>
            </Group>
            {!task.isDone && (
              <Button component={Link} to={task.to} variant="light" size="xs">
                Set up
              </Button>
            )}
          </Group>
        ))}
      </Stack>
    </Paper>
  );
};
