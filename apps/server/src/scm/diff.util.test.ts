import { describe, expect, it } from 'vitest';

import { findDiffLine, parseUnifiedDiff } from './diff.util.js';

const DIFF = `@@ -1,5 +1,6 @@
 import a from 'a';
-import b from 'b';
+import b from 'b2';
+import c from 'c';

 export const x = 1;
 export const y = 2;
@@ -20,3 +21,2 @@ function tail() {
   keep();
-  drop();
   end();
\\ No newline at end of file
`;

describe('parseUnifiedDiff', () => {
  it('numbers old and new lines across hunks', () => {
    const lines = parseUnifiedDiff(DIFF);
    expect(lines.slice(0, 4)).toEqual([
      { kind: 'context', oldLine: 1, newLine: 1, text: "import a from 'a';" },
      { kind: 'removed', oldLine: 2, text: "import b from 'b';" },
      { kind: 'added', newLine: 2, text: "import b from 'b2';" },
      { kind: 'added', newLine: 3, text: "import c from 'c';" },
    ]);
    expect(lines.find((l) => l.text === '  drop();')).toEqual({
      kind: 'removed',
      oldLine: 21,
      text: '  drop();',
    });
    expect(lines.at(-1)).toEqual({
      kind: 'context',
      oldLine: 22,
      newLine: 22,
      text: '  end();',
    });
  });

  it('treats an empty line inside a hunk as context', () => {
    const blank = parseUnifiedDiff(DIFF)[4];
    expect(blank).toEqual({
      kind: 'context',
      oldLine: 3,
      newLine: 4,
      text: '',
    });
  });

  it('returns nothing for an empty diff', () => {
    expect(parseUnifiedDiff('')).toEqual([]);
  });
});

describe('findDiffLine', () => {
  const lines = parseUnifiedDiff(DIFF);

  it('finds added and context lines by new line number', () => {
    expect(findDiffLine(lines, { line: 3 })?.kind).toBe('added');
    expect(findDiffLine(lines, { line: 5 })).toMatchObject({
      kind: 'context',
      oldLine: 4,
    });
  });

  it('finds deleted lines by old line number', () => {
    expect(findDiffLine(lines, { oldLine: 21 })).toMatchObject({
      kind: 'removed',
      text: '  drop();',
    });
  });

  it('returns undefined for lines outside the diff', () => {
    expect(findDiffLine(lines, { line: 10 })).toBeUndefined();
    expect(findDiffLine(lines, { oldLine: 2, line: 2 })).toBeUndefined();
    expect(findDiffLine(lines, {})).toBeUndefined();
  });
});
