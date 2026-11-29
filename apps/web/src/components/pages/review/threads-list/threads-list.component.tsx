import { Anchor, Badge, Table, Text } from '@mantine/core';
import type { ReviewThreadDto, ThreadOutcomeName } from '@mergewise/shared';

export type ThreadsListProps = {
  threads: ReviewThreadDto[];
};

export const OUTCOME_LABELS: Record<ThreadOutcomeName, string> = {
  accepted: 'Accepted',
  dismissed: 'Dismissed',
  fixed: 'Fixed',
  held: 'Held',
};

const outcomeLabel = (thread: ReviewThreadDto) => {
  if (thread.needsHuman) return 'Waiting for a person';
  if (thread.isDraft) return 'Draft, not submitted';
  return thread.outcome ? OUTCOME_LABELS[thread.outcome] : 'Open';
};

/**
 * The bot's threads on the MR: tag, outcome, bot replies and a link to GitLab.
 */
export const ThreadsList = (props: ThreadsListProps) => {
  const { threads } = props;
  if (threads.length === 0) {
    return (
      <Text c="dimmed" size="sm">
        The bot has no threads on this merge request.
      </Text>
    );
  }
  return (
    <Table.ScrollContainer minWidth={520}>
      <Table verticalSpacing="sm">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Tag</Table.Th>
            <Table.Th>Outcome</Table.Th>
            <Table.Th ta="right">Bot replies</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {threads.map((thread) => (
            <Table.Tr key={thread.id}>
              <Table.Td>
                {thread.tag ? (
                  <Badge variant="outline">{thread.tag}</Badge>
                ) : (
                  '—'
                )}
              </Table.Td>
              <Table.Td>
                <Text size="sm" fw={thread.needsHuman ? 600 : undefined}>
                  {outcomeLabel(thread)}
                </Text>
              </Table.Td>
              <Table.Td ta="right">{thread.botReplyCount}</Table.Td>
              <Table.Td ta="right">
                {thread.url && (
                  <Anchor href={thread.url} target="_blank" size="sm">
                    Open in GitLab
                  </Anchor>
                )}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
};
