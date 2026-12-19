import type { ReviewCoverage, ReviewGroup } from '@mergewise/shared';

import type { DiffSnapshot } from '../scm/index.js';

/** Reuses only whole groups whose files and recorded dependencies remain unchanged. */
export const carriedReviewGroups = (
  snapshot: DiffSnapshot,
  previous: ReviewCoverage,
  changedPaths: string[],
): ReviewGroup[] => {
  const current = new Set(snapshot.changes.map((change) => change.newPath));
  const affected = new Set([
    ...changedPaths,
    ...(previous.uncheckedFiles ?? []),
    ...(previous.crossGroupPending
      ? previous.groups.flatMap((group) => group.files)
      : []),
  ]);
  const groups = [...(previous.carriedGroups ?? []), ...previous.groups];
  const dependents = new Map<string, ReviewGroup[]>();
  for (const group of groups) {
    for (const file of group.files) if (!current.has(file)) affected.add(file);
    for (const path of [...group.files, ...(group.dependencies ?? [])]) {
      const entries = dependents.get(path) ?? [];
      entries.push(group);
      dependents.set(path, entries);
    }
  }
  const invalidated = new Set<ReviewGroup>();
  for (const path of affected) {
    for (const group of dependents.get(path) ?? []) {
      if (invalidated.has(group)) continue;
      invalidated.add(group);
      for (const file of group.files) affected.add(file);
    }
  }
  return groups
    .filter((group) => !invalidated.has(group))
    .map(({ files, dependencies }) => ({ files, dependencies }));
};
