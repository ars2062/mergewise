import { resolve } from 'node:path';

import Fastify from 'fastify';
import pg from 'pg';

import { SUBSCRIPTION_OAUTH } from '../src/ai/subscription-auth.service.js';
import { buildApp } from '../src/app.js';
import { dataSource } from '../src/db/data-source.js';
import { env } from '../src/env.js';
import { createFakeQueue } from '../src/test/app.util.js';
import createDatabase from '../src/test/global-setup.js';

const databaseName = new URL(env.DATABASE_URL).pathname.slice(1);
if (!/^mergewise_e2e_[a-f0-9]{32}$/.test(databaseName)) {
  throw new Error('Browser tests require a generated, isolated database');
}

await createDatabase();
await dataSource.initialize();

const gitlab = Fastify();
gitlab.addContentTypeParser(
  'application/x-www-form-urlencoded',
  { parseAs: 'string' },
  (_request, body, done) =>
    done(null, Object.fromEntries(new URLSearchParams(body as string))),
);
gitlab.post<{ Body: Record<string, string> }>(
  '/oauth/token',
  async (request, reply) => {
    if (request.body.code === 'rejected-code')
      return reply.code(400).send({ error: 'invalid_grant' });
    if (
      request.body.grant_type !== 'authorization_code' ||
      request.body.code !== 'browser-code' ||
      !request.body.code_verifier
    )
      return reply.code(400).send({ error: 'invalid_request' });
    return {
      access_token: 'browser-access-secret',
      refresh_token: 'browser-refresh-secret',
      expires_in: 3600,
      id_token: `header.${Buffer.from(
        JSON.stringify({
          email: 'subscriber@example.com',
          'https://api.openai.com/auth': {
            chatgpt_account_id: 'browser-account',
          },
        }),
      ).toString('base64url')}.signature`,
    };
  },
);
const upstreamFetch = globalThis.fetch;
globalThis.fetch = (input, init) =>
  upstreamFetch(
    Object.values(SUBSCRIPTION_OAUTH).some(
      (config) => config.tokenUrl === String(input),
    )
      ? 'http://127.0.0.1:3101/oauth/token'
      : input,
    init,
  );
const project = {
  id: 3,
  path_with_namespace: 'group/browser-app',
  web_url: 'https://gitlab.example.com/group/browser-app',
  default_branch: 'main',
};
const deniedProject = {
  ...project,
  id: 4,
  path_with_namespace: 'group/denied-app',
};
const otherProject = {
  ...project,
  id: 5,
  path_with_namespace: 'group/other-app',
};
gitlab.get('/api/v4/projects', async () => [
  project,
  deniedProject,
  otherProject,
]);
gitlab.get<{ Params: { id: string } }>(
  '/api/v4/projects/:id',
  async (request) =>
    request.params.id === '4'
      ? deniedProject
      : request.params.id === '5'
        ? otherProject
        : project,
);
gitlab.post<{ Params: { id: string } }>(
  '/api/v4/projects/:id/hooks',
  async (request, reply) =>
    request.params.id === '4'
      ? reply.code(403).send({ message: 'Webhook access denied' })
      : { id: 77 },
);
gitlab.delete('/api/v4/projects/:id/hooks/:hookId', async (_request, reply) =>
  reply.code(204).send(),
);
gitlab.get('/api/v4/user', async (request, reply) =>
  request.headers['private-token'] === 'invalid-token'
    ? reply.code(401).send({ message: 'Invalid token' })
    : { id: 99, username: 'browser-bot' },
);
gitlab.get('/api/v4/personal_access_tokens/self', async () => ({
  scopes: ['api'],
}));
gitlab.get('/api/v4/projects/:id/merge_requests', async () => [
  {
    iid: 12,
    title: 'Open change',
    draft: true,
    web_url: 'https://gitlab.example.com/group/browser-app/-/merge_requests/12',
  },
]);
await gitlab.listen({ host: '127.0.0.1', port: 3101 });

const { queue } = createFakeQueue();
const app = buildApp({
  dataSource,
  queue,
  trustProxy: true,
  webDir: resolve('../web/dist'),
});
await app.listen({ host: '127.0.0.1', port: 3100 });

const shutdown = async () => {
  await app.close();
  await gitlab.close();
  await dataSource.destroy();
  const url = new URL(env.DATABASE_URL);
  url.pathname = '/postgres';
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  try {
    await client.query(`DROP DATABASE "${databaseName}" WITH (FORCE)`);
  } finally {
    await client.end();
  }
  process.exit(0);
};
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
