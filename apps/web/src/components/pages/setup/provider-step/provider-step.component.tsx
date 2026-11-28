import { Divider, Stack } from '@mantine/core';
import type { AiProviderDto } from '@mergewise/shared';
import { useState } from 'react';

import { useTestAiProviderMutation } from '../../../../api';
import { AiProviderForm } from '../../../ai-provider-form';
import {
  describeAiProviderTest,
  TestResultAlert,
} from '../../../test-result-alert';
import { StepActions } from '../step-actions/step-actions.component';

export type ProviderStepProps = {
  onDone: () => void;
};

export const ProviderStep = (props: ProviderStepProps) => {
  const { onDone } = props;
  const [provider, setProvider] = useState<AiProviderDto>();
  const testProvider = useTestAiProviderMutation();
  const result = testProvider.data && describeAiProviderTest(testProvider.data);

  const saveAndTest = (saved: AiProviderDto) => {
    setProvider(saved);
    testProvider.mutate(saved.id);
  };

  return (
    <Stack>
      <AiProviderForm
        key={provider?.id ?? 'new'}
        provider={provider}
        submitLabel={testProvider.isPending ? 'Testing…' : 'Save and test'}
        onSaved={saveAndTest}
      />
      {result && <TestResultAlert result={result} />}
      <Divider />
      <StepActions canContinue={!!result?.ok} onDone={onDone} />
    </Stack>
  );
};
