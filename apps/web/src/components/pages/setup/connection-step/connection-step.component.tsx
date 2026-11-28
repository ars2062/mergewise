import { Divider, Stack } from '@mantine/core';
import type { ScmConnectionDto } from '@mergewise/shared';
import { useState } from 'react';

import { useTestScmConnectionMutation } from '../../../../api';
import { ScmConnectionForm } from '../../../scm-connection-form';
import {
  describeScmConnectionTest,
  TestResultAlert,
} from '../../../test-result-alert';
import { StepActions } from '../step-actions/step-actions.component';

export type ConnectionStepProps = {
  onDone: () => void;
};

export const ConnectionStep = (props: ConnectionStepProps) => {
  const { onDone } = props;
  const [connection, setConnection] = useState<ScmConnectionDto>();
  const testConnection = useTestScmConnectionMutation();
  const result =
    testConnection.data && describeScmConnectionTest(testConnection.data);

  const saveAndTest = (saved: ScmConnectionDto) => {
    setConnection(saved);
    testConnection.mutate(saved.id);
  };

  return (
    <Stack>
      <ScmConnectionForm
        key={connection?.id ?? 'new'}
        connection={connection}
        submitLabel={testConnection.isPending ? 'Testing…' : 'Save and test'}
        onSaved={saveAndTest}
      />
      {result && <TestResultAlert result={result} />}
      <Divider />
      <StepActions canContinue={!!result?.ok} onDone={onDone} />
    </Stack>
  );
};
