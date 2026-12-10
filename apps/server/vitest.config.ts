import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { defineConfig } from 'vitest/config';

try {
  process.loadEnvFile('../../.env');
} catch {
  /* .env is optional; CI sets DATABASE_URL or TEST_DATABASE_URL directly. */
}

const testDatabaseUrl = () => {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const url = new URL(
    process.env.DATABASE_URL ??
      'postgres://mergewise:mergewise@localhost:5432/mergewise',
  );
  url.pathname = `${url.pathname}_test`;
  return url.toString();
};

process.env.DATABASE_URL = testDatabaseUrl();
process.env.SECRET_KEY ??= Buffer.alloc(32, 1).toString('base64');
process.env.ALLOW_CODE_PLUGINS = 'true';
process.env.PLUGINS_DIR = join(tmpdir(), `mergewise-plugins-${process.pid}`);

export default defineConfig({
  ssr: { resolve: { conditions: ['@mergewise/source', 'node'] } },
  test: {
    include: ['src/**/*.test.ts'],
    globalSetup: './src/test/global-setup.ts',
    fileParallelism: false,
  },
});
