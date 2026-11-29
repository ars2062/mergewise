import {
  Alert,
  Badge,
  Button,
  Code,
  Group,
  Paper,
  Stack,
  Switch,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import type { PluginDto, SkillMode } from '@mergewise/shared';

import {
  useDeletePluginMutation,
  useSetSkillModeMutation,
  useUpdatePluginMutation,
  useUpdatePluginSourceMutation,
} from '../../../../api';
import { SkillModeInput, type SkillModeValue } from '../../../skill-mode-input';
import { PluginSettingsForm } from '../plugin-settings-form/plugin-settings-form.component';

export type PluginCardProps = {
  plugin: PluginDto;
};

/**
 * An installed plugin: where it came from, what's pinned, its skills with their global modes,
 * and for code plugins the enable switch and settings.
 */
export const PluginCard = (props: PluginCardProps) => {
  const { plugin } = props;
  const updateSource = useUpdatePluginSourceMutation();
  const updatePlugin = useUpdatePluginMutation();
  const deletePlugin = useDeletePluginMutation();
  const setSkillMode = useSetSkillModeMutation();
  const isCode = plugin.kind === 'code';

  const changeMode = (skillId: string, mode: SkillModeValue) =>
    setSkillMode.mutate({ skillId, mode: mode as SkillMode });

  const confirmUninstall = () =>
    modals.openConfirmModal({
      title: `Uninstall ${plugin.name}?`,
      children: (
        <Text size="sm">
          {isCode
            ? 'Its files are deleted and its tools and hooks stop running.'
            : 'Its skills are removed from every project.'}
        </Text>
      ),
      labels: { confirm: 'Uninstall', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: () => deletePlugin.mutate(plugin.id),
    });

  return (
    <Paper withBorder p="md" radius="md">
      <Stack gap="sm">
        <Group justify="space-between" align="flex-start">
          <Stack gap={2}>
            <Group gap="xs">
              <Title order={4}>{plugin.name}</Title>
              <Badge variant="light" color={isCode ? 'orange' : 'blue'}>
                {isCode ? 'Code plugin' : 'Skill pack'}
              </Badge>
            </Group>
            <Text size="xs" c="dimmed">
              {plugin.source} ·{' '}
              <Code>{isCode ? plugin.pinned : plugin.pinned.slice(0, 10)}</Code>
              {plugin.integrity && ` · ${plugin.integrity.slice(0, 20)}…`}
            </Text>
          </Stack>
          <Group gap="xs">
            {isCode && (
              <Switch
                label="Enabled"
                checked={plugin.isEnabled}
                onChange={(event) =>
                  updatePlugin.mutate({
                    id: plugin.id,
                    isEnabled: event.currentTarget.checked,
                  })
                }
              />
            )}
            {!isCode && (
              <Button
                size="xs"
                variant="default"
                onClick={() => updateSource.mutate(plugin.id)}
                loading={updateSource.isPending}
              >
                Update
              </Button>
            )}
            <Button
              size="xs"
              variant="subtle"
              color="red"
              onClick={confirmUninstall}
            >
              Uninstall
            </Button>
          </Group>
        </Group>
        {plugin.loadError && (
          <Alert color="red" title="Failed to load">
            {plugin.loadError}
          </Alert>
        )}
        {plugin.skills.length > 0 && (
          <Table.ScrollContainer minWidth={560}>
            <Table verticalSpacing="xs">
              <Table.Tbody>
                {plugin.skills.map((skill) => (
                  <Table.Tr key={skill.id}>
                    <Table.Td>
                      <Text size="sm" fw={500} ff="monospace">
                        {skill.name}
                      </Text>
                      <Text size="xs" c="dimmed" lineClamp={2}>
                        {skill.description}
                      </Text>
                    </Table.Td>
                    <Table.Td w={260}>
                      <SkillModeInput
                        value={skill.mode}
                        onChange={(mode) => changeMode(skill.id, mode)}
                      />
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
        {isCode && plugin.settingsSchema && (
          <PluginSettingsForm
            pluginId={plugin.id}
            schema={plugin.settingsSchema}
            settings={plugin.settings}
          />
        )}
      </Stack>
    </Paper>
  );
};
