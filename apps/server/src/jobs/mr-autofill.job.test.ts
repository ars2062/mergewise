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
