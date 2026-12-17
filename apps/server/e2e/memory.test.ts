import type { Page } from '@playwright/test';

import {
  createProject,
  credentials,
  csrf,
  expect,
  query,
  seedReview,
  test,
} from './fixture.util.js';

const openMemory = async (page: Page, projectId: string) => {
  await page.goto(`/projects/${projectId}`);
  await page.getByRole('tab', { name: 'Memory', exact: true }).click();
};

test('maintainers manage memory and preserve other project settings', async ({
  page,
  admin,
}) => {
  const project = await createProject(admin);
  expect(
    (
      await admin.patch(`/api/projects/${project.id}`, {
        headers: csrf,
        data: { config: { skipLabel: 'keep-this-label' } },
      })
    ).status(),
  ).toBe(200);
  await query('UPDATE users SET role = $1 WHERE email = $2', [
    'maintainer',
    credentials.email,
  ]);
  await openMemory(page, project.id);
  const enabled = page.getByRole('switch', {
    name: /^Enable project memory/,
  });
  await expect(enabled).not.toBeChecked();
  await enabled.click();
  await expect
    .poll(
      async () =>
        (await (await admin.get(`/api/projects/${project.id}`)).json()).config
          .memoryEnabled,
    )
    .toBe(true);
  await page.reload();
  await page.getByRole('tab', { name: 'Memory', exact: true }).click();
  await expect(enabled).toBeChecked();
  await page.getByRole('button', { name: 'Add memory', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog
    .getByRole('textbox', { name: 'Title', exact: true })
    .fill('Retry contract');
  await dialog
    .getByRole('textbox', { name: 'Reusable lesson', exact: true })
    .fill('The maintainer confirmed that clients retry 5xx responses.');
  await dialog
    .getByRole('combobox', { name: 'Relevant file paths', exact: true })
    .fill('src/client.ts');
  await dialog
    .getByRole('combobox', { name: 'Relevant file paths', exact: true })
    .press('Enter');
  await dialog.getByRole('button', { name: 'Save memory' }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole('heading', { name: 'Retry contract', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await dialog
    .getByRole('textbox', { name: 'Title', exact: true })
    .fill('Confirmed retry contract');
  await dialog.getByRole('button', { name: 'Save memory' }).click();
  await expect(dialog).toBeHidden();
  await page
    .getByRole('button', { name: 'Revision history', exact: true })
    .click();
  await expect(page.getByText('Retry contract', { exact: true })).toBeVisible();
  const {
    items: [entry],
  } = await (await admin.get(`/api/projects/${project.id}/memory`)).json();
  expect(entry).toMatchObject({
    title: 'Confirmed retry contract',
    paths: ['src/client.ts'],
    status: 'active',
    revision: 2,
  });
  const revisions = await (
    await admin.get(`/api/projects/${project.id}/memory/${entry.id}/revisions`)
  ).json();
  expect(
    revisions.map((revision: { title: string }) => revision.title),
  ).toEqual(['Confirmed retry contract', 'Retry contract']);
  await page
    .getByRole('button', { name: 'Confirm still valid', exact: true })
    .click();
  await expect
    .poll(
      async () =>
        (
          await (
            await admin.get(`/api/projects/${project.id}/memory/${entry.id}`)
          ).json()
        ).revision,
    )
    .toBe(3);
  await enabled.click();
  await expect
    .poll(
      async () =>
        (await (await admin.get(`/api/projects/${project.id}`)).json()).config
          .memoryEnabled,
    )
    .toBe(false);
  expect(
    (await (await admin.get(`/api/projects/${project.id}`)).json()).config
      .skipLabel,
  ).toBe('keep-this-label');
  await expect(
    page.getByRole('heading', {
      name: 'Confirmed retry contract',
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Archive', exact: true }).click();
  await expect(
    page.getByText('No active memories', { exact: true }),
  ).toBeVisible();
  await page.getByText('Archived', { exact: true }).click();
  await expect(
    page.getByRole('heading', {
      name: 'Confirmed retry contract',
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole('heading', {
      name: 'Confirmed retry contract',
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(
    page.getByText('No archived memories', { exact: true }),
  ).toBeVisible();
  expect(
    (
      await query(
        'SELECT COUNT(*) FROM memory_revisions WHERE "memoryId" = $1',
        [entry.id],
      )
    ).rows[0].count,
  ).toBe('0');
});

test('agent proposals need approval and remain within their project', async ({
  page,
  admin,
}) => {
  const project = await createProject(admin);
  const otherResponse = await admin.post('/api/projects', {
    headers: csrf,
    data: { scmConnectionId: project.scmConnection.id, externalId: '5' },
  });
  expect(otherResponse.status()).toBe(201);
  const other = await otherResponse.json();
  for (const [projectId, title] of [
    [project.id, 'Proposed retry lesson'],
    [project.id, 'Incorrect proposal'],
    [other.id, 'Other project lesson'],
  ]) {
    await query(
      `WITH entry AS (
      INSERT INTO project_memories ("projectId", title, explanation, status)
      VALUES ($1, $2, 'Confirmed by human feedback in the review.', 'pending') RETURNING id
    ) INSERT INTO memory_revisions ("memoryId", revision, title, explanation, paths)
      SELECT id, 1, $2, 'Confirmed by human feedback in the review.', '[]'::jsonb FROM entry`,
      [projectId, title],
    );
  }
  await openMemory(page, project.id);
  await expect(
    page.getByText('No active memories', { exact: true }),
  ).toBeVisible();
  await page.getByText('Pending', { exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Other project lesson', exact: true }),
  ).toHaveCount(0);
  const proposal = page
    .locator('.mantine-Paper-root')
    .filter({
      has: page.getByRole('heading', {
        name: 'Proposed retry lesson',
        exact: true,
      }),
    })
    .last();
  await proposal.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Proposed retry lesson', exact: true }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Reject', exact: true }).click();
  await expect(
    page.getByText('No pending memories', { exact: true }),
  ).toBeVisible();
  await page.getByText('Active', { exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Proposed retry lesson', exact: true }),
  ).toBeVisible();
  const {
    items: [approved],
  } = await (await admin.get(`/api/projects/${project.id}/memory`)).json();
  expect(approved.approvedById).toBeTruthy();
  expect(approved.verifiedAt).toBeTruthy();
  await page.getByText('Archived', { exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Incorrect proposal', exact: true }),
  ).toBeVisible();
  expect(
    (
      await (
        await admin.get(`/api/projects/${other.id}/memory?status=pending`)
      ).json()
    ).total,
  ).toBe(1);
});

test('viewers read memory and history but cannot change entries or enable memory', async ({
  page,
  admin,
}) => {
  const project = await createProject(admin);
  const response = await admin.post(`/api/projects/${project.id}/memory`, {
    headers: csrf,
    data: {
      title: 'Read-only lesson',
      explanation: 'A maintainer-approved decision.',
    },
  });
  expect(response.status()).toBe(201);
  const entry = await response.json();
  await query('UPDATE users SET role = $1 WHERE email = $2', [
    'viewer',
    credentials.email,
  ]);
  await openMemory(page, project.id);
  await expect(
    page.getByRole('switch', { name: /^Enable project memory/ }),
  ).toBeDisabled();
  for (const name of [
    'Add memory',
    'Edit',
    'Delete',
    'Archive',
    'Confirm still valid',
  ])
    await expect(page.getByRole('button', { name, exact: true })).toHaveCount(
      0,
    );
  await page
    .getByRole('button', { name: 'Revision history', exact: true })
    .click();
  await expect(
    page.getByText('Revision 1 ·', { exact: false }).last(),
  ).toBeVisible();
  const url = `/api/projects/${project.id}/memory`;
  for (const [method, target, data] of [
    ['POST', url, { title: 'Unauthorized', explanation: 'Unauthorized' }],
    [
      'PATCH',
      `${url}/${entry.id}`,
      { title: 'Unauthorized', explanation: 'Unauthorized', revision: 1 },
    ],
    ['POST', `${url}/${entry.id}/actions`, { revision: 1, action: 'archive' }],
    ['DELETE', `${url}/${entry.id}`, { revision: 1 }],
    [
      'PATCH',
      `/api/projects/${project.id}`,
      { config: { memoryEnabled: true } },
    ],
  ] as const)
    expect(
      (await admin.fetch(target, { method, headers: csrf, data })).status(),
    ).toBe(403);
  expect((await (await admin.get(`${url}/${entry.id}`)).json()).title).toBe(
    'Read-only lesson',
  );
});

test('dismissed findings become manually explained memories with verified provenance', async ({
  page,
  admin,
}) => {
  const project = await createProject(admin);
  const reviewId = await seedReview(project.id);
  await query(`UPDATE reviews SET "deliveryMode" = 'approval' WHERE id = $1`, [
    reviewId,
  ]);
  const {
    rows: [finding],
  } = await query(
    `INSERT INTO findings ("reviewId", category, tag, text, anchor, fingerprint, state)
    VALUES ($1, 'correctness', 'issue', 'An incorrect agent claim.', '{"path":"src/client.ts","line":4}'::jsonb, 'dismissed-browser-finding', 'rejected') RETURNING id`,
    [reviewId],
  );
  await page.goto('/inbox');
  await expect(
    page.getByRole('button', { name: 'Save as memory' }),
  ).toHaveCount(0);
  await page
    .getByRole('switch', { name: 'Show dismissed findings', exact: true })
    .check();
  await page
    .getByRole('button', { name: 'Save as memory', exact: true })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(
    dialog.getByRole('textbox', { name: 'Title', exact: true }),
  ).toHaveValue('');
  await expect(
    dialog.getByRole('textbox', { name: 'Reusable lesson', exact: true }),
  ).toHaveValue('');
  await expect(
    dialog.getByText('src/client.ts', { exact: true }),
  ).toBeVisible();
  await dialog
    .getByRole('textbox', { name: 'Title', exact: true })
    .fill('Retries are intentional');
  await dialog
    .getByRole('textbox', { name: 'Reusable lesson', exact: true })
    .fill(
      'The maintainer confirmed that retries are part of the client contract.',
    );
  await dialog.getByRole('button', { name: 'Save memory' }).click();
  await expect(dialog).toBeHidden();
  const {
    items: [entry],
  } = await (await admin.get(`/api/projects/${project.id}/memory`)).json();
  expect(entry).toMatchObject({
    status: 'active',
    title: 'Retries are intentional',
    paths: ['src/client.ts'],
    source: {
      findingId: finding.id,
      reviewId,
      mrIid: 12,
      headSha: 'abcdef123456',
    },
  });
  expect(entry.explanation).not.toContain('incorrect agent claim');
  await openMemory(page, project.id);
  await expect(
    page.getByRole('heading', { name: 'Retries are intentional', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Source review · abcdef12', exact: true }),
  ).toHaveAttribute('href', `/reviews/${reviewId}`);
});

test('semantic search and source indexing need separate consent and can be cleared', async ({
  page,
  admin,
}) => {
  const project = await createProject(admin);
  const url = '/api/projects/' + project.id;
  await admin.patch(url, {
    headers: csrf,
    data: { config: { memoryEnabled: true } },
  });
  await page.route('**' + url + '/knowledge', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    await route.fulfill({
      json: {
        available: true,
        done: 0,
        total: 0,
        files: 0,
        synced: null,
        error: null,
      },
    });
  });
  await openMemory(page, project.id);
  await expect(page.getByText('Experimental', { exact: true })).toHaveCount(2);
  await expect(page.getByText(/Provider charges may apply/)).toBeVisible();
  const semantic = page.getByRole('switch', { name: /^Semantic search/ });
  const source = page.getByRole('switch', { name: /^Index default branch/ });
  await expect(semantic).not.toBeChecked();
  await expect(source).toBeDisabled();
  await semantic.click();
  await expect(source).toBeEnabled();
  await expect(source).not.toBeChecked();
  await source.click();
  await expect(source).toBeChecked();
  await page.getByRole('button', { name: 'Delete index', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Delete', exact: true })
    .click();
  await expect(semantic).not.toBeChecked();
  await expect(source).not.toBeChecked();
  expect((await (await admin.get(url)).json()).config).toMatchObject({
    memoryEnabled: true,
    semanticEnabled: false,
    indexCode: false,
  });
});
