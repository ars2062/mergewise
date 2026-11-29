import { Loader, Paper, Stack, Text, Title } from '@mantine/core';

import { usePluginsQuery } from '../api';
import { EmptyState } from '../components/empty-state';
import {
  InstallForms,
  PluginCard,
  PresetGallery,
} from '../components/pages/plugins';

export default function PluginsPage() {
  const plugins = usePluginsQuery();
  if (!plugins.data) return <Loader />;
  const { presets, plugins: installed, isCodePluginsAllowed } = plugins.data;

  return (
    <Stack gap="xl">
      <Stack gap={0}>
        <Title order={2}>Plugins</Title>
        <Text c="dimmed" size="sm">
          Skill packs give the reviewer extra instructions; code plugins add
          tools and hooks. Projects can change skill modes in their settings.
        </Text>
      </Stack>
      <Stack gap="sm">
        <Title order={4}>Presets</Title>
        <PresetGallery presets={presets} installed={installed} />
      </Stack>
      <Stack gap="sm">
        <Title order={4}>Install</Title>
        <InstallForms isCodePluginsAllowed={isCodePluginsAllowed} />
      </Stack>
      <Stack gap="sm">
        <Title order={4}>Installed</Title>
        {installed.length === 0 ? (
          <Paper withBorder radius="md">
            <EmptyState
              title="No plugins yet"
              description="Start with the ponytail preset: its over-engineering review is what the default prompt's third pass uses."
            />
          </Paper>
        ) : (
          installed.map((plugin) => (
            <PluginCard key={plugin.id} plugin={plugin} />
          ))
        )}
      </Stack>
    </Stack>
  );
}
