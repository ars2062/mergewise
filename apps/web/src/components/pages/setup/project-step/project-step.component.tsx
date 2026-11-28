import { Alert, Divider, Stack } from '@mantine/core';
import type { ProjectDto } from '@mergewise/shared';
import { IconCircleCheck } from '@tabler/icons-react';
import { useState } from 'react';

import { ConnectProjectForm } from '../../../connect-project-form';
import { StepActions } from '../step-actions/step-actions.component';

export type ProjectStepProps = {
  onDone: () => void;
};

export const ProjectStep = (props: ProjectStepProps) => {
  const { onDone } = props;
  const [project, setProject] = useState<ProjectDto>();

  return (
    <Stack>
      {project ? (
        <Alert
          color="green"
          icon={<IconCircleCheck size={18} />}
          title="Connected"
        >
          {project.pathWithNamespace} now has a webhook. Open a merge request
          there to get the first review.
        </Alert>
      ) : (
        <ConnectProjectForm onConnected={setProject} />
      )}
      <Divider />
      <StepActions canContinue={project !== undefined} onDone={onDone} />
    </Stack>
  );
};
