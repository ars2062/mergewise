import { createHash, randomBytes, randomUUID } from 'node:crypto';

import {
  isSubscriptionProvider,
  type SubscriptionLoginDto,
} from '@mergewise/shared';
import type { DataSource } from 'typeorm';
import { z } from 'zod';

import { AiProvider } from '../db/entities/ai-provider.entity.js';

const LOGIN_TTL = 10 * 60_000;
const REQUEST_TIMEOUT = 30_000;

/** Subscription endpoints are fixed: credentials must never follow a configured base URL. */
export const SUBSCRIPTION_OAUTH = {
  'openai-subscription': {
    clientId: 'app_EMoamEEZ73f0CkXaXp7hrann',
    authorizeUrl: 'https://auth.openai.com/oauth/authorize',
    tokenUrl: 'https://auth.openai.com/oauth/token',
    redirectUri: 'http://localhost:1455/auth/callback',
    scope: 'openid profile email offline_access',
  },
  'anthropic-subscription': {
    clientId: '9d1c250a-e61b-44d9-88ed-5944d1962f5e',
    authorizeUrl: 'https://claude.ai/oauth/authorize',
    tokenUrl: 'https://api.anthropic.com/v1/oauth/token',
    redirectUri: 'https://console.anthropic.com/oauth/code/callback',
    scope: 'user:profile user:inference',
  },
} as const;

type SubscriptionKind = keyof typeof SUBSCRIPTION_OAUTH;
export type PendingLogin = {
  id: string;
  userId: string;
  kind: SubscriptionKind;
  state: string;
  verifier: string;
  expiresAt: number;
};

const credentialsSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  expiresAt: z.number(),
  accountId: z.string().nullable(),
});
export type SubscriptionCredentials = z.infer<typeof credentialsSchema>;

const tokenSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  expires_in: z.number().positive().max(31_536_000),
  token_type: z.string().optional(),
  id_token: z.string().optional(),
  account: z.object({ email_address: z.string().optional() }).optional(),
});

export class SubscriptionAuthError extends Error {
  constructor(
    message: string,
    public readonly statusCode = 400,
  ) {
    super(message);
  }
}

const subscriptionKind = (
  provider: Pick<AiProvider, 'kind'>,
): SubscriptionKind => {
  if (!isSubscriptionProvider(provider.kind))
    throw new SubscriptionAuthError('This provider uses API credentials');
  return provider.kind as SubscriptionKind;
};

const loginDto = (pending: PendingLogin): SubscriptionLoginDto => {
  const config = SUBSCRIPTION_OAUTH[pending.kind];
  const params = new URLSearchParams({
    client_id: config.clientId,
    response_type: 'code',
    redirect_uri: config.redirectUri,
    scope: config.scope,
    state: pending.state,
    code_challenge: createHash('sha256')
      .update(pending.verifier)
      .digest('base64url'),
    code_challenge_method: 'S256',
  });
  if (pending.kind === 'openai-subscription') {
    params.set('id_token_add_organizations', 'true');
    params.set('codex_cli_simplified_flow', 'true');
  } else params.set('code', 'true');
  return {
    attemptId: pending.id,
    authorizationUrl: `${config.authorizeUrl}?${params}`,
    expiresAt: new Date(pending.expiresAt).toISOString(),
    instructions:
      pending.kind === 'openai-subscription'
        ? 'Sign in with ChatGPT. The final localhost page may fail to load. Copy its entire address from the browser and paste it here. Close other Codex login sessions first.'
        : 'Sign in with Claude. Copy the full code including its #state suffix, or the complete callback URL, and paste it here.',
  };
};

const lockedProvider = async (
  dataSource: DataSource,
  id: string,
  action: (provider: AiProvider) => Promise<void>,
) =>
  dataSource.transaction(async (manager) => {
    const repo = manager.getRepository(AiProvider);
    const provider = await repo.findOne({
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!provider) throw new SubscriptionAuthError('Provider not found', 404);
    subscriptionKind(provider);
    const before = JSON.stringify(provider);
    await action(provider);
    if (JSON.stringify(provider) !== before) await repo.save(provider);
  });

export const createSubscriptionAttempt = (
  kind: SubscriptionKind,
  userId: string,
) => {
  return {
    id: randomUUID(),
    userId,
    kind,
    state: randomBytes(32).toString('base64url'),
    verifier: randomBytes(48).toString('base64url'),
    expiresAt: Date.now() + LOGIN_TTL,
  } satisfies PendingLogin;
};

export const describeSubscriptionAttempt = loginDto;

export const startSubscriptionLogin = async (
  dataSource: DataSource,
  id: string,
  userId: string,
) => {
  let result!: SubscriptionLoginDto;
  await lockedProvider(dataSource, id, async (provider) => {
    const pending = createSubscriptionAttempt(
      subscriptionKind(provider),
      userId,
    );
    provider.subscriptionPending = JSON.stringify(pending);
    result = loginDto(pending);
  });
  return result;
};

export const inspectSubscriptionLogin = async (
  dataSource: DataSource,
  id: string,
  userId: string,
) => {
  const provider = await dataSource.getRepository(AiProvider).findOneBy({ id });
  if (!provider) throw new SubscriptionAuthError('Provider not found', 404);
  subscriptionKind(provider);
  if (!provider.subscriptionPending) return null;
  const pending: PendingLogin = JSON.parse(provider.subscriptionPending);
  return pending.userId === userId && pending.expiresAt > Date.now()
    ? loginDto(pending)
    : null;
};

export const validateSubscriptionAttempt = (
  provider: Pick<AiProvider, 'kind' | 'subscriptionPending'>,
  attemptId: string,
  userId: string,
): PendingLogin => {
  const pending: PendingLogin | null = provider.subscriptionPending
    ? JSON.parse(provider.subscriptionPending)
    : null;
  if (
    !pending ||
    pending.id !== attemptId ||
    pending.userId !== userId ||
    pending.kind !== provider.kind ||
    pending.expiresAt <= Date.now()
  ) {
    throw new SubscriptionAuthError(
      'Login attempt expired or is no longer available. Start again.',
    );
  }
  return pending;
};

/** Validates the provider's returned state before exchanging any authorization code. */
export const parseSubscriptionResponse = (
  response: string,
  pending: { kind: SubscriptionKind; state: string },
) => {
  let code: string | null = null;
  let state: string | null = null;
  if (response.startsWith('http://') || response.startsWith('https://')) {
    let url: URL;
    try {
      url = new URL(response);
    } catch {
      throw new SubscriptionAuthError('Paste the complete callback URL');
    }
    const expected = new URL(SUBSCRIPTION_OAUTH[pending.kind].redirectUri);
    if (url.origin !== expected.origin || url.pathname !== expected.pathname)
      throw new SubscriptionAuthError('Unexpected callback URL');
    code = url.searchParams.get('code');
    state = url.searchParams.get('state');
    if (url.searchParams.has('error'))
      throw new SubscriptionAuthError('Sign-in was declined. Start again.');
  } else if (pending.kind === 'anthropic-subscription') {
    [code, state] = response.split('#');
  }
  if (!code || !state || state !== pending.state)
    throw new SubscriptionAuthError(
      'The sign-in response does not match this login attempt. Paste the full callback URL or code including its state.',
    );
  return code;
};

const requestTokens = async (
  kind: SubscriptionKind,
  fields: Record<string, string>,
  signal?: AbortSignal,
) => {
  const config = SUBSCRIPTION_OAUTH[kind];
  const isJson = kind === 'anthropic-subscription';
  let response: Response;
  try {
    response = await fetch(config.tokenUrl, {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': isJson
          ? 'application/json'
          : 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: isJson
        ? JSON.stringify({ client_id: config.clientId, ...fields })
        : new URLSearchParams({ client_id: config.clientId, ...fields }),
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT)])
        : AbortSignal.timeout(REQUEST_TIMEOUT),
    });
  } catch {
    throw new SubscriptionAuthError(
      'Could not reach the subscription sign-in service. Try again.',
      502,
    );
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new SubscriptionAuthError(
      response.status === 400 ||
        response.status === 401 ||
        response.status === 403
        ? 'Subscription authorization was rejected. Reconnect this account.'
        : 'Subscription sign-in service is temporarily unavailable. Try again.',
      response.status >= 500 || response.status === 429 ? 502 : 401,
    );
  }
  try {
    return tokenSchema.parse(await response.json());
  } catch {
    throw new SubscriptionAuthError(
      'The subscription service returned an invalid token response. Reconnect this account.',
      502,
    );
  }
};

/** Token claims are display/routing metadata, never Mergewise identity or authorization. */
const tokenMetadata = (idToken?: string) => {
  try {
    const claims = JSON.parse(
      Buffer.from(idToken?.split('.')[1] ?? '', 'base64url').toString(),
    );
    const accountId = claims['https://api.openai.com/auth']?.chatgpt_account_id;
    return {
      accountId: typeof accountId === 'string' ? accountId : null,
      label: typeof claims.email === 'string' ? claims.email : null,
    };
  } catch {
    return { accountId: null, label: null };
  }
};

export const authorizeSubscriptionAttempt = async (
  pending: PendingLogin,
  code: string,
) => {
  const tokens = await requestTokens(pending.kind, {
    grant_type: 'authorization_code',
    code,
    code_verifier: pending.verifier,
    redirect_uri: SUBSCRIPTION_OAUTH[pending.kind].redirectUri,
    ...(pending.kind === 'anthropic-subscription'
      ? { state: pending.state }
      : {}),
  });
  if (!tokens.refresh_token)
    throw new SubscriptionAuthError(
      'No refresh token was returned. Start sign-in again.',
      502,
    );
  const metadata = tokenMetadata(tokens.id_token);
  if (pending.kind === 'openai-subscription' && !metadata.accountId)
    throw new SubscriptionAuthError(
      'No ChatGPT account was returned. Start sign-in again.',
      502,
    );
  const subscriptionCredentials = JSON.stringify({
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresAt: Date.now() + tokens.expires_in * 1000,
    accountId: metadata.accountId,
  } satisfies SubscriptionCredentials);
  const accountLabel =
    metadata.label ?? tokens.account?.email_address ?? 'Subscription account';
  return {
    subscriptionCredentials,
    accountLabel,
    connectionStatus: 'connected' as const,
  };
};

export const completeSubscriptionLogin = async (
  dataSource: DataSource,
  id: string,
  userId: string,
  attemptId: string,
  response: string,
) => {
  let failure: unknown;
  await lockedProvider(dataSource, id, async (provider) => {
    const pending = validateSubscriptionAttempt(provider, attemptId, userId);
    const code = parseSubscriptionResponse(response, pending);
    provider.subscriptionPending = null;
    try {
      Object.assign(
        provider,
        await authorizeSubscriptionAttempt(pending, code),
      );
    } catch (error) {
      failure = error;
    }
  });
  if (failure) throw failure;
};

export const cancelSubscriptionLogin = async (
  dataSource: DataSource,
  id: string,
  userId: string,
  attemptId: string,
) => {
  await lockedProvider(dataSource, id, async (provider) => {
    if (!provider.subscriptionPending) return;
    const pending: PendingLogin = JSON.parse(provider.subscriptionPending);
    if (pending.id !== attemptId || pending.userId !== userId)
      throw new SubscriptionAuthError(
        'This sign-in belongs to another login attempt.',
      );
    provider.subscriptionPending = null;
  });
};

export const disconnectSubscription = async (
  dataSource: DataSource,
  id: string,
) => {
  await lockedProvider(dataSource, id, async (provider) => {
    provider.subscriptionPending = null;
    provider.subscriptionCredentials = null;
    provider.accountLabel = null;
    provider.connectionStatus = 'disconnected';
  });
};

/** Locks across processes so rotated refresh tokens cannot be used twice. */
export const getSubscriptionCredentials = async (
  dataSource: DataSource,
  id: string,
  kind: SubscriptionKind,
  signal?: AbortSignal,
) => {
  let credentials!: SubscriptionCredentials;
  let failure: unknown;
  await lockedProvider(dataSource, id, async (provider) => {
    if (
      provider.kind !== kind ||
      provider.connectionStatus !== 'connected' ||
      !provider.subscriptionCredentials
    )
      throw new SubscriptionAuthError(
        'Connect or reconnect this subscription account before running reviews.',
        401,
      );
    credentials = credentialsSchema.parse(
      JSON.parse(provider.subscriptionCredentials),
    );
    if (credentials.expiresAt > Date.now() + 60_000) return;
    try {
      const tokens = await requestTokens(
        kind,
        {
          grant_type: 'refresh_token',
          refresh_token: credentials.refreshToken,
        },
        signal,
      );
      credentials = {
        ...credentials,
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token ?? credentials.refreshToken,
        expiresAt: Date.now() + tokens.expires_in * 1000,
      };
      provider.subscriptionCredentials = JSON.stringify(credentials);
    } catch (error) {
      if (error instanceof SubscriptionAuthError && error.statusCode === 401)
        provider.connectionStatus = 'reconnect-required';
      failure = error;
    }
  });
  if (failure) throw failure;
  return credentials;
};

/** A delayed response must not invalidate credentials installed by a concurrent reconnect. */
export const invalidateSubscription = async (
  dataSource: DataSource,
  id: string,
  accessToken: string,
) => {
  await lockedProvider(dataSource, id, async (provider) => {
    if (
      provider.subscriptionCredentials &&
      credentialsSchema.parse(JSON.parse(provider.subscriptionCredentials))
        .accessToken === accessToken
    )
      provider.connectionStatus = 'reconnect-required';
  });
};
