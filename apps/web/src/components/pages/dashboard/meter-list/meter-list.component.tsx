import { Group, Paper, Progress, Stack, Text, Title } from '@mantine/core';

export type MeterRow = {
  label: string;
  value: number;
};

export type MeterListProps = {
  title: string;
  rows: MeterRow[];
  /** Shown instead of the rows when every value is zero. */
  emptyText: string;
  footer?: string;
};

/**
 * A name, a bar and a figure per row, bars sharing one scale (the total), in one hue.
 */
export const MeterList = (props: MeterListProps) => {
  const { title, rows, emptyText, footer } = props;
  const total = rows.reduce((sum, row) => sum + row.value, 0);

  return (
    <Paper withBorder p="md" radius="md" h="100%">
      <Stack gap="sm">
        <Title order={5}>{title}</Title>
        {total === 0 ? (
          <Text c="dimmed" size="sm">
            {emptyText}
          </Text>
        ) : (
          rows.map((row) => (
            <Stack key={row.label} gap={4}>
              <Group justify="space-between" gap="xs">
                <Text size="sm">{row.label}</Text>
                <Text size="sm" fw={500}>
                  {row.value}
                </Text>
              </Group>
              <Progress
                value={(row.value / total) * 100}
                color="var(--mw-series-1)"
                size="sm"
                radius="xl"
                aria-label={`${row.label}: ${row.value} of ${total}`}
              />
            </Stack>
          ))
        )}
        {footer && total > 0 && (
          <Text size="xs" c="dimmed">
            {footer}
          </Text>
        )}
      </Stack>
    </Paper>
  );
};
