import { Badge, Group, Paper, Stack, Text } from '@mantine/core';
import type { FindingDto, FindingState } from '@mergewise/shared';

import { DiffSnippet } from '../../../diff-snippet';

export type FindingsListProps = {
  findings: FindingDto[];
};

const STATE_INFO: Record<FindingState, { label: string; color: string }> = {
  posted: { label: 'Posted', color: 'green' },
  pending: { label: 'Waiting in inbox', color: 'blue' },
  rejected: { label: 'Dismissed', color: 'gray' },
  dropped: { label: 'Not posted', color: 'gray' },
};

const anchorLabel = (finding: FindingDto) =>
  finding.anchor
    ? `${finding.anchor.path}:${finding.anchor.line ?? finding.anchor.oldLine}`
    : 'General note';

/**
 * A run's findings with their state; dropped ones show why.
 */
export const FindingsList = (props: FindingsListProps) => {
  const { findings } = props;
  if (findings.length === 0) {
    return (
      <Text c="dimmed" size="sm">
        No findings. Nothing in this change was worth a comment.
      </Text>
    );
  }
  return (
    <Stack gap="sm">
      {findings.map((finding) => (
        <Paper key={finding.id} withBorder p="sm" radius="md">
          <Stack gap="xs">
            <Group gap="xs" justify="space-between">
              <Group gap="xs">
                <Badge variant="outline">{finding.tag}</Badge>
                <Text size="sm" ff="monospace" c="dimmed">
                  {anchorLabel(finding)}
                </Text>
              </Group>
              <Badge variant="light" color={STATE_INFO[finding.state].color}>
                {STATE_INFO[finding.state].label}
              </Badge>
            </Group>
            {finding.context && <DiffSnippet diff={finding.context} />}
            <Text size="sm">{finding.text}</Text>
            {finding.dropReason && (
              <Text size="xs" c="dimmed">
                {finding.dropReason}
              </Text>
            )}
          </Stack>
        </Paper>
      ))}
    </Stack>
  );
};
