import { Anchor, Badge, Group, Paper, Stack, Text, Title } from '@mantine/core';
import type { DashboardDto } from '@mergewise/shared';

export type WaitingThreadsProps = {
  threads: DashboardDto['threadsNeedingHuman'];
};

/** Threads where the bot hit its reply limit and stopped, so a person should decide. */
export const WaitingThreads = (props: WaitingThreadsProps) => {
  const { threads } = props;
  return (
    <Paper withBorder p="md" radius="md">
      <Stack gap="sm">
        <Title order={5}>Threads waiting for a person ({threads.length})</Title>
        {threads.length === 0 ? (
          <Text c="dimmed" size="sm">
            None. The bot stops replying after the project's reply limit and
            lists the thread here.
          </Text>
        ) : (
          threads.map((thread) => (
            <Group key={thread.id} justify="space-between" wrap="nowrap">
              <Stack gap={0} style={{ minWidth: 0 }}>
                <Text size="sm" truncate>
                  !{thread.mrIid} {thread.mrTitle}
                </Text>
                <Text size="xs" c="dimmed">
                  {thread.project.pathWithNamespace}
                </Text>
              </Stack>
              <Group gap="xs" wrap="nowrap">
                {thread.tag && <Badge variant="outline">{thread.tag}</Badge>}
                {thread.url && (
                  <Anchor href={thread.url} target="_blank" size="sm">
                    Open
                  </Anchor>
                )}
              </Group>
            </Group>
          ))
        )}
      </Stack>
    </Paper>
  );
};
