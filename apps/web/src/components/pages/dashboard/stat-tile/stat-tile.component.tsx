import { Paper, Stack, Text } from '@mantine/core';

export type StatTileProps = {
  label: string;
  value: string;
  hint?: string;
};

/** One headline number with its label. */
export const StatTile = (props: StatTileProps) => {
  const { label, value, hint } = props;
  return (
    <Paper withBorder p="md" radius="md">
      <Stack gap={2}>
        <Text size="sm" c="dimmed">
          {label}
        </Text>
        <Text fz={28} fw={600} lh={1.2}>
          {value}
        </Text>
        {hint && (
          <Text size="xs" c="dimmed">
            {hint}
          </Text>
        )}
      </Stack>
    </Paper>
  );
};
