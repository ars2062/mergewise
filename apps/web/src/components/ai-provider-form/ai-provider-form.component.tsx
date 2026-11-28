import {
  Button,
  Group,
  PasswordInput,
  Select,
  Stack,
  TextInput,
} from '@mantine/core';
import { schemaResolver, useForm } from '@mantine/form';
import {
  type AiProviderDto,
  type AiProviderKind,
  createAiProviderBodySchema,
  updateAiProviderBodySchema,
} from '@mergewise/shared';

import {
  useCreateAiProviderMutation,
  useUpdateAiProviderMutation,
} from '../../api';
import {
  AI_PROVIDER_KIND_INFO,
  AI_PROVIDER_KIND_OPTIONS,
} from './ai-provider-form.constants';

export type AiProviderFormProps = {
  /** Edit this provider; omit to create a new one. */
  provider?: AiProviderDto;
  submitLabel?: string;
  onSaved: (provider: AiProviderDto) => void;
  onCancel?: () => void;
};

type Values = {
  name: string;
  kind: AiProviderKind;
  model: string;
  baseUrl: string;
  region: string;
  apiKey: string;
};

const toValues = (provider?: AiProviderDto): Values => ({
  name: provider?.name ?? '',
  kind: provider?.kind ?? 'openai-compatible',
  model: provider?.model ?? '',
  baseUrl: provider?.baseUrl ?? '',
  region: provider?.region ?? '',
  apiKey: '',
});

/**
 * Create/edit form for an AI provider. On edit, a blank API key keeps the stored one.
 */
export const AiProviderForm = (props: AiProviderFormProps) => {
  const { provider, submitLabel = 'Save', onSaved, onCancel } = props;
  const createProvider = useCreateAiProviderMutation();
  const updateProvider = useUpdateAiProviderMutation();
  const isEditing = provider !== undefined;
  const form = useForm<Values>({
    initialValues: toValues(provider),
    validate: schemaResolver(
      isEditing ? updateAiProviderBodySchema : createAiProviderBodySchema,
      { sync: true },
    ),
  });
  const info = AI_PROVIDER_KIND_INFO[form.values.kind];

  const submit = async (values: Values) => {
    const saved = isEditing
      ? await updateProvider.mutateAsync({
          id: provider.id,
          name: values.name,
          model: values.model,
          baseUrl: values.baseUrl,
          region: values.region,
          ...(values.apiKey.trim() && { apiKey: values.apiKey }),
        })
      : await createProvider.mutateAsync(values);
    onSaved(saved);
  };

  return (
    <form onSubmit={form.onSubmit(submit)}>
      <Stack>
        <TextInput
          label="Name"
          placeholder="LiteLLM"
          data-autofocus
          {...form.getInputProps('name')}
        />
        <Select
          label="Provider"
          data={AI_PROVIDER_KIND_OPTIONS}
          allowDeselect={false}
          disabled={isEditing}
          {...form.getInputProps('kind')}
        />
        <TextInput
          label={info.modelLabel}
          placeholder={info.modelPlaceholder}
          {...form.getInputProps('model')}
        />
        {info.isBaseUrlShown && (
          <TextInput
            label="Base URL"
            placeholder={info.baseUrlPlaceholder}
            {...form.getInputProps('baseUrl')}
          />
        )}
        {form.values.kind === 'bedrock' && (
          <TextInput
            label="Region"
            placeholder="eu-central-1"
            {...form.getInputProps('region')}
          />
        )}
        <PasswordInput
          label="API key"
          placeholder={
            provider?.hasApiKey ? 'Leave empty to keep the current key' : ''
          }
          description="Stored encrypted. Never shown again after saving."
          autoComplete="off"
          {...form.getInputProps('apiKey')}
        />
        <Group justify="flex-end">
          {onCancel && (
            <Button variant="default" onClick={onCancel}>
              Cancel
            </Button>
          )}
          <Button
            type="submit"
            loading={createProvider.isPending || updateProvider.isPending}
          >
            {submitLabel}
          </Button>
        </Group>
      </Stack>
    </form>
  );
};
