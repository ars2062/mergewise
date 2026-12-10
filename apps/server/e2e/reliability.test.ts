import { createConnection, expect, test } from './fixture.util.js';

test('a failed mutation keeps the form and can be retried successfully', async ({
  page,
  admin,
}) => {
  await createConnection(admin);
  await page.goto('/projects');
  await page
    .getByRole('button', { name: 'Connect project', exact: true })
    .first()
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText('group/browser-app', { exact: true }).click();
  await page.route('**/api/projects', async (route) => {
    if (route.request().method() === 'POST') {
      await route.fulfill({
        status: 503,
        json: { message: 'Project service temporarily unavailable' },
      });
    } else await route.continue();
  });
  await dialog
    .getByRole('button', { name: 'Connect project', exact: true })
    .click();
  await expect(
    page.getByText('Project service temporarily unavailable', { exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByRole('radio').filter({ hasText: 'group/browser-app' }),
  ).toBeChecked();
  expect(await (await admin.get('/api/projects')).json()).toEqual([]);
  await page.unroute('**/api/projects');
  await dialog
    .getByRole('button', { name: 'Connect project', exact: true })
    .click();
  await expect(page).toHaveURL(/\/projects\/[a-f0-9-]+$/);
});

test('slow review requests show loading before the empty state', async ({
  page,
  admin: _admin,
}) => {
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/reviews?*', async (route) => {
    await pending;
    await route.continue();
  });
  try {
    await page.goto('/reviews');
    await expect(
      page.getByRole('heading', { name: 'Reviews', exact: true }),
    ).toBeVisible();
    await expect(page.locator('.mantine-Loader-root')).toBeVisible();
    await expect(page.getByText('No runs yet', { exact: true })).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page.getByText('No runs yet', { exact: true })).toBeVisible();
  await expect(page.locator('.mantine-Loader-root')).toHaveCount(0);
});

test('phone navigation works and pages fit the viewport in dark mode', async ({
  page,
  admin: _admin,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/projects');
  await expect(page.locator('html')).toHaveAttribute(
    'data-mantine-color-scheme',
    'dark',
  );
  await expect(
    page.getByRole('button', { name: 'Toggle navigation' }),
  ).toBeVisible();
  for (const [label, path] of [
    ['Reviews', '/reviews'],
    ['Users', '/settings/users'],
    ['Projects', '/projects'],
  ]) {
    await page.getByRole('button', { name: 'Toggle navigation' }).click();
    await page.getByRole('link', { name: label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(
      page.getByRole('heading', { name: label, exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  }
});
