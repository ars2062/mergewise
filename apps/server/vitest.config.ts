import { defaultServerConditions } from 'vite';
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

export default defineConfig({
  ssr: { resolve: { conditions: ['source', ...defaultServerConditions] } },
  test: {
    globalSetup: './src/test/global-setup.ts',
    fileParallelism: false,
  },
});
