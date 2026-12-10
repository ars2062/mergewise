import {
  createConnection,
  createProject,
  csrf,
  expect,
  test,
} from './fixture.util.js';

test('connected projects cannot be selected again', async ({ page, admin }) => {
  const project = await createProject(admin);
  await page.goto('/projects');
  await page
    .getByRole('button', { name: 'Connect project', exact: true })
    .click();
  const dialog = page.getByRole('dialog');
  const choice = dialog
    .getByRole('radio')
    .filter({ hasText: 'group/browser-app' });
  await expect(choice).toBeDisabled();
  await expect(
    dialog.getByRole('button', { name: 'Connect project', exact: true }),
  ).toBeDisabled();
  const response = await admin.post('/api/projects', {
    headers: csrf,
    data: { scmConnectionId: project.scmConnection.id, externalId: '3' },
  });
  expect(response.status()).toBe(409);
});

test('a refused GitLab webhook shows the error and does not leave a project behind', async ({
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
  await dialog.getByText('group/denied-app', { exact: true }).click();
  await dialog
    .getByRole('button', { name: 'Connect project', exact: true })
    .click();
  await expect(page.getByText(/Webhook access denied/)).toBeVisible();
  await expect(dialog).toBeVisible();
  expect(await (await admin.get('/api/projects')).json()).toEqual([]);
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(
    page.getByText('No projects yet', { exact: true }),
  ).toBeVisible();
});

test('project settings, delivery mode, and pause persist across reloads', async ({
  page,
  admin,
}) => {
  const project = await createProject(admin);
  await page.goto(`/projects/${project.id}`);
  await page.getByRole('switch', { name: /^Review merge requests/ }).uncheck();
  await page.getByText('Approval', { exact: true }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Settings saved', { exact: true })).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('switch', { name: /^Review merge requests/ }),
  ).not.toBeChecked();
  await expect(
    page.getByRole('radio').filter({ hasText: 'Approval' }),
  ).toBeChecked();
  await page.getByRole('tab', { name: 'Triggers', exact: true }).click();
  await page
    .getByLabel('Skip label', { exact: true })
    .fill('skip-browser-review');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Triggers saved', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Review', exact: true }).click();
  await page.getByLabel('Language', { exact: true }).fill('French');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    page.getByText('Review settings saved', { exact: true }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole('tab', { name: 'Review', exact: true }).click();
  await expect(page.getByLabel('Language', { exact: true })).toHaveValue(
    'French',
  );
  await page.getByRole('tab', { name: 'Triggers', exact: true }).click();
  await expect(page.getByLabel('Skip label', { exact: true })).toHaveValue(
    'skip-browser-review',
  );
  await page.goto('/projects');
  await expect(
    page.getByRole('row').filter({ hasText: 'group/browser-app' }),
  ).toContainText('Paused');
});

test('disconnect can be cancelled or confirmed and removes the project', async ({
  page,
  admin,
}) => {
  const project = await createProject(admin);
  await page.goto(`/projects/${project.id}`);
  await page.getByRole('button', { name: 'Disconnect project' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Cancel', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'group/browser-app', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Disconnect project' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Disconnect', exact: true })
    .click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(
    page.getByText('No projects yet', { exact: true }),
  ).toBeVisible();
  expect((await admin.get(`/api/projects/${project.id}`)).status()).toBe(404);
});
