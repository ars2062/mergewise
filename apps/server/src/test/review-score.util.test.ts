import { describe, expect, it } from 'vitest';

import { planReview } from '../jobs/review-plan.util.js';
import { caseDiff, reviewCases } from './review-cases.util.js';
import { readMetrics, scoreReviews } from './review-score.util.js';

const suite = () =>
  reviewCases.map((c) => {
    const sample = (side: string) => ({
      review: {
        id: c.id + side,
        headSha: c.id,
        model: 'fixed-v1',
        jobType: 'review',
        mode: 'full',
        status: 'completed',
        inputTokens: side === 'candidate' ? 400 : 1000,
        outputTokens: 100,
        progress: {
          maxSteps: 40,
          maxTotalTokens: 60000,
          timeoutMinutes: 10,
          coverage: {
            groups: [{ files: c.files.map((f) => f.path) }],
            uncheckedFiles: [] as string[],
            crossGroupPending: false,
          },
        },
        findings: c.defects.map((id) => ({ id })),
        steps: [],
      },
      labels: Object.fromEntries(c.defects.map((id) => [id, id])),
    });
    return {
      caseId: c.id,
      baseline: sample('baseline'),
      candidate: sample('candidate'),
    };
  });

describe('review quality benchmark', () => {
  it('exercises both routes on the fixed changes', () => {
    for (const c of reviewCases) {
      const changes = c.files.map((file) => ({
        newPath: file.path,
        oldPath: file.path,
        isNew: !file.before,
        isDeleted: false,
        isRenamed: false,
        isTooLarge: false,
        diff: caseDiff(file),
      }));
      expect(
        planReview(changes, new Set(c.files.map((f) => f.path))).length > 1,
        c.id,
      ).toBe(c.large);
    }
  });
  it('counts unique known defects and computes large-case savings from totals', () => {
    const input = suite();
    input[0].candidate.review.inputTokens = 5000;
    expect(scoreReviews(input)).toMatchObject({
      blockers: [],
      candidate: {
        known: 2,
        found: 2,
        recall: 1,
        reported: 2,
        falsePositives: 0,
        repeatRate: null,
      },
      tokenTargetMet: true,
    });
  });
  it('keeps partial misses in recall and excludes incomparable token totals', () => {
    const input = suite();
    const sample = input[3].candidate;
    sample.review.status = 'partial';
    sample.review.progress.coverage.crossGroupPending = true;
    sample.review.findings = [];
    sample.labels = {};
    const report = scoreReviews(input);
    expect(report.candidate.recall).toBe(0.5);
    expect(report.largeTokenReduction).toBeNull();
    expect(report.blockers).toContain('contract quality regression');
  });
  it('blocks new false positives even when tokens fall', () => {
    const input = suite();
    input[0].candidate.review.findings.push({ id: 'extra' });
    input[0].candidate.labels.extra = 'false-positive';
    const report = scoreReviews(input);
    expect(report.candidate.falsePositiveShare).toBeCloseTo(1 / 3);
    expect(report.blockers).toContain('clean quality regression');
  });
  it('rejects missing coverage and excludes unverified baseline savings', () => {
    const input = suite();
    Reflect.deleteProperty(input[2].baseline.review.progress, 'coverage');
    Reflect.deleteProperty(input[1].candidate.review.progress, 'coverage');
    const report = scoreReviews(input);
    expect(report.largeTokenReduction).toBeNull();
    expect(report.baseline.checked).toBeNull();
    expect(report.blockers).toContain('boundary incomplete');
  });
  it('cannot infer precision from silence', () => {
    const input = suite();
    for (const pair of input) {
      pair.candidate.review.findings = [];
      pair.candidate.labels = {};
    }
    const report = scoreReviews(input);
    expect(report.candidate.falsePositiveShare).toBeNull();
    expect(report.candidate.recall).toBe(0);
  });
  it('rejects unmatched revisions, budgets, models and missing labels', () => {
    const input = suite();
    input[0].candidate.review.headSha = 'other';
    expect(() => scoreReviews(input)).toThrow(/mismatched/);
    const changed = suite();
    changed[0].candidate.review.progress.maxSteps++;
    expect(() => scoreReviews(changed)).toThrow(/limits/);
    const model = suite();
    model[1].candidate.review.model = 'other';
    expect(() => scoreReviews(model)).toThrow(/Model/);
    const labels = suite();
    labels[1].candidate.labels = {};
    expect(() => scoreReviews(labels)).toThrow(/Label/);
  });
  it('tracks full diff rereads separately from file ranges', () => {
    const diff = {
      toolName: 'get_file_diff',
      isError: false,
      output: { path: 'a', diff: 'content' },
    };
    expect(
      readMetrics([
        diff,
        diff,
        {
          toolName: 'get_review_evidence',
          isError: false,
          output: { path: 'a', excerpt: 'sample' },
        },
        {
          toolName: 'get_review_evidence',
          isError: false,
          output: { path: 'a', alreadyRead: true },
        },
        { ...diff, output: { path: 'a', alreadyRead: true } },
      ]),
    ).toMatchObject({
      evidenceReads: 1,
      diffReads: 2,
      repeatedDiffs: 1,
      lines: 0,
    });
  });
  it('counts partial overlap only for successful reads of the same path', () => {
    const read = (path: string, shownLines: string) => ({
      toolName: 'read_file',
      isError: false,
      output: { path, shownLines },
    });
    expect(
      readMetrics([
        read('a', '1-5'),
        read('a', '4-7'),
        read('b', '1-5'),
        { ...read('a', '1-5'), isError: true },
        {
          toolName: 'read_file',
          isError: false,
          output: { alreadyRead: true },
        },
      ]),
    ).toMatchObject({ lines: 14, repeated: 2 });
  });
});
