import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';

import { createMemoryTools } from '../agent/tools/memory.tool.js';
import { dataSource as db } from '../db/data-source.js';
import { ProjectMemory } from '../db/entities/project-memory.entity.js';
import { env } from '../env.js';
import { GitlabScm } from '../scm/gitlab/gitlab-scm.service.js';
import { createTestApp, type TestApp } from '../test/app.util.js';
import { createJobFixtures } from '../test/job.util.js';
import { chunkFile } from './chunk.util.js';
import { embed } from './embedding.service.js';
import { fuse, searchKnowledge } from './search.service.js';
import { syncKnowledge } from './sync.service.js';

let app: TestApp;
const original = { ...env };
beforeAll(async () => {
  app = await createTestApp();
});
afterEach(() => {
  env.EMBEDDING_URL = original.EMBEDDING_URL;
  env.EMBEDDING_MODEL = original.EMBEDDING_MODEL;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
afterAll(async () => {
  await app.app.close();
  await db.destroy();
});

it('bounds chunks, splits declarations, and skips private or generated files', () => {
  const items = chunkFile(
    'src/a.ts',
    'export function a(){}\nexport class B { token="123456789" }',
  );
  expect(items).toHaveLength(2);
  expect(items[1]?.first).toBe(2);
  expect(items[1]?.content).not.toContain('123456789');
  for (const path of [
    '.env',
    'dist/a.ts',
    'secrets.txt',
    'file.bin',
    'vendor/lib.py',
    'a.min.js',
  ])
    expect(chunkFile(path, 'x')).toEqual([]);
  expect(chunkFile('a.md', 'x'.repeat(140000))).toEqual([]);
  expect(chunkFile('a.md', 'a\0b')).toEqual([]);
  expect(
    fuse([
      ['a', 'b'],
      ['b', 'c'],
    ])[0],
  ).toBe('b');
});

it('masks inputs and rejects malformed embedding batches', async () => {
  env.EMBEDDING_URL = 'https://example.com/v1/embeddings';
  env.EMBEDDING_MODEL = 'fake';
  const fetcher = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({ data: [] }),
  );
  vi.stubGlobal('fetch', fetcher);
  await expect(embed(['token="123456789"'])).rejects.toThrow();
  expect(fetcher.mock.calls[0]?.[1].body).not.toContain('123456789');
});

it('keeps lexical search and supports clearing the index without deleting decisions', async () => {
  env.EMBEDDING_URL = undefined;
  const project = await createJobFixtures({
    config: { memoryEnabled: true, semanticEnabled: true, indexCode: true },
  });
  await db.getRepository(ProjectMemory).save({
    projectId: project.id,
    title: 'Avocado',
    explanation: 'example',
    status: 'active',
  });
  const results = await searchKnowledge({
    dataSource: db,
    projectId: project.id,
    query: 'Avocado',
    paths: [],
  });
  expect(results[0]?.memory?.title).toBe('Avocado');
  const url = '/api/projects/' + project.id + '/knowledge';
  expect((await app.inject({ method: 'GET', url })).json()).toMatchObject({
    available: false,
    files: 0,
  });
  expect(
    (await app.inject({ method: 'POST', url, payload: { action: 'delete' } }))
      .statusCode,
  ).toBe(200);
  expect(
    await db.getRepository(ProjectMemory).countBy({ projectId: project.id }),
  ).toBe(1);
});

it('syncs approved decisions and changed blobs, retrieves paraphrases and removes stale rows', async (context) => {
  const available = await db.query<unknown[]>(
    "SELECT FROM pg_available_extensions WHERE name='vector'",
  );
  if (!available.length) return context.skip();
  await db.query('CREATE EXTENSION IF NOT EXISTS vector');
  env.EMBEDDING_URL = 'https://example.com/v1/embeddings';
  env.EMBEDDING_MODEL = 'fake';
  const project = await createJobFixtures({
    config: { memoryEnabled: true, semanticEnabled: true, indexCode: true },
  });
  const id = project.id;
  const foreign = await createJobFixtures({
    config: { memoryEnabled: true, semanticEnabled: true, indexCode: true },
  });
  for (const [projectId, status] of [
    [id, 'active'],
    [id, 'pending'],
    [id, 'archived'],
    [foreign.id, 'active'],
  ] as const)
    await db.getRepository(ProjectMemory).save({
      projectId,
      title: 'Renew credentials',
      explanation: 'Use the session manager',
      status,
    });
  const scm = GitlabScm.prototype;
  vi.spyOn(scm, 'getProject').mockResolvedValue({
    defaultBranch: 'main',
    id: '3',
    pathWithNamespace: 'group/app',
    webUrl: 'https://example.com',
  });
  const tree = vi.spyOn(scm, 'knowledgeTree').mockResolvedValue({
    sha: 'abc',
    files: [{ path: 'src/a.ts', type: 'blob', mode: '100644', id: '1' }],
  });
  const file = vi
    .spyOn(scm, 'getFile')
    .mockResolvedValue('export function refresh() {}');
  const request = vi.fn(async () =>
    Response.json({ data: [{ index: 0, embedding: [1, 0] }] }),
  );
  vi.stubGlobal('fetch', request);
  await syncKnowledge(db, id);
  expect(
    await db.query('SELECT error,done FROM knowledge_sync WHERE project=$1', [
      id,
    ]),
  ).toEqual([{ error: null, done: 1 }]);
  tree.mockResolvedValueOnce(null);
  await syncKnowledge(db, id);
  expect(file).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledTimes(2);
  const options = {
    dataSource: db,
    projectId: id,
    query: 'rotate tokens',
    paths: [],
  };
  expect(tree).toHaveBeenLastCalledWith('3', 'main', 'abc');
  // Index identical content under a different project to exercise retrieval isolation.
  await syncKnowledge(db, foreign.id);
  expect(
    await db.query('SELECT id FROM knowledge_chunks WHERE project=$1', [
      foreign.id,
    ]),
  ).toHaveLength(2);
  const hits = await searchKnowledge(options, true);
  expect(hits).toHaveLength(2);
  expect(hits.some((h) => h.memory?.title === 'Renew credentials')).toBe(true);
  expect(hits.some((h) => h.chunk?.path === 'src/a.ts')).toBe(true);
  const readHead = vi.fn(async () => 'export function refresh() {}');
  const tools = createMemoryTools({
    dataSource: db,
    projectId: id,
    proposals: [],
    readHead,
    headSha: 'head',
    onFailure: vi.fn(),
  });
  const run = () =>
    tools.search_project_knowledge!.execute!(
      { query: 'rotate tokens', paths: ['src/a.ts'] },
      { toolCallId: 'call', messages: [], context: {} },
    );
  expect(await run()).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ sha: 'head', first: 1, last: 1 }),
    ]),
  );
  readHead.mockResolvedValue('export function changed() {}');
  expect(await run()).toMatchObject([
    { title: expect.stringContaining('Renew credentials') },
  ]);
  tree.mockResolvedValue({
    sha: 'abcd',
    files: [{ path: 'src/b.ts', type: 'blob', mode: '100644', id: '2' }],
  });
  file.mockResolvedValue('export function changed() {}');
  await syncKnowledge(db, id);
  expect(
    await db.query(
      'SELECT path FROM knowledge_chunks WHERE project=$1 AND path IS NOT NULL',
      [id],
    ),
  ).toEqual([{ path: 'src/b.ts' }]);
  request.mockRejectedValueOnce(new Error('offline'));
  expect(
    (await searchKnowledge({ ...options, query: 'Renew' }))[0]?.memory?.title,
  ).toBe('Renew credentials');
  await db
    .getRepository(ProjectMemory)
    .update({ projectId: id }, { status: 'archived' });
  tree.mockResolvedValue({ sha: 'def', files: [] });
  await syncKnowledge(db, id);
  expect(
    await db.query('SELECT FROM knowledge_chunks WHERE project=$1', [id]),
  ).toEqual([]);
});

it('registers an exclusive pg-boss queue for enabled installations', async () => {
  const { boss } = await import('../queue/boss.js');
  const { registerKnowledgeWorker } = await import('../jobs/knowledge.job.js');
  env.EMBEDDING_URL = 'https://example.com/v1/embeddings';
  env.EMBEDDING_MODEL = 'fake';
  await boss.start();
  try {
    await registerKnowledgeWorker(boss, { dataSource: db });
    expect(await boss.getQueue('knowledge')).toMatchObject({
      policy: 'exclusive',
    });
    expect(
      (await boss.getSchedules()).some((s) => s.name === 'knowledge'),
    ).toBe(true);
    await boss.unschedule('knowledge');
  } finally {
    await boss.stop({ graceful: false });
  }
});
