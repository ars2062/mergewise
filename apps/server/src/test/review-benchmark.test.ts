import type { LanguageModel } from 'ai';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { dataSource } from '../db/data-source.js';
import { Finding } from '../db/entities/finding.entity.js';
import { Review } from '../db/entities/review.entity.js';
import { runReviewJob } from '../jobs/review.job.js';
import { createTestApp, type TestApp } from './app.util.js';
import { stubFakeGitlab } from './fake-gitlab.util.js';
import { createJobFixtures } from './job.util.js';
import { caseDiff, reviewCases } from './review-cases.util.js';
import { scriptedModel } from './scripted-model.util.js';

const model = vi.hoisted(() => ({ current: null as LanguageModel | null }));
vi.mock('../ai/ai-provider.service.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createLanguageModel: () => model.current,
}));

describe('fixed review workload', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterEach(() => vi.unstubAllGlobals());
  afterAll(async () => {
    await t.app.close();
    await dataSource.destroy();
  });

  it.each(
    reviewCases.flatMap((fixture) =>
      (fixture.large ? ['full', 'focused', 'evidence'] : ['full']).map(
        (strategy) => ({
          strategy,
          focused: strategy === 'focused',
          ...fixture,
        }),
      ),
    ),
  )(
    'records scripted findings and coverage for $id ($strategy)',
    async (fixture) => {
      const project = await createJobFixtures({
        deliveryMode: 'approval',
        config: {
          maxSteps: 40,
          maxTotalTokens: 1000000,
          timeoutMinutes: 10,
          reviewCompactAtTokens: 0,
        },
      });
      const [first, ...rest] = fixture.files;
      const gitlab = stubFakeGitlab({
        title: fixture.title,
        description: fixture.title,
        files: Object.fromEntries(fixture.files.map((f) => [f.path, f.after])),
        diff: caseDiff(first),
        extraDiffs: rest.map((file) => ({
          path: file.path,
          diff: caseDiff(file),
          isNew: !file.before,
        })),
      });
      const paths = fixture.files.map((f) => f.path);
      const script = scriptedModel([]);
      const inspected = new Set<string>();
      const reused = new Set<string>();
      let groups = 0;
      let compared = false;
      let explicit = false;
      let bytes = 0;
      let peak = 0;
      const phases = { investigation: 0, verification: 0, reporting: 0 };
      let systemBytes = 0;
      let toolResultBytes = 0;
      let toolSchemaBytes = 0;
      script.doGenerate = async (options) => {
        const text = JSON.stringify(options.prompt);
        const size = Buffer.byteLength(text);
        toolSchemaBytes += Buffer.byteLength(
          JSON.stringify(options.tools ?? []),
        );
        bytes += size;
        peak = Math.max(peak, size);
        const user = options.prompt.find((m) => m.role === 'user');
        const content =
          user?.content
            .map((p) => (p.type === 'text' ? p.text : ''))
            .join('') ?? '';
        const assignment =
          /<untrusted source="review assignment">\n(.+)\n<\/untrusted>/.exec(
            content,
          );
        const task = assignment
          ? (JSON.parse(assignment[1]) as {
              files: string[];
              groups?: string[][];
            })
          : undefined;
        const verify = !!task?.groups;
        const report = task && !verify && !task.files.length;
        phases[
          report ? 'reporting' : verify ? 'verification' : 'investigation'
        ] += size;
        for (const message of options.prompt) {
          if (message.role === 'system')
            systemBytes += Buffer.byteLength(JSON.stringify(message));
          if (message.role !== 'tool') continue;
          toolResultBytes += Buffer.byteLength(JSON.stringify(message));
          for (const part of message.content) {
            if (
              part.type === 'tool-result' &&
              part.toolName === 'get_review_evidence' &&
              part.output.type === 'json'
            ) {
              const result = part.output.value as {
                path: string;
                excerpt: string;
                omittedLines: number;
              };
              const source = fixture.files.find((f) => f.path === result.path)!;
              expect(result.excerpt).toContain(
                '+1 ' + source.after.split('\n')[0],
              );
              if (source.before)
                expect(result.excerpt).toContain(
                  '-1 ' + source.before.split('\n')[0],
                );
              if (fixture.id === 'contract' && result.path === first.path)
                expect(result.excerpt).toContain(
                  '+2 ' + source.after.split('\n')[1],
                );
              expect(result.omittedLines).toBeGreaterThan(0);
              reused.add(result.path);
            }
            if (
              part.type !== 'tool-result' ||
              part.toolName !== 'get_file_diff' ||
              part.output.type !== 'json'
            )
              continue;
            const { path, diff } = part.output.value as {
              path: string;
              diff: string;
            };
            const file = fixture.files.find((f) => f.path === path)!;
            const lines = diff.split('\n').slice(1, -1);
            const old = file.before ? file.before.split('\n') : [];
            const current = file.after.split('\n');
            const compact = /^[+-]\d+ /.test(lines[0]);
            const expected = [
              ...old.map(
                (line, i) =>
                  (compact
                    ? '-' + (i + 1)
                    : String(i + 1).padStart(4) + '      -') +
                  ' ' +
                  line,
              ),
              ...current.map(
                (line, i) =>
                  (compact ? '+' + (i + 1) : String(i + 1).padStart(9) + ' +') +
                  ' ' +
                  line,
              ),
            ];
            expect(lines).toEqual(expected);
            inspected.add(path);
          }
        }
        const files = verify ? paths : (task?.files ?? paths);
        const firstStep = !options.prompt.some((m) => m.role === 'tool');
        const canComplete = options.tools?.some(
          (tool) =>
            tool.type === 'function' && tool.name === 'complete_review_task',
        );
        explicit ||= !!canComplete;
        if (firstStep && !report) {
          if (verify) compared = true;
          else groups++;
        }
        const calls =
          firstStep && !report
            ? files.map((path) =>
                verify &&
                fixture.strategy === 'evidence' &&
                options.tools?.some((t) => t.name === 'get_review_evidence')
                  ? { tool: 'get_review_evidence', input: { path } }
                  : verify && fixture.focused
                    ? {
                        tool: 'read_file',
                        input: { path, startLine: 1, endLine: 10 },
                      }
                    : { tool: 'get_file_diff', input: { path } },
              )
            : [
                ...(canComplete && !verify && !report
                  ? [
                      {
                        tool: 'complete_review_task',
                        input: {
                          files,
                          checks: ['contract'],
                          summary: 'Checked assigned changes.',
                        },
                      },
                    ]
                  : []),
                ...(!report && (!task || verify)
                  ? fixture.defects.map((defect) => ({
                      tool: 'add_finding',
                      input: {
                        path: first.path,
                        line: fixture.id === 'contract' ? 2 : 1,
                        category: 'correctness',
                        comment: 'bug: ' + defect,
                      },
                    }))
                  : []),
                { tool: 'finish_review', input: { summary: 'Done' } },
              ];
        const result = await scriptedModel([calls]).doGenerate(options);
        return {
          ...result,
          content: result.content.map((part) =>
            part.type === 'tool-call'
              ? {
                  ...part,
                  toolCallId: groups + '-' + bytes + '-' + part.toolCallId,
                }
              : part,
          ),
        };
      };
      model.current = script;
      await runReviewJob(
        { dataSource, queue: t.queue, logger: t.app.log },
        { projectId: project.id, mrIid: 12, mode: 'full' },
      );
      const review = await dataSource
        .getRepository(Review)
        .findOneByOrFail({ projectId: project.id });
      expect(review.status, review.error ?? '').toBe('completed');
      expect(inspected).toEqual(new Set(paths));
      expect(gitlab.writes()).toHaveLength(0);
      const findings = await dataSource
        .getRepository(Finding)
        .findBy({ reviewId: review.id });
      expect(findings.map((f) => f.text)).toEqual(fixture.defects);
      for (const finding of findings) {
        expect(finding.anchor).toEqual({
          path: first.path,
          line: fixture.id === 'contract' ? 2 : 1,
        });
        expect(finding.context).toContain(
          first.after.split('\n')[finding.anchor!.line! - 1],
        );
      }
      expect(explicit).toBe(process.env.REVIEW_BENCHMARK_BASELINE !== '1');
      if (explicit) {
        if (fixture.strategy === 'evidence')
          expect(reused).toEqual(new Set(paths));
        expect(review.progress).toMatchObject({
          coverage: { uncheckedFiles: [] },
        });
        expect(compared).toBe(fixture.large);
        expect(groups > 1).toBe(fixture.large);
      }
      if (process.env.REVIEW_BENCHMARK_STATS === '1')
        console.info(
          JSON.stringify({
            id: fixture.id,
            strategy: fixture.strategy,
            focused: fixture.focused,
            groups,
            compared,
            bytes,
            peak,
            phases,
            systemBytes,
            toolResultBytes,
            toolSchemaBytes,
            steps: review.progress?.steps,
            findings: findings.length,
          }),
        );
    },
  );
});
