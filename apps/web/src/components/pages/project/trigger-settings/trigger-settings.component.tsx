import { Button, Code, Group, Stack, Text, TextInput } from '@mantine/core';
import { schemaResolver, useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import {
  type ProjectConfig,
  projectConfigSchema,
  type ProjectDto,
} from '@mergewise/shared';

import { useUpdateProjectMutation } from '../../../../api';

export type TriggerSettingsProps = {
  project: ProjectDto;
  canEdit: boolean;
};

export const TriggerSettings = (props: TriggerSettingsProps) => {
  const { project, canEdit } = props;
  const updateProject = useUpdateProjectMutation();
  const form = useForm<ProjectConfig>({
    initialValues: project.config,
    validate: schemaResolver(projectConfigSchema, { sync: true }),
  });
  const { commandPrefix } = form.values;

  const save = async (config: ProjectConfig) => {
    await updateProject.mutateAsync({ id: project.id, config });
    notifications.show({ color: 'green', message: 'Triggers saved' });
  };

  return (
    <form onSubmit={form.onSubmit(save)}>
      <Stack maw={560}>
        <Text size="sm" c="dimmed">
          New merge requests and new commits are reviewed automatically, unless
          the MR is a draft or has the skip label.
        </Text>
        <TextInput
          label="Skip label"
          description="MRs with this label are never reviewed."
          disabled={!canEdit}
          {...form.getInputProps('skipLabel')}
        />
        <TextInput
          label="Title marker"
          description="Put it in the MR title to get a generated title."
          disabled={!canEdit}
          {...form.getInputProps('titleMarker')}
        />
        <TextInput
          label="Description marker"
          description="Put it in the description to get it filled in. The rest of your text stays."
          disabled={!canEdit}
          {...form.getInputProps('descriptionMarker')}
        />
        <TextInput
          label="Command prefix"
          disabled={!canEdit}
          {...form.getInputProps('commandPrefix')}
        />
        <Text size="sm" c="dimmed">
          Comment <Code>{commandPrefix}</Code> to re-run the review,{' '}
          <Code>{commandPrefix} describe</Code> to rewrite the description, or{' '}
          <Code>{commandPrefix} ask …</Code> to ask a question.
        </Text>
        {canEdit && (
          <Group justify="flex-end">
            <Button type="submit" loading={updateProject.isPending}>
              Save
            </Button>
          </Group>
        )}
      </Stack>
    </form>
  );
};
