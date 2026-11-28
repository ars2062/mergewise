import { Stack, Text } from '@mantine/core';
import type { ReactNode } from 'react';

export type EmptyStateProps = {
  title: string;
  description: string;
  action?: ReactNode;
};

/**
 * Placeholder for an empty list that says what to do next.
 */
export const EmptyState = (props: EmptyStateProps) => {
  const { title, description, action } = props;
  return (
    <Stack align="center" gap="xs" py="xl" px="md" ta="center">
      <Text fw={500}>{title}</Text>
      <Text c="dimmed" size="sm" maw={420}>
        {description}
      </Text>
      {action}
    </Stack>
  );
};
