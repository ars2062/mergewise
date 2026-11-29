import { z } from 'zod';

/** `always`: in every prompt; `on_demand`: listed, loaded with `load_skill`; `off`: unused. */
export const SKILL_MODES = ['always', 'on_demand', 'off'] as const;

export const skillModeSchema = z.enum(SKILL_MODES);

export type SkillMode = z.infer<typeof skillModeSchema>;

export type PluginKind = 'skill-pack' | 'code';

/** A git ref or URL can't start with `-`, so it can never be read as a git option. */
const noOption = (value: string) => !value.startsWith('-');

export const gitUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .refine(noOption, 'Not a git URL')
  .refine(
    (value) => /^(https?:\/\/|ssh:\/\/|git@|file:\/\/)/.test(value),
    'Use an https://, ssh://, git@ or file:// URL',
  );

export const gitRefSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .refine(noOption, 'Not a git ref')
  .refine((value) => !/\s/.test(value), 'A ref has no spaces');

export const installSkillPackBodySchema = z.object({
  gitUrl: gitUrlSchema,
  ref: gitRefSchema.default('HEAD'),
});

export const installCodePluginBodySchema = z.object({
  /** An npm spec (`name@1.2.3`) or a git URL. */
  spec: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .refine(noOption, 'Not a package spec'),
});

export const updatePluginBodySchema = z.object({
  isEnabled: z.boolean().optional(),
  settings: z.record(z.string(), z.unknown()).optional(),
});

/** For a project, `inherit` removes its override. */
export const setSkillModeBodySchema = z.object({
  mode: z.enum([...SKILL_MODES, 'inherit']),
  projectId: z.uuid().optional(),
});

export type InstallSkillPackBody = z.input<typeof installSkillPackBodySchema>;
export type InstallCodePluginBody = z.input<typeof installCodePluginBodySchema>;
export type UpdatePluginBody = z.input<typeof updatePluginBodySchema>;
export type SetSkillModeBody = z.input<typeof setSkillModeBodySchema>;

export type PluginPreset = {
  id: string;
  name: string;
  description: string;
  gitUrl: string;
  ref: string;
  /** Skills to install and their starting mode; others in the repo are skipped. */
  skills: Record<string, SkillMode>;
};

export const PLUGIN_PRESETS: PluginPreset[] = [
  {
    id: 'ponytail',
    name: 'ponytail',
    description:
      'Over-engineering review: what to delete, what the standard library already does. Used by the over-engineering pass.',
    gitUrl: 'https://github.com/dietrichgebert/ponytail.git',
    ref: 'HEAD',
    skills: { 'ponytail-review': 'on_demand' },
  },
  {
    id: 'superpowers',
    name: 'superpowers',
    description:
      'The code review skills from superpowers: how to review a change, and how to weigh pushback on a review comment.',
    gitUrl: 'https://github.com/obra/superpowers.git',
    ref: 'HEAD',
    skills: {
      'requesting-code-review': 'on_demand',
      'receiving-code-review': 'on_demand',
    },
  },
];

export type SkillDto = {
  id: string;
  name: string;
  description: string;
  /** Global mode. */
  mode: SkillMode;
  files: string[];
};

export type PluginDto = {
  id: string;
  kind: PluginKind;
  name: string;
  source: string;
  ref: string | null;
  /** Commit SHA for skill packs, resolved version for code plugins. */
  pinned: string;
  integrity: string | null;
  isEnabled: boolean;
  skills: SkillDto[];
  /** JSON Schema of the plugin's settings, for the settings form. */
  settingsSchema: Record<string, unknown> | null;
  settings: Record<string, unknown>;
  /** Set when a code plugin failed to load. */
  loadError: string | null;
  installedAt: string;
};

export type PluginsDto = {
  isCodePluginsAllowed: boolean;
  presets: PluginPreset[];
  plugins: PluginDto[];
};

export type ProjectSkillDto = {
  id: string;
  name: string;
  description: string;
  pluginName: string;
  globalMode: SkillMode;
  /** `null` when the project uses the global mode. */
  projectMode: SkillMode | null;
};

export type AuditLogDto = {
  id: string;
  actorName: string | null;
  action: string;
  target: string;
  details: Record<string, unknown>;
  createdAt: string;
};
