import { Badge } from '@mantine/core';
import type { JobType, ReviewStatus } from '@mergewise/shared';

export const STATUS_INFO: Record<
  ReviewStatus,
  { label: string; color: string }
> = {
  queued: { label: 'Queued', color: 'gray' },
  pausing: { label: 'Pausing', color: 'yellow' },
  paused: { label: 'Paused', color: 'yellow' },
  partial: { label: 'Partial review', color: 'orange' },
  exhausted: { label: 'Budget exhausted', color: 'orange' },
  running: { label: 'Running', color: 'blue' },
  completed: { label: 'Completed', color: 'green' },
  failed: { label: 'Failed', color: 'red' },
  superseded: { label: 'Superseded', color: 'gray' },
  skipped: { label: 'Skipped', color: 'gray' },
};

export const JOB_TYPE_LABELS: Record<JobType, string> = {
  review: 'Review',
  threadReply: 'Thread reply',
  mrAutofill: 'Autofill',
  ask: 'Question',
};

export type RunStatusBadgeProps = {
  status: ReviewStatus;
};

/** A run's status as a labelled badge, so it never relies on color alone. */
export const RunStatusBadge = (props: RunStatusBadgeProps) => {
  const { status } = props;
  const info = STATUS_INFO[status];
  return (
    <Badge variant="light" color={info.color}>
      {info.label}
    </Badge>
  );
};
