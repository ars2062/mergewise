import { Anchor, Button, Group, Stack, Text, Textarea } from '@mantine/core';
import type {
  AiProviderDto,
  SubscriptionDraftDto,
  SubscriptionDraftStartDto,
  SubscriptionLoginDto,
} from '@mergewise/shared';
import { useEffect, useState } from 'react';

import {
  useAiProvidersQuery,
  useCancelSubscriptionLoginMutation,
  useCompleteSubscriptionDraftMutation,
  useCompleteSubscriptionLoginMutation,
  useDiscardSubscriptionDraftMutation,
  useDisconnectSubscriptionMutation,
  useStartSubscriptionDraftMutation,
  useStartSubscriptionLoginMutation,
  useSubscriptionLoginQuery,
} from '../../api';

export type SubscriptionConnectionProps = {
  kind: 'openai-subscription' | 'anthropic-subscription';
  provider?: AiProviderDto;
  draft?: SubscriptionDraftDto;
  onConnected: (
    result: { provider: AiProviderDto } | { draft: SubscriptionDraftDto },
  ) => void;
  onPendingChange: (isPending: boolean) => void;
};

export const SubscriptionConnection = (props: SubscriptionConnectionProps) => {
  const { kind, provider, draft, onConnected, onPendingChange } = props;
  const [response, setResponse] = useState('');
  const [draftLogin, setDraftLogin] =
    useState<SubscriptionDraftStartDto | null>(null);
  const providers = useAiProvidersQuery();
  const current =
    providers.data?.find((item) => item.id === provider?.id) ?? provider;
  const id = provider?.id ?? '';
  const login = useSubscriptionLoginQuery(id);
  const start = useStartSubscriptionLoginMutation(id);
  const complete = useCompleteSubscriptionLoginMutation(id);
  const cancel = useCancelSubscriptionLoginMutation(id);
  const disconnect = useDisconnectSubscriptionMutation(id);
  const startDraft = useStartSubscriptionDraftMutation();
  const completeDraft = useCompleteSubscriptionDraftMutation();
  const discardDraft = useDiscardSubscriptionDraftMutation();
  const attempt = provider ? login.data : draftLogin;
  const [expiredAttempt, setExpiredAttempt] = useState<string>();
  useEffect(() => {
    if (!attempt) return;
    const timer = setTimeout(
      () => {
        setExpiredAttempt(attempt.attemptId);
        onPendingChange(false);
      },
      Math.max(0, Date.parse(attempt.expiresAt) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [attempt, onPendingChange]);
  const isExpired = !!attempt && expiredAttempt === attempt.attemptId;
  const isBusy =
    start.isPending ||
    complete.isPending ||
    cancel.isPending ||
    disconnect.isPending ||
    startDraft.isPending ||
    completeDraft.isPending ||
    discardDraft.isPending;
  const isConnected = !!draft || current?.connectionStatus === 'connected';
  const label = kind === 'openai-subscription' ? 'ChatGPT' : 'Claude';

  const begin = async () => {
    const popup = window.open('about:blank', '_blank');
    if (popup) popup.opener = null;
    setResponse('');
    onPendingChange(true);
    try {
      let next: SubscriptionLoginDto;
      if (provider) next = await start.mutateAsync();
      else {
        const created = await startDraft.mutateAsync({ kind });
        if (draftLogin) discardDraft.mutate(draftLogin.draftId);
        setDraftLogin(created);
        next = created;
      }
      if (popup) popup.location.replace(next.authorizationUrl);
    } catch {
      popup?.close();
      onPendingChange(false);
    }
  };
  const finish = async () => {
    if (!attempt) return;
    if (provider)
      onConnected({
        provider: await complete.mutateAsync({
          attemptId: attempt.attemptId,
          response,
        }),
      });
    else if (draftLogin) {
      const connected = await completeDraft.mutateAsync({
        id: draftLogin.draftId,
        attemptId: attempt.attemptId,
        response,
      });
      setDraftLogin(null);
      onConnected({ draft: connected });
    }
    setResponse('');
    onPendingChange(false);
  };
  const cancelLogin = async () => {
    if (provider && attempt) await cancel.mutateAsync(attempt.attemptId);
    else if (draftLogin) {
      await discardDraft.mutateAsync(draftLogin.draftId);
      setDraftLogin(null);
    }
    setResponse('');
    onPendingChange(false);
  };
  const disconnectAccount = async () => {
    await disconnect.mutateAsync();
    setResponse('');
    onPendingChange(false);
  };

  return (
    <Stack gap="sm">
      {isConnected && (
        <Text size="sm" c="green">
          Connected with {label}
          {(draft?.accountLabel ?? current?.accountLabel)
            ? ` · ${draft?.accountLabel ?? current?.accountLabel}`
            : ''}
        </Text>
      )}
      {current?.connectionStatus === 'reconnect-required' && (
        <Text size="sm" c="orange">
          Your subscription needs to be reconnected.
        </Text>
      )}
      {login.isError && (
        <Text c="red" size="sm">
          Could not load the pending sign-in. Try reconnecting.
        </Text>
      )}
      {attempt && !isExpired ? (
        <Stack gap="sm">
          <Anchor
            href={attempt.authorizationUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open {label} sign-in again
          </Anchor>
          <Text size="sm">{attempt.instructions}</Text>
          <Textarea
            label="Sign-in response"
            description="Paste the complete response from the browser."
            value={response}
            onChange={(event) => setResponse(event.currentTarget.value)}
            autoComplete="off"
          />
          <Group>
            <Button
              onClick={finish}
              disabled={!response.trim() || isBusy}
              loading={complete.isPending || completeDraft.isPending}
            >
              Finish sign-in
            </Button>
            <Button variant="default" onClick={cancelLogin} disabled={isBusy}>
              Cancel sign-in
            </Button>
          </Group>
          {(complete.isError || completeDraft.isError) && (
            <Button variant="subtle" onClick={begin} disabled={isBusy}>
              Start a new sign-in
            </Button>
          )}
        </Stack>
      ) : (
        <Button
          onClick={begin}
          loading={start.isPending || startDraft.isPending}
          disabled={isBusy}
          variant={isConnected ? 'light' : 'filled'}
        >
          {isConnected || current?.connectionStatus === 'reconnect-required'
            ? `Reconnect ${label}`
            : `Sign in with ${label}`}
        </Button>
      )}
      {isExpired && (
        <Text size="sm" c="orange">
          Sign-in expired. Start a new sign-in or use an API key below.
        </Text>
      )}
      <Text size="xs" c="dimmed">
        Uses your {label} subscription. OAuth support is experimental.
      </Text>
      {provider && current?.connectionStatus !== 'disconnected' && (
        <Button
          color="red"
          variant="subtle"
          onClick={disconnectAccount}
          disabled={isBusy}
        >
          Disconnect account
        </Button>
      )}
    </Stack>
  );
};
