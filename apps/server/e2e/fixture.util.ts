import { createHash, randomBytes } from 'node:crypto';

import type { ProjectDto, ScmConnectionDto } from '@mergewise/shared';
import { type APIRequestContext, expect, test as base } from '@playwright/test';
import pg from 'pg';

import { hashPassword } from '../src/auth/password.util.js';

export const credentials = {
  name: 'Browser Admin',
  email: 'admin@example.com',
  password: 'browser password 123',
};
export const csrf = { 'x-requested-with': 'browser-test' };

export const query = async (sql: string, values: unknown[] = []) => {
  const url = process.env.BROWSER_DATABASE_URL;
  if (!url || !/^\/mergewise_e2e_[a-f0-9]{32}$/.test(new URL(url).pathname)) {
    throw new Error('Browser fixtures require an isolated database');
  }
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await client.query(sql, values);
  } finally {
    await client.end();
  }
};

export const createConnection = async (request: APIRequestContext) => {
  const response = await request.post('/api/scm-connections', {
    headers: csrf,
    data: {
      name: 'Browser GitLab',
      kind: 'gitlab',
      baseUrl: 'http://127.0.0.1:3101',
      token: 'browser-test-token',
    },
  });
  expect(response.status()).toBe(201);
  return (await response.json()) as ScmConnectionDto;
};

export const createProject = async (
  request: APIRequestContext,
  externalId = '3',
) => {
  const connection = await createConnection(request);
  const response = await request.post('/api/projects', {
    headers: csrf,
    data: { scmConnectionId: connection.id, externalId },
  });
  expect(response.status()).toBe(201);
  return (await response.json()) as ProjectDto;
};

export const seedReview = async (projectId: string, status = 'completed') => {
  const result = await query(
    `INSERT INTO reviews ("projectId", "mrIid", "mrTitle", "mrWebUrl", "jobType", mode, status, "headSha", "deliveryMode", summary, error)
     VALUES ($1, 12, 'Add browser coverage', 'https://gitlab.example.com/group/browser-app/-/merge_requests/12',
       'review', 'full', $2, 'abcdef123456', 'draft', 'Browser review completed successfully.', $3) RETURNING id`,
    [projectId, status, status === 'failed' ? 'Model request timed out' : null],
  );
  return result.rows[0].id as string;
};

export const test = base.extend<{
  admin: APIRequestContext;
  cleanDatabase: void;
}>({
  cleanDatabase: [
    async ({ baseURL: _baseURL }, use) => {
      const tables = await query(
        `SELECT quote_ident(tablename) AS name FROM pg_tables
       WHERE schemaname = 'public' AND tablename <> 'migrations'`,
      );
      await query(
        `TRUNCATE ${tables.rows.map((row) => row.name).join(', ')} CASCADE`,
      );
      await use();
    },
    { auto: true },
  ],
  admin: async ({ context, page, cleanDatabase: _cleanDatabase }, use) => {
    const user = await query(
      `INSERT INTO users (email, name, "passwordHash", role) VALUES ($1, $2, $3, 'admin') RETURNING id`,
      [
        credentials.email,
        credentials.name,
        await hashPassword(credentials.password),
      ],
    );
    const token = randomBytes(32).toString('hex');
    await query(
      `INSERT INTO sessions ("tokenHash", "userId", "expiresAt") VALUES ($1, $2, NOW() + INTERVAL '1 day')`,
      [createHash('sha256').update(token).digest('hex'), user.rows[0].id],
    );
    await context.addCookies([
      { name: 'mergewise_session', value: token, url: 'http://127.0.0.1:3100' },
    ]);
    await use(page.request);
  },
});

export { expect } from '@playwright/test';
