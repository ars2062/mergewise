import { credentials, expect, query, test } from './fixture.util.js';

test('AI providers validate, save, retain their secret on edit, and delete', async ({
  page,
  admin,
}) => {
  await page.goto('/settings/ai-providers');
  await expect(
    page.getByText('No AI providers yet', { exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Add provider', exact: true })
    .first()
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog.getByLabel('Name', { exact: true })).toHaveAttribute(
    'aria-describedby',
    /error/,
  );
  await dialog.getByLabel('Name', { exact: true }).fill('Browser model');
  const endpoint = '**/api/ai-providers/models';
  let release!: () => void;
  const stale = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(endpoint, async (route) => {
    if (
      !route.request().postDataJSON().apiKey &&
      !route.request().postDataJSON().providerId
    ) {
      await stale;
      await route.fulfill({ json: { models: ['browser-stale'] } });
    } else {
      await route.fulfill({
        json: { models: ['browser-model', 'other-model'] },
      });
    }
  });
  const first = page.waitForRequest(endpoint);
  await dialog
    .getByLabel('Base URL', { exact: true })
    .fill('http://127.0.0.1:3101/v1');
  await first;
  await dialog
    .getByLabel('API key', { exact: true })
    .fill('browser-secret-key');
  const model = dialog.getByLabel('Model', { exact: true });
  await model.fill('browser');
  const choice = page.getByRole('option', { name: 'browser-model' });
  await expect(choice).toBeVisible();
  release();
  await choice.click();
  await expect(model).toHaveValue('browser-model');
  await dialog.getByRole('button', { name: 'Refresh models' }).click();
  await expect(
    dialog.getByRole('button', { name: 'Refresh models' }),
  ).toBeVisible();
  await expect(model).toHaveValue('browser-model');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole('row').filter({ hasText: 'Browser model' }),
  ).toContainText('Stored');
  await page.getByRole('button', { name: 'Actions for Browser model' }).click();
  const editing = page.waitForRequest(endpoint);
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
  expect((await editing).postDataJSON()).toMatchObject({
    providerId: expect.any(String),
    apiKey: null,
  });
  await expect(dialog.getByLabel('API key', { exact: true })).toHaveValue('');
  await dialog.getByLabel('Model', { exact: true }).fill('updated-model');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  const row = page.getByRole('row').filter({ hasText: 'Browser model' });
  await expect(row).toContainText('updated-model');
  await expect(row).toContainText('Stored');
  const providers = await (await admin.get('/api/ai-providers')).json();
  expect(providers[0]).toMatchObject({
    model: 'updated-model',
    hasApiKey: true,
  });
  expect(JSON.stringify(providers)).not.toContain('browser-secret-key');
  await page.getByRole('button', { name: 'Actions for Browser model' }).click();
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(
    page.getByText('No AI providers yet', { exact: true }),
  ).toBeVisible();
});

test('GitLab connections can be created, tested, edited without replacing the token, and deleted', async ({
  page,
  admin: _admin,
}) => {
  await page.goto('/settings/connections');
  await page
    .getByRole('button', { name: 'Add connection', exact: true })
    .first()
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name', { exact: true }).fill('Browser connection');
  await dialog
    .getByLabel('GitLab URL', { exact: true })
    .fill('http://127.0.0.1:3101');
  await dialog
    .getByLabel('Bot token', { exact: true })
    .fill('browser-test-token');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog).toBeHidden();
  await page
    .getByRole('row')
    .filter({ hasText: 'Browser connection' })
    .getByRole('button', { name: 'Test', exact: true })
    .click();
  await expect(page.getByText('@browser-bot', { exact: true })).toBeVisible();
  await page
    .getByRole('button', { name: 'Actions for Browser connection' })
    .click();
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
  await expect(dialog.getByLabel('Bot token', { exact: true })).toHaveValue('');
  await dialog.getByLabel('Name', { exact: true }).fill('Renamed connection');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(
    page.getByRole('row').filter({ hasText: 'Renamed connection' }),
  ).toBeVisible();
  await page
    .getByRole('row')
    .filter({ hasText: 'Renamed connection' })
    .getByRole('button', { name: 'Test', exact: true })
    .click();
  await expect(page.getByText('@browser-bot', { exact: true })).toBeVisible();
  await page
    .getByRole('button', { name: 'Actions for Renamed connection' })
    .click();
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(
    page.getByText('No GitLab connections yet', { exact: true }),
  ).toBeVisible();
});

test('GitLab test failures are explained without discarding the connection', async ({
  page,
  admin,
}) => {
  const response = await admin.post('/api/scm-connections', {
    headers: { 'x-requested-with': 'browser-test' },
    data: {
      name: 'Invalid connection',
      kind: 'gitlab',
      baseUrl: 'http://127.0.0.1:3101',
      token: 'invalid-token',
    },
  });
  expect(response.status()).toBe(201);
  await page.goto('/settings/connections');
  await page.getByRole('button', { name: 'Test', exact: true }).click();
  await expect(page.getByText(/Invalid token/)).toBeVisible();
  await expect(
    page.getByRole('row').filter({ hasText: 'Invalid connection' }),
  ).toBeVisible();
});

test('users can be created, assigned a role, given a new password, and deleted', async ({
  page,
  admin,
}) => {
  await page.goto('/settings/users');
  await page.getByRole('button', { name: 'Add user', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name', { exact: true }).fill('Browser Viewer');
  await dialog.getByLabel('Email', { exact: true }).fill('viewer@example.com');
  await dialog
    .getByLabel('Password', { exact: true })
    .fill(credentials.password);
  await dialog.getByRole('button', { name: 'Add user', exact: true }).click();
  await expect(dialog).toBeHidden();
  await page
    .getByRole('combobox', { name: 'Role of Browser Viewer', exact: true })
    .click();
  await page.getByRole('option', { name: 'maintainer', exact: true }).click();
  await expect(
    page.getByRole('combobox', { name: 'Role of Browser Viewer', exact: true }),
  ).toHaveValue('maintainer');
  await expect
    .poll(
      async () =>
        (await (await admin.get('/api/users')).json()).find(
          (user: { email: string }) => user.email === 'viewer@example.com',
        ).role,
    )
    .toBe('maintainer');
  await page
    .getByRole('button', { name: 'Actions for Browser Viewer' })
    .click();
  await page
    .getByRole('menuitem', { name: 'Set password', exact: true })
    .click();
  await dialog
    .getByLabel('New password', { exact: true })
    .fill('changed browser password');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    page.getByText(
      'Password changed. Browser Viewer was signed out everywhere.',
      { exact: true },
    ),
  ).toBeVisible();
  const user = (
    await query(
      `SELECT "passwordHash" FROM users WHERE email = 'viewer@example.com'`,
    )
  ).rows[0];
  expect(user.passwordHash).toMatch(/^\$argon2id\$/);
  await page
    .getByRole('button', { name: 'Actions for Browser Viewer' })
    .click();
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(
    page.getByRole('row').filter({ hasText: 'viewer@example.com' }),
  ).toHaveCount(0);
});

test('prompts validate variables, persist edits, show history, and reset to default', async ({
  page,
  admin: _admin,
}) => {
  await page.goto('/prompts');
  const editor = page.locator('.cm-content[contenteditable="true"]');
  await editor.fill('Review {{unknown_browser_variable}}');
  await expect(
    page.getByText('Unknown variables', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Save', exact: true }),
  ).toBeDisabled();
  await editor.fill('Check browser authentication carefully.');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Prompt saved', { exact: true })).toBeVisible();
  await page.reload();
  await expect(editor).toHaveText('Check browser authentication carefully.');
  await page.getByRole('button', { name: 'History', exact: true }).click();
  const history = page.getByRole('dialog');
  await expect(history.getByText('Version 1', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(history).toBeHidden();
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(
    page
      .getByRole('dialog')
      .getByText('Connect a project first to preview against one of its MRs.'),
  ).toBeVisible();
  await expect(
    page
      .getByRole('dialog')
      .getByRole('button', { name: 'Preview', exact: true }),
  ).toBeDisabled();
  await page.keyboard.press('Escape');
  await page
    .getByRole('button', { name: 'Reset to default', exact: true })
    .click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Reset', exact: true })
    .click();
  await expect(
    page.getByText('Back to the default', { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(editor).toHaveText('');
  await expect(page.getByText('No override', { exact: true })).toBeVisible();
});
