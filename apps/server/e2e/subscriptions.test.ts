import { createHash } from 'node:crypto';

import type { Locator, Page } from '@playwright/test';

import { decryptSecret } from '../src/crypto/secret.util.js';
import {
  createProject,
  credentials,
  csrf,
  expect,
  query,
  test,
} from './fixture.util.js';

const subscriptions = [
  { kind: 'openai-subscription', label: 'ChatGPT', modelLabel: 'Codex model' },
  {
    kind: 'anthropic-subscription',
    label: 'Claude',
    modelLabel: 'Claude model',
  },
] as const;

test.beforeEach(async ({ context }, testInfo) => {
  const address = createHash('sha256').update(testInfo.title).digest();
  await context.setExtraHTTPHeaders({
    'x-forwarded-for': `192.0.${address[0]}.${address[1]}`,
  });
});

const openConnection = async (page: Page, name: string) => {
  await page.getByRole('button', { name: `Actions for ${name}` }).click();
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
  return page.getByRole('dialog');
};

const finishConnection = async (
  dialog: Locator,
  label: string,
  code = 'browser-code',
) => {
  const href = await dialog
    .getByRole('link', { name: `Open ${label} sign-in` })
    .getAttribute('href');
  const authorization = new URL(href!);
  expect(authorization.hostname).toBe(
    label === 'ChatGPT' ? 'auth.openai.com' : 'claude.ai',
  );
  expect(authorization.searchParams.get('code_challenge_method')).toBe('S256');
  expect(authorization.searchParams.get('code_challenge')).toBeTruthy();
  const state = authorization.searchParams.get('state');
  expect(state).toBeTruthy();
  await dialog
    .getByLabel('Sign-in response', { exact: true })
    .fill(
      label === 'ChatGPT'
        ? `http://localhost:1455/auth/callback?code=${code}&state=${state}`
        : `${code}#${state}`,
    );
  await dialog.getByRole('button', { name: 'Finish connecting' }).click();
};

for (const { kind, label, modelLabel } of subscriptions) {
  test(`${label} connections persist, resume sign-in, cancel, reconnect and disconnect`, async ({
    page,
    admin,
  }) => {
    const name = `${label} browser connection`;
    await page.goto('/settings/ai-providers');
    await page
      .getByRole('button', { name: 'Add provider', exact: true })
      .first()
      .click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Name', { exact: true }).fill(name);
    await dialog.getByLabel('Provider', { exact: true }).click();
    await page
      .getByRole('option', {
        name: `${label} subscription (experimental)`,
        exact: true,
      })
      .click();
    await dialog.getByLabel(modelLabel, { exact: true }).fill('browser-model');
    for (const field of ['API key', 'Base URL', 'Input price', 'Output price'])
      await expect(dialog.getByLabel(field, { exact: true })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(
      dialog.getByText('Status: disconnected', { exact: true }),
    ).toBeVisible();
    const [provider] = await (await admin.get('/api/ai-providers')).json();
    expect(provider).toMatchObject({
      kind,
      connectionStatus: 'disconnected',
      hasApiKey: false,
    });
    await dialog
      .getByRole('button', { name: `Connect ${label}`, exact: true })
      .click();
    const link = dialog.getByRole('link', { name: `Open ${label} sign-in` });
    await expect(link).toBeVisible();
    const pendingUrl = await link.getAttribute('href');
    await expect(
      dialog.getByRole('button', { name: 'Finish connecting' }),
    ).toBeDisabled();
    await page.reload();
    await openConnection(page, name);
    await expect(link).toHaveAttribute('href', pendingUrl!);
    await dialog
      .getByRole('button', { name: 'Cancel sign-in', exact: true })
      .click();
    await expect(
      dialog.getByRole('button', { name: `Connect ${label}`, exact: true }),
    ).toBeVisible();
    expect(
      await (
        await admin.get(`/api/ai-providers/${provider.id}/subscription/login`)
      ).json(),
    ).toBeNull();
    await dialog
      .getByRole('button', { name: `Connect ${label}`, exact: true })
      .click();
    await finishConnection(dialog, label);
    await expect(
      dialog.getByText('Status: connected · subscriber@example.com', {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      dialog.getByLabel('Sign-in response', { exact: true }),
    ).toHaveCount(0);
    const [stored] = (
      await query(
        'SELECT "subscriptionCredentials", "subscriptionPending" FROM ai_providers WHERE id = $1',
        [provider.id],
      )
    ).rows;
    expect(stored.subscriptionCredentials).toMatch(/^v1\./);
    expect(stored.subscriptionCredentials).not.toContain(
      'browser-access-secret',
    );
    expect(stored.subscriptionPending).toBeNull();
    const response = await admin.get('/api/ai-providers');
    expect(await response.text()).not.toContain('browser-access-secret');
    expect(await response.text()).not.toContain('browser-refresh-secret');
    await page.reload();
    await expect(page.getByRole('row').filter({ hasText: name })).toContainText(
      'connected',
    );
    await openConnection(page, name);
    await expect(
      dialog.getByText('Status: connected · subscriber@example.com', {
        exact: true,
      }),
    ).toBeVisible();
    await dialog
      .getByRole('button', { name: `Reconnect ${label}`, exact: true })
      .click();
    await finishConnection(dialog, label, 'rejected-code');
    await expect(
      page.getByText(
        'Subscription authorization was rejected. Reconnect this account.',
        { exact: true },
      ),
    ).toBeVisible();
    await expect(
      dialog.getByText('Status: connected · subscriber@example.com', {
        exact: true,
      }),
    ).toBeVisible();
    const [afterReconnect] = (
      await query(
        'SELECT "subscriptionCredentials" FROM ai_providers WHERE id = $1',
        [provider.id],
      )
    ).rows;
    expect(
      decryptSecret(
        afterReconnect.subscriptionCredentials,
        Buffer.alloc(32, 1),
      ),
    ).toBe(decryptSecret(stored.subscriptionCredentials, Buffer.alloc(32, 1)));
    const failedUrl = await link.getAttribute('href');
    await dialog.getByRole('button', { name: 'Start a new sign-in' }).click();
    await expect(link).not.toHaveAttribute('href', failedUrl!);
    await expect(
      dialog.getByLabel('Sign-in response', { exact: true }),
    ).toHaveValue('');
    await finishConnection(dialog, label);
    await expect(
      dialog.getByRole('button', { name: `Reconnect ${label}`, exact: true }),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    const project = await createProject(admin);
    await page.goto(`/projects/${project.id}`);
    await page
      .getByRole('combobox', { name: 'AI provider', exact: true })
      .click();
    await page.getByRole('option', { name, exact: true }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(
      page.getByText('Settings saved', { exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole('combobox', { name: 'AI provider', exact: true }),
    ).toHaveValue(name);
    expect(
      (await (await admin.get(`/api/projects/${project.id}`)).json()).aiProvider
        .id,
    ).toBe(provider.id);
    await page.goto('/settings/ai-providers');
    await openConnection(page, name);
    await dialog
      .getByRole('button', { name: 'Disconnect account', exact: true })
      .click();
    await expect(
      dialog.getByText('Status: disconnected', { exact: true }),
    ).toBeVisible();
    expect(
      (
        await query(
          'SELECT "subscriptionCredentials", "subscriptionPending", "accountLabel" FROM ai_providers WHERE id = $1',
          [provider.id],
        )
      ).rows[0],
    ).toEqual({
      subscriptionCredentials: null,
      subscriptionPending: null,
      accountLabel: null,
    });
    await page.reload();
    await openConnection(page, name);
    await expect(
      dialog.getByRole('button', { name: `Connect ${label}`, exact: true }),
    ).toBeVisible();
    await expect(
      dialog.getByRole('button', { name: 'Disconnect account' }),
    ).toHaveCount(0);
  });

  test(`${label} rejects mismatched sign-in responses and replaces expired attempts`, async ({
    page,
    admin,
  }) => {
    const response = await admin.post('/api/ai-providers', {
      headers: csrf,
      data: { name: label, kind, model: 'browser-model' },
    });
    expect(response.status()).toBe(201);
    await page.clock.install();
    await page.goto('/settings/ai-providers');
    const dialog = await openConnection(page, label);
    await dialog
      .getByRole('button', { name: `Connect ${label}`, exact: true })
      .click();
    const link = dialog.getByRole('link', { name: `Open ${label} sign-in` });
    await expect(link).toBeVisible();
    const firstUrl = await link.getAttribute('href');
    await dialog
      .getByLabel('Sign-in response', { exact: true })
      .fill(
        label === 'ChatGPT'
          ? 'http://localhost:1455/auth/callback?code=browser-code&state=wrong'
          : 'browser-code#wrong',
      );
    await dialog.getByRole('button', { name: 'Finish connecting' }).click();
    await expect(
      page.getByText(/The sign-in response does not match this login attempt/),
    ).toBeVisible();
    await expect(
      dialog.getByText('Status: disconnected', { exact: true }),
    ).toBeVisible();
    await page.clock.fastForward(11 * 60_000);
    await expect(
      dialog.getByRole('button', { name: `Connect ${label}`, exact: true }),
    ).toBeVisible();
    await expect(link).toHaveCount(0);
    await page.clock.setFixedTime(new Date());
    await dialog
      .getByRole('button', { name: `Connect ${label}`, exact: true })
      .click();
    await expect(link).toBeVisible();
    expect(await link.getAttribute('href')).not.toBe(firstUrl);
    await finishConnection(dialog, label);
    await expect(
      dialog.getByText('Status: connected · subscriber@example.com', {
        exact: true,
      }),
    ).toBeVisible();
  });
}

for (const role of ['viewer', 'maintainer'] as const) {
  test(`${role} cannot manage subscription connections through navigation or direct requests`, async ({
    page,
    admin,
  }) => {
    const response = await admin.post('/api/ai-providers', {
      headers: csrf,
      data: {
        name: 'Private subscription',
        kind: 'openai-subscription',
        model: 'browser-model',
      },
    });
    expect(response.status()).toBe(201);
    const provider = await response.json();
    await query('UPDATE users SET role = $1 WHERE email = $2', [
      role,
      credentials.email,
    ]);
    await page.goto('/');
    await expect(
      page.getByRole('link', { name: 'AI providers', exact: true }),
    ).toHaveCount(0);
    await page.goto('/settings/ai-providers');
    await expect(
      page.getByRole('heading', { name: 'Not allowed' }),
    ).toBeVisible();
    expect(
      (
        await admin.get(`/api/ai-providers/${provider.id}/subscription/login`)
      ).status(),
    ).toBe(403);
    for (const action of ['login', 'complete', 'cancel', 'disconnect'])
      expect(
        (
          await admin.post(
            `/api/ai-providers/${provider.id}/subscription/${action}`,
            { headers: csrf, data: {} },
          )
        ).status(),
      ).toBe(403);
    expect(
      (
        await query(
          'SELECT "subscriptionPending", "subscriptionCredentials" FROM ai_providers WHERE id = $1',
          [provider.id],
        )
      ).rows[0],
    ).toEqual({ subscriptionPending: null, subscriptionCredentials: null });
  });
}
