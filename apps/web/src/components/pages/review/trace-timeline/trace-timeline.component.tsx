import {
  Accordion,
  Affix,
  Badge,
  Box,
  Button,
  Code,
  CopyButton,
  Group,
  Paper,
  Stack,
  Text,
} from '@mantine/core';
import type { ReviewStatus, ReviewStepDto } from '@mergewise/shared';
import {
  IconArrowDown,
  IconArrowUp,
  IconMessage,
  IconTool,
} from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';

import { formatDateTime } from '../../../../utils';
import { EmptyState } from '../../../empty-state';
import { RunStatusBadge } from '../../../run-status-badge';

export type TraceTimelineProps = {
  steps: ReviewStepDto[];
  status: ReviewStatus;
  isVisible: boolean;
};

const asText = (value: unknown): string =>
  typeof value === 'string' ? value : (JSON.stringify(value, null, 2) ?? '');

const JsonBlock = (props: { label: string; value: unknown }) => {
  const { label, value } = props;
  if (value === null || value === undefined) return null;
  return (
    <Stack gap="xs" style={{ minWidth: 0 }}>
      <Group justify="space-between">
        <Text size="xs" c="dimmed">
          {label}
        </Text>
        <CopyButton value={asText(value)}>
          {({ copied, copy }) => (
            <Button
              size="compact-xs"
              variant="subtle"
              onClick={copy}
              aria-label={`Copy ${label.toLowerCase()}`}
            >
              {copied ? 'Copied' : 'Copy'}
            </Button>
          )}
        </CopyButton>
      </Group>
      <Code block style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
        {asText(value)}
      </Code>
    </Stack>
  );
};

const ToolCall = (props: { step: ReviewStepDto }) => {
  const { step } = props;
  return (
    <Accordion.Item value={step.id}>
      <Accordion.Control icon={<IconTool size={18} aria-hidden />}>
        <Group gap="xs">
          <Text fw={600} size="sm" style={{ overflowWrap: 'anywhere' }}>
            {step.toolName ?? 'Tool call'}
          </Text>
          <Text size="xs" c="dimmed">
            Step {step.stepNumber} · {formatDateTime(step.createdAt)}
          </Text>
          {step.isError && (
            <Badge color="red" variant="light">
              Refused or failed
            </Badge>
          )}
        </Group>
        <Text size="xs" c="dimmed">
          Technical details
        </Text>
        {step.isError && (
          <Text
            size="sm"
            c="red"
            lineClamp={2}
            style={{ overflowWrap: 'anywhere' }}
          >
            {asText(step.output)}
          </Text>
        )}
      </Accordion.Control>
      <Accordion.Panel>
        <Stack gap="md">
          <JsonBlock label="Input" value={step.input} />
          <JsonBlock label="Output" value={step.output} />
        </Stack>
      </Accordion.Panel>
    </Accordion.Item>
  );
};

type TraceEntry =
  | { kind: 'text'; step: ReviewStepDto }
  | { kind: 'tools'; steps: ReviewStepDto[] };

const groupSteps = (steps: ReviewStepDto[]): TraceEntry[] => {
  const entries: TraceEntry[] = [];
  for (const step of steps) {
    const previous = entries.at(-1);
    if (step.kind === 'text') entries.push({ kind: 'text', step });
    else if (previous?.kind === 'tools') previous.steps.push(step);
    else entries.push({ kind: 'tools', steps: [step] });
  }
  return entries;
};

/** Recorded agent messages and expandable tool payloads with opt-in scroll following. */
export const TraceTimeline = (props: TraceTimelineProps) => {
  const { steps, status, isVisible } = props;
  const isActive = ['queued', 'running', 'pausing'].includes(status);
  const [isFollowing, setIsFollowing] = useState(isActive);
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const [expandedGroups, setExpandedGroups] = useState<string[]>([]);
  const [seenCount, setSeenCount] = useState(steps.length);
  const [isPastTop, setIsPastTop] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const previousY = useRef(0);
  const touchY = useRef<number | null>(null);
  const latest = steps.at(-1);
  const entries = groupSteps(steps);
  const newCount = Math.max(0, steps.length - seenCount);

  const pauseFollowing = () => {
    setIsFollowing(false);
  };

  const followLatest = () => {
    setSeenCount(steps.length);
    setIsFollowing(true);
    bottomRef.current?.scrollIntoView({ block: 'end', behavior: 'instant' });
  };

  const goToTop = () => {
    pauseFollowing();
    topRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  };

  const changeExpanded = (ids: string[], group: ReviewStepDto[]) => {
    if (ids.some((id) => !expandedIds.includes(id))) pauseFollowing();
    const otherIds = expandedIds.filter(
      (id) => !group.some((step) => step.id === id),
    );
    setExpandedIds([...otherIds, ...ids]);
  };

  const changeGroups = (ids: string[]) => {
    if (ids.some((id) => !expandedGroups.includes(id))) pauseFollowing();
    setExpandedGroups(ids);
  };

  useEffect(() => {
    if (!isVisible) return;
    previousY.current = window.scrollY;
    const updateScroll = () => {
      if (window.scrollY < previousY.current) setIsFollowing(false);
      previousY.current = window.scrollY;
      setIsPastTop((topRef.current?.getBoundingClientRect().top ?? 0) < 0);
    };
    const onWheel = (event: WheelEvent) => {
      if (event.deltaY < 0) setIsFollowing(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLElement &&
        event.target.closest(
          'input, textarea, select, [contenteditable="true"]',
        )
      )
        return;
      if (
        ['ArrowUp', 'PageUp', 'Home'].includes(event.key) ||
        (event.key === ' ' && event.shiftKey)
      )
        setIsFollowing(false);
    };
    const onTouchStart = (event: TouchEvent) => {
      touchY.current = event.touches[0]?.clientY ?? null;
    };
    const onTouchMove = (event: TouchEvent) => {
      const y = event.touches[0]?.clientY;
      if (y !== undefined && touchY.current !== null && y > touchY.current)
        setIsFollowing(false);
      touchY.current = y ?? null;
    };
    const frame = requestAnimationFrame(updateScroll);
    window.addEventListener('scroll', updateScroll, { passive: true });
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('keydown', onKey);
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', updateScroll);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
    };
  }, [isVisible]);

  useEffect(() => {
    if (!isVisible || !isFollowing) return;
    const scrollToLatest = () => {
      bottomRef.current?.scrollIntoView({ block: 'end', behavior: 'instant' });
      previousY.current = window.scrollY;
      setSeenCount(steps.length);
    };
    const frame = requestAnimationFrame(scrollToLatest);
    const observer = new ResizeObserver(scrollToLatest);
    if (contentRef.current) observer.observe(contentRef.current);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [isVisible, isFollowing, steps.length]);

  return (
    <Box
      ref={topRef}
      style={{
        overflowAnchor: 'none',
        scrollMarginTop:
          'calc(var(--app-shell-header-height) + var(--mantine-spacing-md))',
      }}
    >
      <Paper
        withBorder
        p="sm"
        radius="md"
        mb="lg"
        bg="var(--mantine-color-body)"
        style={{
          position: 'sticky',
          top: 'var(--app-shell-header-height)',
          zIndex: 2,
        }}
      >
        <Stack gap="xs">
          <Group justify="space-between">
            <Group gap="xs">
              <RunStatusBadge status={status} />
              <Text size="sm">
                {steps.length} recorded{' '}
                {steps.length === 1 ? 'activity' : 'activities'}
              </Text>
            </Group>
            <Button
              size="compact-xs"
              variant="subtle"
              onClick={isFollowing ? pauseFollowing : followLatest}
              aria-pressed={isFollowing}
            >
              {isFollowing ? 'Following latest · Pause' : 'Follow latest'}
            </Button>
          </Group>
          <Text size="xs" c="dimmed" lineClamp={1}>
            {latest
              ? `Latest: ${latest.toolName ?? (asText(latest.output) || 'Agent message')}`
              : isActive
                ? 'Waiting for the first recorded activity…'
                : 'No activity recorded'}
          </Text>
        </Stack>
      </Paper>
      <Stack
        ref={contentRef}
        gap="lg"
        pb="xl"
        style={{ overflowAnchor: 'none' }}
      >
        {steps.length === 0 && (
          <EmptyState
            title={
              isActive
                ? 'Waiting for agent activity'
                : 'No steps recorded for this run.'
            }
            description={
              isActive
                ? 'Activity will appear here as the run progresses.'
                : 'Choose another run to inspect its agent activity.'
            }
          />
        )}
        <Accordion
          multiple
          transitionDuration={0}
          value={expandedGroups}
          onChange={changeGroups}
          variant="separated"
        >
          {entries.map((entry) => {
            if (entry.kind === 'text')
              return (
                <Box key={entry.step.id} mb="md">
                  <Paper p="md" withBorder radius="md">
                    <Group gap="xs" mb="xs">
                      <IconMessage size={18} aria-hidden />
                      <Text fw={600} size="sm">
                        Agent
                      </Text>
                      <Text size="xs" c="dimmed">
                        Step {entry.step.stepNumber} ·{' '}
                        {formatDateTime(entry.step.createdAt)}
                      </Text>
                    </Group>
                    {entry.step.isError && (
                      <Badge color="red" variant="light" mb="xs">
                        Refused or failed
                      </Badge>
                    )}
                    <Text
                      size="sm"
                      style={{
                        whiteSpace: 'pre-wrap',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {asText(entry.step.output)}
                    </Text>
                  </Paper>
                </Box>
              );
            const first = entry.steps[0];
            const last = entry.steps.at(-1)!;
            const errors = entry.steps.filter((step) => step.isError);
            return (
              <Accordion.Item key={first.id} value={first.id} mb="md">
                <Accordion.Control icon={<IconTool size={18} aria-hidden />}>
                  <Group gap="xs">
                    <Text fw={600} size="sm">
                      Used {entry.steps.length}{' '}
                      {entry.steps.length === 1 ? 'tool' : 'tools'}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {first.id === last.id
                        ? `Step ${first.stepNumber}`
                        : `Steps ${first.stepNumber}–${last.stepNumber}`}{' '}
                      · {formatDateTime(first.createdAt)}
                    </Text>
                    {errors.length > 0 && (
                      <Badge color="red" variant="light">
                        {errors.length} refused or failed
                      </Badge>
                    )}
                  </Group>
                  {errors.length > 0 && (
                    <Text
                      size="sm"
                      c="red"
                      lineClamp={2}
                      style={{ overflowWrap: 'anywhere' }}
                    >
                      {errors[0].toolName ?? 'Tool call'}:{' '}
                      {asText(errors[0].output)}
                    </Text>
                  )}
                </Accordion.Control>
                <Accordion.Panel>
                  <Accordion
                    multiple
                    transitionDuration={0}
                    value={expandedIds.filter((id) =>
                      entry.steps.some((step) => step.id === id),
                    )}
                    onChange={(ids) => changeExpanded(ids, entry.steps)}
                    variant="separated"
                  >
                    {entry.steps.map((step) => (
                      <ToolCall key={step.id} step={step} />
                    ))}
                  </Accordion>
                </Accordion.Panel>
              </Accordion.Item>
            );
          })}
        </Accordion>
      </Stack>
      <Box
        ref={bottomRef}
        pb="xl"
        style={{ minHeight: 'calc(var(--mantine-spacing-xl) * 4)' }}
      />
      {isVisible && (!isFollowing || isPastTop) && (
        <Affix
          position={{
            bottom: 'var(--mantine-spacing-md)',
            right: 'var(--mantine-spacing-md)',
          }}
        >
          <Stack gap="xs" align="flex-end">
            {!isFollowing && (
              <Button
                leftSection={<IconArrowDown size={16} />}
                onClick={followLatest}
                variant="filled"
                aria-label="Follow latest activity"
              >
                {newCount > 0
                  ? `${newCount} new · Follow latest`
                  : 'Follow latest'}
              </Button>
            )}
            {isPastTop && (
              <Button
                leftSection={<IconArrowUp size={16} />}
                onClick={goToTop}
                variant="default"
              >
                Go to top
              </Button>
            )}
          </Stack>
        </Affix>
      )}
    </Box>
  );
};
