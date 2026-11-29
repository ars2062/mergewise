import {
  Badge,
  Code,
  Group,
  Spoiler,
  Stack,
  Text,
  Timeline,
} from '@mantine/core';
import type { ReviewStepDto } from '@mergewise/shared';
import { IconAlertTriangle, IconMessage, IconTool } from '@tabler/icons-react';

export type TraceTimelineProps = {
  steps: ReviewStepDto[];
};

const asText = (value: unknown) =>
  typeof value === 'string' ? value : JSON.stringify(value, null, 2);

const JsonBlock = (props: { label: string; value: unknown }) => {
  const { label, value } = props;
  if (value === null || value === undefined) return null;
  return (
    <Stack gap={2}>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Spoiler maxHeight={120} showLabel="Show all" hideLabel="Show less">
        <Code block style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
          {asText(value)}
        </Code>
      </Spoiler>
    </Stack>
  );
};

/**
 * The agent trace: one item per tool call (input and output) or text the model wrote, in order.
 * Refused or failed calls are marked.
 */
export const TraceTimeline = (props: TraceTimelineProps) => {
  const { steps } = props;
  if (steps.length === 0) {
    return (
      <Text c="dimmed" size="sm">
        No steps recorded for this run.
      </Text>
    );
  }
  return (
    <Timeline bulletSize={24} lineWidth={2}>
      {steps.map((step) => {
        const Icon = step.isError
          ? IconAlertTriangle
          : step.kind === 'tool'
            ? IconTool
            : IconMessage;
        return (
          <Timeline.Item
            key={step.id}
            bullet={<Icon size={14} />}
            color={step.isError ? 'red' : undefined}
            title={
              <Group gap="xs">
                <Text
                  size="sm"
                  fw={600}
                  ff={step.toolName ? 'monospace' : undefined}
                >
                  {step.toolName ?? 'Model text'}
                </Text>
                <Text size="xs" c="dimmed">
                  step {step.stepNumber}
                </Text>
                {step.isError && (
                  <Badge size="xs" color="red" variant="light">
                    Refused or failed
                  </Badge>
                )}
              </Group>
            }
          >
            <Stack gap="xs" mt={4}>
              {step.kind === 'tool' && (
                <JsonBlock label="Input" value={step.input} />
              )}
              <JsonBlock
                label={step.kind === 'tool' ? 'Output' : 'Text'}
                value={step.output}
              />
            </Stack>
          </Timeline.Item>
        );
      })}
    </Timeline>
  );
};
