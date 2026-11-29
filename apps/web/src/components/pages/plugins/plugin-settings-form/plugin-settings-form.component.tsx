import {
  Button,
  Group,
  NumberInput,
  Select,
  Stack,
  Switch,
  TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useState } from 'react';

import { useUpdatePluginMutation } from '../../../../api';

type JsonSchemaProperty = {
  type?: string;
  enum?: unknown[];
  description?: string;
  default?: unknown;
  title?: string;
};

export type PluginSettingsFormProps = {
  pluginId: string;
  schema: Record<string, unknown>;
  settings: Record<string, unknown>;
};

/**
 * Renders a form from a plugin's JSON Schema (flat object of strings, numbers, booleans and
 * enums). The server validates with the plugin's own schema.
 */
export const PluginSettingsForm = (props: PluginSettingsFormProps) => {
  const { pluginId, schema, settings } = props;
  const updatePlugin = useUpdatePluginMutation();
  const properties = (schema.properties ?? {}) as Record<
    string,
    JsonSchemaProperty
  >;
  const [values, setValues] = useState<Record<string, unknown>>(() =>
    Object.fromEntries(
      Object.entries(properties).map(([key, property]) => [
        key,
        settings[key] ?? property.default ?? '',
      ]),
    ),
  );

  const setValue = (key: string, value: unknown) =>
    setValues((current) => ({ ...current, [key]: value }));

  const save = async () => {
    await updatePlugin.mutateAsync({ id: pluginId, settings: values });
    notifications.show({ color: 'green', message: 'Plugin settings saved' });
  };

  const renderField = (key: string, property: JsonSchemaProperty) => {
    const label = property.title ?? key;
    const common = { label, description: property.description };
    if (property.enum) {
      return (
        <Select
          key={key}
          {...common}
          data={property.enum.map(String)}
          value={String(values[key] ?? '')}
          onChange={(value) => setValue(key, value)}
        />
      );
    }
    if (property.type === 'boolean') {
      return (
        <Switch
          key={key}
          {...common}
          checked={Boolean(values[key])}
          onChange={(event) => setValue(key, event.currentTarget.checked)}
        />
      );
    }
    if (property.type === 'number' || property.type === 'integer') {
      return (
        <NumberInput
          key={key}
          {...common}
          value={values[key] as number | string}
          onChange={(value) =>
            setValue(key, value === '' ? undefined : Number(value))
          }
        />
      );
    }
    return (
      <TextInput
        key={key}
        {...common}
        value={String(values[key] ?? '')}
        onChange={(event) => setValue(key, event.currentTarget.value)}
      />
    );
  };

  if (Object.keys(properties).length === 0) return null;
  return (
    <Stack gap="sm">
      {Object.entries(properties).map(([key, property]) =>
        renderField(key, property),
      )}
      <Group justify="flex-end">
        <Button size="xs" onClick={save} loading={updatePlugin.isPending}>
          Save settings
        </Button>
      </Group>
    </Stack>
  );
};
