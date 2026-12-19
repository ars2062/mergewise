import {
  Alert,
  Anchor,
  Button,
  Group,
  Loader,
  NumberInput,
  Paper,
  SimpleGrid,
  Stack,
  Text,
} from '@mantine/core';
import type { ProjectDto, ReviewDetailDto, RunLimits } from '@mergewise/shared';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { useCurrentUser, useMrsQuery, useRunMutation } from '../../api';
import { RunStatusBadge } from '../run-status-badge';

const actions = {
  review: 'Review',
  title: 'Generate title',
  description: 'Generate description',
};
export type MergeRequestsProps = { project: ProjectDto };
export const MergeRequests = (props: MergeRequestsProps) => {
  const { project } = props;
  const [page, setPage] = useState(1);
  const query = useMrsQuery(project.id, page),
    trigger = useRunMutation(),
    navigate = useNavigate();
  const canEdit = useCurrentUser().role !== 'viewer';
  const start = (iid: number, body: string) =>
    trigger.mutate(
      { path: '/projects/' + project.id + '/mrs/' + iid, body },
      { onSuccess: (r) => navigate('/reviews/' + r.id) },
    );
  const enabled = project.isEnabled && !!project.aiProvider;
  return (
    <Stack>
      <Group>
        <Button
          variant="default"
          loading={query.isFetching}
          onClick={() => query.refetch()}
        >
          Refresh
        </Button>
        {!enabled && (
          <Text>Enable the project and choose a provider to start runs.</Text>
        )}
      </Group>
      {query.isLoading && <Loader />}
      {query.error && <Alert color="red">{query.error.message}</Alert>}
      {query.data?.length === 0 && (
        <Text>
          No open merge requests here. Refresh after opening one in GitLab.
        </Text>
      )}
      {query.data?.map((m) => (
        <Paper key={m.iid} withBorder p="md">
          <Stack gap="sm">
            <Group justify="space-between">
              <Anchor href={m.webUrl} target="_blank">
                !{m.iid} {m.title}
              </Anchor>
              {m.isDraft && <Text>Draft</Text>}
            </Group>
            <Group>
              {m.latest && (
                <Anchor component={Link} to={'/reviews/' + m.latest.id}>
                  Latest run <RunStatusBadge status={m.latest.status} />
                </Anchor>
              )}
              {canEdit &&
                Object.entries(actions).map(([key, label]) => (
                  <Button
                    key={key}
                    size="xs"
                    variant="light"
                    disabled={!enabled || trigger.isPending}
                    onClick={() => start(m.iid, key)}
                  >
                    {label}
                  </Button>
                ))}
            </Group>
          </Stack>
        </Paper>
      ))}
      <Group>
        <Button
          variant="default"
          disabled={page === 1}
          onClick={() => setPage(page - 1)}
        >
          Previous
        </Button>
        Page {page}
        <Button
          variant="default"
          disabled={query.data?.length !== 25}
          onClick={() => setPage(page + 1)}
        >
          Next
        </Button>
      </Group>
    </Stack>
  );
};
export type RunControlsProps = { run: ReviewDetailDto };
export const RunControls = (props: RunControlsProps) => {
  const { run } = props;
  const { role } = useCurrentUser(),
    mutation = useRunMutation(),
    navigate = useNavigate();
  const [changes, setChanges] = useState<Partial<RunLimits>>({});
  const b = run.progress,
    v = run.preview,
    edit = role !== 'viewer';
  const act = (action: string, body?: unknown) =>
    mutation.mutate({ path: '/reviews/' + run.id + '/' + action, body });
  const start = (body: string) =>
    mutation.mutate(
      { path: '/projects/' + run.project.id + '/mrs/' + run.mrIid, body },
      { onSuccess: (r) => navigate('/reviews/' + r.id) },
    );
  return (
    <Stack gap="xs">
      {b && (
        <Text size="sm">
          Tokens {(run.inputTokens + run.outputTokens).toLocaleString()} /{' '}
          {b.maxTotalTokens.toLocaleString()} · Steps {b.steps} / {b.maxSteps} ·
          Active {(b.elapsed / 60000).toFixed(1)} / {b.timeoutMinutes} min
        </Text>
      )}
      {edit && (
        <Group>
          {run.status === 'running' && b && (
            <Button loading={mutation.isPending} onClick={() => act('pause')}>
              Pause after step
            </Button>
          )}
          {run.status === 'paused' && (
            <Button loading={mutation.isPending} onClick={() => act('resume')}>
              Resume
            </Button>
          )}
          {['failed', 'superseded'].includes(run.status) &&
            run.jobType === 'review' && (
              <Button
                loading={mutation.isPending}
                onClick={() => start('review')}
              >
                Start fresh review
              </Button>
            )}
        </Group>
      )}
      {run.status === 'exhausted' && role !== 'admin' && (
        <Text>An admin can increase this run’s limits to continue.</Text>
      )}
      {b &&
        role === 'admin' &&
        ['paused', 'exhausted'].includes(run.status) && (
          <Paper withBorder p="md">
            <Stack>
              <Text fw={600}>Limits for this run only</Text>
              <SimpleGrid cols={{ base: 1, sm: 3 }}>
                {(
                  ['maxTotalTokens', 'maxSteps', 'timeoutMinutes'] as const
                ).map((key, i) => (
                  <NumberInput
                    key={key}
                    label={['Total tokens', 'Steps', 'Minutes'][i]}
                    min={b[key]}
                    max={[10000000, 200, 60][i]}
                    allowDecimal={false}
                    value={changes[key] ?? b[key]}
                    onChange={(value) =>
                      setChanges({ ...changes, [key]: Number(value) })
                    }
                  />
                ))}
              </SimpleGrid>
              <Button
                loading={mutation.isPending}
                onClick={() => act('continue', { ...b, ...changes })}
              >
                Update limits and continue
              </Button>
            </Stack>
          </Paper>
        )}
      {v && (
        <Paper withBorder p="md">
          <Stack>
            <Text fw={600}>Current {v.field}</Text>
            <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {v.original || 'Empty'}
            </Text>
            <Text fw={600}>Proposed {v.field}</Text>
            <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {v.value}
            </Text>
            {edit && (
              <Group>
                <Button
                  disabled={run.isDryRun || mutation.isPending}
                  onClick={() => act('apply')}
                >
                  Apply {v.field}
                </Button>
                <Button
                  variant="default"
                  disabled={mutation.isPending}
                  onClick={() => start(v.field)}
                >
                  Regenerate
                </Button>
              </Group>
            )}
          </Stack>
        </Paper>
      )}
    </Stack>
  );
};
