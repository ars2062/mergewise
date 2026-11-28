import { describe, expect, it } from 'vitest';

import type { DiffRefs, FileChange } from '../scm.type.js';
import {
  fromGitlabPosition,
  toGitlabPosition,
} from './gitlab-position.util.js';

const REFS: DiffRefs = { baseSha: 'base', startSha: 'start', headSha: 'head' };

const change = (overrides: Partial<FileChange>): FileChange => ({
  oldPath: 'src/a.ts',
  newPath: 'src/a.ts',
  isNew: false,
  isDeleted: false,
  isRenamed: false,
  isTooLarge: false,
  diff: '@@ -1,3 +1,3 @@\n keep\n-old\n+new\n same\n',
  ...overrides,
});

const SHAS = { base_sha: 'base', start_sha: 'start', head_sha: 'head' };

describe('toGitlabPosition', () => {
  const changes = [
    change({}),
    change({
      oldPath: 'src/old-name.ts',
      newPath: 'src/new-name.ts',
      isRenamed: true,
    }),
    change({
      oldPath: 'src/gone.ts',
      newPath: 'src/gone.ts',
      isDeleted: true,
      diff: '@@ -1,2 +0,0 @@\n-a\n-b\n',
    }),
  ];

  it('anchors an added line with new_line only', () => {
    expect(
      toGitlabPosition(changes, { path: 'src/a.ts', line: 2 }, REFS),
    ).toEqual({
      position_type: 'text',
      ...SHAS,
      old_path: 'src/a.ts',
      new_path: 'src/a.ts',
      new_line: 2,
    });
  });

  it('anchors a deleted line with old_line only', () => {
    expect(
      toGitlabPosition(changes, { path: 'src/a.ts', oldLine: 2 }, REFS),
    ).toMatchObject({ old_line: 2, new_line: undefined });
  });

  it('anchors an unchanged line with both line numbers', () => {
    expect(
      toGitlabPosition(changes, { path: 'src/a.ts', line: 3 }, REFS),
    ).toMatchObject({ old_line: 3, new_line: 3 });
  });

  it('keeps both paths of a renamed file and finds it by either name', () => {
    const expected = {
      old_path: 'src/old-name.ts',
      new_path: 'src/new-name.ts',
    };
    expect(
      toGitlabPosition(changes, { path: 'src/new-name.ts', line: 2 }, REFS),
    ).toMatchObject(expected);
    expect(
      toGitlabPosition(changes, { path: 'src/old-name.ts', line: 2 }, REFS),
    ).toMatchObject(expected);
  });

  it('anchors a line of a deleted file', () => {
    expect(
      toGitlabPosition(changes, { path: 'src/gone.ts', oldLine: 2 }, REFS),
    ).toMatchObject({ old_line: 2, new_path: 'src/gone.ts' });
  });

  it('returns null outside the diff', () => {
    expect(
      toGitlabPosition(changes, { path: 'src/a.ts', line: 40 }, REFS),
    ).toBeNull();
    expect(
      toGitlabPosition(changes, { path: 'src/other.ts', line: 1 }, REFS),
    ).toBeNull();
    expect(toGitlabPosition(changes, { path: 'src/a.ts' }, REFS)).toBeNull();
  });
});

describe('fromGitlabPosition', () => {
  it('reads new and old lines back into an anchor', () => {
    expect(
      fromGitlabPosition({
        position_type: 'text',
        new_path: 'src/a.ts',
        old_path: 'src/a.ts',
        new_line: 2,
        old_line: null,
      }),
    ).toEqual({ path: 'src/a.ts', line: 2 });
    expect(
      fromGitlabPosition({
        position_type: 'text',
        new_path: 'src/a.ts',
        old_path: 'src/a.ts',
        new_line: null,
        old_line: 5,
      }),
    ).toEqual({ path: 'src/a.ts', oldLine: 5 });
  });

  it('ignores missing and non-text positions', () => {
    expect(fromGitlabPosition(null)).toBeUndefined();
    expect(fromGitlabPosition({ position_type: 'image' })).toBeUndefined();
  });
});
