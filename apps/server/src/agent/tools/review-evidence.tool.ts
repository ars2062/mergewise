import type { ReviewCoverage } from '@mergewise/shared';
import { tool, type ToolSet } from 'ai';
import { z } from 'zod';

import type { DiffSnapshot } from '../../scm/index.js';
import {
  formatDiff,
  redactSecrets,
  wrapUntrusted,
} from '../model-input.util.js';
import type { visibleReads } from '../review-loop.util.js';
import type { ReviewReport } from './review-report.tool.js';

const MAX_BYTES = 4096;
const RADIUS = 4;

/** Selects whole numbered lines from the same redacted diff shown during investigation. */
const excerpt = (lines: string[], anchors: string[]) => {
  const indices = new Set<number>();
  for (const anchor of anchors) {
    const center = lines.findIndex((line) => line.startsWith(anchor + ' '));
    if (center < 0) return null;
    for (
      let i = Math.max(0, center - RADIUS);
      i <= Math.min(lines.length - 1, center + RADIUS);
      i++
    )
      indices.add(i);
  }
  const output: string[] = [];
  let previous = -1;
  for (const index of [...indices].sort((a, b) => a - b)) {
    if (index > previous + 1) output.push('⋮');
    output.push(lines[index]);
    previous = index;
  }
  if (previous < lines.length - 1) output.push('⋮');
  const text = output.join('\n');
  if (!indices.size || Buffer.byteLength(text) > MAX_BYTES) return null;
  return {
    excerpt: wrapUntrusted('reviewed diff', text),
    omittedLines: lines.length - indices.size,
  };
};

/** Reconstructs evidence only for completed groups with a confirmed diff inspection on this revision. */
export const createReviewEvidenceTools = (
  snapshot: DiffSnapshot,
  coverage: ReviewCoverage,
  report: ReviewReport,
  visible: () => ReturnType<typeof visibleReads>,
): ToolSet => {
  const { headSha, baseSha } = snapshot.diffRefs;
  if (coverage.headSha !== headSha || coverage.baseSha !== baseSha) return {};
  const unchecked = new Set(coverage.uncheckedFiles);
  const read = new Set(
    coverage.inspections.filter((i) => i.diffRead).map((i) => i.path),
  );
  const groups = new Map(
    coverage.groups.flatMap((group) =>
      group.files.map((path) => [path, group] as const),
    ),
  );
  const changes = new Map(
    snapshot.changes
      .filter(
        (c) =>
          !unchecked.has(c.newPath) &&
          !c.isTooLarge &&
          c.diff &&
          read.has(c.newPath) &&
          groups.has(c.newPath),
      )
      .map((c) => [c.newPath, c]),
  );
  if (!changes.size) return {};
  return {
    get_review_evidence: tool({
      description:
        'Read reviewed diff windows near a finding or first changes. Select line or oldLine for another change. Use get_file_diff for omitted lines.',
      inputSchema: z.object({
        path: z.string().min(1),
        line: z.number().int().positive().optional(),
        oldLine: z.number().int().positive().optional(),
      }),
      execute: async ({ path, line, oldLine }) => {
        const change = changes.get(path);
        const group = groups.get(path);
        if (!change || !group)
          return {
            error:
              'No verified diff for this path. Use get_file_diff or read_file.',
          };
        if (line && oldLine) return { error: 'Select either line or oldLine.' };
        const lines = redactSecrets(formatDiff(change.diff)).split('\n');
        const anchors: string[] = [];
        if (line) anchors.push('+' + line);
        else if (oldLine) anchors.push('-' + oldLine);
        else {
          const finding = report.findings.find(
            (f) => f.anchor?.path === path,
          )?.anchor;

          for (const [sign, number] of [
            ['+', finding?.line],
            ['-', finding?.oldLine],
          ] as const) {
            const preferred = number ? sign + number : null;
            const first = lines.find((row) => row.startsWith(sign));
            if (first)
              anchors.push(
                preferred &&
                  lines.some((row) => row.startsWith(preferred + ' '))
                  ? preferred
                  : first.split(' ', 1)[0],
              );
          }
        }
        const { diffs, excerpts } = visible();
        if (
          diffs.has(path) ||
          (anchors.length &&
            anchors.every((anchor) =>
              excerpts.has(JSON.stringify([path, anchor])),
            ))
        )
          return {
            path,
            alreadyRead: true,
            message: 'Use the prior evidence or request a different range.',
          };
        const result = excerpt(lines, anchors);
        if (!result)
          return {
            error:
              'No bounded excerpt for that change. Use get_file_diff or read_file.',
          };
        const dependencies = group.dependencies ?? [];
        const paths = dependencies
          .filter((dep) => dep.length <= 256)
          .slice(0, 8);
        return {
          path,
          anchors,
          step: group.stepNumber,
          ...result,
          ...(dependencies.length && {
            dependencies: wrapUntrusted(
              'recorded dependencies',
              JSON.stringify(paths),
            ),
            omittedDependencies: dependencies.length - paths.length,
          }),
        };
      },
    }),
  };
};
