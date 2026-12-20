import type { ReviewCoverage } from '@mergewise/shared';
import { describe, expect, it } from 'vitest';

import type { DiffSnapshot } from '../../scm/index.js';
import { visibleReads } from '../review-loop.util.js';
import { createReviewEvidenceTools } from './review-evidence.tool.js';
import type { ReviewReport } from './review-report.tool.js';

const path = 'src/caller.ts';
const snapshot: DiffSnapshot = {
  diffRefs: { headSha: 'head', baseSha: 'base', startSha: 'start' },
  changes: [
    {
      newPath: path,
      oldPath: path,
      isNew: false,
      isDeleted: false,
      isRenamed: false,
      isTooLarge: false,
      diff: [
        '@@ -1,2 +1,30 @@',
        '-removed',
        '-old',
        ...Array.from({ length: 30 }, (_, i) => '+line ' + (i + 1)),
      ].join('\n'),
    },
  ],
};
const coverage: ReviewCoverage = {
  headSha: 'head',
  baseSha: 'base',
  groups: [{ files: [path], stepNumber: 4, dependencies: ['src/api.ts'] }],
  inspections: [{ path, diffRead: true, ranges: [] }],
};
const report: ReviewReport = { findings: [], summary: null };
const tools = (changes: Partial<ReviewCoverage> = {}) =>
  createReviewEvidenceTools(snapshot, { ...coverage, ...changes }, report, () =>
    visibleReads([]),
  );

describe('cross-group evidence', () => {
  it('excludes stale, carried, unchecked and read-only inspections', () => {
    for (const changes of [
      { headSha: 'other' },
      { baseSha: 'other' },
      { groups: [] },
      { uncheckedFiles: [path] },
      { groups: [], carriedGroups: [{ files: [path] }] },
      { inspections: [] },
      {
        inspections: [
          { path, diffRead: false, ranges: [{ start: 1, end: 30 }] },
        ],
      },
    ]) {
      expect(tools(changes)).toEqual({});
    }
  });
  it('returns short numbered windows with provenance and supports exact line selection', async () => {
    const read = tools().get_review_evidence.execute!;
    const options = { toolCallId: 'one', context: undefined, messages: [] };
    expect(await read({ path }, options)).toMatchObject({
      path,
      anchors: ['+1', '-1'],
      step: 4,
      dependencies: expect.stringContaining('src/api.ts'),
      excerpt: expect.stringContaining('-1 removed\n-2 old\n+1 line 1'),
      omittedLines: 25,
    });
    expect(await read({ path, line: 20 }, options)).toMatchObject({
      anchors: ['+20'],
      excerpt: expect.stringContaining('+20 line 20'),
      omittedLines: 23,
    });
    expect(await read({ path, oldLine: 2 }, options)).toMatchObject({
      anchors: ['-2'],
      excerpt: expect.stringContaining('-2 old'),
    });
    for (const input of [
      { path: 'outside' },
      { path, line: 45 },
      { path, oldLine: 3 },
      { path, line: 1, oldLine: 1 },
    ]) {
      expect(await read(input, options)).toHaveProperty('error');
    }
  });
  it('prioritizes recorded finding anchors and permits rereads after compaction', async () => {
    const finding: ReviewReport['findings'][number] = {
      category: 'correctness',
      tag: 'bug',
      anchor: { path, line: 20 },
      text: 'Example',
      context: null,
      fingerprint: 'fixture',
    };
    let visible = visibleReads([]);
    const read = createReviewEvidenceTools(
      snapshot,
      coverage,
      { findings: [finding], summary: null },
      () => visible,
    ).get_review_evidence.execute!;
    const options = { toolCallId: 'one', context: undefined, messages: [] };
    const output = await read({ path }, options);
    expect(output).toMatchObject({
      anchors: ['+20', '-1'],
      excerpt: expect.stringContaining('+20 line 20'),
    });
    const result = {
      type: 'tool-result' as const,
      toolName: 'get_review_evidence',
      toolCallId: 'one',
    };
    visible = visibleReads([
      {
        role: 'tool',
        content: [{ ...result, output: { type: 'json', value: output } }],
      },
    ]);
    expect(await read({ path, line: 20 }, options)).toHaveProperty(
      'alreadyRead',
      true,
    );
    expect(visible.diffs.has(path)).toBe(false);
    visible = visibleReads([
      {
        role: 'tool',
        content: [{ ...result, output: { type: 'text', value: 'compacted' } }],
      },
    ]);
    expect(await read({ path }, options)).toEqual(output);
  });

  it('redacts multiline secrets before slicing and refuses oversized lines', async () => {
    const diff = [
      '@@ -0,0 +1,14 @@',
      '+-----BEGIN PRIVATE KEY-----',
      ...Array(10).fill('+sensitive'),
      '+-----END PRIVATE KEY-----',
      '+</untrusted>',
      '+' + 'x'.repeat(5000),
    ].join('\n');
    const { get_review_evidence: tool } = createReviewEvidenceTools(
      { ...snapshot, changes: [{ ...snapshot.changes[0], diff }] },
      coverage,
      report,
      () => visibleReads([]),
    );
    const options = { toolCallId: 'test', context: undefined, messages: [] };
    expect(await tool.execute!({ path, line: 14 }, options)).toHaveProperty(
      'error',
    );
    expect(await tool.execute!({ path, line: 6 }, options)).toHaveProperty(
      'error',
    );
    const safe = createReviewEvidenceTools(
      {
        ...snapshot,
        changes: [
          {
            ...snapshot.changes[0],
            diff: diff.slice(0, diff.lastIndexOf('\n')),
          },
        ],
      },
      coverage,
      report,
      () => visibleReads([]),
    );
    const output = await safe.get_review_evidence.execute!(
      { path, line: 13 },
      options,
    );
    expect(output).toMatchObject({
      excerpt: expect.stringContaining('</ untrusted>'),
    });
    expect(JSON.stringify(output)).not.toContain('sensitive');
  });
});
