import { Loader, Paper, Stack, Switch, Text, Title } from '@mantine/core';
import { hasRole } from '@mergewise/shared';
import { useState } from 'react';

import { useCurrentUser, useInboxQuery } from '../api';
import { EmptyState } from '../components/empty-state';
import { InboxReview } from '../components/pages/inbox';

export default function InboxPage() {
  const user = useCurrentUser();
  const [includeRejected, setIncludeRejected] = useState(false);
  const inbox = useInboxQuery(includeRejected);
  const canEdit = hasRole(user.role, 'maintainer');

  return (
    <Stack>
      <Stack gap={0}>
        <Title order={2}>Review inbox</Title>
        <Text c="dimmed" size="sm">
          Findings from projects in approval mode wait here. Pick the ones worth
          posting, fix the wording, and post them.
        </Text>
      </Stack>
      <Switch
        label="Show dismissed findings"
        checked={includeRejected}
        onChange={(event) => setIncludeRejected(event.currentTarget.checked)}
      />
      {!inbox.data && <Loader />}
      {inbox.data?.length === 0 && (
        <Paper withBorder radius="md">
          <EmptyState
            title="Nothing to approve"
            description="When a project uses approval mode, its review findings show up here instead of going straight to GitLab."
          />
        </Paper>
      )}
      {inbox.data?.map((review) => (
        <InboxReview key={review.id} review={review} canEdit={canEdit} />
      ))}
    </Stack>
  );
}
