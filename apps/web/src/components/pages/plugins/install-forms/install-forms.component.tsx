import {
  Alert,
  Button,
  Code,
  Group,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import { IconAlertTriangle } from '@tabler/icons-react';
import { useState } from 'react';

import {
  useInstallCodePluginMutation,
  useInstallSkillPackMutation,
} from '../../../../api';

export type InstallFormsProps = {
  isCodePluginsAllowed: boolean;
};

/**
 * Install a skill pack from git, or a code plugin from npm (behind a warning and a confirmation).
 */
export const InstallForms = (props: InstallFormsProps) => {
  const { isCodePluginsAllowed } = props;
  const installSkillPack = useInstallSkillPackMutation();
  const installCodePlugin = useInstallCodePluginMutation();
  const [gitUrl, setGitUrl] = useState('');
  const [ref, setRef] = useState('');
  const [spec, setSpec] = useState('');

  const installPack = async () => {
    const plugin = await installSkillPack.mutateAsync({
      gitUrl,
      ref: ref.trim() || 'HEAD',
    });
    notifications.show({
      color: 'green',
      message: `${plugin.name}: ${plugin.skills.length} skills at ${plugin.pinned.slice(0, 8)}`,
    });
    setGitUrl('');
    setRef('');
  };

  const installCode = async () => {
    const plugin = await installCodePlugin.mutateAsync({ spec });
    notifications.show({
      color: 'green',
      message: `${plugin.name}@${plugin.pinned} installed. Turn it on below.`,
    });
    setSpec('');
  };

  const confirmCode = () =>
    modals.openConfirmModal({
      title: 'Install a code plugin?',
      children: (
        <Text size="sm">
          <Code>{spec}</Code> will run inside the server with access to the
          database, every stored token and every repository the bot can read.
          Only install code you have read or trust. Install scripts are not run;
          the exact version and its hash are recorded.
        </Text>
      ),
      labels: { confirm: 'Install', cancel: 'Cancel' },
      confirmProps: { color: 'orange' },
      onConfirm: installCode,
    });

  return (
    <SimpleGrid cols={{ base: 1, md: 2 }}>
      <Paper withBorder p="md" radius="md">
        <Stack gap="sm">
          <Title order={5}>Skill pack from git</Title>
          <Text size="xs" c="dimmed">
            A repo with <Code>skills/&lt;name&gt;/SKILL.md</Code> files. It's
            pinned to the commit it resolves to.
          </Text>
          <TextInput
            label="Git URL"
            placeholder="https://github.com/org/skills.git"
            value={gitUrl}
            onChange={(event) => setGitUrl(event.currentTarget.value)}
          />
          <TextInput
            label="Branch, tag or commit"
            placeholder="HEAD"
            value={ref}
            onChange={(event) => setRef(event.currentTarget.value)}
          />
          <Group justify="flex-end">
            <Button
              onClick={installPack}
              disabled={!gitUrl.trim()}
              loading={installSkillPack.isPending}
            >
              Install
            </Button>
          </Group>
        </Stack>
      </Paper>
      <Paper withBorder p="md" radius="md">
        <Stack gap="sm">
          <Title order={5}>Code plugin from npm</Title>
          {isCodePluginsAllowed ? (
            <>
              <Alert color="orange" icon={<IconAlertTriangle size={16} />}>
                Code plugins run inside the server. Install only what you trust.
              </Alert>
              <TextInput
                label="Package"
                placeholder="mergewise-plugin-semgrep@1.0.0 or a git URL"
                value={spec}
                onChange={(event) => setSpec(event.currentTarget.value)}
              />
              <Group justify="flex-end">
                <Button
                  color="orange"
                  onClick={confirmCode}
                  disabled={!spec.trim()}
                  loading={installCodePlugin.isPending}
                >
                  Install
                </Button>
              </Group>
            </>
          ) : (
            <Text size="sm" c="dimmed">
              Turned off on this server. Set{' '}
              <Code>ALLOW_CODE_PLUGINS=true</Code> to allow admins to install
              them.
            </Text>
          )}
        </Stack>
      </Paper>
    </SimpleGrid>
  );
};
