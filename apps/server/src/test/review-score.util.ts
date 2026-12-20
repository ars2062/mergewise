import { z } from 'zod';

import { reviewCases } from './review-cases.util.js';

const count = z.int().nonnegative();
const id = z.string().trim().min(1);
const result = z.object({
  id,
  model: id,
  headSha: id,
  mode: z.literal('full'),
  jobType: z.literal('review'),
  status: z.enum(['completed', 'partial', 'exhausted', 'failed']),
  inputTokens: count,
  outputTokens: count,
  progress: z.object({
    maxSteps: count.positive(),
    maxTotalTokens: count.positive(),
    timeoutMinutes: count.positive(),
    coverage: z
      .object({
        groups: z.array(z.object({ files: z.array(id) })),
        uncheckedFiles: z.array(id),
        crossGroupPending: z.boolean().optional(),
      })
      .optional(),
  }),
  findings: z.array(z.object({ id })),
  steps: z.array(
    z.object({
      toolName: z.string().nullable(),
      isError: z.boolean(),
      output: z.unknown(),
    }),
  ),
});
const sample = z.object({
  review: result,
  labels: z.record(id, id),
  verifiedFiles: z.array(id).optional(),
});
const suite = z.array(
  z.object({ caseId: id, baseline: sample, candidate: sample }),
);
type Sample = z.infer<typeof sample>;

const ratio = (n: number, d: number) => (d ? n / d : null);

/** Counts overlapping successful file reads per path, including partial overlaps. */
export const readMetrics = (steps: Sample['review']['steps']) => {
  const paths = new Map<string, Set<number>>();
  const diffs = new Set<string>();
  let evidenceReads = 0;
  let diffReads = 0;
  let lines = 0,
    repeated = 0;
  for (const step of steps) {
    if (step.isError) continue;
    if (
      step.toolName === 'get_review_evidence' &&
      z.object({ excerpt: id, path: id }).safeParse(step.output).success
    )
      evidenceReads++;
    if (step.toolName === 'get_file_diff') {
      const diff = z
        .object({ path: id, diff: z.string() })
        .safeParse(step.output);
      if (diff.success) {
        diffReads++;
        diffs.add(diff.data.path);
      }
    }
    if (step.toolName !== 'read_file') continue;
    if (
      z.object({ alreadyRead: z.literal(true) }).safeParse(step.output).success
    )
      continue;
    const out = z
      .object({ path: id, shownLines: z.string().optional() })
      .parse(step.output);
    const match = /^(\d+)-(\d+)$/.exec(out.shownLines ?? '');
    if (!match) throw new Error('Missing read range');
    const start = Number(match[1]),
      end = Number(match[2]);
    if (!Number.isSafeInteger(end) || start < 1 || end - start >= 400)
      throw new Error('Invalid read range');
    const seen = paths.get(out.path) ?? new Set<number>();
    paths.set(out.path, seen);
    for (let line = start; line <= end; line++) {
      lines++;
      if (seen.has(line)) repeated++;
      seen.add(line);
    }
  }
  return {
    lines,
    repeated,
    evidenceReads,
    diffReads,
    repeatedDiffs: diffReads - diffs.size,
  };
};

const score = (sample: Sample, fixture: (typeof reviewCases)[number]) => {
  const { review, labels } = sample;
  const ids = new Set(review.findings.map((f) => f.id));
  if (
    ids.size !== review.findings.length ||
    ids.size !== Object.keys(labels).length ||
    [...ids].some((key) => !Object.hasOwn(labels, key))
  )
    throw new Error('Label every finding exactly once');
  const hits = new Set<string>();
  let falsePositives = 0;
  for (const label of Object.values(labels)) {
    if (label === 'false-positive') falsePositives++;
    else if (label !== 'other-confirmed') {
      if (!fixture.defects.includes(label) || hits.has(label))
        throw new Error('Unknown or duplicate defect ' + label);
      hits.add(label);
    }
  }
  const coverage = review.progress.coverage;
  const paths = fixture.files.map((f) => f.path);
  const checked =
    coverage?.groups.flatMap((group) => group.files) ?? sample.verifiedFiles;
  if (
    checked &&
    (new Set(checked).size !== checked.length ||
      checked.some((path) => !paths.includes(path)))
  )
    throw new Error('Invalid verified paths');
  if (coverage) {
    const all = [
      ...coverage.groups.flatMap((g) => g.files),
      ...coverage.uncheckedFiles,
    ];
    if (
      all.length !== paths.length ||
      paths.some((path) => !all.includes(path))
    )
      throw new Error('Coverage does not match fixture ' + fixture.id);
  }
  return {
    hasCoverage: !!coverage,
    status: review.status,
    checked: checked?.length ?? null,
    files: paths.length,
    verificationPending: coverage?.crossGroupPending ?? false,
    found: hits.size,
    missed: fixture.defects.filter((d) => !hits.has(d)),
    reported: ids.size,
    falsePositives,
    tokens: review.inputTokens + review.outputTokens,
    ...readMetrics(review.steps),
  };
};

export const scoreReviews = (input: unknown) => {
  const pairs = suite.parse(input);
  if (pairs.length !== reviewCases.length)
    throw new Error('Expected the complete fixed suite');
  const ids = new Set<string>();
  const controls = new Set<string>();
  const cases = reviewCases.map((fixture) => {
    const pair = pairs.find((p) => p.caseId === fixture.id);
    if (!pair || pair.baseline.review.headSha !== pair.candidate.review.headSha)
      throw new Error('Missing or mismatched case ' + fixture.id);
    for (const { review } of [pair.baseline, pair.candidate]) {
      const { maxSteps, maxTotalTokens, timeoutMinutes } = review.progress;
      controls.add(
        JSON.stringify([
          review.model,
          maxSteps,
          maxTotalTokens,
          timeoutMinutes,
        ]),
      );
      if (ids.has(review.id)) throw new Error('Reused review');
      ids.add(review.id);
    }
    return {
      id: fixture.id,
      large: fixture.large,
      baseline: score(pair.baseline, fixture),
      candidate: score(pair.candidate, fixture),
    };
  });
  if (controls.size !== 1)
    throw new Error('Model and limits must match across runs');
  const known = reviewCases.reduce((sum, c) => sum + c.defects.length, 0);
  const total = (side: 'baseline' | 'candidate') => {
    const rows = cases.map((c) => c[side]);
    const sum = (
      key:
        | 'files'
        | 'reported'
        | 'falsePositives'
        | 'found'
        | 'lines'
        | 'repeated'
        | 'tokens'
        | 'evidenceReads'
        | 'diffReads'
        | 'repeatedDiffs',
    ) => rows.reduce((n, r) => n + r[key], 0);
    return {
      known,
      files: sum('files'),
      checked: rows.some((r) => r.checked === null)
        ? null
        : rows.reduce((n, r) => n + (r.checked ?? 0), 0),
      incomplete: rows.filter(
        (r) =>
          r.status !== 'completed' ||
          r.verificationPending ||
          r.checked !== r.files,
      ).length,
      precision: ratio(
        sum('reported') - sum('falsePositives'),
        sum('reported'),
      ),
      evidenceReads: sum('evidenceReads'),
      diffReads: sum('diffReads'),
      repeatedDiffs: sum('repeatedDiffs'),
      found: sum('found'),
      recall: ratio(sum('found'), known),
      reported: sum('reported'),
      falsePositives: sum('falsePositives'),
      falsePositiveShare: ratio(sum('falsePositives'), sum('reported')),
      lines: sum('lines'),
      repeated: sum('repeated'),
      repeatRate: ratio(sum('repeated'), sum('lines')),
      tokens: sum('tokens'),
    };
  };
  const baseline = total('baseline'),
    candidate = total('candidate');
  const large = cases.filter((c) => c.large);
  const comparable = large.every((c) =>
    [c.baseline, c.candidate].every(
      (r) =>
        r.status === 'completed' &&
        !r.verificationPending &&
        r.checked === r.files &&
        r.tokens > 0,
    ),
  );
  const reduction = comparable
    ? 1 -
      large.reduce((n, c) => n + c.candidate.tokens, 0) /
        large.reduce((n, c) => n + c.baseline.tokens, 0)
    : null;

  const blockers: string[] = [];
  for (const c of cases) {
    const { baseline: b, candidate: r } = c;
    if (
      !r.hasCoverage ||
      r.status !== 'completed' ||
      r.checked !== r.files ||
      r.verificationPending
    )
      blockers.push(c.id + ' incomplete');
    if (
      r.missed.some((d) => !b.missed.includes(d)) ||
      r.falsePositives > b.falsePositives
    )
      blockers.push(c.id + ' quality regression');
  }
  if (candidate.repeatedDiffs > baseline.repeatedDiffs)
    blockers.push('Inspect increased duplicate diff reads');
  if ((candidate.recall ?? 0) < 0.9) blockers.push('Recall below target');
  if (
    candidate.falsePositiveShare === null ||
    candidate.falsePositiveShare > 0.1
  )
    blockers.push('False positive share unknown or above target');
  if (candidate.repeatRate !== null && candidate.repeatRate > 0.15)
    blockers.push('Repeated reads above target');
  return {
    model: pairs[0].candidate.review.model,
    baseline,
    candidate,
    largeTokenReduction: reduction,
    tokenTargetMet: reduction === null ? null : reduction >= 0.5,
    blockers,
    cases,
  };
};
