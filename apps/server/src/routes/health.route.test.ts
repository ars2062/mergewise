import { describe, expect, it } from 'vitest';

import { buildApp } from '../app.js';

describe('GET /healthz', () => {
  it('returns 200 when the database answers', async () => {
    const app = buildApp({ db: { query: async () => [] } });
    const response = await app.inject({ url: '/healthz' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it('returns 503 when the database query fails', async () => {
    const app = buildApp({
      db: {
        query: async () => {
          throw new Error('down');
        },
      },
      logger: false,
    });
    const response = await app.inject({ url: '/healthz' });
    expect(response.statusCode).toBe(503);
  });
});
