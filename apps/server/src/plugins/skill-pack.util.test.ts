import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  discoverSkills,
  mapToolNames,
  parseSkillFile,
} from './skill-pack.util.js';

describe('parseSkillFile', () => {
  it('reads name and a folded description from YAML front matter', () => {
    const skill = parseSkillFile(
      '---\nname: ponytail-review\ndescription: >\n  Finds what to delete.\n  One line each.\n---\n\n# Review\n\nDo it.\n',
    );
    expect(skill).toEqual({
      name: 'ponytail-review',
      description: 'Finds what to delete. One line each.',
      body: '# Review\n\nDo it.',
    });
  });

  it('returns null without a name or front matter', () => {
    expect(parseSkillFile('# no front matter')).toBeNull();
    expect(parseSkillFile('---\ndescription: x\n---\nbody')).toBeNull();
  });
});

describe('mapToolNames', () => {
  it('maps Claude Code tool names to ours and leaves prose alone', () => {
    expect(
      mapToolNames(
        'Use the `Read` tool, then `Grep`. Invoke `Skill ponytail:ponytail-review`. Read the diff carefully.',
      ),
    ).toBe(
      'Use the `read_file` tool, then `search_code`. Invoke `load_skill ponytail-review`. Read the diff carefully.',
    );
  });
});

describe('discoverSkills', () => {
  it('finds skills/*/SKILL.md with their extra markdown files', async () => {
    const root = await mkdtemp(join(tmpdir(), 'skills-'));
    await mkdir(join(root, 'skills', 'review'), { recursive: true });
    await mkdir(join(root, '.openclaw', 'skills', 'review'), {
      recursive: true,
    });
    await writeFile(
      join(root, 'skills', 'review', 'SKILL.md'),
      '---\nname: review\ndescription: Reviews.\n---\nSee `code-reviewer.md`.',
    );
    await writeFile(
      join(root, 'skills', 'review', 'code-reviewer.md'),
      'Template.',
    );
    await writeFile(join(root, 'skills', 'review', 'helper.py'), 'print(1)');
    await writeFile(
      join(root, '.openclaw', 'skills', 'review', 'SKILL.md'),
      '---\nname: review\ndescription: Copy.\n---\nCopy.',
    );

    const skills = await discoverSkills(root);
    expect(skills).toEqual([
      {
        name: 'review',
        description: 'Reviews.',
        body: 'See `code-reviewer.md`.',
        files: { 'code-reviewer.md': 'Template.' },
      },
    ]);
  });
});
