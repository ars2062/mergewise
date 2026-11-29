import { z } from 'zod';

export const PROMPT_KINDS = [
  'review',
  'thread-reply',
  'mr-title',
  'mr-description',
  'ask',
] as const;

export const promptKindSchema = z.enum(PROMPT_KINDS);

export type PromptKind = z.infer<typeof promptKindSchema>;

export const PROMPT_MODES = ['replace', 'append'] as const;

export type PromptMode = (typeof PROMPT_MODES)[number];

export const PROMPT_SCOPES = ['global', 'project'] as const;

export type PromptScope = (typeof PROMPT_SCOPES)[number];

/** Comment tags in the order the inbox and dashboards show them. */
export const REVIEW_TAGS = [
  {
    tag: 'bug',
    definition: 'Broken behaviour or a regression. Fix it before merging.',
  },
  {
    tag: 'suggested',
    definition: 'A better way to do it, open to discussion.',
  },
  { tag: 'question', definition: 'Asks why, or asks for the intent.' },
  {
    tag: 'nit',
    definition: 'Minor and non-blocking: naming, comments, formatting.',
  },
] as const;

export type ReviewTag = (typeof REVIEW_TAGS)[number]['tag'];

/** Every variable a prompt template can use, for validation and editor autocomplete. */
export const PROMPT_VARIABLES = [
  { name: 'mr.title', description: 'MR title' },
  { name: 'mr.description', description: 'MR description' },
  { name: 'mr.sourceBranch', description: 'Branch being merged' },
  { name: 'mr.targetBranch', description: 'Branch merged into' },
  { name: 'mr.author', description: 'Username of the MR author' },
  {
    name: 'conventions',
    description:
      'AGENTS.md (or CLAUDE.md, CONTRIBUTING.md) and the list of convention docs in the repo',
  },
  {
    name: 'skills.catalog',
    description: 'Skills the model can load on demand',
  },
  { name: 'skills.always', description: 'Skills that are always included' },
  { name: 'tags', description: 'The comment tags and what each means' },
  { name: 'language', description: 'Language to write comments in' },
  { name: 'maxComments', description: 'Most comments one review may post' },
  {
    name: 'mrTemplate',
    description: "The project's MR description template, if it has one",
  },
  {
    name: 'titleStyle',
    description: 'How generated MR titles are written',
  },
] as const;

export const PROMPT_VARIABLE_NAMES = PROMPT_VARIABLES.map((v) => v.name);

export const savePromptBodySchema = z
  .object({
    kind: promptKindSchema,
    scope: z.enum(PROMPT_SCOPES),
    projectId: z.uuid().optional(),
    mode: z.enum(PROMPT_MODES),
    /** `null` removes the override, so the layer below applies again. */
    body: z.string().max(50_000).nullable(),
  })
  .refine((value) => (value.scope === 'project') === Boolean(value.projectId), {
    message: 'projectId is required for project prompts, and only for them',
    path: ['projectId'],
  });

export const previewPromptBodySchema = z.object({
  kind: promptKindSchema,
  projectId: z.uuid(),
  mrIid: z.number().int().positive(),
  /** Unsaved editor content to preview in place of the stored layer. */
  draft: z
    .object({
      scope: z.enum(PROMPT_SCOPES),
      mode: z.enum(PROMPT_MODES),
      body: z.string().max(50_000).nullable(),
    })
    .optional(),
});

export type SavePromptBody = z.input<typeof savePromptBodySchema>;
export type PreviewPromptBody = z.input<typeof previewPromptBodySchema>;

export type PromptVersionDto = {
  id: string;
  version: number;
  mode: PromptMode;
  /** `null` for a "reset to default" version. */
  body: string | null;
  authorName: string | null;
  createdAt: string;
};

export type PromptEditorDto = {
  kind: PromptKind;
  defaultBody: string;
  global: PromptVersionDto | null;
  project: PromptVersionDto | null;
};

export type PromptPreviewDto = {
  prompt: string;
  /** Layers that made up the prompt, lowest first: `default`, `global`, `project`, `repo`. */
  sources: string[];
};
