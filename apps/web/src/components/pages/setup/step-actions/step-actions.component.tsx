import { Button, Group } from '@mantine/core';

export type StepActionsProps = {
  canContinue: boolean;
  onDone: () => void;
};

/**
 * "Skip for now" / "Continue" row under an optional wizard step.
 */
export const StepActions = (props: StepActionsProps) => {
  const { canContinue, onDone } = props;
  return (
    <Group justify="space-between">
      <Button variant="subtle" color="gray" onClick={onDone}>
        Skip for now
      </Button>
      <Button disabled={!canContinue} onClick={onDone}>
        Continue
      </Button>
    </Group>
  );
};
