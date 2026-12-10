import { randomUUID } from 'node:crypto';

import { defineConfig } from '@playwright/test';

try {
  process.loadEnvFile('../../.env');
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}

const database = new URL(
  process.env.TEST_DATABASE_URL ??
    process.env.DATABASE_URL ??
    'postgres://mergewise:mergewise@localhost:5432/mergewise',
);
database.pathname = `/mergewise_e2e_${randomUUID().replaceAll('-', '')}`;
process.env.BROWSER_DATABASE_URL ??= database.toString();
process.env.DATABASE_URL = process.env.BROWSER_DATABASE_URL;
process.env.SECRET_KEY = Buffer.alloc(32, 1).toString('base64');

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.test.ts',
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:3100',
    browserName: 'chromium',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command:
      'pnpm --filter @mergewise/web build && pnpm exec tsx --conditions=@mergewise/source e2e/server.ts',
    url: 'http://127.0.0.1:3100/healthz',
    timeout: 120_000,
    reuseExistingServer: false,
    env: {
      DATABASE_URL: process.env.BROWSER_DATABASE_URL,
      SECRET_KEY: process.env.SECRET_KEY,
      NODE_ENV: 'test',
    },
  },
});
