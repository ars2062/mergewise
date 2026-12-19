import type { ReviewCoverage } from '@mergewise/shared';

import { redactSecrets, wrapUntrusted } from './model-input.util.js';
import type { ReviewReport } from './tools/review-report.tool.js';

export type ReviewNotes = {
  open: { files: string[]; questions: string[] }[];
};

export const REVIEW_CONTEXT_PAGE_SIZE = 4096;

/** A bounded view of checkpoint data, independent of model-generated summaries. */
export const reviewContext = (
  coverage: ReviewCoverage,
  notes: ReviewNotes,
  report: ReviewReport,
  offset = 0,
) => {
  const state = {
    openQuestions: notes.open,
    recordedFindings: report.findings.map(({ anchor, tag, text }) => ({
      ...anchor,
      tag,
      text: redactSecrets(text).slice(0, 160),
    })),
    unchecked: coverage.uncheckedFiles,
    completedGroups: coverage.groups.map((group) => group.files),
    carriedGroups: coverage.carriedGroups?.map((group) => group.files),
    inspected: coverage.inspections.map(({ path, diffRead, ranges }) => ({
      path,
      diff: diffRead || undefined,
      lines: ranges.length
        ? ranges.map(({ start, end }) => [start, end])
        : undefined,
    })),
  };
  const data = JSON.stringify(state, (_, value) =>
    typeof value === 'string' ? redactSecrets(value) : value,
  );
  const end = offset + REVIEW_CONTEXT_PAGE_SIZE;
  const next = end < data.length ? end : null;
  return {
    context: wrapUntrusted('review progress', data.slice(offset, end)),
    next,
  };
};
