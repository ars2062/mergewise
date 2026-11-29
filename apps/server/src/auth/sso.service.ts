import {
  authorizationCodeGrant,
  buildAuthorizationUrl,
  calculatePKCECodeChallenge,
  type Configuration,
  discovery,
  fetchUserInfo,
  randomNonce,
  randomPKCECodeVerifier,
  randomState,
} from 'openid-client';
import { z } from 'zod';

import { decryptSecret, encryptSecret } from '../crypto/secret.util.js';
import type { AuthProvider } from '../db/entities/auth-provider.entity.js';

/** A failure the person signing in should see. */
export class SsoError extends Error {}

export type SsoProfile = {
  subject: string;
  email: string | null;
  isEmailVerified: boolean;
  name: string;
};

const STATE_TTL_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 15_000;
const OIDC_SCOPES = 'openid profile email';
const GITHUB_SCOPES = 'read:user user:email';

const savedStateSchema = z.object({
  slug: z.string(),
  state: z.string(),
  verifier: z.string(),
  nonce: z.string(),
  returnTo: z.string(),
  expiresAt: z.number(),
});

export type SavedSsoState = z.infer<typeof savedStateSchema>;

/**
 * Encrypts the pending sign-in (state, PKCE verifier, nonce, where to go after) for a cookie.
 * AES-GCM makes it tamper-proof as well as private.
 */
export const sealSsoState = (state: Omit<SavedSsoState, 'expiresAt'>) =>
  encryptSecret(
    JSON.stringify({ ...state, expiresAt: Date.now() + STATE_TTL_MS }),
  );

/**
 * Reads a sealed sign-in state.
 * @returns `null` when it's missing, tampered with, expired or for another provider.
 */
export const openSsoState = (sealed: string | undefined, slug: string) => {
  if (!sealed) return null;
  try {
    const state = savedStateSchema.parse(JSON.parse(decryptSecret(sealed)));
    return state.slug === slug && state.expiresAt > Date.now() ? state : null;
  } catch {
    return null;
  }
};

/** Only same-site paths, so the redirect after sign-in can't send people elsewhere. */
export const safeReturnTo = (value: unknown) =>
  typeof value === 'string' &&
  value.startsWith('/') &&
  !value.startsWith('//') &&
  !value.startsWith('/\\')
    ? value
    : '/';

const oidcIssuer = (provider: AuthProvider) =>
  provider.kind === 'gitlab'
    ? (provider.issuerUrl ?? 'https://gitlab.com')
    : provider.issuerUrl!;

const oidcConfig = (provider: AuthProvider): Promise<Configuration> =>
  discovery(
    new URL(oidcIssuer(provider)),
    provider.clientId,
    provider.clientSecret,
    undefined,
    {
      timeout: TIMEOUT_MS / 1000,
    },
  );

const githubBase = (provider: AuthProvider) =>
  (provider.issuerUrl ?? 'https://github.com').replace(/\/+$/, '');

const githubApi = (provider: AuthProvider) => {
  const base = githubBase(provider);
  return base === 'https://github.com'
    ? 'https://api.github.com'
    : `${base}/api/v3`;
};

/**
 * Builds the provider's authorization URL with fresh state, nonce and PKCE (S256).
 * @returns The URL to redirect to and the values to keep until the callback.
 */
export const startSso = async (provider: AuthProvider, redirectUri: string) => {
  const verifier = randomPKCECodeVerifier();
  const challenge = await calculatePKCECodeChallenge(verifier);
  const state = randomState();
  const nonce = randomNonce();

  if (provider.kind === 'github') {
    const url = new URL('/login/oauth/authorize', githubBase(provider));
    url.search = new URLSearchParams({
      client_id: provider.clientId,
      redirect_uri: redirectUri,
      scope: GITHUB_SCOPES,
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
    }).toString();
    return { url: url.toString(), state, verifier, nonce };
  }

  const url = buildAuthorizationUrl(await oidcConfig(provider), {
    redirect_uri: redirectUri,
    scope: OIDC_SCOPES,
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  return { url: url.toString(), state, verifier, nonce };
};

const githubJson = async <T>(url: string, token: string) => {
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok)
    throw new SsoError(`GitHub answered ${response.status} for ${url}`);
  return (await response.json()) as T;
};

const finishGithub = async (
  provider: AuthProvider,
  redirectUri: string,
  callbackUrl: URL,
  saved: SavedSsoState,
): Promise<SsoProfile> => {
  if (callbackUrl.searchParams.get('state') !== saved.state) {
    throw new SsoError('The sign-in state did not match. Try again.');
  }
  const code = callbackUrl.searchParams.get('code');
  if (!code) throw new SsoError('GitHub did not return a code.');

  const tokenResponse = await fetch(
    `${githubBase(provider)}/login/oauth/access_token`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        client_id: provider.clientId,
        client_secret: provider.clientSecret,
        code,
        redirect_uri: redirectUri,
        code_verifier: saved.verifier,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    },
  );
  const token = (await tokenResponse.json().catch(() => ({}))) as {
    access_token?: string;
    error_description?: string;
  };
  if (!token.access_token) {
    throw new SsoError(
      `GitHub refused the sign-in: ${token.error_description ?? tokenResponse.status}`,
    );
  }

  const api = githubApi(provider);
  const [user, emails] = await Promise.all([
    githubJson<{ id: number; login: string; name: string | null }>(
      `${api}/user`,
      token.access_token,
    ),
    githubJson<{ email: string; primary: boolean; verified: boolean }[]>(
      `${api}/user/emails`,
      token.access_token,
    ),
  ]);
  const primary = emails.find((email) => email.primary && email.verified);
  return {
    subject: String(user.id),
    email: primary?.email ?? null,
    isEmailVerified: Boolean(primary),
    name: user.name || user.login,
  };
};

/**
 * Completes the callback: checks state, nonce and PKCE, exchanges the code and reads who signed in.
 * @throws {SsoError} When the provider refuses or a check fails.
 */
export const finishSso = async (
  provider: AuthProvider,
  redirectUri: string,
  callbackUrl: URL,
  saved: SavedSsoState,
): Promise<SsoProfile> => {
  const providerError = callbackUrl.searchParams.get('error');
  if (providerError) {
    throw new SsoError(
      callbackUrl.searchParams.get('error_description') ??
        `The provider said: ${providerError}`,
    );
  }
  if (provider.kind === 'github') {
    return finishGithub(provider, redirectUri, callbackUrl, saved);
  }

  const config = await oidcConfig(provider);
  const tokens = await authorizationCodeGrant(config, callbackUrl, {
    pkceCodeVerifier: saved.verifier,
    expectedState: saved.state,
    expectedNonce: saved.nonce,
    idTokenExpected: true,
  }).catch((error: unknown) => {
    throw new SsoError(
      `The provider refused the sign-in: ${error instanceof Error ? error.message : String(error)}`,
    );
  });
  const claims = tokens.claims()!;
  const info =
    typeof claims.email === 'string'
      ? claims
      : await fetchUserInfo(config, tokens.access_token, claims.sub);
  const email = typeof info.email === 'string' ? info.email : null;
  const name =
    (typeof info.name === 'string' && info.name) ||
    (typeof info.preferred_username === 'string' && info.preferred_username) ||
    email ||
    claims.sub;
  return {
    subject: claims.sub,
    email,
    isEmailVerified: info.email_verified === true,
    name,
  };
};
