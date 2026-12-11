import type { MemoryDto } from '@mergewise/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { dataSource } from '../db/data-source.js';
import { AuditLog } from '../db/entities/audit-log.entity.js';
import { Finding } from '../db/entities/finding.entity.js';
import { MemoryRevision } from '../db/entities/memory-revision.entity.js';
import { Project } from '../db/entities/project.entity.js';
import { ProjectMemory } from '../db/entities/project-memory.entity.js';
import { Review } from '../db/entities/review.entity.js';
import { User } from '../db/entities/user.entity.js';
import { persistMemoryProposals, searchMemory } from '../memory/index.js';
import { createTestApp, type TestApp } from '../test/app.util.js';
import { createJobFixtures } from '../test/job.util.js';

const content = {
  title: 'Retry contract',
  explanation:
    'The client retries 5xx responses, as confirmed by the maintainer.',
  paths: ['src/a.ts'],
};

describe('project memory API', () => {
  let t: TestApp;
  let project: Project;
  let other: Project;
  let actorId: string;
  const base = () => `/api/projects/${project.id}/memory`;
  const create = async () => {
    const response = await t.inject({
      method: 'POST',
      url: base(),
      payload: content,
    });
    expect(response.statusCode).toBe(201);
    return response.json<MemoryDto>();
  };
  const propose = async (title: string) => {
    await persistMemoryProposals({
      dataSource,
      projectId: project.id,
      source: {
        reviewId: '00000000-0000-4000-8000-000000000001',
        mrIid: 12,
        mrWebUrl: 'https://gitlab.example.com/group/app/-/merge_requests/12',
        headSha: 'head1',
      },
      proposals: [{ ...content, title }],
      isDryRun: false,
    });
    return dataSource
      .getRepository(ProjectMemory)
      .findOneByOrFail({ projectId: project.id, title });
  };

  beforeAll(async () => {
    t = await createTestApp();
    project = await createJobFixtures({ config: { memoryEnabled: true } });
    other = await createJobFixtures();
    actorId = (
      await dataSource
        .getRepository(User)
        .findOneByOrFail({ email: 'admin@example.com' })
    ).id;
  });
  afterAll(async () => {
    await t.app.close();
    await dataSource.destroy();
  });

  it('creates approved entries, records immutable revisions, and rejects stale edits', async () => {
    const entry = await create();
    expect(entry).toMatchObject({
      status: 'active',
      revision: 1,
      createdById: actorId,
      approvedById: actorId,
    });
    expect(entry.verifiedAt).toBeTruthy();
    const updated = await t.inject({
      method: 'PATCH',
      url: `${base()}/${entry.id}`,
      payload: {
        ...content,
        explanation: 'Updated human-confirmed contract.',
        revision: 1,
      },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({
      revision: 2,
      explanation: 'Updated human-confirmed contract.',
    });
    const stale = await t.inject({
      method: 'PATCH',
      url: `${base()}/${entry.id}`,
      payload: { ...content, revision: 1 },
    });
    expect(stale.statusCode).toBe(409);
    const history = await t.inject({ url: `${base()}/${entry.id}/revisions` });
    expect(
      history.json().map((item: { explanation: string }) => item.explanation),
    ).toEqual(['Updated human-confirmed contract.', content.explanation]);
    expect(
      await dataSource.getRepository(AuditLog).countBy({ target: entry.id }),
    ).toBe(2);
  });

  it('requires approval, supports rejection and archiving, and prevents duplicate approvals', async () => {
    const pending = await propose('Pending retry lesson');
    let matches = await searchMemory({
      dataSource,
      projectId: project.id,
      query: 'Pending',
      paths: [],
    });
    expect(matches).toEqual([]);
    const approve = await t.inject({
      method: 'POST',
      url: `${base()}/${pending.id}/actions`,
      payload: { action: 'approve', revision: 1 },
    });
    expect(approve.statusCode).toBe(200);
    expect(approve.json()).toMatchObject({
      status: 'active',
      revision: 2,
      approvedById: actorId,
    });
    expect(
      (
        await t.inject({
          method: 'POST',
          url: `${base()}/${pending.id}/actions`,
          payload: { action: 'approve', revision: 2 },
        })
      ).statusCode,
    ).toBe(409);
    matches = await searchMemory({
      dataSource,
      projectId: project.id,
      query: 'Pending',
      paths: [],
    });
    expect(matches.map((item) => item.id)).toEqual([pending.id]);
    await t.inject({
      method: 'POST',
      url: `${base()}/${pending.id}/actions`,
      payload: { action: 'archive', revision: 2 },
    });
    expect(
      await searchMemory({
        dataSource,
        projectId: project.id,
        query: 'Pending',
        paths: [],
      }),
    ).toEqual([]);
    const rejected = await propose('Rejected retry lesson');
    const response = await t.inject({
      method: 'POST',
      url: `${base()}/${rejected.id}/actions`,
      payload: { action: 'reject', revision: 1 },
    });
    expect(response.json()).toMatchObject({
      status: 'archived',
      verifiedAt: null,
    });
  });

  it('isolates projects for reading, edits, lifecycle actions, history and deletion', async () => {
    const entry = await create();
    const foreign = `/api/projects/${other.id}/memory/${entry.id}`;
    for (const request of [
      { url: foreign },
      { url: `${foreign}/revisions` },
      {
        method: 'PATCH' as const,
        url: foreign,
        payload: { ...content, revision: 1 },
      },
      {
        method: 'POST' as const,
        url: `${foreign}/actions`,
        payload: { action: 'archive', revision: 1 },
      },
      { method: 'DELETE' as const, url: foreign, payload: { revision: 1 } },
    ])
      expect((await t.inject(request)).statusCode).toBe(404);
    expect(
      await searchMemory({
        dataSource,
        projectId: other.id,
        query: 'Retry',
        paths: ['src/a.ts'],
      }),
    ).toEqual([]);
  });

  it('lets viewers read but only maintainers mutate, and requires authentication and CSRF', async () => {
    await t.inject({
      method: 'POST',
      url: '/api/users',
      payload: {
        email: 'viewer@example.com',
        name: 'Viewer',
        password: 'viewer password 123',
        role: 'viewer',
      },
    });
    const login = await t.inject({
      method: 'POST',
      url: '/api/auth/login',
      cookie: '',
      payload: { email: 'viewer@example.com', password: 'viewer password 123' },
    });
    const session = login.cookies.find(
      (item) => item.name === 'mergewise_session',
    )!;
    const cookie = `${session.name}=${session.value}`;
    const entry = await create();
    expect((await t.inject({ url: base(), cookie })).statusCode).toBe(200);
    for (const request of [
      { method: 'POST' as const, url: base(), payload: content },
      {
        method: 'PATCH' as const,
        url: `${base()}/${entry.id}`,
        payload: { ...content, revision: 1 },
      },
      {
        method: 'POST' as const,
        url: `${base()}/${entry.id}/actions`,
        payload: { action: 'archive', revision: 1 },
      },
      {
        method: 'DELETE' as const,
        url: `${base()}/${entry.id}`,
        payload: { revision: 1 },
      },
    ])
      expect((await t.inject({ ...request, cookie })).statusCode).toBe(403);
    expect((await t.inject({ url: base(), cookie: '' })).statusCode).toBe(401);
    expect(
      (
        await t.app.inject({
          method: 'POST',
          url: base(),
          headers: { cookie: t.adminCookie },
          payload: content,
        })
      ).statusCode,
    ).toBe(403);
  });

  it('redacts secrets before persistence and bounds inputs', async () => {
    const secret = 'glpat-abcdefghijklmnopqrstuvwxyz';
    const response = await t.inject({
      method: 'POST',
      url: base(),
      payload: {
        title: secret,
        explanation: `Do not log ${secret}`,
        paths: [`src/${secret}`],
      },
    });
    expect(response.statusCode).toBe(201);
    expect(JSON.stringify(response.json())).not.toContain(secret);
    const revision = await dataSource
      .getRepository(MemoryRevision)
      .findOneByOrFail({ memoryId: response.json().id });
    expect(JSON.stringify(revision)).not.toContain(secret);
    for (const payload of [
      { ...content, title: 'x'.repeat(201) },
      { ...content, explanation: 'x'.repeat(4001) },
      { ...content, paths: Array(21).fill('src/a.ts') },
    ]) {
      expect(
        (await t.inject({ method: 'POST', url: base(), payload })).statusCode,
      ).toBe(400);
    }
  });

  it('ranks exact file matches ahead of topic matches, limits results and deduplicates retries', async () => {
    const pathEntry = await create();
    await dataSource.getRepository(ProjectMemory).save(
      Array.from({ length: 12 }, (_, i) => ({
        projectId: project.id,
        title: `Retrieval ${i}`,
        explanation: 'Search bounding example',
        status: 'active' as const,
        paths: [],
      })),
    );
    const matches = await searchMemory({
      dataSource,
      projectId: project.id,
      query: 'Retrieval',
      paths: ['src/a.ts'],
    });
    expect(matches).toHaveLength(10);
    expect(matches[0].paths).toEqual(['src/a.ts']);
    expect(matches.some((item) => item.id === pathEntry.id)).toBe(true);
    const one = await propose('Retry deduplication');
    const two = await propose('Retry deduplication');
    expect(one.id).toBe(two.id);
    expect(
      await dataSource
        .getRepository(MemoryRevision)
        .countBy({ memoryId: one.id }),
    ).toBe(1);
  });

  it('allows only one concurrent edit of a revision', async () => {
    const entry = await create();
    const results = await Promise.all(
      ['One', 'Two'].map((title) =>
        t.inject({
          method: 'PATCH',
          url: `${base()}/${entry.id}`,
          payload: { ...content, title, revision: 1 },
        }),
      ),
    );
    expect(results.map((result) => result.statusCode).sort()).toEqual([
      200, 409,
    ]);
    expect(
      await dataSource
        .getRepository(MemoryRevision)
        .countBy({ memoryId: entry.id }),
    ).toBe(2);
  });

  it('binds a manually saved rejected finding to its actual project and review', async () => {
    const review = await dataSource.getRepository(Review).save({
      projectId: project.id,
      mrIid: 12,
      mrTitle: 'Example',
      mrWebUrl: 'https://gitlab.example.com/group/app/-/merge_requests/12',
      headSha: 'head1',
      status: 'completed',
      deliveryMode: 'approval',
    });
    const finding = await dataSource.getRepository(Finding).save({
      reviewId: review.id,
      category: 'correctness',
      tag: 'bug',
      text: 'Incorrect finding',
      fingerprint: 'memory-finding',
      state: 'rejected',
    });
    const response = await t.inject({
      method: 'POST',
      url: base(),
      payload: { ...content, findingId: finding.id },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({
      source: {
        reviewId: review.id,
        findingId: finding.id,
        headSha: 'head1',
        mrIid: 12,
      },
    });
    expect(
      (
        await t.inject({
          method: 'POST',
          url: `/api/projects/${other.id}/memory`,
          payload: { ...content, findingId: finding.id },
        })
      ).statusCode,
    ).toBe(404);
    const inbox = await t.inject({ url: '/api/inbox?includeRejected=true' });
    expect(inbox.json()[0].findings[0].id).toBe(finding.id);
    expect((await t.inject({ url: '/api/inbox' })).json()).toEqual([]);
  });

  it('deletes revisions with entries and all memory when disconnecting a project', async () => {
    const entry = await create();
    expect(
      (
        await t.inject({
          method: 'DELETE',
          url: `${base()}/${entry.id}`,
          payload: { revision: 1 },
        })
      ).statusCode,
    ).toBe(204);
    expect(
      await dataSource
        .getRepository(MemoryRevision)
        .countBy({ memoryId: entry.id }),
    ).toBe(0);
    const remaining = await create();
    await t.inject({ method: 'DELETE', url: `/api/projects/${project.id}` });
    expect(
      await dataSource
        .getRepository(ProjectMemory)
        .countBy({ projectId: project.id }),
    ).toBe(0);
    expect(
      await dataSource
        .getRepository(MemoryRevision)
        .countBy({ memoryId: remaining.id }),
    ).toBe(0);
  });
});
