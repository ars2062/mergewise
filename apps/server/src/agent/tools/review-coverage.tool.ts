import type { ReviewCoverage, ReviewGroup } from '@mergewise/shared';
import { tool } from 'ai';
import { z } from 'zod';

import {
  type DiffSnapshot,
  type FileChange,
  parseUnifiedDiff,
} from '../../scm/index.js';
import type { AgentStepRecord } from '../agent.service.js';
import { redactSecrets } from '../model-input.util.js';
import {
  REVIEW_CONTEXT_PAGE_SIZE,
  reviewContext,
  type ReviewNotes,
} from '../review-context.util.js';
import {
  FINALIZE_AFTER,
  reviewGuidance,
  visibleReads,
} from '../review-loop.util.js';
import { createReviewEvidenceTools } from './review-evidence.tool.js';
import type { ReviewReport } from './review-report.tool.js';

type Inspection = ReviewCoverage['inspections'][number];

const mergeRange = (inspection: Inspection, start: number, end: number) => {
  if (
    start > end ||
    inspection.ranges.some((range) => range.start <= start && range.end >= end)
  )
    return false;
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
  return true;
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
  report: ReviewReport,
  carriedGroups: ReviewGroup[],
  previous?: ReviewCoverage,
) => {
  const notes: ReviewNotes = { open: [] };
  const carried = new Set(carriedGroups.flatMap((group) => group.files));
  const scope = new Set(
    snapshot.changes
      .map((change) => change.newPath)
      .filter((path) => !carried.has(path)),
  );
  const { headSha, baseSha } = snapshot.diffRefs;
  const coverage: ReviewCoverage = previous ?? {
    carriedGroups,
    headSha,
    baseSha,
    inspections: [],
    groups: [],
  };
  if ((coverage.stalledSteps ?? 0) >= FINALIZE_AFTER) coverage.stalledSteps = 0;
  const changes = new Map(
    snapshot.changes.map((change) => [change.newPath, change]),
  );
  const completed = new Set(coverage.groups.flatMap((group) => group.files));
  const evidence = new Map(
    coverage.inspections.map((item) => [item.path, item]),
  );

  let visible = visibleReads([]);
  const supportCalls = new Set<string>();
  const prepare = (
    messages: import('ai').ModelMessage[],
    system: string,
    recovering: boolean,
  ) => {
    visible = visibleReads(messages);
    if (recovering) {
      const { context, next } = reviewContext(coverage, notes, report);
      system +=
        '\n\nContinue from saved review progress. Only completed groups are finished. Address open questions before completing related files. Do not repeat recorded findings. Retrieve exact evidence only when needed.\n' +
        context;
      if (next !== null)
        system +=
          '\nMore progress is available through get_review_progress at offset ' +
          next +
          '.';
    }
    return reviewGuidance(coverage.stalledSteps ?? 0, system);
  };
  const record = (records: AgentStepRecord[]) => {
    let progressed = false;
    for (const step of records) {
      if (
        step.isError ||
        step.toolName === 'get_review_progress' ||
        !step.toolName ||
        (step.output &&
          typeof step.output === 'object' &&
          'alreadyRead' in step.output)
      )
        continue;
      if (step.toolName === 'complete_review_task') {
        const { files, dependencies } = step.input as ReviewGroup;
        coverage.groups.push({
          files,
          dependencies,
          stepNumber: step.stepNumber,
        });
        progressed = true;
        continue;
      }
      if (step.toolName !== 'read_file' && step.toolName !== 'get_file_diff') {
        const results =
          step.toolName === 'search_code' && Array.isArray(step.output)
            ? step.output
            : [step.input];
        for (const result of results) {
          const key = JSON.stringify([step.toolName, result]);
          if (!supportCalls.has(key)) progressed = true;
          supportCalls.add(key);
        }
        continue;
      }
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
          !item.diffRead &&
          change &&
          !change.isTooLarge &&
          parseUnifiedDiff(change.diff).some((line) => line.kind !== 'context')
        ) {
          item.diffRead = true;
          progressed = true;
        }
      } else {
        const [start, end] = shownLines.split('-').map(Number);
        item.totalLines = totalLines;
        if (mergeRange(item, start, end)) progressed = true;
      }
    }
    coverage.uncheckedFiles = [...scope].filter((path) => !completed.has(path));
    if (records.length)
      coverage.stalledSteps = progressed ? 0 : (coverage.stalledSteps ?? 0) + 1;
    return coverage;
  };

  let assigned: ReadonlySet<string> | undefined;
  const complete = tool({
    description:
      'Mark related changed files reviewed after inspecting their changes in earlier steps. Use current paths. Report findings separately.',
    inputSchema: z.object({
      files: z.array(z.string().min(1)).min(1),
      dependencies: z
        .array(z.string().min(1))
        .optional()
        .describe(
          'Repository paths whose changes would require reviewing this group again, including shared code outside the diff.',
        ),
      checks: z.array(z.string().trim().min(1)).min(1),
      summary: z.string().trim().min(1).max(1000),
      remainingQuestions: z
        .array(z.string().trim().min(1).max(500))
        .max(10)
        .default([]),
    }),
    execute: async ({ files, remainingQuestions }) => {
      if (assigned && files.some((file) => !assigned?.has(file)))
        return {
          error: 'Complete only the files assigned to this conversation.',
        };
      if (
        new Set(files).size !== files.length ||
        files.some((path) => completed.has(path))
      )
        return {
          error: 'Submit each file once. Omit previously completed files.',
        };
      if (remainingQuestions.length && files.every((path) => scope.has(path))) {
        const existing = notes.open.find(
          (item) =>
            item.files.length === files.length &&
            item.files.every((path) => files.includes(path)),
        );
        const questions = remainingQuestions.map(redactSecrets);
        if (existing)
          existing.questions = [
            ...new Set([...existing.questions, ...questions]),
          ];
        else notes.open.push({ files, questions });
        return {
          error: 'Questions saved. Resolve them before completing this group.',
        };
      }
      const missing = files.filter((path) => {
        const change = changes.get(path);
        return (
          !scope.has(path) || !change || !inspected(change, evidence.get(path))
        );
      });
      if (missing.length)
        return {
          error:
            'Missing change evidence. Check current paths and inspect the relevant diffs.',
          missing,
        };
      for (const path of files) completed.add(path);
      notes.open = notes.open.filter((item) =>
        item.files.some((path) => !completed.has(path)),
      );
      return { completed: files.length };
    },
  });
  const progress = tool({
    description:
      'Read the next page of saved progress when the review context is truncated. Use the supplied offset.',
    inputSchema: z.object({
      offset: z
        .number()
        .int()
        .nonnegative()
        .multipleOf(REVIEW_CONTEXT_PAGE_SIZE),
    }),
    execute: async ({ offset }) =>
      reviewContext(coverage, notes, report, offset),
  });
  return {
    scope,
    verificationTools: () =>
      createReviewEvidenceTools(snapshot, coverage, report, () => visible),
    assign: (files: string[], reset: boolean) => {
      assigned = new Set(files);
      if (reset) coverage.stalledSteps = 0;
      supportCalls.clear();
    },
    record,
    complete,
    prepare,
    notes,
    progress,
    visible: () => visible,
  };
};
