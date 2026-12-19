import type { LanguageModel } from 'ai';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { autofillBlock } from '../autofill/autofill.util.js';
import { dataSource } from '../db/data-source.js';
import { Project } from '../db/entities/project.entity.js';
import { Review } from '../db/entities/review.entity.js';
import { createTestApp, type TestApp } from '../test/app.util.js';
import { stubFakeGitlab } from '../test/fake-gitlab.util.js';
import { createJobFixtures } from '../test/job.util.js';
import { scriptedModel } from '../test/scripted-model.util.js';
import { runAskJob } from './ask.job.js';
import { runMrAutofillJob } from './mr-autofill.job.js';

const model = vi.hoisted(() => ({ current: null as LanguageModel | null }));

vi.mock('../ai/ai-provider.service.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createLanguageModel: () => model.current,
}));

describe('autofill and ask jobs', () => {
  let t: TestApp;
  let project: Project;
  const deps = () => ({ dataSource, queue: t.queue, logger: t.app.log });

  beforeAll(async () => {
    t = await createTestApp();
    project = await createJobFixtures();
  });

  beforeEach(async () => {
    t.sentJobs.length = 0;
    project = await dataSource
      .getRepository(Project)
      .save({ ...project, config: {} });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    await t.app.close();
    await dataSource.destroy();
  });

  it('previews a manual title without markers and applies it once', async () => {
    const gitlab = stubFakeGitlab({ title: 'Original' });
    model.current = scriptedModel([
      [{ tool: 'set_mr_title', input: { title: 'New title' } }],
    ]);
    const response = await t.inject({
      method: 'POST',
      url: '/api/projects/' + project.id + '/mrs/12',
      payload: JSON.stringify('title'),
      headers: { 'content-type': 'application/json' },
    });
    expect(response.statusCode).toBe(200);
    const id = response.json().id;
    await dataSource.getRepository(Review).update(id, { status: 'running' });
    await runMrAutofillJob(deps(), {
      projectId: project.id,
      mrIid: 12,
      fields: ['title'],
      runId: id,
      preview: true,
    });
    expect(gitlab.writes()).toHaveLength(0);
    const apply = () =>
      t.inject({ method: 'POST', url: '/api/reviews/' + id + '/apply' });
    expect((await apply()).statusCode).toBe(200);
    expect((await apply()).statusCode).toBe(409);
    expect(gitlab.writes().map((w) => w.body)).toEqual([
      { title: 'New title' },
    ]);
  });
  it('fills both markers, keeps Draft: and the author text, then starts the review', async () => {
    model.current = scriptedModel([
      [{ tool: 'set_mr_title', input: { title: 'feat: add login' } }],
      [
        {
          tool: 'set_mr_description',
          input: { description: 'Adds a login form.' },
        },
      ],
    ]);
    const gitlab = stubFakeGitlab({
      title: 'Draft: ai-auto-subject',
      description: 'Closes #4.\n\nai-auto-description',
    });
    await runMrAutofillJob(deps(), {
      projectId: project.id,
      mrIid: 12,
      fields: ['title', 'description'],
      thenReview: 'full',
    });

    const update = gitlab.writes().find((c) => c.method === 'PUT');
    expect(update?.body).toEqual({
      title: 'Draft: feat: add login',
      description: `Closes #4.\n\n${autofillBlock('Adds a login form.', 'head1')}`,
    });
    expect(t.sentJobs).toEqual([
      expect.objectContaining({
        name: 'review',
        data: { projectId: project.id, mrIid: 12, mode: 'full' },
      }),
    ]);
  });

  it('leaves a hand-edited generated description alone and says so', async () => {
    model.current = scriptedModel([
      [
        {
          tool: 'set_mr_description',
          input: { description: 'A fresh description.' },
        },
      ],
    ]);
    const edited = autofillBlock('Generated.', 'aaaaaaaa').replace(
      'Generated.',
      'Generated, then fixed by hand.',
    );
    const gitlab = stubFakeGitlab({ description: edited });
    await runMrAutofillJob(deps(), {
      projectId: project.id,
      mrIid: 12,
      fields: ['description'],
    });
    expect(
      gitlab.writes().map((c) => c.method + ' ' + c.path.split('/').pop()),
    ).toEqual(['POST notes']);
    expect(t.sentJobs).toEqual([]);
  });

  it('reserves the final autofill step for writing the description', async () => {
    const scripted = scriptedModel([
      ...Array.from({ length: 11 }, () => [
        { tool: 'get_mr_overview', input: {} },
      ]),
      [
        {
          tool: 'set_mr_description',
          input: { description: 'Adds a login form.' },
        },
      ],
    ]);
    model.current = scripted;
    const gitlab = stubFakeGitlab({ description: '' });
    await runMrAutofillJob(deps(), {
      projectId: project.id,
      mrIid: 12,
      fields: ['description'],
    });

    expect(scripted.doGenerateCalls).toHaveLength(12);
    expect(scripted.doGenerateCalls[0].toolChoice).toEqual({
      type: 'required',
    });
    const last = scripted.doGenerateCalls.at(-1)!;
    expect(last.tools).toHaveLength(1);
    expect(last.tools?.[0]).toMatchObject({ name: 'set_mr_description' });
    expect(last.toolChoice).toEqual({ type: 'required' });
    expect(gitlab.writes().find((call) => call.method === 'PUT')?.body).toEqual(
      {
        description: autofillBlock('Adds a login form.', 'head1'),
      },
    );
  });

  it('fails when the model ends without submitting a description', async () => {
    model.current = scriptedModel([]);
    const gitlab = stubFakeGitlab({ description: '' });
    await runMrAutofillJob(deps(), {
      projectId: project.id,
      mrIid: 12,
      fields: ['description'],
    });

    const review = await dataSource.getRepository(Review).findOneOrFail({
      where: { projectId: project.id, jobType: 'mrAutofill' },
      order: { createdAt: 'DESC' },
    });
    expect(review.status).toBe('failed');
    expect(review.error).toContain('tool call');
    expect(gitlab.writes()).toEqual([]);
  });

  it('waits for more steps when the model spends its budget reading instead of submitting', async () => {
    project = await dataSource
      .getRepository(Project)
      .save({ ...project, config: { maxSteps: 5 } });
    const scripted = scriptedModel(
      Array.from({ length: 5 }, () => [{ tool: 'get_mr_overview', input: {} }]),
    );
    model.current = scripted;
    const gitlab = stubFakeGitlab({ description: '' });
    await runMrAutofillJob(deps(), {
      projectId: project.id,
      mrIid: 12,
      fields: ['description'],
    });

    const review = await dataSource.getRepository(Review).findOneOrFail({
      where: { projectId: project.id, jobType: 'mrAutofill' },
      order: { createdAt: 'DESC' },
    });
    expect(scripted.doGenerateCalls).toHaveLength(5);
    expect(review.status).toBe('exhausted');
    expect(review.error).toContain('Step budget');
    expect(review.checkpoint).toBeTruthy();
    expect(gitlab.writes()).toEqual([]);
  });

  it('skips the title when its marker is gone and writes nothing in dry run', async () => {
    project = await dataSource
      .getRepository(Project)
      .save({ ...project, config: { dryRun: true } });
    model.current = scriptedModel([
      [{ tool: 'set_mr_description', input: { description: 'Text here.' } }],
    ]);
    const gitlab = stubFakeGitlab({ description: 'ai-auto-description' });
    await runMrAutofillJob(deps(), {
      projectId: project.id,
      mrIid: 12,
      fields: ['title', 'description'],
      thenReview: 'incremental',
    });
    expect(gitlab.writes()).toEqual([]);
    expect(t.sentJobs).toHaveLength(1);
  });

  it('answers a question in its thread', async () => {
    model.current = scriptedModel([
      [
        {
          tool: 'answer',
          input: { text: 'b is never read, so nothing uses it.' },
        },
      ],
    ]);
    const gitlab = stubFakeGitlab();
    await runAskJob(deps(), {
      projectId: project.id,
      mrIid: 12,
      question: 'who uses b?',
      noteId: '5',
      discussionId: 'q1',
    });
    expect(
      gitlab.writes().map((c) => c.path.split('/merge_requests/12/')[1]),
    ).toEqual(['discussions/q1/notes']);
    expect(gitlab.writes()[0].body).toEqual({
      body: 'b is never read, so nothing uses it.',
    });
  });
});
