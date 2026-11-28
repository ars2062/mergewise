import { buildApp } from './app.js';
import { dataSource } from './db/data-source.js';
import { env } from './env.js';
import { boss } from './queue/boss.js';

const app = buildApp({ db: dataSource, logger: { level: env.LOG_LEVEL } });

boss.on('error', (error) => app.log.error(error, 'queue error'));

await dataSource.initialize();
await boss.start();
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
