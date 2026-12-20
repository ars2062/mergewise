import {
  FINDING_CATEGORIES,
  type FindingCategory,
  type ReviewTag,
} from '@mergewise/shared';
import { tool } from 'ai';
import { z } from 'zod';

import type { Anchor, DiffSnapshot } from '../../scm/index.js';
import {
  checkAnchor,
  findingFingerprint,
  parseTaggedText,
} from '../guardrail.util.js';
import { diffContext } from '../model-input.util.js';

export type CollectedFinding = {
  category: FindingCategory;
  tag: ReviewTag;
  text: string;
  anchor: Anchor | null;
  context: string | null;
  fingerprint: string;
};

export type ReviewReport = {
  findings: CollectedFinding[];
  summary: string | null;
};

export type ReviewReportContext = {
  snapshot: DiffSnapshot;
  /** Fingerprints of comments the bot already made on this MR. */
  knownFingerprints: Set<string>;
  report: ReviewReport;
  scope?: ReadonlySet<string>;
};

/**
 * `add_finding` and `finish_review`. Guardrails run here, in code: a tag is required, the anchor
 * must be a diff line, and a point already made (same fingerprint) is refused. Refusals are
 * returned to the model as `{ error }` so it can correct itself.
 */
export const createReviewReportTools = (context: ReviewReportContext) => {
  const { snapshot, knownFingerprints, report } = context;

  return {
    add_finding: tool({
      description:
        'Records one review comment. `comment` starts with its tag (bug:, suggested:, question: or nit:). Give path plus line (added or unchanged line) or oldLine (deleted line) from get_file_diff; leave out path for a note about the MR as a whole.',
      inputSchema: z.object({
        category: z.enum(FINDING_CATEGORIES),
        comment: z.string().min(3).max(10_000),
        path: z.string().optional(),
        line: z.number().int().positive().optional(),
        oldLine: z.number().int().positive().optional(),
      }),
      execute: async ({ category, comment, path, line, oldLine }) => {
        const tagged = parseTaggedText(comment);
        if (!tagged) {
          return {
            error:
              'The comment must start with a tag: bug:, suggested:, question: or nit:.',
          };
        }
        const anchor: Anchor | null = path ? { path, line, oldLine } : null;
        if (anchor) {
          if (context.scope && !context.scope.has(anchor.path))
            return {
              error: 'Use the current path of a file in this review scope.',
            };
          const problem = checkAnchor(snapshot.changes, anchor);
          if (problem) return { error: problem };
        }
        const fingerprint = findingFingerprint(anchor, tagged.tag, tagged.text);
        if (
          knownFingerprints.has(fingerprint) ||
          report.findings.some((f) => f.fingerprint === fingerprint)
        ) {
          return { error: 'This point was already made on this MR. Skip it.' };
        }
        knownFingerprints.add(fingerprint);
        const change =
          anchor &&
          snapshot.changes.find(
            (c) => c.newPath === anchor.path || c.oldPath === anchor.path,
          );
        report.findings.push({
          category,
          tag: tagged.tag,
          text: tagged.text,
          anchor,
          context: change ? diffContext(change.diff, anchor) : null,
          fingerprint,
        });
        return { recorded: report.findings.length };
      },
    }),

    finish_review: tool({
      description: 'Ends the review. Call it once, after the last add_finding.',
      inputSchema: z.object({
        summary: z
          .string()
          .trim()
          .min(1)
          .max(500)
          .describe('One line on what the MR does and how it looks.'),
      }),
      execute: async ({ summary }) => {
        report.summary = summary;
        return { done: true };
      },
    }),
  };
};
