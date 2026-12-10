import {
  createProject,
  credentials,
  csrf,
  expect,
  query,
  test,
} from './fixture.util.js';

test('setup validates inputs before creating an administrator', async ({
  page,
}) => {
  await page.goto('/setup');
  await page.getByLabel('Name', { exact: true }).fill('Browser Admin');
  await page.getByLabel('Email', { exact: true }).fill('admin@example.com');
  await page.getByLabel('Password', { exact: true }).fill('short');
  await page.getByRole('button', { name: 'Create admin' }).click();
  await expect(
    page.getByText('Use at least 12 characters', { exact: true }),
  ).toBeVisible();
  await expect
    .poll(async () => (await page.request.get('/api/setup')).json())
    .toEqual({ needsSetup: true });
  await expect(page).toHaveURL(/\/setup$/);
});

test('completed setup cannot create another administrator', async ({
  page,
  admin,
}) => {
  await page.goto('/setup');
  await expect(page).toHaveURL(/\/login$/);
  const response = await admin.post('/api/setup', {
    headers: csrf,
    data: credentials,
  });
  expect(response.status()).toBe(409);
  expect((await query('SELECT COUNT(*) FROM users')).rows[0].count).toBe('1');
});

test('wrong credentials show an error and a successful login restores the protected destination', async ({
  page,
  context,
  admin: _admin,
}) => {
  await context.clearCookies();
  await page.goto('/reviews');
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Email', { exact: true }).fill(credentials.email);
  await page.getByLabel('Password', { exact: true }).fill('incorrect password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(
    page.getByText('Wrong email or password', { exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Password', { exact: true }).fill(credentials.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/reviews$/);
  await expect(
    page.getByRole('heading', { name: 'Reviews', exact: true }),
  ).toBeVisible();
});

test('signing out revokes the session and protects subsequent navigation', async ({
  page,
  admin,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect((await admin.get('/api/auth/me')).status()).toBe(401);
  await page.goto('/projects');
  await expect(page).toHaveURL(/\/login$/);
});

test('an expired server session redirects to login', async ({
  page,
  admin: _admin,
}) => {
  await page.goto('/reviews');
  await expect(
    page.getByRole('heading', { name: 'Reviews', exact: true }),
  ).toBeVisible();
  await query(`UPDATE sessions SET "expiresAt" = NOW() - INTERVAL '1 second'`);
  await page.reload();
  await expect(page).toHaveURL(/\/login$/);
});

for (const role of ['viewer', 'maintainer'] as const) {
  test(`${role} access is enforced in navigation, project controls, and the API`, async ({
    page,
    admin,
  }) => {
    const project = await createProject(admin);
    await query('UPDATE users SET role = $1 WHERE email = $2', [
      role,
      credentials.email,
    ]);
    await page.goto('/projects');
    await expect(
      page.getByRole('link', { name: 'Users', exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Connect project', exact: true }),
    ).toHaveCount(role === 'viewer' ? 0 : 1);
    await page
      .getByRole('link', { name: 'group/browser-app', exact: true })
      .click();
    if (role === 'viewer')
      await expect(
        page.getByRole('switch', { name: /^Review merge requests/ }),
      ).toBeDisabled();
    else
      await expect(
        page.getByRole('switch', { name: /^Review merge requests/ }),
      ).toBeEnabled();
    await expect(
      page.getByRole('button', { name: 'Save', exact: true }),
    ).toHaveCount(role === 'viewer' ? 0 : 1);
    expect(
      (
        await admin.patch(`/api/projects/${project.id}`, {
          headers: csrf,
          data: { isEnabled: false },
        })
      ).status(),
    ).toBe(role === 'viewer' ? 403 : 200);
    expect(
      (
        await admin.post('/api/users', {
          headers: csrf,
          data: { ...credentials, email: 'other@example.com', role: 'admin' },
        })
      ).status(),
    ).toBe(403);
    await page.goto('/settings/users');
    await expect(
      page.getByRole('heading', { name: 'Not allowed' }),
    ).toBeVisible();
    await page.goto('/prompts');
    await expect(
      page.getByRole('button', { name: 'Save', exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Preview', exact: true }),
    ).toHaveCount(role === 'viewer' ? 0 : 1);
  });
}
