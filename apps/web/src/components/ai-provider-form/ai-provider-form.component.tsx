import {
  Button,
  Group,
  NumberInput,
  PasswordInput,
  Select,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { schemaResolver, useForm } from '@mantine/form';
import {
  type AiProviderDto,
  type AiProviderKind,
  createAiProviderBodySchema,
  isSubscriptionProvider,
  updateAiProviderBodySchema,
} from '@mergewise/shared';
import { useState } from 'react';

import {
  useCreateAiProviderMutation,
  useUpdateAiProviderMutation,
} from '../../api';
import { SubscriptionConnection } from '../subscription-connection';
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
  inputPricePerMillion: string | number;
  outputPricePerMillion: string | number;
};

const toValues = (provider?: AiProviderDto): Values => ({
  name: provider?.name ?? '',
  kind: provider?.kind ?? 'openai-compatible',
  model: provider?.model ?? '',
  baseUrl: provider?.baseUrl ?? '',
  region: provider?.region ?? '',
  apiKey: '',
  inputPricePerMillion: provider?.inputPricePerMillion ?? '',
  outputPricePerMillion: provider?.outputPricePerMillion ?? '',
});

/**
 * Create/edit form for an AI provider. On edit, a blank API key keeps the stored one.
 */
export const AiProviderForm = (props: AiProviderFormProps) => {
  const { submitLabel = 'Save', onSaved, onCancel } = props;
  const [created, setCreated] = useState<AiProviderDto>();
  const provider = created ?? props.provider;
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
  const isSubscription = isSubscriptionProvider(form.values.kind);
  const info = AI_PROVIDER_KIND_INFO[form.values.kind];

  const submit = async (values: Values) => {
    const saved = isEditing
      ? await updateProvider.mutateAsync({
          id: provider.id,
          name: values.name,
          model: values.model,
          baseUrl: isSubscription ? null : values.baseUrl,
          region: isSubscription ? null : values.region,
          inputPricePerMillion: isSubscription
            ? null
            : values.inputPricePerMillion,
          outputPricePerMillion: isSubscription
            ? null
            : values.outputPricePerMillion,
          ...(!isSubscription &&
            values.apiKey.trim() && { apiKey: values.apiKey }),
        })
      : await createProvider.mutateAsync(
          isSubscription
            ? {
                ...values,
                apiKey: null,
                baseUrl: null,
                region: null,
                inputPricePerMillion: null,
                outputPricePerMillion: null,
              }
            : values,
        );
    if (isSubscription && !isEditing) setCreated(saved);
    else onSaved(saved);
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
          onChange={(value) => {
            if (value) {
              form.setFieldValue('kind', value as AiProviderKind);
              if (isSubscriptionProvider(value as AiProviderKind))
                form.setValues({
                  apiKey: '',
                  baseUrl: '',
                  region: '',
                  inputPricePerMillion: '',
                  outputPricePerMillion: '',
                });
            }
          }}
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
        {!isSubscription && (
          <Group grow align="flex-start">
            <NumberInput
              label="Input price"
              description="USD per million tokens"
              min={0}
              decimalScale={4}
              placeholder="Unknown"
              {...form.getInputProps('inputPricePerMillion')}
            />
            <NumberInput
              label="Output price"
              description="USD per million tokens"
              min={0}
              decimalScale={4}
              placeholder="Unknown"
              {...form.getInputProps('outputPricePerMillion')}
            />
          </Group>
        )}
        {!isSubscription && (
          <PasswordInput
            label="API key"
            placeholder={
              provider?.hasApiKey ? 'Leave empty to keep the current key' : ''
            }
            description="Stored encrypted. Never shown again after saving."
            autoComplete="off"
            {...form.getInputProps('apiKey')}
          />
        )}
        {isSubscription && !provider && (
          <Text size="sm">
            Save this connection, then sign in with your subscription.
          </Text>
        )}
        {isSubscription && provider && (
          <SubscriptionConnection
            provider={provider}
            onConnected={setCreated}
          />
        )}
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
