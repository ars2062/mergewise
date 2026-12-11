import {
  Button,
  Divider,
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
  aiProviderFamily,
  type AiProviderKind,
  createAiProviderBodySchema,
  isSubscriptionProvider,
  type SubscriptionDraftDto,
} from '@mergewise/shared';
import { useState } from 'react';

import {
  useCreateAiProviderMutation,
  useDiscardSubscriptionDraftMutation,
  useUpdateAiProviderMutation,
} from '../../api';
import { SubscriptionConnection } from '../subscription-connection';
import {
  AI_PROVIDER_KIND_INFO,
  AI_PROVIDER_KIND_OPTIONS,
} from './ai-provider-form.constants';

export type AiProviderFormProps = {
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
  kind: aiProviderFamily(provider?.kind ?? 'openai-compatible'),
  model: provider?.model ?? '',
  baseUrl: provider?.baseUrl ?? '',
  region: provider?.region ?? '',
  apiKey: '',
  inputPricePerMillion: provider?.inputPricePerMillion ?? '',
  outputPricePerMillion: provider?.outputPricePerMillion ?? '',
});

/** Choose the service once, then authorize with a subscription or enter API settings. */
export const AiProviderForm = (props: AiProviderFormProps) => {
  const { provider, submitLabel = 'Save', onSaved, onCancel } = props;
  const [method, setMethod] = useState<'api' | 'oauth'>(
    provider && isSubscriptionProvider(provider.kind) ? 'oauth' : 'api',
  );
  const [draft, setDraft] = useState<SubscriptionDraftDto>();
  const [isSigningIn, setSigningIn] = useState(false);
  const [connectedProvider, setConnectedProvider] = useState<AiProviderDto>();
  const createProvider = useCreateAiProviderMutation();
  const updateProvider = useUpdateAiProviderMutation();
  const discardDraft = useDiscardSubscriptionDraftMutation();
  const subscriptionProvider =
    provider && isSubscriptionProvider(provider.kind)
      ? (connectedProvider ?? provider)
      : undefined;
  const isEditing = !!provider;

  const bodyFor = (values: Values) => {
    const isOAuth =
      method === 'oauth' &&
      (values.kind === 'openai' || values.kind === 'anthropic');
    const kind = isOAuth
      ? (`${values.kind}-subscription` as AiProviderKind)
      : values.kind;
    return {
      ...values,
      kind,
      baseUrl: isOAuth ? null : values.baseUrl,
      region: isOAuth ? null : values.region,
      inputPricePerMillion: isOAuth ? null : values.inputPricePerMillion,
      outputPricePerMillion: isOAuth ? null : values.outputPricePerMillion,
      apiKey: isOAuth
        ? null
        : isEditing && !values.apiKey.trim()
          ? undefined
          : values.apiKey,
      subscriptionLoginId: isOAuth ? draft?.id : undefined,
    };
  };
  const form = useForm<Values>({
    initialValues: toValues(provider),
    validate: (values) => {
      const body = bodyFor(values);
      const apiKey =
        body.apiKey === undefined &&
        provider?.kind === body.kind &&
        provider.hasApiKey
          ? 'stored'
          : body.apiKey;
      return schemaResolver(createAiProviderBodySchema, { sync: true })({
        ...body,
        apiKey,
      });
    },
  });
  const canOAuth =
    form.values.kind === 'openai' || form.values.kind === 'anthropic';
  const isOAuth = canOAuth && method === 'oauth';
  const subscriptionKind =
    form.values.kind === 'openai'
      ? 'openai-subscription'
      : 'anthropic-subscription';
  const info =
    AI_PROVIDER_KIND_INFO[isOAuth ? subscriptionKind : form.values.kind];
  const isSaving = createProvider.isPending || updateProvider.isPending;

  const submit = async (values: Values) => {
    const body = bodyFor(values);
    const saved = provider
      ? await updateProvider.mutateAsync({ id: provider.id, ...body })
      : await createProvider.mutateAsync(body);
    onSaved(saved);
  };
  const changeKind = (value: string | null) => {
    if (!value) return;
    if (draft) discardDraft.mutate(draft.id);
    setDraft(undefined);
    setMethod('api');
    form.setFieldValue('kind', value as AiProviderKind);
  };
  const connected = (
    result: { provider: AiProviderDto } | { draft: SubscriptionDraftDto },
  ) => {
    if ('draft' in result) setDraft(result.draft);
    else setConnectedProvider(result.provider);
    setMethod('oauth');
  };
  const signingIn = (isPending: boolean) => {
    setSigningIn(isPending);
    if (isPending) setMethod('oauth');
  };
  const useApiKey = () => {
    if (draft) discardDraft.mutate(draft.id);
    setDraft(undefined);
    setMethod('api');
    setSigningIn(false);
  };
  const useSubscription = () => setMethod('oauth');

  return (
    <form onSubmit={form.onSubmit(submit)}>
      <Stack>
        <Select
          label="Provider"
          data={AI_PROVIDER_KIND_OPTIONS}
          allowDeselect={false}
          disabled={isEditing || isSigningIn || isSaving}
          {...form.getInputProps('kind')}
          onChange={changeKind}
        />
        {canOAuth && (
          <>
            {method === 'api' && subscriptionProvider ? (
              <Button onClick={useSubscription}>
                Use {form.values.kind === 'openai' ? 'ChatGPT' : 'Claude'}{' '}
                subscription
              </Button>
            ) : (
              <SubscriptionConnection
                key={form.values.kind}
                kind={subscriptionKind}
                provider={subscriptionProvider}
                draft={isOAuth ? draft : undefined}
                onConnected={connected}
                onPendingChange={signingIn}
              />
            )}
            {isOAuth ? (
              <Button
                variant="subtle"
                onClick={useApiKey}
                disabled={isSigningIn || isSaving}
              >
                Use an API key instead
              </Button>
            ) : (
              <Divider label="or use an API key" labelPosition="center" />
            )}
          </>
        )}
        <TextInput
          label="Name"
          placeholder="My review model"
          data-autofocus
          {...form.getInputProps('name')}
        />
        <TextInput
          label={info.modelLabel}
          placeholder={info.modelPlaceholder}
          {...form.getInputProps('model')}
        />
        {isOAuth && (
          <Text size="sm" c="dimmed">
            Reviews use your subscription quota. API billing is never used as a
            fallback.
          </Text>
        )}
        {!isOAuth && info.isBaseUrlShown && (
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
        {!isOAuth && (
          <>
            <PasswordInput
              label="API key"
              placeholder={
                provider?.hasApiKey ? 'Leave empty to keep the current key' : ''
              }
              description={
                canOAuth
                  ? 'Stored encrypted. API usage is billed separately from subscriptions.'
                  : 'Stored encrypted. Never shown again after saving.'
              }
              autoComplete="off"
              {...form.getInputProps('apiKey')}
            />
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
          </>
        )}
        {draft && isOAuth && (
          <Text size="xs" c="dimmed">
            Signed in. Save to add this connection.
          </Text>
        )}
        <Group justify="flex-end">
          {onCancel && (
            <Button variant="default" onClick={onCancel} disabled={isSaving}>
              Cancel
            </Button>
          )}
          <Button
            type="submit"
            loading={isSaving}
            disabled={
              isSigningIn || (isOAuth && !draft && !subscriptionProvider)
            }
          >
            {submitLabel}
          </Button>
        </Group>
      </Stack>
    </form>
  );
};
