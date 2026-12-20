import {
  Alert,
  Anchor,
  Breadcrumbs,
  Group,
  Loader,
  Paper,
  SimpleGrid,
  Stack,
  Tabs,
  Text,
  Title,
} from '@mantine/core';
import { IconExternalLink } from '@tabler/icons-react';
import { type ReactNode, useState } from 'react';
import { Link, useParams } from 'react-router';

import { useReviewQuery } from '../api';
import {
  FindingsList,
  ThreadsList,
  TraceTimeline,
} from '../components/pages/review';
import { RunControls } from '../components/run-controls';
import {
  JOB_TYPE_LABELS,
  RunStatusBadge,
} from '../components/run-status-badge';
import {
  formatCompact,
  formatCost,
  formatDateTime,
  formatDuration,
} from '../utils';

type FactProps = {
  label: string;
  children: ReactNode;
};

const Fact = (props: FactProps) => {
  const { label, children } = props;
  return (
    <Stack gap={0}>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text size="sm" fw={500}>
        {children}
      </Text>
    </Stack>
  );
};

export default function ReviewPage() {
  const { id = '' } = useParams();
  const review = useReviewQuery(id);
  const [selectedTab, setSelectedTab] = useState<string | null>(null);
  const [hasVisitedTrace, setHasVisitedTrace] = useState(false);
  if (!review.data) return <Loader />;
  const run = review.data;
  const activeTab =
    selectedTab ?? (run.jobType === 'review' ? 'findings' : 'trace');
  const changeTab = (value: string | null) => {
    if (value === 'trace' || activeTab === 'trace') setHasVisitedTrace(true);
    setSelectedTab(value);
  };

  return (
    <Stack>
      <Breadcrumbs>
        <Anchor component={Link} to="/reviews" size="sm">
          Reviews
        </Anchor>
        <Text size="sm">{run.project.pathWithNamespace}</Text>
      </Breadcrumbs>
      <Group justify="space-between" align="flex-start">
        <Stack gap={4}>
          <Title order={2}>
            !{run.mrIid} {run.mrTitle}
          </Title>
          <Group gap="xs">
            <RunStatusBadge status={run.status} />
            <Text size="sm" c="dimmed">
              {JOB_TYPE_LABELS[run.jobType]}
              {run.mode === 'incremental' &&
                ` since ${run.sinceSha?.slice(0, 8)}`}
              {run.isDryRun && ' · dry run'}
            </Text>
          </Group>
        </Stack>
        <Anchor href={run.mrWebUrl} target="_blank" size="sm">
          Open in GitLab <IconExternalLink size={12} />
        </Anchor>
      </Group>
      <RunControls key={run.id} run={run} />
      {run.error && (
        <Alert color={run.status === 'failed' ? 'red' : 'gray'} title="Note">
          {run.error}
        </Alert>
      )}
      {run.summary && <Text>{run.summary}</Text>}
      <Paper withBorder p="md" radius="md">
        <SimpleGrid cols={{ base: 2, sm: 3, md: 6 }}>
          <Fact label="Started">{formatDateTime(run.createdAt)}</Fact>
          <Fact label="Took">
            {formatDuration(run.createdAt, run.finishedAt)}
          </Fact>
          <Fact label="Head">{run.headSha.slice(0, 8)}</Fact>
          <Fact label="Model">{run.model ?? '—'}</Fact>
          <Fact label="Tokens in / out">
            {formatCompact(run.inputTokens)} / {formatCompact(run.outputTokens)}
          </Fact>
          <Fact label="Cost">{formatCost(run.costUsd)}</Fact>
        </SimpleGrid>
      </Paper>
      <Tabs value={activeTab} onChange={changeTab} keepMounted={false}>
        <Tabs.List mb="md">
          <Tabs.Tab value="findings">Findings ({run.findingCount})</Tabs.Tab>
          <Tabs.Tab value="threads">Threads ({run.threads.length})</Tabs.Tab>
          <Tabs.Tab value="trace">Agent trace ({run.steps.length})</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="findings">
          <FindingsList findings={run.findings} />
        </Tabs.Panel>
        <Tabs.Panel value="threads">
          <ThreadsList threads={run.threads} />
        </Tabs.Panel>
        <Tabs.Panel value="trace" keepMounted>
          {(hasVisitedTrace || activeTab === 'trace') && (
            <TraceTimeline
              key={run.id}
              steps={run.steps}
              status={run.status}
              isVisible={activeTab === 'trace'}
            />
          )}
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}
