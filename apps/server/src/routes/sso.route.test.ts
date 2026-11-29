import { createHash } from 'node:crypto';

import { exportJWK, generateKeyPair, type JWK, SignJWT } from 'jose';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { dataSource } from '../db/data-source.js';
import { Identity } from '../db/entities/identity.entity.js';
import { User } from '../db/entities/user.entity.js';
import { createTestApp, type TestApp } from '../test/app.util.js';

const ISSUER = 'https://idp.example.com';
const CLIENT_ID = 'mergewise-client';

type Person = {
  sub: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
};

/**
 * Fake OIDC provider and GitHub. The token endpoint only answers when the PKCE verifier matches
 * the challenge the authorization URL carried, and signs a real RS256 ID token.
 */
const createFakeIdp = async () => {
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const jwk: JWK = {
    ...(await exportJWK(publicKey)),
    kid: 'k1',
    alg: 'RS256',
    use: 'sig',
  };
  const pending = new Map<
    string,
    { challenge: string; nonce: string; person: Person }
  >();
  let githubUser: {
    id: number;
    login: string;
    email: string;
    verified: boolean;
  } | null = null;

  /** Plays the browser: the provider "approves" and redirects back with a code. */
  const authorize = (location: string, person: Person) => {
    const url = new URL(location);
    const code = `code-${pending.size + 1}`;
    pending.set(code, {
      challenge: url.searchParams.get('code_challenge')!,
      nonce: url.searchParams.get('nonce') ?? '',
      person,
    });
    return { code, state: url.searchParams.get('state')! };
  };

  const realFetch = globalThis.fetch;
  vi.stubGlobal(
    'fetch',
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      const body =
        init?.body instanceof URLSearchParams
          ? init.body
          : typeof init?.body === 'string'
            ? init.body.startsWith('{')
              ? new URLSearchParams(JSON.parse(init.body))
              : new URLSearchParams(init.body)
            : new URLSearchParams();

      if (url.origin === ISSUER) {
        switch (url.pathname) {
          case '/.well-known/openid-configuration':
            return Response.json({
              issuer: ISSUER,
              authorization_endpoint: `${ISSUER}/authorize`,
              token_endpoint: `${ISSUER}/token`,
              jwks_uri: `${ISSUER}/jwks`,
              userinfo_endpoint: `${ISSUER}/userinfo`,
              response_types_supported: ['code'],
              id_token_signing_alg_values_supported: ['RS256'],
              code_challenge_methods_supported: ['S256'],
            });
          case '/jwks':
            return Response.json({ keys: [jwk] });
          case '/token': {
            const grant = pending.get(body.get('code') ?? '');
            const verifier = body.get('code_verifier') ?? '';
            const challenge = createHash('sha256')
              .update(verifier)
              .digest('base64url');
            if (!grant || grant.challenge !== challenge) {
              return Response.json({ error: 'invalid_grant' }, { status: 400 });
            }
            const idToken = await new SignJWT({
              ...grant.person,
              nonce: grant.nonce,
            })
              .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
              .setIssuer(ISSUER)
              .setAudience(CLIENT_ID)
              .setSubject(grant.person.sub)
              .setIssuedAt()
              .setExpirationTime('5m')
              .sign(privateKey);
            return Response.json({
              access_token: 'at',
              token_type: 'Bearer',
              id_token: idToken,
            });
          }
        }
      }
      if (
        url.origin === 'https://github.com' &&
        url.pathname === '/login/oauth/access_token'
      ) {
        const grant = pending.get(body.get('code') ?? '');
        const challenge = createHash('sha256')
          .update(body.get('code_verifier') ?? '')
          .digest('base64url');
        return Response.json(
          grant && grant.challenge === challenge
            ? { access_token: 'gh-token' }
            : { error: 'bad_verification_code', error_description: 'bad code' },
        );
      }
      if (url.origin === 'https://api.github.com' && githubUser) {
        if (url.pathname === '/user') {
          return Response.json({
            id: githubUser.id,
            login: githubUser.login,
            name: null,
          });
        }
        if (url.pathname === '/user/emails') {
          return Response.json([
            { email: 'old@example.com', primary: false, verified: true },
            {
              email: githubUser.email,
              primary: true,
              verified: githubUser.verified,
            },
          ]);
        }
      }
      return realFetch(input, init);
    },
  );

  return {
    authorize,
    setGithubUser: (user: typeof githubUser) => {
      githubUser = user;
    },
  };
};

describe('single sign-on', () => {
  let t: TestApp;
  let idp: Awaited<ReturnType<typeof createFakeIdp>>;
  let oidcId: string;

  const createProvider = async (payload: Record<string, unknown>) => {
    const response = await t.inject({
      method: 'POST',
      url: '/api/auth-providers',
      payload: { clientId: CLIENT_ID, clientSecret: 's3cret', ...payload },
    });
    expect(response.statusCode).toBe(201);
    return response.json();
  };

  /** Runs start → provider → callback like a browser and returns the final redirect and session. */
  const signIn = async (slug: string, person: Person, returnTo?: string) => {
    const start = await t.app.inject({
      url: `/api/auth/sso/${slug}/start${returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : ''}`,
    });
    const stateCookie = start.cookies.find((c) => c.name === 'mergewise_sso');
    if (start.statusCode !== 302 || !stateCookie) {
      return { location: start.headers.location as string, session: null };
    }
    const { code, state } = idp.authorize(
      start.headers.location as string,
      person,
    );
    const callback = await t.app.inject({
      url: `/api/auth/sso/${slug}/callback?code=${code}&state=${state}`,
      headers: { cookie: `mergewise_sso=${stateCookie.value}` },
    });
    const session = callback.cookies.find(
      (c) => c.name === 'mergewise_session',
    );
    return {
      location: callback.headers.location as string,
      session: session ? `mergewise_session=${session.value}` : null,
    };
  };

  const me = async (session: string | null) =>
    (await t.inject({ url: '/api/auth/me', cookie: session ?? '' })).json();

  beforeAll(async () => {
    t = await createTestApp();
    idp = await createFakeIdp();
    oidcId = (
      await createProvider({
        kind: 'oidc',
        name: 'Company SSO',
        slug: 'company',
        issuerUrl: ISSUER,
        defaultRole: 'maintainer',
      })
    ).id;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await t.app.close();
    await dataSource.destroy();
  });

  it('lists enabled providers publicly and never returns the secret', async () => {
    const list = await t.app.inject({ url: '/api/auth/providers' });
    expect(list.json()).toEqual([
      { slug: 'company', name: 'Company SSO', kind: 'oidc' },
    ]);

    const admin = await t.inject({ url: '/api/auth-providers' });
    expect(admin.body).not.toContain('s3cret');
    expect(admin.json()[0]).toMatchObject({
      hasClientSecret: true,
      callbackUrl: 'http://localhost:80/api/auth/sso/company/callback',
    });
    expect(
      (await t.inject({ url: '/api/auth-providers', cookie: '' })).statusCode,
    ).toBe(401);
  });

  it('signs up a new person with the default role, then signs them in again', async () => {
    const person = {
      sub: 'u-1',
      email: 'Ada@Example.com',
      email_verified: true,
      name: 'Ada',
    };
    const first = await signIn('company', person, '/projects');
    expect(first.location).toBe('/projects');
    expect(await me(first.session)).toMatchObject({
      email: 'ada@example.com',
      name: 'Ada',
      role: 'maintainer',
      hasPassword: false,
    });

    const second = await signIn('company', {
      ...person,
      email: 'changed@example.com',
    });
    expect((await me(second.session)).email).toBe('ada@example.com');
    expect(
      await dataSource
        .getRepository(User)
        .countBy({ email: 'ada@example.com' }),
    ).toBe(1);
  });

  it('links an existing account only through a verified email', async () => {
    const unverified = await signIn('company', {
      sub: 'u-admin',
      email: 'admin@example.com',
      email_verified: false,
    });
    expect(unverified.session).toBeNull();
    expect(decodeURIComponent(unverified.location)).toContain(
      'has not verified admin@example.com',
    );

    const verified = await signIn('company', {
      sub: 'u-admin',
      email: 'admin@example.com',
      email_verified: true,
    });
    expect(await me(verified.session)).toMatchObject({
      name: 'Admin',
      role: 'admin',
    });
  });

  it('refuses SSO-only users at the password login', async () => {
    const response = await t.inject({
      method: 'POST',
      url: '/api/auth/login',
      cookie: '',
      payload: { email: 'ada@example.com', password: 'anything at all' },
    });
    expect(response.statusCode).toBe(401);
  });

  it('applies sign-up and domain rules', async () => {
    await t.inject({
      method: 'PATCH',
      url: `/api/auth-providers/${oidcId}`,
      payload: { allowSignup: false },
    });
    const noSignup = await signIn('company', {
      sub: 'u-2',
      email: 'new@example.com',
      email_verified: true,
    });
    expect(decodeURIComponent(noSignup.location)).toContain(
      'no account for new@example.com',
    );

    await t.inject({
      method: 'PATCH',
      url: `/api/auth-providers/${oidcId}`,
      payload: { allowSignup: true, allowedEmailDomains: ['example.org'] },
    });
    const wrongDomain = await signIn('company', {
      sub: 'u-3',
      email: 'eve@example.com',
      email_verified: true,
    });
    expect(decodeURIComponent(wrongDomain.location)).toContain(
      'Only example.org accounts',
    );
    await t.inject({
      method: 'PATCH',
      url: `/api/auth-providers/${oidcId}`,
      payload: { allowedEmailDomains: [] },
    });
  });

  it('rejects a missing or forged state and never redirects off-site', async () => {
    const noCookie = await t.app.inject({
      url: '/api/auth/sso/company/callback?code=x&state=y',
    });
    expect(decodeURIComponent(noCookie.headers.location as string)).toContain(
      'expired',
    );

    const start = await t.app.inject({ url: '/api/auth/sso/company/start' });
    const cookie = start.cookies.find((c) => c.name === 'mergewise_sso')!;
    const { code } = idp.authorize(start.headers.location as string, {
      sub: 'u-1',
      email: 'ada@example.com',
      email_verified: true,
    });
    const forged = await t.app.inject({
      url: `/api/auth/sso/company/callback?code=${code}&state=forged`,
      headers: { cookie: `mergewise_sso=${cookie.value}` },
    });
    expect(forged.cookies.some((c) => c.name === 'mergewise_session')).toBe(
      false,
    );
    expect(forged.headers.location).toMatch(/^\/login\?error=/);

    const offsite = await signIn(
      'company',
      { sub: 'u-1', email: 'ada@example.com', email_verified: true },
      '//evil.example.com/x',
    );
    expect(offsite.location).toBe('/');
  });

  it('signs in with GitHub using the verified primary email', async () => {
    await createProvider({ kind: 'github', name: 'GitHub', slug: 'github' });
    idp.setGithubUser({
      id: 77,
      login: 'grace',
      email: 'grace@example.com',
      verified: true,
    });
    const result = await signIn('github', { sub: 'ignored' });
    expect(await me(result.session)).toMatchObject({
      email: 'grace@example.com',
      name: 'grace',
      role: 'viewer',
    });
    const identity = await dataSource
      .getRepository(Identity)
      .findOneBy({ subject: '77' });
    expect(identity).toMatchObject({ email: 'grace@example.com' });
  });

  it('audits provider changes and removes identities with the provider', async () => {
    const audit = (await t.inject({ url: '/api/audit-log' })).json();
    expect(audit.map((a: { action: string }) => a.action)).toContain(
      'auth-provider.create',
    );

    await t.inject({ method: 'DELETE', url: `/api/auth-providers/${oidcId}` });
    expect(
      await dataSource.getRepository(Identity).countBy({ providerId: oidcId }),
    ).toBe(0);
  });
});
