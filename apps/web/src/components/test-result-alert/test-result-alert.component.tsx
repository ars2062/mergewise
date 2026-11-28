import { Alert } from '@mantine/core';
import { IconCircleCheck, IconCircleX } from '@tabler/icons-react';

import type { TestResult } from './test-result.util';

export type TestResultAlertProps = {
  result: TestResult;
};

export const TestResultAlert = (props: TestResultAlertProps) => {
  const { result } = props;
  const Icon = result.ok ? IconCircleCheck : IconCircleX;
  return (
    <Alert
      color={result.ok ? 'green' : 'red'}
      icon={<Icon size={18} />}
      title={result.ok ? 'Test passed' : 'Test failed'}
    >
      {result.message}
    </Alert>
  );
};
