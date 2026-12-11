import { createHash } from 'node:crypto';

import type { AiProviderDto, SubscriptionLoginDto } from '@mergewise/shared';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import {
  getSubscriptionCredentials,
  invalidateSubscription,
} from '../ai/index.js';
import { buildApp } from '../app.js';
import { dataSource } from '../db/data-source.js';
import { AiProvider } from '../db/entities/ai-provider.entity.js';
import { Session } from '../db/entities/session.entity.js';
import { User } from '../db/entities/user.entity.js';
import { createFakeQueue } from '../test/app.util.js';
import { createTestApp, type TestApp } from '../test/app.util.js';

const tokenResponse = (overrides = {}) => ({
  access_token: 'access-secret',
  refresh_token: 'refresh-secret',
  expires_in: 3600,
  id_token: `header.${Buffer.from(JSON.stringify({ email: 'subscriber@example.com', 'https://api.openai.com/auth': { chatgpt_account_id: 'account-1' } })).toString('base64url')}.signature`,
  ...overrides,
});

describe('subscription connections', () => {
  let t: TestApp;
  let otherAdminCookie: string;
  let viewerCookie: string;
  beforeAll(async () => {
    t = await createTestApp();
    for (const role of ['admin', 'viewer'] as const) {
      const user = await dataSource.getRepository(User).save({
        email: `${role}2@example.com`,
        name: role,
        passwordHash: null,
        role,
      });
      const token = `${role}-session`;
      await dataSource.getRepository(Session).save({
        tokenHash: createHash('sha256').update(token).digest('hex'),
        userId: user.id,
        expiresAt: new Date(Date.now() + 60_000),
      });
      if (role === 'admin') otherAdminCookie = `mergewise_session=${token}`;
      else viewerCookie = `mergewise_session=${token}`;
    }
  });
  afterEach(() => vi.unstubAllGlobals());
  afterAll(async () => {
    await t.app.close();
    await dataSource.destroy();
  });

  const createProvider = async (kind = 'openai-subscription') => {
    const response = await t.inject({
      method: 'POST',
      url: '/api/ai-providers',
      payload: {
        name: `Subscription ${crypto.randomUUID()}`,
        kind,
        model: 'test-model',
      },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({
      connectionStatus: 'disconnected',
      hasApiKey: false,
    });
    return response.json<AiProviderDto>();
  };
  let startIndex = 1;
  const start = async (id: string) => {
    const response = await t.inject({
      method: 'POST',
      url: `/api/ai-providers/${id}/subscription/login`,
      remoteAddress: `127.0.0.${startIndex++}`,
    });
    expect(response.statusCode).toBe(200);
    const [raw] = await dataSource.query(
      'SELECT "subscriptionPending" FROM ai_providers WHERE id = $1',
      [id],
    );
    expect(raw.subscriptionPending).toMatch(/^v1\./);
    expect(raw.subscriptionPending).not.toContain('verifier');
    return response.json<SubscriptionLoginDto>();
  };
  const completion = (
    attempt: SubscriptionLoginDto,
    kind = 'openai-subscription',
  ) => {
    const url = new URL(attempt.authorizationUrl);
    const state = url.searchParams.get('state')!;
    return {
      attemptId: attempt.attemptId,
      response:
        kind === 'openai-subscription'
          ? `http://localhost:1455/auth/callback?code=auth-code&state=${state}`
          : `auth-code#${state}`,
    };
  };
  const connect = async (provider: AiProviderDto) => {
    const attempt = await start(provider.id);
    const fetchMock = vi.fn().mockResolvedValue(Response.json(tokenResponse()));
    vi.stubGlobal('fetch', fetchMock);
    const response = await t.inject({
      method: 'POST',
      url: `/api/ai-providers/${provider.id}/subscription/complete`,
      payload: completion(attempt, provider.kind),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      connectionStatus: 'connected',
      accountLabel: 'subscriber@example.com',
    });
    return { attempt, fetchMock, response };
  };

  const draftLogin = async (kind = 'openai-subscription') => {
    const response = await t.inject({
      method: 'POST',
      url: '/api/subscription-logins',
      remoteAddress: `127.0.2.${startIndex++}`,
      payload: { kind },
    });
    expect(response.statusCode).toBe(200);
    const attempt = response.json<SubscriptionLoginDto & { draftId: string }>();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () => Response.json(tokenResponse())),
    );
    const completed = await t.inject({
      method: 'POST',
      url: `/api/subscription-logins/${attempt.draftId}/complete`,
      payload: completion(attempt, kind),
    });
    expect(completed.statusCode).toBe(200);
    expect(completed.body).not.toContain('access-secret');
    return attempt;
  };

  it.each(['openai-subscription', 'anthropic-subscription'])(
    'authorizes %s before a provider exists, then attaches credentials on Save',
    async (kind) => {
      const before = await dataSource.getRepository(AiProvider).count();
      const attempt = await draftLogin(kind);
      expect(await dataSource.getRepository(AiProvider).count()).toBe(before);
      const [raw] = await dataSource.query(
        'SELECT "subscriptionCredentials", "subscriptionPending" FROM subscription_logins WHERE id = $1',
        [attempt.draftId],
      );
      expect(raw.subscriptionCredentials).toMatch(/^v1\./);
      expect(raw.subscriptionCredentials).not.toContain('access-secret');
      expect(raw.subscriptionPending).toBeNull();
      const response = await t.inject({
        method: 'POST',
        url: '/api/ai-providers',
        payload: {
          name: `Draft ${kind}`,
          model: 'review-model',
          kind,
          subscriptionLoginId: attempt.draftId,
        },
      });
      expect(response.statusCode).toBe(201);
      expect(response.json()).toMatchObject({
        connectionStatus: 'connected',
        accountLabel: 'subscriber@example.com',
      });
      const row = await dataSource
        .getRepository(AiProvider)
        .findOneByOrFail({ id: response.json().id });
      expect(row.subscriptionCredentials).toContain('access-secret');
      expect(
        await dataSource.query(
          'SELECT id FROM subscription_logins WHERE id = $1',
          [attempt.draftId],
        ),
      ).toEqual([]);
      const replay = await t.inject({
        method: 'POST',
        url: '/api/ai-providers',
        payload: {
          name: 'replay',
          model: 'm',
          kind,
          subscriptionLoginId: attempt.draftId,
        },
      });
      expect(replay.statusCode).toBe(400);
    },
  );

  it('keeps authorization reusable after a name conflict and binds it to its owner and service', async () => {
    const existing = await createProvider();
    const attempt = await draftLogin();
    const payload = {
      name: existing.name,
      model: 'm',
      kind: 'openai-subscription',
      subscriptionLoginId: attempt.draftId,
    };
    expect(
      (await t.inject({ method: 'POST', url: '/api/ai-providers', payload }))
        .statusCode,
    ).toBe(409);
    expect(
      (
        await t.inject({
          method: 'POST',
          url: '/api/ai-providers',
          cookie: otherAdminCookie,
          payload: { ...payload, name: 'other-owner' },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await t.inject({
          method: 'POST',
          url: '/api/ai-providers',
          payload: {
            ...payload,
            name: 'other-service',
            kind: 'anthropic-subscription',
          },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await t.inject({
          method: 'POST',
          url: '/api/ai-providers',
          payload: { ...payload, name: 'retry-name' },
        })
      ).statusCode,
    ).toBe(201);
  });

  it('switches authentication without changing gateway id, clears old credentials and requires a new API key', async () => {
    const created = await t.inject({
      method: 'POST',
      url: '/api/ai-providers',
      payload: {
        name: 'Switch auth',
        kind: 'openai',
        model: 'm',
        apiKey: 'old-key',
        baseUrl: 'https://proxy.example',
      },
    });
    const id = created.json().id;
    const attempt = await draftLogin();
    const switched = await t.inject({
      method: 'PATCH',
      url: `/api/ai-providers/${id}`,
      payload: {
        kind: 'openai-subscription',
        subscriptionLoginId: attempt.draftId,
      },
    });
    expect(switched.statusCode).toBe(200);
    expect(switched.json()).toMatchObject({
      id,
      kind: 'openai-subscription',
      hasApiKey: false,
      baseUrl: null,
      connectionStatus: 'connected',
    });
    const failed = await t.inject({
      method: 'PATCH',
      url: `/api/ai-providers/${id}`,
      payload: { kind: 'openai' },
    });
    expect(failed.statusCode).toBe(400);
    const saved = await t.inject({
      method: 'PATCH',
      url: `/api/ai-providers/${id}`,
      payload: { kind: 'openai', apiKey: 'new-key' },
    });
    expect(saved.statusCode).toBe(200);
    const row = await dataSource
      .getRepository(AiProvider)
      .findOneByOrFail({ id });
    expect(row).toMatchObject({
      kind: 'openai',
      apiKey: 'new-key',
      subscriptionCredentials: null,
      accountLabel: null,
      connectionStatus: 'disconnected',
    });
    expect(
      (
        await t.inject({
          method: 'PATCH',
          url: `/api/ai-providers/${id}`,
          payload: { kind: 'google', apiKey: 'k' },
        })
      ).statusCode,
    ).toBe(400);
  });

  it('expires and discards unsaved sign-ins without creating a gateway', async () => {
    const attempt = await draftLogin();
    await dataSource.query(
      'UPDATE subscription_logins SET "expiresAt" = NOW() - INTERVAL \'1 minute\' WHERE id = $1',
      [attempt.draftId],
    );
    expect(
      (
        await t.inject({
          method: 'POST',
          url: '/api/ai-providers',
          payload: {
            name: 'expired',
            kind: 'openai-subscription',
            model: 'm',
            subscriptionLoginId: attempt.draftId,
          },
        })
      ).statusCode,
    ).toBe(400);
    const another = await draftLogin();
    expect(
      (
        await t.inject({
          method: 'DELETE',
          url: `/api/subscription-logins/${another.draftId}`,
        })
      ).statusCode,
    ).toBe(204);
    expect(
      (
        await t.inject({
          method: 'POST',
          url: '/api/ai-providers',
          payload: {
            name: 'discarded',
            kind: 'openai-subscription',
            model: 'm',
            subscriptionLoginId: another.draftId,
          },
        })
      ).statusCode,
    ).toBe(400);
    for (const [cookie, status] of [
      ['', 401],
      [viewerCookie, 403],
    ] as const) {
      expect(
        (
          await t.inject({
            method: 'POST',
            url: '/api/subscription-logins',
            cookie,
            payload: { kind: 'openai-subscription' },
          })
        ).statusCode,
      ).toBe(status);
      expect(
        (
          await t.inject({
            method: 'POST',
            url: `/api/subscription-logins/${another.draftId}/complete`,
            cookie,
            payload: completion(another),
          })
        ).statusCode,
      ).toBe(status);
      expect(
        (
          await t.inject({
            method: 'DELETE',
            url: `/api/subscription-logins/${another.draftId}`,
            cookie,
          })
        ).statusCode,
      ).toBe(status);
    }
  });

  it.each(['openai-subscription', 'anthropic-subscription'])(
    'connects %s, verifies PKCE, encrypts credentials and prevents replay',
    async (kind) => {
      const provider = await createProvider(kind);
      const { attempt, fetchMock, response } = await connect(provider);
      const [url, options] = fetchMock.mock.calls[0];
      expect(url).toBe(
        kind === 'openai-subscription'
          ? 'https://auth.openai.com/oauth/token'
          : 'https://api.anthropic.com/v1/oauth/token',
      );
      const body =
        kind === 'openai-subscription'
          ? Object.fromEntries(new URLSearchParams(options.body))
          : JSON.parse(options.body);
      expect(body.code).toBe('auth-code');
      expect(
        createHash('sha256').update(body.code_verifier).digest('base64url'),
      ).toBe(
        new URL(attempt.authorizationUrl).searchParams.get('code_challenge'),
      );
      const [raw] = await dataSource.query(
        'SELECT "subscriptionCredentials", "subscriptionPending" FROM ai_providers WHERE id = $1',
        [provider.id],
      );
      expect(raw.subscriptionCredentials).toMatch(/^v1\./);
      expect(raw.subscriptionCredentials).not.toContain('access-secret');
      expect(raw.subscriptionPending).toBeNull();
      const list = await t.inject({ url: '/api/ai-providers' });
      for (const secret of [
        'access-secret',
        'refresh-secret',
        body.code_verifier,
      ]) {
        expect(list.body).not.toContain(secret);
        expect(response.body).not.toContain(secret);
      }
      const replay = await t.inject({
        method: 'POST',
        url: `/api/ai-providers/${provider.id}/subscription/complete`,
        payload: completion(attempt, kind),
      });
      expect(replay.statusCode).toBe(400);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it('binds attempts to admin, provider and state, and expires them', async () => {
    const provider = await createProvider();
    const another = await createProvider();
    const attempt = await start(provider.id);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    for (const options of [
      {
        cookie: otherAdminCookie,
        id: provider.id,
        payload: completion(attempt),
      },
      { id: another.id, payload: completion(attempt) },
      {
        id: provider.id,
        payload: {
          ...completion(attempt),
          response: 'http://localhost:1455/auth/callback?code=x&state=wrong',
        },
      },
      {
        id: provider.id,
        payload: {
          ...completion(attempt),
          response: completion(attempt).response.replace(
            'localhost',
            'evil.example',
          ),
        },
      },
    ]) {
      const response = await t.inject({
        method: 'POST',
        url: `/api/ai-providers/${options.id}/subscription/complete`,
        cookie: options.cookie,
        payload: options.payload,
      });
      expect(response.statusCode).toBe(400);
    }
    const repo = dataSource.getRepository(AiProvider);
    const row = await repo.findOneByOrFail({ id: provider.id });
    const pending = JSON.parse(row.subscriptionPending!);
    await repo.update(provider.id, {
      subscriptionPending: JSON.stringify({ ...pending, expiresAt: 0 }),
    });
    const expired = await t.inject({
      method: 'POST',
      url: `/api/ai-providers/${provider.id}/subscription/complete`,
      payload: completion(attempt),
    });
    expect(expired.statusCode).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps working credentials on failed reconnect, consumes failed attempts and sanitizes errors', async () => {
    const provider = await createProvider();
    await connect(provider);
    const attempt = await start(provider.id);
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response('access-secret provider diagnostic', { status: 400 }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const result = await t.inject({
      method: 'POST',
      url: `/api/ai-providers/${provider.id}/subscription/complete`,
      payload: completion(attempt),
    });
    expect(result.statusCode).toBe(401);
    expect(result.body).not.toContain('access-secret');
    const row = await dataSource
      .getRepository(AiProvider)
      .findOneByOrFail({ id: provider.id });
    expect(row.connectionStatus).toBe('connected');
    expect(row.subscriptionCredentials).toContain('access-secret');
    expect(row.subscriptionPending).toBeNull();
  });

  it('resumes pending attempts after recreating the app, and supports cancellation and disconnect', async () => {
    const provider = await createProvider();
    await connect(provider);
    const attempt = await start(provider.id);
    const restartedApp = buildApp({
      dataSource,
      queue: createFakeQueue().queue,
    });
    const inspect = await restartedApp.inject({
      url: `/api/ai-providers/${provider.id}/subscription/login`,
      headers: { cookie: t.adminCookie },
    });
    await restartedApp.close();
    expect(inspect.json()).toEqual(attempt);
    expect(inspect.body).not.toContain('verifier');
    const cancel = await t.inject({
      method: 'POST',
      url: `/api/ai-providers/${provider.id}/subscription/cancel`,
      payload: { attemptId: attempt.attemptId },
    });
    expect(cancel.statusCode).toBe(204);
    const pending = await start(provider.id);
    const disconnect = await t.inject({
      method: 'POST',
      url: `/api/ai-providers/${provider.id}/subscription/disconnect`,
    });
    expect(disconnect.statusCode).toBe(204);
    const row = await dataSource
      .getRepository(AiProvider)
      .findOneByOrFail({ id: provider.id });
    expect(row).toMatchObject({
      subscriptionCredentials: null,
      subscriptionPending: null,
      accountLabel: null,
      connectionStatus: 'disconnected',
    });
    const complete = await t.inject({
      method: 'POST',
      url: `/api/ai-providers/${provider.id}/subscription/complete`,
      payload: completion(pending),
    });
    expect(complete.statusCode).toBe(400);
    await expect(
      getSubscriptionCredentials(
        dataSource,
        provider.id,
        'openai-subscription',
      ),
    ).rejects.toThrow('Connect or reconnect');
  });

  it('refreshes once for concurrent requests, persists rotated tokens and rejects stale invalidation', async () => {
    const provider = await createProvider();
    await connect(provider);
    const repo = dataSource.getRepository(AiProvider);
    const row = await repo.findOneByOrFail({ id: provider.id });
    await repo.update(provider.id, {
      subscriptionCredentials: JSON.stringify({
        ...JSON.parse(row.subscriptionCredentials!),
        expiresAt: 0,
      }),
    });
    const fetchMock = vi.fn().mockImplementation(async () =>
      Response.json(
        tokenResponse({
          access_token: 'rotated-access',
          refresh_token: 'rotated-refresh',
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        getSubscriptionCredentials(
          dataSource,
          provider.id,
          'openai-subscription',
        ),
      ),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(
      results.every((result) => result.accessToken === 'rotated-access'),
    ).toBe(true);
    const body = new URLSearchParams(fetchMock.mock.calls[0][1].body);
    expect(body.get('refresh_token')).toBe('refresh-secret');
    await invalidateSubscription(dataSource, provider.id, 'access-secret');
    expect(
      (await repo.findOneByOrFail({ id: provider.id })).connectionStatus,
    ).toBe('connected');
    await invalidateSubscription(dataSource, provider.id, 'rotated-access');
    expect(
      (await repo.findOneByOrFail({ id: provider.id })).connectionStatus,
    ).toBe('reconnect-required');
  });

  it('marks rejected refresh tokens for reconnect, but preserves connections on service outages', async () => {
    const provider = await createProvider();
    await connect(provider);
    const repo = dataSource.getRepository(AiProvider);
    const row = await repo.findOneByOrFail({ id: provider.id });
    await repo.update(provider.id, {
      subscriptionCredentials: JSON.stringify({
        ...JSON.parse(row.subscriptionCredentials!),
        expiresAt: 0,
      }),
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('outage', { status: 503 }))
      .mockResolvedValueOnce(
        new Response('invalid_grant refresh-secret', { status: 400 }),
      );
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      getSubscriptionCredentials(
        dataSource,
        provider.id,
        'openai-subscription',
      ),
    ).rejects.toThrow('temporarily unavailable');
    expect(
      (await repo.findOneByOrFail({ id: provider.id })).connectionStatus,
    ).toBe('connected');
    await expect(
      getSubscriptionCredentials(
        dataSource,
        provider.id,
        'openai-subscription',
      ),
    ).rejects.toThrow('Reconnect');
    expect(
      (await repo.findOneByOrFail({ id: provider.id })).connectionStatus,
    ).toBe('reconnect-required');
  });

  it('requires an admin session and CSRF header for every mutation', async () => {
    const provider = await createProvider();
    for (const action of ['login', 'complete', 'cancel', 'disconnect']) {
      for (const [cookie, status] of [
        ['', 401],
        [viewerCookie, 403],
      ] as const) {
        expect(
          (
            await t.inject({
              method: 'POST',
              url: `/api/ai-providers/${provider.id}/subscription/${action}`,
              cookie,
            })
          ).statusCode,
        ).toBe(status);
      }
      expect(
        (
          await t.app.inject({
            method: 'POST',
            url: `/api/ai-providers/${provider.id}/subscription/${action}`,
            headers: { cookie: t.adminCookie },
          })
        ).statusCode,
      ).toBe(403);
    }
  });

  it('rate limits repeated login starts', async () => {
    const provider = await createProvider();
    for (let index = 0; index < 11; index++) {
      const response = await t.inject({
        method: 'POST',
        url: `/api/ai-providers/${provider.id}/subscription/login`,
        remoteAddress: '127.0.1.1',
      });
      expect(response.statusCode).toBe(index < 10 ? 200 : 429);
    }
  });

  it('rejects custom endpoints, prices and pasted API keys for subscription connections', async () => {
    for (const setting of [
      { baseUrl: 'https://evil.example' },
      { apiKey: 'key' },
      { inputPricePerMillion: 1 },
    ]) {
      const result = await t.inject({
        method: 'POST',
        url: '/api/ai-providers',
        payload: {
          name: 'invalid',
          model: 'm',
          kind: 'openai-subscription',
          ...setting,
        },
      });
      expect(result.statusCode).toBe(400);
    }
  });
});
