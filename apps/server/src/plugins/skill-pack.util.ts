import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

import { parse } from 'yaml';

const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;
const MAX_SKILLS = 100;
const MAX_FILE_BYTES = 100_000;

export type ParsedSkill = {
  name: string;
  description: string;
  body: string;
};

/**
 * Reads a SKILL.md: YAML front matter with `name` and `description`, then the body.
 * @returns `null` when there's no front matter or no name.
 */
export const parseSkillFile = (text: string): ParsedSkill | null => {
  const match = FRONT_MATTER.exec(text);
  if (!match) return null;
  const meta = parse(match[1]) as {
    name?: unknown;
    description?: unknown;
  } | null;
  if (typeof meta?.name !== 'string' || !meta.name.trim()) return null;
  return {
    name: meta.name.trim(),
    description:
      typeof meta.description === 'string'
        ? meta.description.replace(/\s+/g, ' ').trim()
        : '',
    body: text.slice(match[0].length).trim(),
  };
};

/** Claude Code tool names and what this server calls the closest tool. */
const TOOL_NAMES: Record<string, string> = {
  Read: 'read_file',
  Grep: 'search_code',
  Glob: 'list_changed_files',
};

/**
 * Rewrites Claude Code tool references in skill text (`` `Read` ``, `` `Skill plugin:name` ``) to
 * this server's tools. Plain words like "Read the diff" are left alone.
 */
export const mapToolNames = (text: string) =>
  text
    .replace(/`Skill\s+(?:[\w-]+:)?([\w-]+)`/g, '`load_skill $1`')
    .replace(
      /`(Read|Grep|Glob)`/g,
      (_, name: string) => `\`${TOOL_NAMES[name]}\``,
    );

const readText = async (path: string) =>
  (await stat(path)).size <= MAX_FILE_BYTES ? readFile(path, 'utf8') : null;

/**
 * Finds the skills in a checked-out pack: `skills/<name>/SKILL.md` (the Claude Code plugin
 * layout), or a single SKILL.md at the root. Other `.md` files in a skill's folder come along as
 * supporting files.
 */
export const discoverSkills = async (root: string) => {
  const skillsDir = join(root, 'skills');
  const folders = await readdir(skillsDir, { withFileTypes: true }).then(
    (entries) =>
      entries
        .filter((entry) => entry.isDirectory())
        .map((entry) => join(skillsDir, entry.name)),
    () => [root],
  );

  const skills: (ParsedSkill & { files: Record<string, string> })[] = [];
  for (const folder of folders.slice(0, MAX_SKILLS)) {
    const text = await readText(join(folder, 'SKILL.md')).catch(() => null);
    const parsed = text && parseSkillFile(text);
    if (!parsed || skills.some((skill) => skill.name === parsed.name)) continue;

    const files: Record<string, string> = {};
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      if (
        !entry.isFile() ||
        entry.name === 'SKILL.md' ||
        !entry.name.endsWith('.md')
      ) {
        continue;
      }
      const content = await readText(join(folder, entry.name));
      if (content !== null) files[entry.name] = mapToolNames(content);
    }
    skills.push({ ...parsed, body: mapToolNames(parsed.body), files });
  }
  return skills;
};
