import {
  Button,
  Group,
  NumberInput,
  Select,
  Stack,
  Switch,
  TagsInput,
  TextInput,
} from '@mantine/core';
import { schemaResolver, useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { projectConfigSchema, type ProjectDto } from '@mergewise/shared';

import { useUpdateProjectMutation } from '../../../../api';

export type ReviewSettingsProps = {
  project: ProjectDto;
  canEdit: boolean;
};

const reviewSettingsSchema = projectConfigSchema.pick({
  language: true,
  maxComments: true,
  conventionPaths: true,
  allowRepoPrompts: true,
  titleStyle: true,
  dryRun: true,
  maxBotReplies: true,
  dismissKeywords: true,
  maxSteps: true,
  maxTotalTokens: true,
  reviewCompactAtTokens: true,
  timeoutMinutes: true,
});

type Values = ReturnType<typeof reviewSettingsSchema.parse>;

export const ReviewSettings = (props: ReviewSettingsProps) => {
  const { project, canEdit } = props;
  const updateProject = useUpdateProjectMutation();
  const form = useForm<Values>({
    initialValues: reviewSettingsSchema.parse(project.config),
    validate: schemaResolver(reviewSettingsSchema, { sync: true }),
  });

  const save = async (config: Values) => {
    await updateProject.mutateAsync({ id: project.id, config });
    notifications.show({ color: 'green', message: 'Review settings saved' });
  };

  return (
    <form onSubmit={form.onSubmit(save)}>
      <Stack maw={560}>
        <TextInput
          label="Language"
          description="Comments, titles and descriptions are written in it."
          disabled={!canEdit}
          {...form.getInputProps('language')}
        />
        <NumberInput
          label="Comments per review"
          description="The most a single review posts. The least important are dropped first."
          min={1}
          max={100}
          disabled={!canEdit}
          {...form.getInputProps('maxComments')}
        />
        <TagsInput
          label="Convention folders"
          description="Docs here are offered to the review; it reads the ones that apply to the change."
          disabled={!canEdit}
          {...form.getInputProps('conventionPaths')}
        />
        <Select
          label="Title style"
          data={[
            { value: 'conventional', label: 'Conventional commits (feat: …)' },
            { value: 'plain', label: 'Plain sentence' },
          ]}
          allowDeselect={false}
          disabled={!canEdit}
          {...form.getInputProps('titleStyle')}
        />
        <Switch
          label="Allow prompts from the repository"
          description="Files in .ai-review/ on the target branch can add to or replace the prompts. Anyone who can merge to that branch can change what the bot is told."
          disabled={!canEdit}
          {...form.getInputProps('allowRepoPrompts', { type: 'checkbox' })}
        />
        <NumberInput
          label="Bot replies per thread"
          description="After this many replies the bot stops and the thread waits for a person."
          min={0}
          max={20}
          disabled={!canEdit}
          {...form.getInputProps('maxBotReplies')}
        />
        <TagsInput
          label="Dismissal words"
          description="A short reply with one of these resolves the bot's thread right away, without asking the model."
          disabled={!canEdit}
          {...form.getInputProps('dismissKeywords')}
        />
        <Switch
          label="Dry run"
          description="Reviews run and findings are stored, but nothing is posted to GitLab."
          disabled={!canEdit}
          {...form.getInputProps('dryRun', { type: 'checkbox' })}
        />
        <Group grow align="flex-start">
          <NumberInput
            label="Max steps"
            description="Model turns per job"
            min={5}
            max={200}
            disabled={!canEdit}
            {...form.getInputProps('maxSteps')}
          />
          <NumberInput
            label="Max tokens"
            description="Input + output per job"
            min={10_000}
            step={100_000}
            thousandSeparator
            disabled={!canEdit}
            {...form.getInputProps('maxTotalTokens')}
          />
          <NumberInput
            label="Time limit"
            description="Minutes per job"
            min={1}
            max={60}
            disabled={!canEdit}
            {...form.getInputProps('timeoutMinutes')}
          />
        </Group>
        <NumberInput
          label="Compact reviews at (tokens)"
          description="0 disables compaction. Start at 75% of the model’s context window. Reviews trim older reads and use an extra model turn to summarize them when budget allows."
          min={0}
          max={10_000_000}
          step={1000}
          thousandSeparator
          disabled={!canEdit}
          {...form.getInputProps('reviewCompactAtTokens')}
        />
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
