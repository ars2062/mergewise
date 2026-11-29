import { SegmentedControl } from '@mantine/core';
import type { SkillMode } from '@mergewise/shared';

export type SkillModeValue = SkillMode | 'inherit';

export type SkillModeInputProps = {
  value: SkillModeValue;
  onChange: (value: SkillModeValue) => void;
  /** Adds an "Inherit" option, for project overrides. */
  hasInherit?: boolean;
  isDisabled?: boolean;
};

const OPTIONS = [
  { value: 'always', label: 'Always' },
  { value: 'on_demand', label: 'On demand' },
  { value: 'off', label: 'Off' },
];

export const SkillModeInput = (props: SkillModeInputProps) => {
  const { value, onChange, hasInherit = false, isDisabled = false } = props;
  return (
    <SegmentedControl
      size="xs"
      value={value}
      onChange={(next) => onChange(next as SkillModeValue)}
      disabled={isDisabled}
      data={
        hasInherit
          ? [{ value: 'inherit', label: 'Inherit' }, ...OPTIONS]
          : OPTIONS
      }
    />
  );
};
