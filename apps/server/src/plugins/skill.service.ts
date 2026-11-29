import { tool, type ToolSet } from 'ai';
import type { DataSource } from 'typeorm';
import { z } from 'zod';

import { Skill } from '../db/entities/skill.entity.js';
import { SkillSetting } from '../db/entities/skill-setting.entity.js';

export type ActiveSkill = {
  name: string;
  description: string;
  body: string;
  files: Record<string, string>;
  mode: 'always' | 'on_demand';
};

const SKILL_NOTE =
  'This skill was written for a coding agent with a shell and sub-agents. You only have the tools listed in your instructions; skip steps that need anything else, and never edit files.';

/**
 * The skills a project uses: enabled packs only, each with the project's override or else its
 * global mode, `off` left out.
 */
export const loadProjectSkills = async (
  dataSource: DataSource,
  projectId: string,
): Promise<ActiveSkill[]> => {
  const [skills, overrides] = await Promise.all([
    dataSource.getRepository(Skill).find({
      relations: { plugin: true },
      order: { name: 'ASC' },
    }),
    dataSource.getRepository(SkillSetting).findBy({ projectId }),
  ]);
  const override = new Map(overrides.map((o) => [o.skillId, o.mode]));
  return skills.flatMap((skill) => {
    const mode = override.get(skill.id) ?? skill.mode;
    if (!skill.plugin.isEnabled || mode === 'off') return [];
    return [
      {
        name: skill.name,
        description: skill.description,
        body: skill.body,
        files: skill.files,
        mode,
      },
    ];
  });
};

/**
 * The `skills.always` and `skills.catalog` prompt variables.
 */
export const skillVariables = (skills: ActiveSkill[]) => ({
  'skills.always': skills
    .filter((skill) => skill.mode === 'always')
    .map((skill) => `### ${skill.name}\n\n${SKILL_NOTE}\n\n${skill.body}`)
    .join('\n\n'),
  'skills.catalog': skills
    .filter((skill) => skill.mode === 'on_demand')
    .map((skill) => `- \`${skill.name}\`: ${skill.description}`)
    .join('\n'),
});

/**
 * `load_skill`: returns an on-demand skill's text, or one of its supporting files.
 * @returns An empty object when the project has no on-demand skills.
 */
export const createLoadSkillTool = (skills: ActiveSkill[]): ToolSet => {
  const available = skills.filter((skill) => skill.mode === 'on_demand');
  if (available.length === 0) return {};
  return {
    load_skill: tool({
      description:
        'Loads a skill from the list in your instructions. Pass `file` to read one of its supporting files.',
      inputSchema: z.object({
        name: z.string(),
        file: z.string().optional(),
      }),
      execute: async ({ name, file }) => {
        const skill = available.find((item) => item.name === name);
        if (!skill) {
          return {
            error: `Unknown skill. Available: ${available.map((s) => s.name).join(', ')}`,
          };
        }
        if (file) {
          const content = skill.files[file];
          return content === undefined
            ? {
                error: `No file ${file}. Files: ${Object.keys(skill.files).join(', ') || 'none'}`,
              }
            : { name, file, content };
        }
        return {
          name,
          note: SKILL_NOTE,
          body: skill.body,
          files: Object.keys(skill.files),
        };
      },
    }),
  };
};
