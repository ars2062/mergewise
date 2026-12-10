import {
  Alert,
  Anchor,
  Button,
  Group,
  Stack,
  Text,
  Textarea,
} from '@mantine/core';
import type { AiProviderDto } from '@mergewise/shared';
import { useEffect, useState } from 'react';

import {
  useAiProvidersQuery,
  useCancelSubscriptionLoginMutation,
  useCompleteSubscriptionLoginMutation,
  useDisconnectSubscriptionMutation,
  useStartSubscriptionLoginMutation,
  useSubscriptionLoginQuery,
} from '../../api';

export type SubscriptionConnectionProps = {
  provider: AiProviderDto;
  onConnected: (provider: AiProviderDto) => void;
};

export const SubscriptionConnection = (props: SubscriptionConnectionProps) => {
  const { provider, onConnected } = props;
  const [response, setResponse] = useState('');
  const providers = useAiProvidersQuery();
  const current =
    providers.data?.find((item) => item.id === provider.id) ?? provider;
  const login = useSubscriptionLoginQuery(provider.id);
  const start = useStartSubscriptionLoginMutation(provider.id);
  const complete = useCompleteSubscriptionLoginMutation(provider.id);
  const cancel = useCancelSubscriptionLoginMutation(provider.id);
  const disconnect = useDisconnectSubscriptionMutation(provider.id);
  const attempt = login.data;
  const [expiredAttempt, setExpiredAttempt] = useState<string>();
  useEffect(() => {
    if (!attempt) return;
    const timer = setTimeout(
      () => setExpiredAttempt(attempt.attemptId),
      Math.max(0, Date.parse(attempt.expiresAt) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [attempt]);
  const isExpired = !!attempt && expiredAttempt === attempt.attemptId;
  const isBusy =
    start.isPending ||
    complete.isPending ||
    cancel.isPending ||
    disconnect.isPending;
  const label = provider.kind === 'openai-subscription' ? 'ChatGPT' : 'Claude';

  const begin = async () => {
    setResponse('');
    await start.mutateAsync();
  };
  const finish = async () => {
    if (!attempt) return;
    const connected = await complete.mutateAsync({
      attemptId: attempt.attemptId,
      response,
    });
    setResponse('');
    onConnected(connected);
  };
  const cancelLogin = async () => {
    if (attempt) await cancel.mutateAsync(attempt.attemptId);
    setResponse('');
  };
  const disconnectAccount = async () => {
    await disconnect.mutateAsync();
    setResponse('');
  };

  return (
    <Stack>
      <Alert title="Experimental subscription connection" color="yellow">
        Uses your {label} subscription quota for every project assigned to this
        connection. Provider changes may interrupt access. API billing is never
        used as a fallback.
      </Alert>
      <Text size="sm">
        Status: {current.connectionStatus}
        {current.accountLabel ? ` · ${current.accountLabel}` : ''}
      </Text>
      {login.isError && (
        <Text c="red" size="sm">
          Could not load the pending sign-in. Try reconnecting.
        </Text>
      )}
      {attempt && !isExpired ? (
        <Stack>
          <Anchor
            href={attempt.authorizationUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open {label} sign-in
          </Anchor>
          <Text size="sm">{attempt.instructions}</Text>
          <Text size="xs" c="dimmed">
            Expires at {new Date(attempt.expiresAt).toLocaleTimeString()}.
          </Text>
          <Textarea
            label="Sign-in response"
            description="Only paste a response from the sign-in link above. This field is cleared after connecting."
            value={response}
            onChange={(event) => setResponse(event.currentTarget.value)}
            autoComplete="off"
          />
          <Group>
            <Button
              onClick={finish}
              disabled={!response.trim() || isBusy}
              loading={complete.isPending}
            >
              Finish connecting
            </Button>
            <Button variant="default" onClick={cancelLogin} disabled={isBusy}>
              Cancel sign-in
            </Button>
          </Group>
          {complete.isError && (
            <Button variant="subtle" onClick={begin} disabled={isBusy}>
              Start a new sign-in
            </Button>
          )}
        </Stack>
      ) : (
        <Button onClick={begin} loading={start.isPending} disabled={isBusy}>
          {current.connectionStatus === 'disconnected'
            ? `Connect ${label}`
            : `Reconnect ${label}`}
        </Button>
      )}
      {current.connectionStatus !== 'disconnected' && (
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
