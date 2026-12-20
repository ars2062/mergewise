import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  projectConfigSchema,
  PROMPT_KINDS,
  type PromptKind,
  type PromptMode,
  type PromptScope,
  renderTemplate,
  REVIEW_TAGS,
  type TemplateVariables,
} from '@mergewise/shared';
import { type DataSource, IsNull } from 'typeorm';

import type { Project } from '../db/entities/project.entity.js';
import { PromptTemplate } from '../db/entities/prompt-template.entity.js';
import { loadProjectSkills, skillVariables } from '../plugins/skill.service.js';
import type { MergeRequest, ScmProvider } from '../scm/index.js';
import {
  parseRepoPrompt,
  type PromptLayer,
  resolvePromptTemplate,
} from './prompt-layer.util.js';

const readDefault = (name: string) =>
  readFileSync(join(import.meta.dirname, 'defaults', name + '.md'), 'utf8');

/** Built-in prompts, read once from `defaults/<kind>.md`. */
export const DEFAULT_PROMPTS = Object.fromEntries(
  PROMPT_KINDS.map((kind) => [kind, readDefault(kind)]),
) as Record<PromptKind, string>;

export type ReviewPhase = 'group' | 'verify' | 'report';

/** Selects sections of the built-in template before any custom layers or values are applied. */
const reviewDefaults = () => {
  const full = DEFAULT_PROMPTS.review;
  const work = full.indexOf('## How to work');
  const skills = full.indexOf('{{#if skills.always}}');
  const findings = full.indexOf('## Findings');
  const style = full.indexOf('## Writing style');
  if (work < 0 || skills <= work || findings <= skills || style <= findings)
    return { group: full, verify: full, report: full };
  const intro = full.slice(0, work);
  const common = intro + readDefault('review-hybrid');
  return {
    group: common + '\n' + readDefault('review-group') + full.slice(skills),
    verify: common + full.slice(skills),
    report: intro + full.slice(skills, findings) + full.slice(style),
  };
};

export const REVIEW_PHASE_DEFAULTS = reviewDefaults();

/** Repo files that add to or replace each prompt, when the project allows it. */
export const REPO_PROMPT_PATHS: Record<PromptKind, string> = {
  review: '.ai-review/prompt.md',
  'thread-reply': '.ai-review/thread-reply.md',
  'mr-title': '.ai-review/mr-title.md',
  'mr-description': '.ai-review/mr-description.md',
  ask: '.ai-review/ask.md',
};

const GUIDE_FILES = ['AGENTS.md', 'CLAUDE.md', 'CONTRIBUTING.md'];
const MAX_GUIDE_CHARS = 12_000;
const MR_TEMPLATE_PATH = '.gitlab/merge_request_templates/Default.md';

const TITLE_STYLES = {
  conventional:
    'Use the Conventional Commits format `type(scope): subject`, where type is one of feat, fix, refactor, perf, docs, test, build, ci or chore. Leave out the scope when no single area fits.',
  plain: 'Write a plain title in sentence case, without a type prefix.',
};

/**
 * Loads the current stored version of a prompt override.
 * @returns The newest version, or `null` when none was ever saved.
 */
export const findCurrentPrompt = (
  dataSource: DataSource,
  kind: PromptKind,
  scope: PromptScope,
  projectId: string | null,
) =>
  dataSource.getRepository(PromptTemplate).findOne({
    where: { kind, scope, projectId: projectId ?? IsNull() },
    order: { version: 'DESC' },
    relations: { author: true },
  });

const loadGuide = async (scm: ScmProvider, projectId: string, ref: string) => {
  for (const path of GUIDE_FILES) {
    const text = await scm.getFile(projectId, path, ref);
    if (text?.trim()) {
      const clipped =
        text.length > MAX_GUIDE_CHARS
          ? `${text.slice(0, MAX_GUIDE_CHARS)}\n\n[truncated]`
          : text;
      return `### ${path}\n\n${clipped.trim()}`;
    }
  }
  return '';
};

const loadConventionDocs = async (
  scm: ScmProvider,
  projectId: string,
  ref: string,
  paths: string[],
) => {
  const lists = await Promise.all(
    paths.map((path) => scm.listFiles(projectId, path, ref)),
  );
  const docs = lists.flat().filter((path) => /\.mdx?$/i.test(path));
  if (docs.length === 0) return '';
  return `Convention docs (read the ones that apply to the changed paths with \`read_file\`):\n\n${docs.map((path) => `- ${path}`).join('\n')}`;
};

/**
 * Builds the template variables for a project and MR. Repository files are read from the
 * target branch, so an MR can't change the instructions its own review runs under.
 */
export const buildPromptVariables = async (
  scm: ScmProvider,
  project: Project,
  mr: MergeRequest,
): Promise<TemplateVariables> => {
  const config = projectConfigSchema.parse(project.config);
  const ref = mr.targetBranch;
  const [guide, docs, mrTemplate] = await Promise.all([
    loadGuide(scm, project.externalId, ref),
    loadConventionDocs(scm, project.externalId, ref, config.conventionPaths),
    scm.getFile(project.externalId, MR_TEMPLATE_PATH, ref),
  ]);
  return {
    'mr.title': mr.title,
    'mr.description': mr.description,
    'mr.sourceBranch': mr.sourceBranch,
    'mr.targetBranch': mr.targetBranch,
    'mr.author': mr.authorUsername,
    conventions: [guide, docs].filter(Boolean).join('\n\n'),
    tags: REVIEW_TAGS.map((t) => `- \`${t.tag}:\` ${t.definition}`).join('\n'),
    language: config.language,
    maxComments: config.maxComments,
    mrTemplate: mrTemplate?.trim() ?? '',
    titleStyle: TITLE_STYLES[config.titleStyle],
  };
};

export type PromptDraft = {
  scope: PromptScope;
  mode: PromptMode;
  body: string | null;
};

export type RenderPromptOptions = {
  dataSource: DataSource;
  scm: ScmProvider;
  project: Project;
  mr: MergeRequest;
  kind: PromptKind;
  /** Unsaved editor content that stands in for the stored layer of its scope. */
  draft?: PromptDraft;
};

/**
 * Resolves the layers for a prompt (default, global, project, repo) and renders it for an MR.
 * @returns The final prompt, the layers it is made of, and the project's skills (for `load_skill`).
 */
export const renderPrompt = async (options: RenderPromptOptions) => {
  const { dataSource, scm, project, mr, kind, draft } = options;
  const config = projectConfigSchema.parse(project.config);

  const storedLayer = async (
    scope: PromptScope,
  ): Promise<PromptLayer | null> => {
    if (draft?.scope === scope) return { source: scope, ...draft };
    const stored = await findCurrentPrompt(
      dataSource,
      kind,
      scope,
      scope === 'project' ? project.id : null,
    );
    return stored && { source: scope, mode: stored.mode, body: stored.body };
  };

  const repoLayer = async (): Promise<PromptLayer | null> => {
    if (!config.allowRepoPrompts) return null;
    const text = await scm.getFile(
      project.externalId,
      REPO_PROMPT_PATHS[kind],
      mr.targetBranch,
    );
    const parsed = text === null ? null : parseRepoPrompt(text);
    return parsed && { source: 'repo', ...parsed };
  };

  const [global, projectLayer, repo, variables, skills] = await Promise.all([
    storedLayer('global'),
    storedLayer('project'),
    repoLayer(),
    buildPromptVariables(scm, project, mr),
    loadProjectSkills(dataSource, project.id),
  ]);
  const layers = [global, projectLayer, repo].filter(
    (layer): layer is PromptLayer => layer !== null,
  );
  const { template, sources } = resolvePromptTemplate(
    DEFAULT_PROMPTS[kind],
    layers,
  );
  const values = { ...variables, ...skillVariables(skills) };
  const render = (body: string) =>
    renderTemplate(body, values)
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  const prompt = render(template);
  const rendered: Partial<Record<ReviewPhase, string>> = {};
  const reviewPhase = (phase: ReviewPhase) => {
    if (kind !== 'review' || !sources.includes('default')) return prompt;
    return (rendered[phase] ??= render(
      resolvePromptTemplate(REVIEW_PHASE_DEFAULTS[phase], layers).template,
    ));
  };
  return { prompt, sources, skills, reviewPhase };
};
