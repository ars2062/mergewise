import type { InjectOptions } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildApp } from '../app.js';
import { dataSource } from '../db/data-source.js';
import { createFakeQueue } from '../test/app.util.js';
import { resetDatabase } from '../test/db.util.js';

const ADMIN = {
  email: 'Admin@Example.com',
  name: 'Admin',
  password: 'admin password 123',
};
const VIEWER = {
  email: 'viewer@example.com',
  name: 'Viewer',
  password: 'viewer password 123',
  role: 'viewer',
};

describe('auth and users', () => {
  let app: ReturnType<typeof buildApp>;
  let adminCookie: string;

  const request = (options: InjectOptions & { cookie?: string }) => {
    const { cookie, headers, ...rest } = options;
    return app.inject({
      ...rest,
      headers: {
        'x-requested-with': 'test',
        ...(cookie && { cookie }),
        ...headers,
      },
    });
  };

  const sessionCookie = (response: Awaited<ReturnType<typeof request>>) => {
    const cookie = response.cookies.find(
      (item) => item.name === 'mergewise_session',
    );
    if (!cookie) throw new Error('no session cookie');
    return `${cookie.name}=${cookie.value}`;
  };

  beforeAll(async () => {
    app = buildApp({
      dataSource: await resetDatabase(),
      queue: createFakeQueue().queue,
    });
  });

  afterAll(async () => {
    await app.close();
    await dataSource.destroy();
  });

  it('reports that setup is needed on an empty database', async () => {
    const response = await request({ url: '/api/setup' });
    expect(response.json()).toEqual({ needsSetup: true });
  });

  it('rejects state-changing requests without X-Requested-With', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/setup',
      payload: ADMIN,
    });
    expect(response.statusCode).toBe(403);
  });

  it('rejects a short password with 400', async () => {
    const response = await request({
      method: 'POST',
      url: '/api/setup',
      payload: { ...ADMIN, password: 'short' },
    });
    expect(response.statusCode).toBe(400);
  });

  it('creates the first admin once and signs them in', async () => {
    const response = await request({
      method: 'POST',
      url: '/api/setup',
      payload: ADMIN,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      email: 'admin@example.com',
      role: 'admin',
    });
    adminCookie = sessionCookie(response);

    const again = await request({
      method: 'POST',
      url: '/api/setup',
      payload: { ...ADMIN, email: 'other@example.com' },
    });
    expect(again.statusCode).toBe(409);

    const status = await request({ url: '/api/setup' });
    expect(status.json()).toEqual({ needsSetup: false });
  });

  it('returns the signed-in user from /me and 401 without a session', async () => {
    const me = await request({ url: '/api/auth/me', cookie: adminCookie });
    expect(me.json()).toMatchObject({ name: 'Admin', role: 'admin' });
    expect(me.json()).not.toHaveProperty('passwordHash');

    const anonymous = await request({ url: '/api/auth/me' });
    expect(anonymous.statusCode).toBe(401);
  });

  it('rejects a wrong password and accepts the right one', async () => {
    const wrong = await request({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: ADMIN.email, password: 'nope' },
    });
    expect(wrong.statusCode).toBe(401);

    const unknown = await request({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'ghost@example.com', password: 'nope' },
    });
    expect(unknown.statusCode).toBe(401);

    const right = await request({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: ADMIN.email, password: ADMIN.password },
    });
    expect(right.statusCode).toBe(200);
  });

  it('lets an admin manage users and keeps viewers out', async () => {
    const created = await request({
      method: 'POST',
      url: '/api/users',
      cookie: adminCookie,
      payload: VIEWER,
    });
    expect(created.statusCode).toBe(201);

    const duplicate = await request({
      method: 'POST',
      url: '/api/users',
      cookie: adminCookie,
      payload: VIEWER,
    });
    expect(duplicate.statusCode).toBe(409);

    const login = await request({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: VIEWER.email, password: VIEWER.password },
    });
    const viewerCookie = sessionCookie(login);

    const forbidden = await request({
      url: '/api/users',
      cookie: viewerCookie,
    });
    expect(forbidden.statusCode).toBe(403);

    const anonymous = await request({ url: '/api/users' });
    expect(anonymous.statusCode).toBe(401);

    const list = await request({ url: '/api/users', cookie: adminCookie });
    expect(list.json()).toHaveLength(2);
  });

  it('signs out other sessions when an admin resets a password', async () => {
    const login = await request({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: VIEWER.email, password: VIEWER.password },
    });
    const viewerCookie = sessionCookie(login);
    const viewer = login.json();

    const reset = await request({
      method: 'PATCH',
      url: `/api/users/${viewer.id}`,
      cookie: adminCookie,
      payload: { password: 'a brand new password' },
    });
    expect(reset.statusCode).toBe(200);

    const me = await request({ url: '/api/auth/me', cookie: viewerCookie });
    expect(me.statusCode).toBe(401);
  });

  it('refuses to remove the last admin or delete yourself', async () => {
    const me = (
      await request({ url: '/api/auth/me', cookie: adminCookie })
    ).json();

    const demote = await request({
      method: 'PATCH',
      url: `/api/users/${me.id}`,
      cookie: adminCookie,
      payload: { role: 'viewer' },
    });
    expect(demote.statusCode).toBe(409);

    const remove = await request({
      method: 'DELETE',
      url: `/api/users/${me.id}`,
      cookie: adminCookie,
    });
    expect(remove.statusCode).toBe(409);
  });

  it('ends the session on logout', async () => {
    const logout = await request({
      method: 'POST',
      url: '/api/auth/logout',
      cookie: adminCookie,
    });
    expect(logout.statusCode).toBe(204);

    const me = await request({ url: '/api/auth/me', cookie: adminCookie });
    expect(me.statusCode).toBe(401);
  });
});
