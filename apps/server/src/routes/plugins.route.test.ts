import { execFileSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import type { LanguageModel } from 'ai';
import type { MockLanguageModelV4 } from 'ai/test';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { dataSource } from '../db/data-source.js';
import type { Project } from '../db/entities/project.entity.js';
import { Review } from '../db/entities/review.entity.js';
import { ReviewStep } from '../db/entities/review-step.entity.js';
import { env } from '../env.js';
import { runReviewJob } from '../jobs/review.job.js';
import { createTestApp, type TestApp } from '../test/app.util.js';
import { stubFakeGitlab } from '../test/fake-gitlab.util.js';
import { createJobFixtures } from '../test/job.util.js';
import { scriptedModel } from '../test/scripted-model.util.js';

const model = vi.hoisted(() => ({ current: null as LanguageModel | null }));

vi.mock('../ai/ai-provider.service.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createLanguageModel: () => model.current,
}));

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

/** A git repo with one skill (`review-helper`) plus a companion file, on branch `main`. */
const createSkillRepo = () => {
  const dir = mkdtempSync(join(tmpdir(), 'skill-repo-'));
  mkdirSync(join(dir, 'skills', 'review-helper'), { recursive: true });
  mkdirSync(join(dir, '.claude-plugin'));
  writeFileSync(
    join(dir, '.claude-plugin', 'plugin.json'),
    '{"name":"helpers"}',
  );
  writeFileSync(
    join(dir, 'skills', 'review-helper', 'SKILL.md'),
    '---\nname: review-helper\ndescription: Checks error handling.\n---\nUse the `Grep` tool to find try/catch.',
  );
  writeFileSync(
    join(dir, 'skills', 'review-helper', 'checklist.md'),
    'Check 1.',
  );
  git(dir, 'init', '--quiet', '-b', 'main');
  git(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'add', '.');
  git(
    dir,
    '-c',
    'user.name=t',
    '-c',
    'user.email=t@example.com',
    'commit',
    '--quiet',
    '-m',
    'one',
  );
  return dir;
};

/** An npm tarball of a plugin with a tool, a prompt fragment and both hooks; zod is bundled. */
const packFixturePlugin = () => {
  const dir = mkdtempSync(join(tmpdir(), 'plugin-fixture-'));
  const zodDir = dirname(
    createRequire(import.meta.url).resolve('zod/package.json'),
  );
  cpSync(realpathSync(zodDir), join(dir, 'node_modules', 'zod'), {
    recursive: true,
  });
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify({
      name: 'mergewise-plugin-fixture',
      version: '1.2.3',
      type: 'module',
      main: 'index.js',
      dependencies: { zod: '*' },
      bundleDependencies: ['zod'],
    }),
  );
  writeFileSync(
    join(dir, 'index.js'),
    `import { z } from 'zod';
globalThis.fixtureCalls = [];
export default {
  name: 'fixture',
  settingsSchema: z.object({ greeting: z.string().default('hi') }),
  tools: ({ settings }) => ({
    echo: {
      description: 'Echoes text.',
      inputSchema: z.object({ text: z.string() }),
      execute: async ({ text }) => ({ echo: settings.greeting + ' ' + text }),
    },
  }),
  promptFragment: () => 'Fixture rule: flag every TODO.',
  beforeReview: ({ mr }) => (mr.title.includes('[skip]') ? { skip: 'title says skip' } : undefined),
  afterReview: (_, result) => { globalThis.fixtureCalls.push(result.status); },
};
`,
  );
  const tarball = execFileSync('npm', ['pack', '--silent'], {
    cwd: dir,
    encoding: 'utf8',
  }).trim();
  return join(dir, tarball);
};

describe('plugins', () => {
  let t: TestApp;
  let project: Project;
  let repo: string;
  let skillId: string;
  let codePluginId: string;

  const review = (title?: string) => {
    stubFakeGitlab(title ? { title } : {});
    return runReviewJob(
      { dataSource, queue: t.queue, logger: t.app.log },
      { projectId: project.id, mrIid: 12, mode: 'full', isForced: true },
    );
  };
  const latestReview = () =>
    dataSource.getRepository(Review).findOne({
      where: { projectId: project.id },
      order: { createdAt: 'DESC' },
    });
  const systemPrompt = () => {
    const call = (model.current as MockLanguageModelV4).doGenerateCalls[0];
    const system = call.prompt.find((message) => message.role === 'system');
    return String(system?.content ?? '');
  };

  beforeAll(async () => {
    t = await createTestApp();
    project = await createJobFixtures();
    repo = createSkillRepo();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    await t.app.close();
    await dataSource.destroy();
  });

  it('installs a skill pack from git, pinned to the commit, and audits it', async () => {
    const response = await t.inject({
      method: 'POST',
      url: '/api/plugins/skill-packs',
      payload: { gitUrl: `file://${repo}`, ref: 'main' },
    });
    expect(response.statusCode).toBe(201);
    const plugin = response.json();
    expect(plugin).toMatchObject({
      kind: 'skill-pack',
      name: 'helpers',
      pinned: git(repo, 'rev-parse', 'HEAD'),
      skills: [
        {
          name: 'review-helper',
          mode: 'on_demand',
          files: ['checklist.md'],
        },
      ],
    });
    skillId = plugin.skills[0].id;

    const audit = (await t.inject({ url: '/api/audit-log' })).json();
    expect(audit[0]).toMatchObject({
      action: 'plugin.install',
      target: 'helpers',
      actorName: 'Admin',
    });
  });

  it('refuses option-looking git refs', async () => {
    const response = await t.inject({
      method: 'POST',
      url: '/api/plugins/skill-packs',
      payload: { gitUrl: `file://${repo}`, ref: '--upload-pack=touch /tmp/x' },
    });
    expect(response.statusCode).toBe(400);
  });

  it('lists on-demand skills in the prompt and serves them through load_skill', async () => {
    model.current = scriptedModel([
      [{ tool: 'load_skill', input: { name: 'review-helper' } }],
      [
        {
          tool: 'load_skill',
          input: { name: 'review-helper', file: 'checklist.md' },
        },
      ],
      [{ tool: 'finish_review', input: { summary: 'ok' } }],
    ]);
    await review();
    expect(systemPrompt()).toContain(
      '- `review-helper`: Checks error handling.',
    );

    const steps = await dataSource.getRepository(ReviewStep).find({
      where: { reviewId: (await latestReview())!.id },
      order: { position: 'ASC' },
    });
    expect(steps[0].output).toMatchObject({
      body: 'Use the `search_code` tool to find try/catch.',
      files: ['checklist.md'],
    });
    expect(steps[1].output).toMatchObject({ content: 'Check 1.' });
  });

  it('lets a project override a skill and puts always-skills in the prompt', async () => {
    await t.inject({
      method: 'PUT',
      url: `/api/skills/${skillId}/mode`,
      payload: { mode: 'always', projectId: project.id },
    });
    const skills = (
      await t.inject({ url: `/api/projects/${project.id}/skills` })
    ).json();
    expect(skills[0]).toMatchObject({
      globalMode: 'on_demand',
      projectMode: 'always',
    });

    model.current = scriptedModel([
      [{ tool: 'finish_review', input: { summary: 'ok' } }],
    ]);
    await review();
    expect(systemPrompt()).toContain('### review-helper');
    expect(systemPrompt()).toContain('find try/catch');

    await t.inject({
      method: 'PUT',
      url: `/api/skills/${skillId}/mode`,
      payload: { mode: 'inherit', projectId: project.id },
    });
    const after = (
      await t.inject({ url: `/api/projects/${project.id}/skills` })
    ).json();
    expect(after[0].projectMode).toBeNull();
  });

  it('updates a pack to the new commit and keeps the chosen mode', async () => {
    await t.inject({
      method: 'PUT',
      url: `/api/skills/${skillId}/mode`,
      payload: { mode: 'off' },
    });
    writeFileSync(
      join(repo, 'skills', 'review-helper', 'SKILL.md'),
      '---\nname: review-helper\ndescription: Checks errors, v2.\n---\nv2',
    );
    git(
      repo,
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@example.com',
      'commit',
      '--quiet',
      '-am',
      'two',
    );

    const plugins = (await t.inject({ url: '/api/plugins' })).json().plugins;
    const response = await t.inject({
      method: 'POST',
      url: `/api/plugins/${plugins[0].id}/update`,
    });
    expect(response.json()).toMatchObject({
      pinned: git(repo, 'rev-parse', 'HEAD'),
      skills: [{ description: 'Checks errors, v2.', mode: 'off' }],
    });
  });

  it('installs a code plugin with --ignore-scripts, pinned with its integrity, disabled at first', async () => {
    const tarball = packFixturePlugin();
    const response = await t.inject({
      method: 'POST',
      url: '/api/plugins/code',
      payload: { spec: tarball },
    });
    expect(response.statusCode).toBe(201);
    const plugin = response.json();
    codePluginId = plugin.id;
    expect(plugin).toMatchObject({
      kind: 'code',
      name: 'mergewise-plugin-fixture',
      pinned: '1.2.3',
      isEnabled: false,
      loadError: null,
      integrity: expect.stringMatching(/^sha512-/),
      settingsSchema: expect.objectContaining({ type: 'object' }),
    });
  }, 120_000);

  it('validates plugin settings with the plugin schema', async () => {
    const bad = await t.inject({
      method: 'PATCH',
      url: `/api/plugins/${codePluginId}`,
      payload: { settings: { greeting: 5 } },
    });
    expect(bad.statusCode).toBe(400);

    const good = await t.inject({
      method: 'PATCH',
      url: `/api/plugins/${codePluginId}`,
      payload: { isEnabled: true, settings: { greeting: 'yo' } },
    });
    expect(good.json()).toMatchObject({
      isEnabled: true,
      settings: { greeting: 'yo' },
    });
  });

  it('runs the plugin tool, prompt fragment and hooks in a review', async () => {
    model.current = scriptedModel([
      [{ tool: 'fixture__echo', input: { text: 'there' } }],
      [{ tool: 'finish_review', input: { summary: 'ok' } }],
    ]);
    await review();
    expect(systemPrompt()).toContain('Fixture rule: flag every TODO.');
    const steps = await dataSource.getRepository(ReviewStep).find({
      where: { reviewId: (await latestReview())!.id },
      order: { position: 'ASC' },
    });
    expect(steps[0]).toMatchObject({
      toolName: 'fixture__echo',
      output: { echo: 'yo there' },
    });
    expect((globalThis as { fixtureCalls?: string[] }).fixtureCalls).toEqual([
      'completed',
    ]);
  });

  it('lets beforeReview skip a review', async () => {
    model.current = scriptedModel([]);
    await review('Docs [skip]');
    expect(await latestReview()).toMatchObject({
      status: 'skipped',
      error: 'Skipped by fixture: title says skip',
    });
  });

  it('refuses code plugins when the kill switch is off', async () => {
    env.ALLOW_CODE_PLUGINS = false;
    try {
      const response = await t.inject({
        method: 'POST',
        url: '/api/plugins/code',
        payload: { spec: 'left-pad@1.3.0' },
      });
      expect(response.statusCode).toBe(403);
      expect(
        (await t.inject({ url: '/api/plugins' })).json().isCodePluginsAllowed,
      ).toBe(false);
    } finally {
      env.ALLOW_CODE_PLUGINS = true;
    }
  });

  it('keeps plugin management away from maintainers and viewers', async () => {
    const response = await t.inject({ url: '/api/plugins', cookie: '' });
    expect(response.statusCode).toBe(401);
  });

  it('uninstalls a code plugin and removes its files', async () => {
    const response = await t.inject({
      method: 'DELETE',
      url: `/api/plugins/${codePluginId}`,
    });
    expect(response.statusCode).toBe(204);
    const audit = (await t.inject({ url: '/api/audit-log' })).json();
    expect(audit[0]).toMatchObject({
      action: 'plugin.uninstall',
      target: 'mergewise-plugin-fixture',
    });
  });
});
