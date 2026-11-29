import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

import type { SkillMode } from '@mergewise/shared';
import type { DataSource } from 'typeorm';

import { Plugin } from '../db/entities/plugin.entity.js';
import { Skill } from '../db/entities/skill.entity.js';
import { fetchGitRef } from './git.service.js';
import { discoverSkills } from './skill-pack.util.js';

export type InstallSkillPackOptions = {
  gitUrl: string;
  ref: string;
  /** Only these skills, with their starting mode; omit to take all as `on_demand`. */
  skills?: Record<string, SkillMode>;
};

const packName = async (dir: string, gitUrl: string) => {
  const manifest = await readFile(
    join(dir, '.claude-plugin', 'plugin.json'),
    'utf8',
  )
    .then((text) => JSON.parse(text) as { name?: unknown })
    .catch(() => null);
  if (typeof manifest?.name === 'string' && manifest.name.trim()) {
    return manifest.name.trim();
  }
  return basename(gitUrl.replace(/\/+$/, '')).replace(/\.git$/, '');
};

/**
 * Installs or updates a skill pack from git: fetches the ref, pins its commit, and stores each
 * skill's text in the database. Updating keeps the modes of skills that still exist.
 * @throws When git fails or the repo has no skills.
 */
export const installSkillPack = async (
  dataSource: DataSource,
  options: InstallSkillPackOptions,
) => {
  const { dir, sha, cleanup } = await fetchGitRef(options.gitUrl, options.ref);
  try {
    const found = await discoverSkills(dir);
    const wanted = options.skills
      ? found.filter((skill) => skill.name in options.skills!)
      : found;
    if (wanted.length === 0) {
      throw new Error('No skills found (expected skills/<name>/SKILL.md).');
    }
    const name = await packName(dir, options.gitUrl);

    return await dataSource.transaction(async (manager) => {
      const plugins = manager.getRepository(Plugin);
      const skills = manager.getRepository(Skill);
      const existing = await plugins.findOneBy({ name });
      if (existing && existing.kind !== 'skill-pack') {
        throw new Error(`A code plugin named ${name} is already installed.`);
      }
      const plugin = await plugins.save({
        ...existing,
        kind: 'skill-pack',
        name,
        source: options.gitUrl,
        ref: options.ref,
        pinned: sha,
      });
      const previous = await skills.findBy({ pluginId: plugin.id });
      const keep = new Set(wanted.map((skill) => skill.name));
      await skills.remove(previous.filter((skill) => !keep.has(skill.name)));
      for (const skill of wanted) {
        const old = previous.find((item) => item.name === skill.name);
        await skills.save({
          ...old,
          pluginId: plugin.id,
          name: skill.name,
          description: skill.description,
          body: skill.body,
          files: skill.files,
          mode: old?.mode ?? options.skills?.[skill.name] ?? 'on_demand',
        });
      }
      return plugin;
    });
  } finally {
    await cleanup();
  }
};
