import type { ReviewCoverage } from '@mergewise/shared';
import { tool } from 'ai';
import { z } from 'zod';

import {
  type DiffSnapshot,
  type FileChange,
  parseUnifiedDiff,
} from '../../scm/index.js';
import type { AgentStepRecord } from '../agent.service.js';

type Inspection = ReviewCoverage['inspections'][number];

const mergeRange = (inspection: Inspection, start: number, end: number) => {
  if (start > end) return;
  const ranges = [...inspection.ranges, { start, end }].sort(
    (a, b) => a.start - b.start,
  );
  inspection.ranges = [];
  for (const range of ranges) {
    const last = inspection.ranges.at(-1);
    if (last && last.end + 1 >= range.start)
      last.end = Math.max(last.end, range.end);
    else inspection.ranges.push(range);
  }
};

const inspected = (change: FileChange, evidence?: Inspection) => {
  if (!evidence) return false;
  if (evidence.diffRead) return true;
  if (change.isDeleted) return false;
  const lines = parseUnifiedDiff(change.diff);
  if (!lines.length || change.isTooLarge) {
    const first = evidence.ranges[0];
    return (
      change.isNew && first?.start === 1 && first.end === evidence.totalLines
    );
  }
  return (
    lines.some((line) => line.kind === 'added') &&
    lines.every(
      (line) =>
        line.kind === 'context' ||
        (line.kind === 'added' &&
          evidence.ranges.some(
            ({ start, end }) => start <= line.newLine && line.newLine <= end,
          )),
    )
  );
};

/** Tracks evidence from finished steps and checks group claims against this revision. */
export const createReviewCoverage = (
  snapshot: DiffSnapshot,
  previous?: ReviewCoverage,
) => {
  const { headSha, baseSha } = snapshot.diffRefs;
  const coverage: ReviewCoverage = previous ?? {
    headSha,
    baseSha,
    inspections: [],
    groups: [],
  };
  const changes = new Map(
    snapshot.changes.map((change) => [change.newPath, change]),
  );
  const completed = new Set(coverage.groups.flatMap((group) => group.files));
  const evidence = new Map(
    coverage.inspections.map((item) => [item.path, item]),
  );

  const record = (records: AgentStepRecord[]) => {
    for (const step of records) {
      if (step.isError) continue;
      if (step.toolName === 'complete_review_task') {
        const { files } = step.input as { files: string[] };
        coverage.groups.push({ files, stepNumber: step.stepNumber });
        continue;
      }
      if (step.toolName !== 'read_file' && step.toolName !== 'get_file_diff')
        continue;
      const { path, shownLines, totalLines } = step.output as {
        path: string;
        shownLines: string;
        totalLines: number;
      };
      const change =
        step.toolName === 'get_file_diff'
          ? snapshot.changes.find(
              (c) => c.newPath === path || c.oldPath === path,
            )
          : undefined;
      const key = change?.newPath ?? path;
      let item = evidence.get(key);
      if (!item) {
        item = { path: key, diffRead: false, ranges: [] };
        coverage.inspections.push(item);
        evidence.set(key, item);
      }
      if (step.toolName === 'get_file_diff') {
        if (
          change &&
          !change.isTooLarge &&
          parseUnifiedDiff(change.diff).some((line) => line.kind !== 'context')
        )
          item.diffRead = true;
      } else {
        const [start, end] = shownLines.split('-').map(Number);
        item.totalLines = totalLines;
        mergeRange(item, start, end);
      }
    }
    return coverage;
  };

  const complete = tool({
    description:
      'Mark related changed files reviewed after inspecting their changes in earlier steps. Use current paths. Report findings separately.',
    inputSchema: z.object({
      files: z.array(z.string().min(1)).min(1),
      checks: z.array(z.string().trim().min(1)).min(1),
      summary: z.string().trim().min(1).max(1000),
      remainingQuestions: z.array(z.string().trim().min(1)).default([]),
    }),
    execute: async ({ files, remainingQuestions }) => {
      if (remainingQuestions.length)
        return {
          error: 'Resolve outstanding questions before completing this group.',
        };
      if (
        new Set(files).size !== files.length ||
        files.some((path) => completed.has(path))
      )
        return {
          error: 'Submit each file once. Omit previously completed files.',
        };
      const missing = files.filter((path) => {
        const change = changes.get(path);
        return !change || !inspected(change, evidence.get(path));
      });
      if (missing.length)
        return {
          error:
            'Missing change evidence. Check current paths and inspect the relevant diffs.',
          missing,
        };
      for (const path of files) completed.add(path);
      return { completed: files.length };
    },
  });
  return { record, complete };
};
