import { Center, Paper, Stack, Text, Title } from '@mantine/core';
import type { ReactNode } from 'react';

export type AuthCardProps = {
  title: string;
  description?: string;
  /** Max width in px. */
  width?: number;
  children: ReactNode;
};

/**
 * Centered card used by the signed-out pages (login, first-run setup).
 */
export const AuthCard = (props: AuthCardProps) => {
  const { title, description, width = 420, children } = props;
  return (
    <Center mih="100vh" p="md">
      <Paper withBorder shadow="sm" p="xl" radius="md" w="100%" maw={width}>
        <Stack gap="lg">
          <Stack gap={4}>
            <Text fw={700} c="dimmed" size="sm">
              mergewise
            </Text>
            <Title order={2}>{title}</Title>
            {description && <Text c="dimmed">{description}</Text>}
          </Stack>
          {children}
        </Stack>
      </Paper>
    </Center>
  );
};
