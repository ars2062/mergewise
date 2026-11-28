import { Paper, Stack, Text, Title } from '@mantine/core';

import { useCurrentUser } from '../api';

export default function DashboardPage() {
  const user = useCurrentUser();
  return (
    <Stack>
      <Title order={2}>Hi, {user.name}</Title>
      <Paper withBorder p="xl" radius="md">
        <Text fw={500}>No reviews yet</Text>
        <Text c="dimmed" size="sm">
          Review activity, findings and costs show up here once a project is
          connected.
        </Text>
      </Paper>
    </Stack>
  );
}
