import { Stack, Tabs, Text } from '@mantine/core';
import { PROMPT_KINDS, type PromptScope } from '@mergewise/shared';

import { PROMPT_KIND_INFO, PromptEditor } from '../prompt-editor';

export type PromptKindTabsProps = {
  scope: PromptScope;
  projectId?: string;
  canEdit: boolean;
  canPreview: boolean;
};

/**
 * One {@link PromptEditor} per prompt kind, in tabs.
 */
export const PromptKindTabs = (props: PromptKindTabsProps) => {
  const { scope, projectId, canEdit, canPreview } = props;
  return (
    <Tabs defaultValue="review" variant="pills" keepMounted={false}>
      <Tabs.List mb="md">
        {PROMPT_KINDS.map((kind) => (
          <Tabs.Tab key={kind} value={kind}>
            {PROMPT_KIND_INFO[kind].label}
          </Tabs.Tab>
        ))}
      </Tabs.List>
      {PROMPT_KINDS.map((kind) => (
        <Tabs.Panel key={kind} value={kind}>
          <Stack>
            <Text size="sm" c="dimmed">
              {PROMPT_KIND_INFO[kind].description}
            </Text>
            <PromptEditor
              kind={kind}
              scope={scope}
              projectId={projectId}
              canEdit={canEdit}
              canPreview={canPreview}
            />
          </Stack>
        </Tabs.Panel>
      ))}
    </Tabs>
  );
};
