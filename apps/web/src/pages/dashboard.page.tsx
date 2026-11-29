import {
  Group,
  Loader,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Title,
} from '@mantine/core';
import { hasRole } from '@mergewise/shared';
import { useState } from 'react';

import { useCurrentUser, useDashboardQuery, useProjectsQuery } from '../api';
import {
  CostTable,
  GettingStarted,
  MeterList,
  ReviewsChart,
  StatTile,
  WaitingThreads,
} from '../components/pages/dashboard';
import { OUTCOME_LABELS } from '../components/pages/review';
import { formatCost, formatPercent } from '../utils';

const PERIODS = [
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
];

export default function DashboardPage() {
  const user = useCurrentUser();
  const projects = useProjectsQuery();
  const [days, setDays] = useState('30');
  const [projectId, setProjectId] = useState<string | null>(null);
  const dashboard = useDashboardQuery(Number(days), projectId);
  const data = dashboard.data;

  return (
    <Stack>
      <Title order={2}>Hi, {user.name}</Title>
      {hasRole(user.role, 'admin') && <GettingStarted />}
      <Group>
        <SegmentedControl value={days} onChange={setDays} data={PERIODS} />
        <Select
          placeholder="All projects"
          data={projects.data?.map((p) => ({
            value: p.id,
            label: p.pathWithNamespace,
          }))}
          value={projectId}
          onChange={setProjectId}
          clearable
          searchable
          aria-label="Project"
        />
      </Group>
      {!data ? (
        <Loader />
      ) : (
        <>
          <SimpleGrid cols={{ base: 2, md: 4 }}>
            <StatTile
              label="Reviews"
              value={String(data.totals.reviews)}
              hint={
                data.totals.failedReviews
                  ? `${data.totals.failedReviews} failed`
                  : undefined
              }
            />
            <StatTile
              label="Comments posted"
              value={String(data.totals.findingsPosted)}
            />
            <StatTile
              label="Threads resolved"
              value={formatPercent(data.resolutionRate)}
              hint="fixed, accepted or dismissed"
            />
            <StatTile label="Cost" value={formatCost(data.totals.costUsd)} />
          </SimpleGrid>
          <ReviewsChart data={data.reviewsPerDay} />
          <SimpleGrid cols={{ base: 1, md: 2 }}>
            <MeterList
              title="Comments by tag"
              rows={data.findingsByTag.map((row) => ({
                label: `${row.tag}:`,
                value: row.count,
              }))}
              emptyText="No comments posted in this period."
            />
            <MeterList
              title="Thread outcomes"
              rows={[
                ...(['fixed', 'accepted', 'dismissed', 'held'] as const).map(
                  (outcome) => ({
                    label: OUTCOME_LABELS[outcome],
                    value: data.outcomes[outcome],
                  }),
                ),
                { label: 'Still open', value: data.outcomes.open },
              ]}
              emptyText="No published threads in this period."
            />
          </SimpleGrid>
          <SimpleGrid cols={{ base: 1, md: 2 }}>
            <CostTable rows={data.costByProject} />
            <WaitingThreads threads={data.threadsNeedingHuman} />
          </SimpleGrid>
        </>
      )}
    </Stack>
  );
}
