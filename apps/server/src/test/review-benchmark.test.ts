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
      (fixture.large ? [false, true] : [false]).map((focused) => ({
        ...fixture,
        focused,
      })),
    ),
  )(
    'records scripted findings and coverage for $id (focused=$focused)',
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
      let groups = 0;
      let compared = false;
      let explicit = false;
      let bytes = 0;
      let peak = 0;
      script.doGenerate = async (options) => {
        const text = JSON.stringify(options.prompt);
        bytes += Buffer.byteLength(text);
        peak = Math.max(peak, Buffer.byteLength(text));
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
                verify && fixture.focused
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
      expect(gitlab.writes()).toHaveLength(0);
      const findings = await dataSource
        .getRepository(Finding)
        .findBy({ reviewId: review.id });
      expect(findings.map((f) => f.text)).toEqual(fixture.defects);
      expect(explicit).toBe(process.env.REVIEW_BENCHMARK_BASELINE !== '1');
      if (explicit) {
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
            focused: fixture.focused,
            groups,
            compared,
            bytes,
            peak,
            steps: review.progress?.steps,
            findings: findings.length,
          }),
        );
    },
  );
});
