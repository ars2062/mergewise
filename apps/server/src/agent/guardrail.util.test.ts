import { describe, expect, it } from 'vitest';

import type { FileChange } from '../scm/index.js';
import {
  checkAnchor,
  findingFingerprint,
  parseTaggedText,
  selectFindingsToPost,
} from './guardrail.util.js';

describe('parseTaggedText', () => {
  it('splits the tag from the text', () => {
    expect(parseTaggedText('bug: this crashes on null')).toEqual({
      tag: 'bug',
      text: 'this crashes on null',
    });
    expect(parseTaggedText('  Nit:  rename x')).toEqual({
      tag: 'nit',
      text: 'rename x',
    });
  });

  it('rejects untagged text, unknown tags and an empty text', () => {
    expect(parseTaggedText('this crashes')).toBeNull();
    expect(parseTaggedText('issue: this crashes')).toBeNull();
    expect(parseTaggedText('bug:   ')).toBeNull();
  });
});

describe('findingFingerprint', () => {
  it('ignores case, spacing and punctuation', () => {
    const anchor = { path: 'a.ts', line: 3 };
    expect(findingFingerprint(anchor, 'bug', 'Null check is missing!')).toBe(
      findingFingerprint(anchor, 'bug', 'null   check is missing'),
    );
  });

  it('differs by line and tag', () => {
    const text = 'null check is missing';
    const base = findingFingerprint({ path: 'a.ts', line: 3 }, 'bug', text);
    expect(findingFingerprint({ path: 'a.ts', line: 4 }, 'bug', text)).not.toBe(
      base,
    );
    expect(findingFingerprint({ path: 'a.ts', line: 3 }, 'nit', text)).not.toBe(
      base,
    );
    expect(findingFingerprint(null, 'bug', text)).not.toBe(base);
  });
});

describe('checkAnchor', () => {
  const changes: FileChange[] = [
    {
      oldPath: 'src/a.ts',
      newPath: 'src/a.ts',
      isNew: false,
      isDeleted: false,
      isRenamed: false,
      isTooLarge: false,
      diff: '@@ -1,2 +1,2 @@\n keep\n-old\n+new\n',
    },
  ];

  it('accepts lines in the diff', () => {
    expect(checkAnchor(changes, { path: 'src/a.ts', line: 2 })).toBeNull();
    expect(checkAnchor(changes, { path: 'src/a.ts', oldLine: 2 })).toBeNull();
  });

  it('explains what is wrong otherwise', () => {
    expect(checkAnchor(changes, { path: 'src/b.ts', line: 1 })).toMatch(
      /not changed in this MR/,
    );
    expect(checkAnchor(changes, { path: 'src/a.ts', line: 9 })).toMatch(
      /line 9 of src\/a.ts is not in the diff.*[+]N.*M:N.*line N.*-N.*oldLine N/,
    );
    expect(checkAnchor(changes, { path: 'src/a.ts' })).toMatch(
      /needs line or oldLine/,
    );
  });
});

describe('selectFindingsToPost', () => {
  it('keeps the most severe findings up to the limit, in their original order', () => {
    const findings = [
      { id: 'n1', tag: 'nit' },
      { id: 'b1', tag: 'bug' },
      { id: 'q1', tag: 'question' },
      { id: 's1', tag: 'suggested' },
      { id: 'b2', tag: 'bug' },
    ] as const;
    const { keep, drop } = selectFindingsToPost([...findings], 3);
    expect(keep.map((f) => f.id)).toEqual(['b1', 's1', 'b2']);
    expect(drop.map((f) => f.id)).toEqual(['n1', 'q1']);
  });
});
