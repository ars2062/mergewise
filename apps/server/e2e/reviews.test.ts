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
  await expect(page.getByText('add_finding', { exact: true })).toBeVisible();
  await expect(
    page.getByText('Refused or failed', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/Anchor is outside the diff/)).toBeVisible();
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
