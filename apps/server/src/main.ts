import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { buildApp } from './app.js';
import { dataSource } from './db/data-source.js';
import { env } from './env.js';
import { failInterruptedReviews, registerWorkers } from './jobs/index.js';
import { reloadCodePlugins } from './plugins/plugin-registry.service.js';
import { boss, ensureQueues } from './queue/boss.js';

const webDir = join(import.meta.dirname, '..', 'public');

const app = buildApp({
  dataSource,
  queue: boss,
  logger: { level: env.LOG_LEVEL },
  trustProxy: env.TRUST_PROXY,
  webDir: existsSync(webDir) ? webDir : undefined,
});

boss.on('error', (error) => app.log.error(error, 'queue error'));

await dataSource.initialize();
await boss.start();
await ensureQueues(boss);
await failInterruptedReviews(dataSource);
await reloadCodePlugins(dataSource);
await registerWorkers(boss, { dataSource, queue: boss, logger: app.log });
await app.listen({ host: env.HOST, port: env.PORT });

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'shutting down');
  await app.close();
  await boss.stop({ graceful: true });
  await dataSource.destroy();
  process.exit(0);
};

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
