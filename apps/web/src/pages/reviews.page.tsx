import {
  Anchor,
  Group,
  Loader,
  Pagination,
  Paper,
  Select,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import {
  JOB_TYPES,
  type JobType,
  REVIEW_STATUSES,
  type ReviewStatus,
} from '@mergewise/shared';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { useProjectsQuery, useReviewsQuery } from '../api';
import { EmptyState } from '../components/empty-state';
import {
  JOB_TYPE_LABELS,
  RunStatusBadge,
  STATUS_INFO,
} from '../components/run-status-badge';
import { formatCompact, formatCost, formatDateTime } from '../utils';

const PAGE_SIZE = 25;

export default function ReviewsPage() {
  const navigate = useNavigate();
  const projects = useProjectsQuery();
  const [projectId, setProjectId] = useState<string | null>(null);
  const [jobType, setJobType] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const reviews = useReviewsQuery({
    projectId: projectId ?? undefined,
    jobType: (jobType as JobType | null) ?? undefined,
    status: (status as ReviewStatus | null) ?? undefined,
    page,
    pageSize: PAGE_SIZE,
  });

  const filter =
    (setter: (value: string | null) => void) => (value: string | null) => {
      setter(value);
      setPage(1);
    };
  const pages = Math.max(1, Math.ceil((reviews.data?.total ?? 0) / PAGE_SIZE));

  return (
    <Stack>
      <Stack gap={0}>
        <Title order={2}>Reviews</Title>
        <Text c="dimmed" size="sm">
          Every run: reviews, thread replies, autofill and questions.
        </Text>
      </Stack>
      <Group>
        <Select
          placeholder="All projects"
          data={projects.data?.map((p) => ({
            value: p.id,
            label: p.pathWithNamespace,
          }))}
          value={projectId}
          onChange={filter(setProjectId)}
          clearable
          searchable
          aria-label="Project"
        />
        <Select
          placeholder="All jobs"
          data={JOB_TYPES.map((type) => ({
            value: type,
            label: JOB_TYPE_LABELS[type],
          }))}
          value={jobType}
          onChange={filter(setJobType)}
          clearable
          aria-label="Job"
        />
        <Select
          placeholder="Any status"
          data={REVIEW_STATUSES.map((value) => ({
            value,
            label: STATUS_INFO[value].label,
          }))}
          value={status}
          onChange={filter(setStatus)}
          clearable
          aria-label="Status"
        />
      </Group>
      <Paper withBorder radius="md" p="xs">
        {!reviews.data && <Loader m="md" />}
        {reviews.data?.items.length === 0 && (
          <EmptyState
            title="No runs yet"
            description="Runs show up here once a connected project gets a merge request or a comment."
          />
        )}
        {!!reviews.data?.items.length && (
          <Table.ScrollContainer minWidth={860}>
            <Table verticalSpacing="sm" highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>When</Table.Th>
                  <Table.Th>Merge request</Table.Th>
                  <Table.Th>Job</Table.Th>
                  <Table.Th>Status</Table.Th>
                  <Table.Th ta="right">Findings</Table.Th>
                  <Table.Th ta="right">Tokens</Table.Th>
                  <Table.Th ta="right">Cost</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {reviews.data.items.map((run) => (
                  <Table.Tr
                    key={run.id}
                    style={{ cursor: 'pointer' }}
                    onClick={() => navigate(`/reviews/${run.id}`)}
                  >
                    <Table.Td>
                      <Text size="sm">{formatDateTime(run.createdAt)}</Text>
                    </Table.Td>
                    <Table.Td>
                      <Anchor
                        component={Link}
                        to={`/reviews/${run.id}`}
                        size="sm"
                        fw={500}
                        onClick={(event) => event.stopPropagation()}
                      >
                        !{run.mrIid} {run.mrTitle}
                      </Anchor>
                      <Text size="xs" c="dimmed">
                        {run.project.pathWithNamespace} ·{' '}
                        {run.headSha.slice(0, 8)}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">
                        {JOB_TYPE_LABELS[run.jobType]}
                        {run.mode === 'incremental' && (
                          <Text span c="dimmed" size="xs">
                            {' '}
                            (follow-up)
                          </Text>
                        )}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <RunStatusBadge status={run.status} />
                    </Table.Td>
                    <Table.Td ta="right">{run.findingCount}</Table.Td>
                    <Table.Td ta="right">
                      {formatCompact(run.inputTokens + run.outputTokens)}
                    </Table.Td>
                    <Table.Td ta="right">{formatCost(run.costUsd)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Paper>
      {pages > 1 && (
        <Group justify="center">
          <Pagination total={pages} value={page} onChange={setPage} />
        </Group>
      )}
    </Stack>
  );
}
