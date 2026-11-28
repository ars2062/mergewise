import { findDiffLine, parseUnifiedDiff } from '../diff.util.js';
import type { Anchor, DiffRefs, FileChange } from '../scm.type.js';

/** GitLab's text position for diff notes and draft notes. */
export type GitlabPosition = {
  position_type: 'text';
  base_sha: string;
  start_sha: string;
  head_sha: string;
  old_path: string;
  new_path: string;
  old_line?: number;
  new_line?: number;
};

/** Position as GitLab returns it on notes; only the fields we read. */
export type GitlabPositionResponse = {
  position_type: string;
  new_path?: string;
  old_path?: string;
  new_line?: number | null;
  old_line?: number | null;
};

/**
 * Turns an anchor into a GitLab position. Added lines get `new_line`, deleted lines `old_line`,
 * unchanged lines both (GitLab rejects an unchanged line with only one of them).
 * @returns `null` when the file isn't in the MR or the line isn't in its diff.
 */
export const toGitlabPosition = (
  changes: FileChange[],
  anchor: Anchor,
  refs: DiffRefs,
): GitlabPosition | null => {
  const change = changes.find(
    (item) => item.newPath === anchor.path || item.oldPath === anchor.path,
  );
  if (!change) return null;
  const line = findDiffLine(parseUnifiedDiff(change.diff), anchor);
  if (!line) return null;
  return {
    position_type: 'text',
    base_sha: refs.baseSha,
    start_sha: refs.startSha,
    head_sha: refs.headSha,
    old_path: change.oldPath,
    new_path: change.newPath,
    old_line: line.kind === 'added' ? undefined : line.oldLine,
    new_line: line.kind === 'removed' ? undefined : line.newLine,
  };
};

/**
 * Reads the anchor back from a note's position. Unchanged lines come back as `line` only.
 */
export const fromGitlabPosition = (
  position: GitlabPositionResponse | null | undefined,
): Anchor | undefined => {
  if (position?.position_type !== 'text') return undefined;
  if (position.new_line && position.new_path) {
    return { path: position.new_path, line: position.new_line };
  }
  if (position.old_line && position.old_path) {
    return { path: position.old_path, oldLine: position.old_line };
  }
  return undefined;
};
