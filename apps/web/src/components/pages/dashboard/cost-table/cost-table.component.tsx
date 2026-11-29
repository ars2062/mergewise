import { Paper, Stack, Table, Text, Title } from '@mantine/core';
import type { DashboardDto } from '@mergewise/shared';

import { formatCompact, formatCost } from '../../../../utils';

export type CostTableProps = {
  rows: DashboardDto['costByProject'];
};

/** Runs, tokens and cost per project, most expensive first. */
export const CostTable = (props: CostTableProps) => {
  const { rows } = props;
  const hasUnknownCost = rows.some((row) => row.costUsd === null);

  return (
    <Paper withBorder p="md" radius="md" h="100%">
      <Stack gap="sm">
        <Title order={5}>Cost per project</Title>
        {rows.length === 0 ? (
          <Text c="dimmed" size="sm">
            No runs in this period.
          </Text>
        ) : (
          <Table.ScrollContainer minWidth={360}>
            <Table verticalSpacing="xs">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Project</Table.Th>
                  <Table.Th ta="right">Runs</Table.Th>
                  <Table.Th ta="right">Tokens</Table.Th>
                  <Table.Th ta="right">Cost</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.map((row) => (
                  <Table.Tr key={row.project.id}>
                    <Table.Td>{row.project.pathWithNamespace}</Table.Td>
                    <Table.Td ta="right">{row.reviews}</Table.Td>
                    <Table.Td ta="right">{formatCompact(row.tokens)}</Table.Td>
                    <Table.Td ta="right">{formatCost(row.costUsd)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
        {hasUnknownCost && (
          <Text size="xs" c="dimmed">
            — means the AI provider has no prices set. Add them under Settings →
            AI providers.
          </Text>
        )}
      </Stack>
    </Paper>
  );
};
