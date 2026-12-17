import {
  Anchor,
  Badge,
  Button,
  Group,
  Loader,
  Modal,
  Pagination,
  Paper,
  SegmentedControl,
  Stack,
  Switch,
  Text,
  Title,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import type { MemoryContent, MemoryDto, ProjectDto } from '@mergewise/shared';
import { useState } from 'react';

import {
  useCreateMemoryMutation,
  useDeleteMemoryMutation,
  useKnowledgeMutation,
  useKnowledgeQuery,
  useMemoryActionMutation,
  useMemoryQuery,
  useMemoryRevisionsQuery,
  useUpdateMemoryMutation,
  useUpdateProjectMutation,
} from '../../../../api';
import { formatDateTime } from '../../../../utils';
import { EmptyState } from '../../../empty-state';
import { MemoryEditor } from '../../../memory-editor';

const MemoryCard = (props: { entry: MemoryDto; canEdit: boolean }) => {
  const { entry, canEdit } = props;
  const [isEditing, setIsEditing] = useState(false);
  const [hasHistory, setHasHistory] = useState(false);
  const edit = useUpdateMemoryMutation(entry.projectId);
  const action = useMemoryActionMutation(entry.projectId);
  const remove = useDeleteMemoryMutation(entry.projectId);
  const history = useMemoryRevisionsQuery(
    entry.projectId,
    entry.id,
    hasHistory,
  );
  const isPending = edit.isPending || action.isPending || remove.isPending;
  const apply = (value: 'approve' | 'reject' | 'archive' | 'confirm') =>
    action.mutate({ id: entry.id, revision: entry.revision, action: value });
  const save = async (content: MemoryContent) => {
    await edit.mutateAsync({
      ...content,
      id: entry.id,
      revision: entry.revision,
    });
    setIsEditing(false);
  };
  const confirmDelete = () =>
    modals.openConfirmModal({
      title: 'Delete this memory?',
      children: (
        <Text size="sm">
          This removes the entry and its revision history. Existing review
          traces are preserved.
        </Text>
      ),
      labels: { confirm: 'Delete', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: () =>
        remove.mutate({ id: entry.id, revision: entry.revision }),
    });
  return (
    <Paper withBorder p="md" radius="md">
      <Stack gap="sm">
        <Group justify="space-between">
          <Title order={4} style={{ overflowWrap: 'anywhere' }}>
            {entry.title}
          </Title>
          <Badge>{entry.status}</Badge>
        </Group>
        <Text
          size="sm"
          style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
        >
          {entry.explanation}
        </Text>
        {entry.paths.length > 0 && (
          <Text size="xs" ff="monospace" style={{ overflowWrap: 'anywhere' }}>
            {entry.paths.join(', ')}
          </Text>
        )}
        <Text size="xs" c="dimmed">
          Revision {entry.revision} ·{' '}
          {entry.createdById ? 'Maintainer-created' : 'Agent proposal'} · Last
          verified:{' '}
          {entry.verifiedAt
            ? formatDateTime(entry.verifiedAt)
            : 'Awaiting approval'}
        </Text>
        {entry.source && (
          <Stack gap={0}>
            <Anchor size="sm" href={entry.source.mrWebUrl} target="_blank">
              Source: !{entry.source.mrIid}
              {entry.source.discussionId
                ? ` · discussion ${entry.source.discussionId}`
                : ''}
            </Anchor>
            <Anchor size="xs" href={`/reviews/${entry.source.reviewId}`}>
              Source review · {entry.source.headSha.slice(0, 8)}
            </Anchor>
          </Stack>
        )}
        {canEdit && (
          <Group gap="xs">
            <Button
              size="xs"
              variant="default"
              onClick={() => setIsEditing(true)}
              disabled={isPending}
            >
              Edit
            </Button>
            {entry.status === 'pending' && (
              <>
                <Button
                  size="xs"
                  onClick={() => apply('approve')}
                  disabled={isPending}
                >
                  Approve
                </Button>
                <Button
                  size="xs"
                  variant="light"
                  color="red"
                  onClick={() => apply('reject')}
                  disabled={isPending}
                >
                  Reject
                </Button>
              </>
            )}
            {entry.status === 'active' && (
              <>
                <Button
                  size="xs"
                  variant="light"
                  onClick={() => apply('confirm')}
                  disabled={isPending}
                >
                  Confirm still valid
                </Button>
                <Button
                  size="xs"
                  variant="default"
                  onClick={() => apply('archive')}
                  disabled={isPending}
                >
                  Archive
                </Button>
              </>
            )}
            <Button
              size="xs"
              variant="subtle"
              color="red"
              onClick={confirmDelete}
              disabled={isPending}
            >
              Delete
            </Button>
          </Group>
        )}
        <Button
          size="xs"
          variant="subtle"
          onClick={() => setHasHistory(!hasHistory)}
        >
          {hasHistory ? 'Hide history' : 'Revision history'}
        </Button>
        {hasHistory && !history.data && !history.error && <Loader size="sm" />}
        {history.error && (
          <Text c="red" size="sm">
            Could not load history. Refresh to try again.
          </Text>
        )}
        {hasHistory &&
          history.data?.map((item) => (
            <Paper key={item.revision} withBorder p="xs">
              <Text size="xs" c="dimmed">
                Revision {item.revision} · {formatDateTime(item.createdAt)}
              </Text>
              <Text size="sm" fw={500}>
                {item.title}
              </Text>
              <Text
                size="sm"
                style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
              >
                {item.explanation}
              </Text>
              {item.paths.length > 0 && (
                <Text size="xs">{item.paths.join(', ')}</Text>
              )}
            </Paper>
          ))}
        <Modal
          opened={isEditing}
          onClose={() => setIsEditing(false)}
          title="Edit memory"
        >
          <MemoryEditor
            key={entry.revision}
            initialValues={entry}
            isPending={edit.isPending}
            onSave={save}
            onCancel={() => setIsEditing(false)}
          />
        </Modal>
      </Stack>
    </Paper>
  );
};

export const ProjectMemory = (props: {
  project: ProjectDto;
  canEdit: boolean;
}) => {
  const { project, canEdit } = props;
  const [status, setStatus] = useState<MemoryDto['status']>('active');
  const [page, setPage] = useState(1);
  const [isCreating, setIsCreating] = useState(false);
  const entries = useMemoryQuery(project.id, status, (page - 1) * 50);
  const create = useCreateMemoryMutation(project.id);
  const updateProject = useUpdateProjectMutation();
  const changeStatus = (value: string) => {
    setStatus(value as MemoryDto['status']);
    setPage(1);
  };
  const save = async (content: MemoryContent) => {
    await create.mutateAsync(content);
    setIsCreating(false);
    changeStatus('active');
  };
  const { semanticEnabled, indexCode, memoryEnabled } = project.config;
  const { data: sync } = useKnowledgeQuery(
    project.id,
    memoryEnabled && semanticEnabled,
  );
  const index = useKnowledgeMutation(project.id);
  const busy = !canEdit || updateProject.isPending || index.isPending;
  const reset = (action: 'delete' | 'rebuild') =>
    modals.openConfirmModal({
      title:
        action === 'delete'
          ? 'Delete index and disable semantic search?'
          : 'Rebuild index?',
      children: (
        <Text>
          The current index will be removed. Saved decisions and review traces
          are preserved.
        </Text>
      ),
      labels: {
        confirm: action === 'delete' ? 'Delete' : 'Rebuild',
        cancel: 'Cancel',
      },
      onConfirm: () => index.mutate(action),
    });
  const toggle = (isEnabled: boolean) =>
    updateProject.mutate({
      id: project.id,
      config: { memoryEnabled: isEnabled },
    });
  return (
    <Stack>
      <Switch
        label="Enable project memory"
        description="Reviews can consult approved knowledge and propose new lessons. Disabling preserves existing entries."
        checked={project.config.memoryEnabled}
        onChange={(event) => toggle(event.currentTarget.checked)}
        disabled={!canEdit || updateProject.isPending}
      />
      {(memoryEnabled || semanticEnabled) && (
        <Text size="sm" c="dimmed">
          Experimental search may miss relevant results. The embedding provider
          receives approved decisions and search queries, plus file paths and
          source excerpts if indexing is enabled. Provider charges may apply.
          Secret masking can miss sensitive data. Use a trusted endpoint.
          {!memoryEnabled &&
            semanticEnabled &&
            ' Enabling memory resumes your saved search and indexing settings.'}
        </Text>
      )}
      {memoryEnabled && (
        <Paper withBorder p="md">
          <Stack gap="sm">
            <Switch
              label={
                <>
                  Semantic search{' '}
                  <Badge color="orange" size="sm">
                    Experimental
                  </Badge>
                </>
              }
              description="Send approved decisions and review search queries to the configured embedding service."
              checked={semanticEnabled}
              disabled={busy || (!semanticEnabled && !sync?.available)}
              onChange={(event) =>
                updateProject.mutate({
                  id: project.id,
                  config: { semanticEnabled: event.currentTarget.checked },
                })
              }
            />
            {sync && !sync.available && (
              <Text size="sm">
                Configure an embedding endpoint, model and pgvector to enable
                semantic search.
              </Text>
            )}
            <Switch
              label={
                <>
                  Index default branch code and documentation{' '}
                  <Badge color="orange" size="sm">
                    Experimental
                  </Badge>
                </>
              }
              description="Send eligible source files to the embedding service and store excerpts in PostgreSQL. Turning this off removes indexed code."
              checked={indexCode}
              disabled={
                busy || (!indexCode && (!semanticEnabled || !sync?.available))
              }
              onChange={(event) =>
                updateProject.mutate({
                  id: project.id,
                  config: { indexCode: event.currentTarget.checked },
                })
              }
            />
            {sync && (
              <Text size="sm">
                {sync.files} files indexed · {sync.done}/{sync.total} paths
                checked ·{' '}
                {sync.synced
                  ? 'Last sync ' + formatDateTime(sync.synced)
                  : 'No completed sync'}
                {semanticEnabled ? ' · Checks every five minutes' : ''}
              </Text>
            )}
            {sync?.error && (
              <Text c="red" size="sm">
                {sync.error}
              </Text>
            )}
            {canEdit && (
              <Group>
                <Button
                  variant="light"
                  disabled={busy || !semanticEnabled || !sync?.available}
                  onClick={() => reset('rebuild')}
                >
                  Rebuild index
                </Button>
                <Button
                  variant="subtle"
                  color="red"
                  disabled={busy}
                  onClick={() => reset('delete')}
                >
                  Delete index
                </Button>
              </Group>
            )}
          </Stack>
        </Paper>
      )}
      <Text size="sm" c="dimmed">
        Approve specific lessons supported by human feedback or explicit
        decisions. Current code and repository conventions take precedence.
        Archive entries when they become outdated.
      </Text>
      <Group justify="space-between">
        <SegmentedControl
          value={status}
          onChange={changeStatus}
          data={[
            { value: 'active', label: 'Active' },
            { value: 'pending', label: 'Pending' },
            { value: 'archived', label: 'Archived' },
          ]}
        />
        {canEdit && (
          <Button onClick={() => setIsCreating(true)}>Add memory</Button>
        )}
      </Group>
      {entries.isPending && <Loader />}
      {entries.error && (
        <Text c="red">Could not load memory. Refresh to try again.</Text>
      )}
      {entries.data?.items.length === 0 && (
        <EmptyState
          title={`No ${status} memories`}
          description={
            status === 'pending'
              ? 'Agent proposals appear here after successful reviews. Approve only lessons that should apply to future reviews.'
              : 'Add a specific lesson or review pending proposals to build project knowledge.'
          }
        />
      )}
      {entries.data?.items.map((entry) => (
        <MemoryCard key={entry.id} entry={entry} canEdit={canEdit} />
      ))}
      {entries.data?.items.length === 0 && page > 1 && (
        <Button variant="default" onClick={() => setPage(1)}>
          Back to first page
        </Button>
      )}
      {(entries.data?.total ?? 0) > 50 && (
        <Pagination
          value={page}
          onChange={setPage}
          total={Math.ceil(entries.data!.total / 50)}
        />
      )}
      <Modal
        opened={isCreating}
        onClose={() => setIsCreating(false)}
        title="Add approved memory"
      >
        <MemoryEditor
          isPending={create.isPending}
          onSave={save}
          onCancel={() => setIsCreating(false)}
        />
      </Modal>
    </Stack>
  );
};
