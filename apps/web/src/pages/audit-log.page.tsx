import { Code, Loader, Paper, Stack, Table, Text, Title } from '@mantine/core';

import { useAuditLogQuery } from '../api';
import { EmptyState } from '../components/empty-state';

const DATE_FORMAT = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export default function AuditLogPage() {
  const log = useAuditLogQuery();
  return (
    <Stack>
      <Stack gap={0}>
        <Title order={2}>Audit log</Title>
        <Text c="dimmed" size="sm">
          Plugin installs, updates and setting changes. The last 200 entries.
        </Text>
      </Stack>
      <Paper withBorder radius="md" p="xs">
        {!log.data && <Loader m="md" />}
        {log.data?.length === 0 && (
          <EmptyState
            title="Nothing logged yet"
            description="Installing or changing a plugin adds an entry here."
          />
        )}
        {!!log.data?.length && (
          <Table.ScrollContainer minWidth={640}>
            <Table verticalSpacing="xs">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>When</Table.Th>
                  <Table.Th>Who</Table.Th>
                  <Table.Th>Action</Table.Th>
                  <Table.Th>Target</Table.Th>
                  <Table.Th>Details</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {log.data.map((entry) => (
                  <Table.Tr key={entry.id}>
                    <Table.Td>
                      {DATE_FORMAT.format(new Date(entry.createdAt))}
                    </Table.Td>
                    <Table.Td>{entry.actorName ?? 'Deleted user'}</Table.Td>
                    <Table.Td>
                      <Code>{entry.action}</Code>
                    </Table.Td>
                    <Table.Td>{entry.target}</Table.Td>
                    <Table.Td>
                      <Text size="xs" ff="monospace" c="dimmed" lineClamp={2}>
                        {JSON.stringify(entry.details)}
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Paper>
    </Stack>
  );
}
