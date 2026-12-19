import { Group, Radio, Stack, Text } from '@mantine/core';
import { DELIVERY_MODES, type DeliveryMode } from '@mergewise/shared';

export const DELIVERY_MODE_INFO: Record<
  DeliveryMode,
  { label: string; description: string }
> = {
  draft: {
    label: 'Draft notes',
    description:
      'Comments land as GitLab draft notes. You read them and press Submit review.',
  },
  publish: {
    label: 'Publish',
    description: 'Comments are posted right away.',
  },
  approval: {
    label: 'Approval',
    description:
      'Findings wait in the review inbox until someone picks which ones to post.',
  },
};

export type DeliveryModeInputProps = {
  value: DeliveryMode;
  onChange: (value: DeliveryMode) => void;
};

export const DeliveryModeInput = (props: DeliveryModeInputProps) => {
  const { value, onChange } = props;
  const change = (next: string) => onChange(next as DeliveryMode);
  return (
    <Radio.Group
      label="How comments are delivered"
      value={value}
      onChange={change}
    >
      <Stack gap="xs" mt="xs">
        {DELIVERY_MODES.map((mode) => (
          <Radio.Card
            key={mode}
            value={mode}
            p="sm"
            radius="md"
            bd={
              value === mode
                ? '1px solid var(--mantine-primary-color-filled)'
                : undefined
            }
            bg={
              value === mode ? 'var(--mantine-primary-color-light)' : undefined
            }
          >
            <Group wrap="nowrap" align="flex-start">
              <Radio.Indicator />
              <Stack gap={2}>
                <Text fw={500} size="sm">
                  {DELIVERY_MODE_INFO[mode].label}
                </Text>
                <Text c="dimmed" size="xs">
                  {DELIVERY_MODE_INFO[mode].description}
                </Text>
              </Stack>
            </Group>
          </Radio.Card>
        ))}
      </Stack>
    </Radio.Group>
  );
};
