import {
  createProject,
  csrf,
  expect,
  query,
  seedReview,
  test,
} from './fixture.util.js';

test('review history starts empty', async ({ page, admin: _admin }) => {
  await page.goto('/reviews');
  await expect(page.getByText('No runs yet', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /^!\d/ })).toHaveCount(0);
});

test('history paginates and filters by project, job, and status', async ({
  page,
  admin,
}) => {
  const project = await createProject(admin);
  const other = await admin.post('/api/projects', {
    headers: csrf,
    data: { scmConnectionId: project.scmConnection.id, externalId: '5' },
  });
  expect(other.status()).toBe(201);
  const otherId = (await other.json()).id;
  await query(
    `
    INSERT INTO reviews ("projectId", "mrIid", "mrTitle", "mrWebUrl", "jobType", mode, status, "headSha", "deliveryMode", "createdAt")
    SELECT $1, n, 'History run ' || n, 'https://gitlab.example.com/group/browser-app/-/merge_requests/' || n,
      'review', 'full', 'completed', 'abcdef123456', 'draft', NOW() - n * INTERVAL '1 minute'
    FROM generate_series(1, 26) AS n`,
    [project.id],
  );
  const failedId = await seedReview(otherId, 'failed');
  await query(
    `UPDATE reviews SET "mrTitle" = 'Failed thread reply', "jobType" = 'threadReply' WHERE id = $1`,
    [failedId],
  );
  await page.goto('/reviews');
  await expect(page.getByRole('link', { name: /^!\d/ })).toHaveCount(25);
  await page.getByRole('button', { name: '2', exact: true }).click();
  await expect(page.getByRole('link', { name: /^!\d/ })).toHaveCount(2);
  await page.getByRole('combobox', { name: 'Project', exact: true }).click();
  await page
    .getByRole('option', { name: 'group/other-app', exact: true })
    .click();
  await expect(
    page.getByRole('link', { name: '!12 Failed thread reply' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: /^!\d/ })).toHaveCount(1);
  await page.getByRole('combobox', { name: 'Job', exact: true }).click();
  await page.getByRole('option', { name: 'Review', exact: true }).click();
  await expect(page.getByText('No runs yet', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Job', exact: true }).click();
  await page.getByRole('option', { name: 'Thread reply', exact: true }).click();
  await page.getByRole('combobox', { name: 'Status', exact: true }).click();
  await page.getByRole('option', { name: 'Failed', exact: true }).click();
  await expect(
    page.getByRole('row').filter({ hasText: '!12 Failed thread reply' }),
  ).toContainText('Failed');
  await page.getByRole('combobox', { name: 'Status', exact: true }).click();
  await page.getByRole('option', { name: 'Completed', exact: true }).click();
  await expect(page.getByText('No runs yet', { exact: true })).toBeVisible();
});

test('failed review details explain the failure and empty tabs', async ({
  page,
  admin,
}) => {
  const project = await createProject(admin);
  const id = await seedReview(project.id, 'failed');
  await page.goto('/reviews');
  await page.getByRole('link', { name: '!12 Add browser coverage' }).click();
  await expect(page).toHaveURL(new RegExp(`/reviews/${id}$`));
  await expect(
    page.getByText('Model request timed out', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('No findings. Nothing in this change was worth a comment.'),
  ).toBeVisible();
  await page.getByRole('tab', { name: 'Threads (0)' }).click();
  await expect(
    page.getByText('The bot has no threads on this merge request.'),
  ).toBeVisible();
  await page.getByRole('tab', { name: 'Agent trace (0)' }).click();
  await expect(page.getByText('No steps recorded for this run.')).toBeVisible();
});

test('review details show findings, thread outcomes, and refused agent calls', async ({
  page,
  admin,
}) => {
  const project = await createProject(admin);
  const id = await seedReview(project.id);
  await query(
    `INSERT INTO findings ("reviewId", category, tag, text, anchor, fingerprint, state)
    VALUES ($1, 'correctness', 'bug', 'Reject missing credentials before saving.', '{"path":"src/auth.ts","line":8}', 'browser-finding', 'posted')`,
    [id],
  );
  await query(
    `INSERT INTO review_comments ("projectId", "mrIid", kind, tag, "discussionId", "noteId", "threadOutcome", "botReplyCount")
    VALUES ($1, 12, 'finding', 'bug', 'discussion-1', '500', 'fixed', 2)`,
    [project.id],
  );
  await query(
    `INSERT INTO review_steps ("reviewId", position, "stepNumber", kind, "toolName", input, output, "isError")
    VALUES ($1, 0, 1, 'tool', 'add_finding', '{"path":"src/auth.ts"}', '{"error":"Anchor is outside the diff"}', true)`,
    [id],
  );
  await page.goto(`/reviews/${id}`);
  await expect(page.getByRole('tab', { name: 'Findings (1)' })).toBeVisible();
  await expect(
    page.getByText('Reject missing credentials before saving.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByText('src/auth.ts:8', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Threads (1)' }).click();
  const thread = page.getByRole('row').filter({ hasText: 'Fixed' });
  await expect(thread).toContainText('2');
  await expect(
    thread.getByRole('link', { name: 'Open in GitLab' }),
  ).toHaveAttribute('href', /#note_500$/);
  await page.getByRole('tab', { name: 'Agent trace (1)' }).click();
  await expect(page.getByRole('button', { name: /Used 1 tool/ })).toContainText(
    'add_finding',
  );
  await expect(
    page.getByText('1 refused or failed', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', {
      name: /Used 1 tool.*Anchor is outside the diff/,
    }),
  ).toBeVisible();
});

test('partial reviews show outstanding work and require more steps when depleted', async ({
  page,
  admin,
}) => {
  const project = await createProject(admin);
  const id = await seedReview(project.id, 'partial');
  const progress = {
    maxSteps: 5,
    maxTotalTokens: 10000,
    timeoutMinutes: 10,
    steps: 3,
    elapsed: 1000,
    coverage: { uncheckedFiles: ['src/pending.ts'] },
  };
  await query('UPDATE reviews SET progress=$1 WHERE id=$2', [
    JSON.stringify(progress),
    id,
  ]);
  await page.goto('/reviews/' + id);
  await expect(page.getByText('Partial review', { exact: true })).toBeVisible();
  await expect(page.getByText('src/pending.ts')).toBeVisible();
  const resume = page.getByRole('button', { name: 'Resume', exact: true });
  await expect(resume).toBeVisible();
  await query('UPDATE reviews SET progress=$1 WHERE id=$2', [
    JSON.stringify({ ...progress, steps: 5 }),
    id,
  ]);
  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Update limits and continue' }),
  ).toBeDisabled();
  await expect(resume).toHaveCount(0);
});

test('project MRs link to exhausted run controls', async ({ page, admin }) => {
  const project = await createProject(admin);
  const id = await seedReview(project.id, 'exhausted');
  await query('UPDATE reviews SET progress=$1 WHERE id=$2', [
    JSON.stringify({
      maxTotalTokens: 10000,
      maxSteps: 5,
      timeoutMinutes: 10,
      steps: 5,
      elapsed: 1000,
    }),
    id,
  ]);
  await page.goto('/projects/' + project.id);
  await page.getByRole('tab', { name: 'Merge requests' }).click();
  await expect(page.getByText('!12 Open change')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Generate title' }),
  ).toBeDisabled();
  await page.getByRole('link', { name: /Latest run/ }).click();
  await expect(
    page.getByRole('button', { name: 'Update limits and continue' }),
  ).toBeVisible();
});

test('agent trace follows progress and preserves expanded technical details', async ({
  page,
  admin,
  context,
}) => {
  const project = await createProject(admin);
  const id = await seedReview(project.id);
  const steps = Array.from({ length: 24 }, (_, index) => ({
    id: `trace-${index}`,
    stepNumber: index + 1,
    kind: 'text',
    toolName: null,
    input: null,
    output: `Inspecting change ${index + 1}\n${'Reviewing the recorded change.\n'.repeat(5)}`,
    isError: false,
    createdAt: new Date().toISOString(),
  }));
  const tool = {
    id: 'trace-tool',
    stepNumber: 25,
    kind: 'tool',
    toolName: 'read_file',
    input: { path: 'src/example.ts' },
    output: { content: 'export const value = 42;' },
    isError: false,
    createdAt: new Date().toISOString(),
  };
  let published = [...steps, tool];
  let status = 'running';
  await page.route(`**/api/reviews/${id}`, async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    await route.fulfill({ json: { ...data, status, steps: published } });
  });
  await page.goto(`/reviews/${id}`);
  await page.getByRole('tab', { name: 'Agent trace (25)' }).click();
  const group = page.getByRole('button', { name: /Used 1 tool/ });
  await expect(group).toBeInViewport();
  await expect(group).toHaveAttribute('aria-expanded', 'false');
  await expect(
    page.getByRole('button', { name: 'Following latest · Pause' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await group.click();
  const details = page.getByRole('button', {
    name: /read_file.*Technical details/,
  });
  await expect(details).toHaveAttribute('aria-expanded', 'false');
  await details.click();
  await expect(details).toHaveAttribute('aria-expanded', 'true');
  const copyInput = page.getByRole('button', { name: 'Copy input' });
  await expect(copyInput).toBeVisible();
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await copyInput.click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(JSON.stringify(tool.input, null, 2));
  await expect(
    page.getByRole('button', { name: 'Follow latest activity' }),
  ).toBeVisible();
  const readingPosition = await page.evaluate(() => window.scrollY);
  published = [
    ...published,
    {
      ...steps[0],
      id: 'new-activity',
      stepNumber: 26,
      output: 'New recorded activity',
    },
  ];
  await expect(
    page.getByRole('button', { name: 'Follow latest activity' }),
  ).toHaveText('1 new · Follow latest', { timeout: 12_000 });
  expect(
    Math.abs((await page.evaluate(() => window.scrollY)) - readingPosition),
  ).toBeLessThan(5);
  await expect(details).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('button', { name: 'Follow latest activity' }).click();
  await expect(
    page.getByText('New recorded activity', { exact: true }),
  ).toBeInViewport();
  await page.mouse.wheel(0, -500);
  await expect(
    page.getByRole('button', { name: 'Follow latest activity' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Go to top' }).click();
  await expect(
    page.getByText('Inspecting change 1', { exact: false }).first(),
  ).toBeInViewport();
  await expect(
    page.getByRole('button', { name: 'Follow latest activity' }),
  ).toBeVisible();
  await page.getByRole('tab', { name: 'Findings (0)' }).click();
  await expect(
    page.getByRole('button', { name: 'Follow latest activity' }),
  ).toHaveCount(0);
  await page.getByRole('tab', { name: 'Agent trace (26)' }).click();
  await expect(details).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('button', { name: 'Follow latest activity' }).click();
  status = 'completed';
  await expect(
    page.getByRole('tab', { name: 'Agent trace (26)' }),
  ).toBeVisible();
  await expect(page.getByText('Completed', { exact: true }).last()).toBeVisible(
    { timeout: 12_000 },
  );
  await expect(
    page.getByText('New recorded activity', { exact: true }),
  ).toBeInViewport();
});

test('completed traces start at the beginning and wrap payloads on phones', async ({
  page,
  admin,
}) => {
  const project = await createProject(admin);
  const id = await seedReview(project.id);
  await query(
    `INSERT INTO review_steps ("reviewId", position, "stepNumber", kind, "toolName", input, output, "isError")
     VALUES ($1, 0, 1, 'tool', 'read_file', $2, $3, false)`,
    [
      id,
      JSON.stringify({ path: 'src/example.ts' }),
      JSON.stringify({ content: 'long-content-'.repeat(150) }),
    ],
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.goto(`/reviews/${id}`);
  await page.getByRole('tab', { name: 'Agent trace (1)' }).click();
  await expect(
    page.getByRole('button', { name: 'Follow latest activity' }),
  ).toBeVisible();
  await page.getByRole('button', { name: /Used 1 tool/ }).click();
  const details = page.getByRole('button', {
    name: /read_file.*Technical details/,
  });
  await details.focus();
  await page.keyboard.press('Enter');
  await expect(details).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', { name: 'Copy output' })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test('active traces explain when no activity has been recorded yet', async ({
  page,
  admin,
}) => {
  const project = await createProject(admin);
  const id = await seedReview(project.id);
  await page.route(`**/api/reviews/${id}`, async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    await route.fulfill({ json: { ...data, status: 'running' } });
  });
  await page.goto(`/reviews/${id}`);
  await page.getByRole('tab', { name: 'Agent trace (0)' }).click();
  await expect(
    page.getByText('Waiting for agent activity', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Following latest · Pause' }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('consecutive tools stay grouped across live updates and preserve both expansion levels', async ({
  page,
  admin,
}) => {
  const project = await createProject(admin);
  const id = await seedReview(project.id);
  const tool = {
    id: 'grouped-first',
    stepNumber: 1,
    kind: 'tool',
    toolName: 'read_file',
    input: { path: 'src/first.ts' },
    output: 'First file contents',
    isError: false,
    createdAt: new Date().toISOString(),
  };
  let published = [
    tool,
    {
      ...tool,
      id: 'grouped-error',
      stepNumber: 2,
      toolName: 'add_finding',
      isError: true,
      output: 'Anchor is outside the diff',
    },
    {
      ...tool,
      id: 'separator',
      stepNumber: 3,
      kind: 'text',
      toolName: null,
      output: 'I’ll inspect the next file.',
    },
    {
      ...tool,
      id: 'grouped-last',
      stepNumber: 4,
      output: 'Last file contents',
    },
  ];
  await page.route(`**/api/reviews/${id}`, async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    await route.fulfill({
      json: { ...data, status: 'running', steps: published },
    });
  });
  await page.goto(`/reviews/${id}`);
  await page.getByRole('tab', { name: 'Agent trace (4)' }).click();
  const firstGroup = page.getByRole('button', {
    name: /Used 2 tools Steps 1–2/,
  });
  await expect(firstGroup).toHaveAttribute('aria-expanded', 'false');
  await expect(firstGroup).toContainText('1 refused or failed');
  await expect(firstGroup).toContainText('Anchor is outside the diff');
  await expect(
    page.getByRole('button', { name: /read_file.*Technical details/ }),
  ).toHaveCount(0);
  await firstGroup.click();
  const firstCall = page.getByRole('button', { name: /read_file Step 1/ });
  await expect(firstCall).toHaveAttribute('aria-expanded', 'false');
  await firstCall.click();
  await expect(
    page.getByText('First file contents', { exact: true }),
  ).toBeVisible();
  const lastGroup = page.getByRole('button', { name: /Used 1 tool Step 4/ });
  await lastGroup.focus();
  await page.keyboard.press('Enter');
  const lastCall = page.getByRole('button', { name: /read_file Step 4/ });
  await lastCall.click();
  await expect(firstCall).toHaveAttribute('aria-expanded', 'true');
  published = [
    ...published,
    {
      ...tool,
      id: 'grouped-appended',
      stepNumber: 5,
      output: 'Appended file contents',
    },
  ];
  const growingGroup = page.getByRole('button', {
    name: /Used 2 tools Steps 4–5/,
  });
  await expect(growingGroup).toHaveAttribute('aria-expanded', 'true', {
    timeout: 12_000,
  });
  await expect(lastCall).toHaveAttribute('aria-expanded', 'true');
  await expect(firstCall).toHaveAttribute('aria-expanded', 'true');
  await firstGroup.click();
  await expect(firstGroup).toHaveAttribute('aria-expanded', 'false');
  await expect(firstGroup).toContainText('Anchor is outside the diff');
  await firstGroup.click();
  await expect(firstCall).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('tab', { name: 'Findings (0)' }).click();
  await page.getByRole('tab', { name: 'Agent trace (5)' }).click();
  await expect(firstGroup).toHaveAttribute('aria-expanded', 'true');
  await expect(firstCall).toHaveAttribute('aria-expanded', 'true');
  await expect(growingGroup).toHaveAttribute('aria-expanded', 'true');
});
