import { Button, Stack, Stepper, Text } from '@mantine/core';
import { useState } from 'react';
import { Link, Navigate } from 'react-router';

import { useSetupStatusQuery } from '../api';
import { AuthCard } from '../components/auth-card';
import {
  AdminStep,
  ConnectionStep,
  ProjectStep,
  ProviderStep,
} from '../components/pages/setup';

export default function SetupPage() {
  const status = useSetupStatusQuery();
  const [active, setActive] = useState(0);
  const next = () => setActive((step) => step + 1);

  if (status.data && !status.data.needsSetup && active === 0) {
    return <Navigate to="/login" replace />;
  }

  return (
    <AuthCard
      title="Welcome"
      description="A few steps and your first merge request gets reviewed."
      width={640}
    >
      <Stepper active={active} size="sm" allowNextStepsSelect={false}>
        <Stepper.Step label="Admin" description="Your account">
          <AdminStep onDone={next} />
        </Stepper.Step>
        <Stepper.Step label="AI provider" description="Who writes reviews">
          <ProviderStep onDone={next} />
        </Stepper.Step>
        <Stepper.Step label="GitLab" description="Where to post">
          <ConnectionStep onDone={next} />
        </Stepper.Step>
        <Stepper.Step label="Project" description="What to review">
          <ProjectStep onDone={next} />
        </Stepper.Step>
        <Stepper.Completed>
          <Stack align="flex-start">
            <Text>
              You're set up. Anything you skipped can be added later under
              Settings.
            </Text>
            <Button component={Link} to="/" replace>
              Go to the dashboard
            </Button>
          </Stack>
        </Stepper.Completed>
      </Stepper>
    </AuthCard>
  );
}
