import type { InjectOptions } from 'fastify';

import { buildApp } from '../app.js';
import type { JobQueue } from '../queue/boss.js';
import { resetDatabase } from './db.util.js';

export type TestApp = Awaited<ReturnType<typeof createTestApp>>;

export type SentJob = { name: string; data: unknown; singletonKey?: string };

/**
 * In-memory stand-in for pg-boss that records sent jobs.
 */
export const createFakeQueue = () => {
  const sent: SentJob[] = [];
  const queue: JobQueue = {
    send: (async (
      name: string,
      data: object,
      options?: { singletonKey?: string },
    ) => {
      sent.push({ name, data, singletonKey: options?.singletonKey });
      return String(sent.length);
    }) as JobQueue['send'],
  };
  return { queue, sent };
};

/**
 * Resets the database, builds the app and creates a signed-in admin.
 * @returns The app; `inject`, which sends the CSRF header and the admin's cookie unless `cookie` is given;
 *   and `sentJobs`, what the app enqueued.
 */
export const createTestApp = async () => {
  const { queue, sent } = createFakeQueue();
  const app = buildApp({ dataSource: await resetDatabase(), queue });
  const setup = await app.inject({
    method: 'POST',
    url: '/api/setup',
    headers: { 'x-requested-with': 'test' },
    payload: {
      email: 'admin@example.com',
      name: 'Admin',
      password: 'admin password 123',
    },
  });
  const session = setup.cookies.find((c) => c.name === 'mergewise_session');
  if (!session) throw new Error('setup did not return a session cookie');
  const adminCookie = `${session.name}=${session.value}`;

  const inject = (options: InjectOptions & { cookie?: string }) => {
    const { cookie = adminCookie, headers, ...rest } = options;
    return app.inject({
      ...rest,
      headers: { 'x-requested-with': 'test', cookie, ...headers },
    });
  };

  return { app, inject, adminCookie, queue, sentJobs: sent };
};
