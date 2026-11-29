import { Stack, Text, Title } from '@mantine/core';
import { hasRole } from '@mergewise/shared';

import { useCurrentUser } from '../api';
import { PromptKindTabs } from '../components/prompt-kind-tabs';

export default function PromptsPage() {
  const user = useCurrentUser();
  return (
    <Stack>
      <Stack gap={0}>
        <Title order={2}>Prompts</Title>
        <Text c="dimmed" size="sm">
          Global prompts apply to every project. Projects can add to or replace
          them in their own settings.
        </Text>
      </Stack>
      <PromptKindTabs
        scope="global"
        canEdit={hasRole(user.role, 'admin')}
        canPreview={hasRole(user.role, 'maintainer')}
      />
    </Stack>
  );
}
