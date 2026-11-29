import {
  Badge,
  Button,
  Group,
  Paper,
  SimpleGrid,
  Stack,
  Text,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import type { PluginDto, PluginPreset } from '@mergewise/shared';

import { useInstallPresetMutation } from '../../../../api';

export type PresetGalleryProps = {
  presets: PluginPreset[];
  installed: PluginDto[];
};

export const PresetGallery = (props: PresetGalleryProps) => {
  const { presets, installed } = props;
  const installPreset = useInstallPresetMutation();

  const install = async (preset: PluginPreset) => {
    const plugin = await installPreset.mutateAsync(preset.id);
    notifications.show({
      color: 'green',
      message: `${plugin.name} installed at ${plugin.pinned.slice(0, 8)}`,
    });
  };

  return (
    <SimpleGrid cols={{ base: 1, sm: 2 }}>
      {presets.map((preset) => {
        const isInstalled = installed.some((p) => p.source === preset.gitUrl);
        return (
          <Paper key={preset.id} withBorder p="md" radius="md">
            <Stack gap="xs" h="100%" justify="space-between">
              <Stack gap={4}>
                <Group gap="xs">
                  <Text fw={600}>{preset.name}</Text>
                  {isInstalled && (
                    <Badge size="xs" variant="light" color="green">
                      Installed
                    </Badge>
                  )}
                </Group>
                <Text size="sm" c="dimmed">
                  {preset.description}
                </Text>
                <Text size="xs" c="dimmed" ff="monospace">
                  {Object.keys(preset.skills).join(', ')}
                </Text>
              </Stack>
              <Group justify="flex-end">
                <Button
                  size="xs"
                  variant={isInstalled ? 'default' : 'filled'}
                  onClick={() => install(preset)}
                  loading={
                    installPreset.isPending &&
                    installPreset.variables === preset.id
                  }
                >
                  {isInstalled ? 'Reinstall' : 'Install'}
                </Button>
              </Group>
            </Stack>
          </Paper>
        );
      })}
    </SimpleGrid>
  );
};
