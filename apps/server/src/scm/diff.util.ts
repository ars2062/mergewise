import type { Anchor } from './scm.type.js';

export type DiffLine =
  | { kind: 'context'; oldLine: number; newLine: number; text: string }
  | { kind: 'added'; newLine: number; text: string }
  | { kind: 'removed'; oldLine: number; text: string };

const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

/**
 * Parses unified diff hunks into numbered lines. Uses the hunk counts to know where a hunk ends,
 * so blank context lines and a trailing newline are handled.
 */
export const parseUnifiedDiff = (diff: string): DiffLine[] => {
  const lines: DiffLine[] = [];
  let oldLine = 0;
  let newLine = 0;
  let oldLeft = 0;
  let newLeft = 0;

  for (const raw of diff.split('\n')) {
    const header = HUNK_HEADER.exec(raw);
    if (header) {
      oldLine = Number(header[1]);
      oldLeft = header[2] === undefined ? 1 : Number(header[2]);
      newLine = Number(header[3]);
      newLeft = header[4] === undefined ? 1 : Number(header[4]);
      continue;
    }
    if (oldLeft === 0 && newLeft === 0) continue;

    const marker = raw[0];
    const text = raw.slice(1);
    if (marker === '+') {
      lines.push({ kind: 'added', newLine: newLine++, text });
      newLeft--;
    } else if (marker === '-') {
      lines.push({ kind: 'removed', oldLine: oldLine++, text });
      oldLeft--;
    } else if (marker === ' ' || raw === '') {
      lines.push({
        kind: 'context',
        oldLine: oldLine++,
        newLine: newLine++,
        text,
      });
      oldLeft--;
      newLeft--;
    }
  }
  return lines;
};

/**
 * Finds the diff line an anchor points at: `line` matches added or unchanged lines, `oldLine`
 * matches deleted or unchanged lines, and both together must hit the same unchanged line.
 * @returns `undefined` when the anchor is outside the diff.
 */
export const findDiffLine = (
  lines: DiffLine[],
  anchor: Pick<Anchor, 'line' | 'oldLine'>,
) => {
  const { line, oldLine } = anchor;
  if (line === undefined && oldLine === undefined) return undefined;
  return lines.find((candidate) => {
    const candidateNew =
      candidate.kind === 'removed' ? undefined : candidate.newLine;
    const candidateOld =
      candidate.kind === 'added' ? undefined : candidate.oldLine;
    if (line !== undefined && candidateNew !== line) return false;
    if (oldLine !== undefined && candidateOld !== oldLine) return false;
    return true;
  });
};
