import {
  Anchor,
  Button,
  Group,
  Paper,
  SegmentedControl,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  FINDING_CATEGORIES,
  type FindingCategory,
  type InboxReviewDto,
} from '@mergewise/shared';
import { useState } from 'react';

import {
  usePostFindingsMutation,
  useUpdateFindingMutation,
} from '../../../../api';
import { FindingCard } from '../finding-card/finding-card.component';

export type InboxReviewProps = {
  review: InboxReviewDto;
  canEdit: boolean;
};

const CATEGORY_LABELS: Record<FindingCategory, string> = {
  correctness: 'Bugs and correctness',
  consistency: 'Consistency',
  'over-engineering': 'Over-engineering',
  description: 'Description',
};

/**
 * The pending findings of one MR, grouped by category, with "post selected".
 */
export const InboxReview = (props: InboxReviewProps) => {
  const { review, canEdit } = props;
  const postFindings = usePostFindingsMutation();
  const updateFinding = useUpdateFindingMutation();
  const [unselected, setUnselected] = useState<Set<string>>(new Set());
  const [postAs, setPostAs] = useState<'draft' | 'publish'>('draft');
  const selectedIds = review.findings
    .filter((finding) => finding.state === 'pending')
    .map((finding) => finding.id)
    .filter((id) => !unselected.has(id));
  const unselectedIds = review.findings
    .filter((finding) => finding.state === 'pending')
    .map((finding) => finding.id)
    .filter((id) => unselected.has(id));

  const setSelected = (id: string, isSelected: boolean) =>
    setUnselected((current) => {
      const next = new Set(current);
      if (isSelected) next.delete(id);
      else next.add(id);
      return next;
    });

  const post = async () => {
    const result = await postFindings.mutateAsync({
      reviewId: review.id,
      findingIds: selectedIds,
      as: postAs,
    });
    notifications.show({
      color: result.failed.length ? 'yellow' : 'green',
      message: result.failed.length
        ? `${result.posted} posted, ${result.failed.length} failed: ${result.failed[0].error}`
        : `${result.posted} posted to GitLab`,
    });
  };

  const dismissUnselected = async () => {
    await Promise.all(
      unselectedIds.map((id) =>
        updateFinding.mutateAsync({ id, state: 'rejected' }),
      ),
    );
  };

  return (
    <Paper withBorder p="md" radius="md">
      <Stack>
        <Group justify="space-between" align="flex-start">
          <Stack gap={0}>
            {review.isPartial && (
              <Text c="orange" size="sm">
                Partial review
              </Text>
            )}
            <Anchor href={review.mrWebUrl} target="_blank" fw={600}>
              !{review.mrIid} {review.mrTitle}
            </Anchor>
            <Text size="xs" c="dimmed">
              {review.project.pathWithNamespace} · reviewed at{' '}
              {review.headSha.slice(0, 8)}
            </Text>
          </Stack>
        </Group>
        {FINDING_CATEGORIES.map((category) => {
          const findings = review.findings.filter(
            (f) => f.category === category,
          );
          if (findings.length === 0) return null;
          return (
            <Stack key={category} gap="xs">
              <Title order={5}>{CATEGORY_LABELS[category]}</Title>
              {findings.map((finding) => (
                <FindingCard
                  key={finding.id}
                  finding={finding}
                  projectId={review.project.id}
                  isSelected={
                    finding.state === 'pending' && !unselected.has(finding.id)
                  }
                  onSelectedChange={(isSelected) =>
                    setSelected(finding.id, isSelected)
                  }
                  canEdit={canEdit}
                />
              ))}
            </Stack>
          );
        })}
        {canEdit && (
          <Group justify="space-between">
            <Button
              variant="subtle"
              color="gray"
              onClick={dismissUnselected}
              disabled={unselectedIds.length === 0}
              loading={updateFinding.isPending}
            >
              Dismiss unselected ({unselectedIds.length})
            </Button>
            <Group gap="xs">
              <SegmentedControl
                size="xs"
                value={postAs}
                onChange={(value) => setPostAs(value as 'draft' | 'publish')}
                data={[
                  { value: 'draft', label: 'As drafts' },
                  { value: 'publish', label: 'Publish now' },
                ]}
              />
              <Button
                onClick={post}
                disabled={selectedIds.length === 0}
                loading={postFindings.isPending}
              >
                Post {selectedIds.length} selected
              </Button>
            </Group>
          </Group>
        )}
      </Stack>
    </Paper>
  );
};
