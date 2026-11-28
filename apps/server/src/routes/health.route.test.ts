import { afterAll, describe, expect, it } from 'vitest';

import { buildApp } from '../app.js';
import { dataSource } from '../db/data-source.js';
import { createFakeQueue } from '../test/app.util.js';
import { resetDatabase } from '../test/db.util.js';

describe('GET /healthz', () => {
  afterAll(() => dataSource.destroy());

  it('returns 200 when the database answers', async () => {
    const app = buildApp({
      dataSource: await resetDatabase(),
      queue: createFakeQueue().queue,
    });
    const response = await app.inject({ url: '/healthz' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it('returns 503 when the database is unreachable', async () => {
    const { DataSource } = await import('typeorm');
    const unreachable = new DataSource({
      type: 'postgres',
      url: 'postgres://nobody@127.0.0.1:1/none',
    });
    const app = buildApp({
      dataSource: unreachable,
      queue: createFakeQueue().queue,
    });
    const response = await app.inject({ url: '/healthz' });
    expect(response.statusCode).toBe(503);
  });
});
