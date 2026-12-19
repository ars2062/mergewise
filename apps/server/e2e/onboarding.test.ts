import pg from 'pg';

import { createConnection, expect, test } from './fixture.util.js';

test('admin onboarding, project connection, and review history', async ({
  page,
  context,
}) => {
  const email = 'admin@example.com';
  const password = 'browser password 123';

  await test.step('set up the first administrator', async () => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/setup$/);
    await page.getByLabel('Name', { exact: true }).fill('Browser Admin');
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Create admin' }).click();
    await page.route('**/api/ai-providers/models', (route) =>
      route.fulfill({ status: 502, json: { message: 'unavailable' } }),
    );
    await page
      .getByLabel('Base URL', { exact: true })
      .fill('http://127.0.0.1:3101/v1');
    await expect(page.getByText(/Could not load models/)).toBeVisible();
    await page
      .getByRole('combobox', { name: 'Model', exact: true })
      .fill('manual-model');
    for (let step = 0; step < 3; step++) {
      await page.getByRole('button', { name: 'Skip for now' }).click();
    }
    await page.getByRole('link', { name: 'Go to the dashboard' }).click();
    await expect(
      page.getByRole('heading', { name: 'Hi, Browser Admin', exact: true }),
    ).toBeVisible();
  });

  await test.step('sign in and retain the session after reload', async () => {
    await context.clearCookies();
    await page.goto('/projects');
    await expect(page).toHaveURL(/\/login$/);
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/projects$/);
    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'Projects', exact: true }),
    ).toBeVisible();
  });

  await test.step('connect a project through GitLab search', async () => {
    await createConnection(page.request);
    await page
      .getByRole('button', { name: 'Connect project', exact: true })
      .first()
      .click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Project', { exact: true }).fill('browser-app');
    await dialog.getByText('group/browser-app', { exact: true }).click();
    await dialog
      .getByRole('button', { name: 'Connect project', exact: true })
      .click();
    await expect(page).toHaveURL(/\/projects\/[a-f0-9-]+$/);
    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'group/browser-app', exact: true }),
    ).toBeVisible();
  });

  await test.step('view a completed review in history and open its details', async () => {
    const client = new pg.Client({
      connectionString: process.env.BROWSER_DATABASE_URL,
    });
    await client.connect();
    try {
      await client.query(`
        INSERT INTO reviews ("projectId", "mrIid", "mrTitle", "mrWebUrl", "jobType", mode, status, "headSha", "deliveryMode", summary)
        SELECT id, 12, 'Add browser coverage', 'https://gitlab.example.com/group/browser-app/-/merge_requests/12',
          'review', 'full', 'completed', 'abcdef123456', 'draft', 'Browser review completed successfully.'
        FROM projects WHERE "pathWithNamespace" = 'group/browser-app'
      `);
    } finally {
      await client.end();
    }
    await page.getByRole('link', { name: 'Reviews', exact: true }).click();
    const review = page
      .getByRole('row')
      .filter({ hasText: '!12 Add browser coverage' });
    await expect(review).toContainText('Completed');
    await review
      .getByRole('link', { name: '!12 Add browser coverage' })
      .click();
    await expect(
      page.getByRole('heading', {
        name: '!12 Add browser coverage',
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByText('Browser review completed successfully.', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Open in GitLab' }),
    ).toHaveAttribute(
      'href',
      'https://gitlab.example.com/group/browser-app/-/merge_requests/12',
    );
    await expect(page.getByRole('tab', { name: 'Findings (0)' })).toBeVisible();
  });
});
