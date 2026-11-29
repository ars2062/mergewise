import { createHash } from 'node:crypto';

import { REVIEW_TAG_NAMES, type ReviewTag } from '@mergewise/shared';

import {
  type Anchor,
  type FileChange,
  findDiffLine,
  parseUnifiedDiff,
} from '../scm/index.js';

const TAGGED = /^\s*([a-z]+):\s*([\s\S]*)$/i;

/**
 * Splits `tag: text` into its parts.
 * @returns `null` when the text has no known tag or nothing after it.
 */
export const parseTaggedText = (value: string) => {
  const match = TAGGED.exec(value);
  const tag = match?.[1].toLowerCase() as ReviewTag | undefined;
  const text = match?.[2].trim();
  if (!tag || !text || !REVIEW_TAG_NAMES.includes(tag)) return null;
  return { tag, text };
};

const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * Identifies a finding across reviews: same place, same tag, same words.
 */
export const findingFingerprint = (
  anchor: Anchor | null,
  tag: ReviewTag,
  text: string,
) =>
  createHash('sha256')
    .update(
      [
        anchor?.path ?? '',
        anchor?.line ?? '',
        anchor?.oldLine ?? '',
        tag,
        normalize(text),
      ].join('\u0000'),
    )
    .digest('hex');

/**
 * Checks that an anchor points at a line of the MR diff.
 * @returns `null` when it does, otherwise a message the model can act on.
 */
export const checkAnchor = (changes: FileChange[], anchor: Anchor) => {
  const change = changes.find(
    (item) => item.newPath === anchor.path || item.oldPath === anchor.path,
  );
  if (!change) {
    return `${anchor.path} is not changed in this MR. Anchor to a changed file, or leave out path for a general note.`;
  }
  if (anchor.line === undefined && anchor.oldLine === undefined) {
    return 'An anchor with a path needs line or oldLine.';
  }
  if (!findDiffLine(parseUnifiedDiff(change.diff), anchor)) {
    const which =
      anchor.line === undefined
        ? `old line ${anchor.oldLine}`
        : `line ${anchor.line}`;
    return `${which} of ${anchor.path} is not in the diff. Use a line number shown by get_file_diff: the right column (line) for added or unchanged lines, the left (oldLine) for deleted ones.`;
  }
  return null;
};

const SEVERITY = Object.fromEntries(
  REVIEW_TAG_NAMES.map((tag, index) => [tag, index]),
) as Record<ReviewTag, number>;

/**
 * Keeps at most `limit` findings, most severe tags first (ties keep their order), and returns
 * the kept ones in their original order.
 */
export const selectFindingsToPost = <T extends { tag: ReviewTag }>(
  findings: T[],
  limit: number,
) => {
  const ranked = findings
    .map((finding, index) => ({ finding, index }))
    .sort(
      (a, b) =>
        SEVERITY[a.finding.tag] - SEVERITY[b.finding.tag] || a.index - b.index,
    );
  const kept = new Set(ranked.slice(0, limit).map((item) => item.index));
  return {
    keep: findings.filter((_, index) => kept.has(index)),
    drop: findings.filter((_, index) => !kept.has(index)),
  };
};
