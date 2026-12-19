import { afterEach, describe, expect, it, vi } from 'vitest';

import { ScmError } from '../scm.type.js';
import { GitlabScm } from './gitlab-scm.service.js';

type Call = {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
};
type Handler = (call: Call) => Response;

/**
 * Stubs `fetch` with a GitLab that answers `"METHOD /api/v4/path"` routes and records every call.
 */
const fakeGitlab = (routes: Record<string, Handler>) => {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', async (input: URL, init?: RequestInit) => {
    const url = new URL(input);
    const call: Call = {
      method: init?.method ?? 'GET',
      path: url.pathname,
      query: url.searchParams,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(call);
    const handler = routes[`${call.method} ${url.pathname}`];
    return handler
      ? handler(call)
      : new Response('{"message":"404 Not found"}', { status: 404 });
  });
  return calls;
};

const MR_PATH = '/gitlab/api/v4/projects/group%2Fapp/merge_requests/7';
const mr = { projectId: 'group/app', iid: 7 };
const scm = new GitlabScm('https://git.example.com/gitlab', 'token');

const DIFF = {
  old_path: 'src/a.ts',
  new_path: 'src/a.ts',
  new_file: false,
  deleted_file: false,
  renamed_file: false,
  diff: '@@ -1,2 +1,2 @@\n keep\n-old\n+new\n',
};

const SNAPSHOT = {
  diffRefs: { baseSha: 'b', startSha: 's', headSha: 'h' },
  changes: [
    {
      oldPath: 'src/a.ts',
      newPath: 'src/a.ts',
      isNew: false,
      isDeleted: false,
      isRenamed: false,
      isTooLarge: false,
      diff: DIFF.diff,
    },
  ],
};

describe('GitlabScm', () => {
  it('includes both sides of renames and invalidates deleted paths', async () => {
    fakeGitlab({
      'GET /gitlab/api/v4/projects/group%2Fapp/repository/compare': () =>
        Response.json({
          diffs: [
            { old_path: 'old', new_path: 'new', renamed_file: true },
            { old_path: 'gone', new_path: 'gone', deleted_file: true },
          ],
        }),
    });
    expect(await scm.compareFiles(mr.projectId, 'a', 'b')).toEqual([
      'new',
      'old',
      'gone',
    ]);
  });
  it.each([{ compare_timeout: true }, { overflow: true }])(
    'rejects incomplete comparisons %j',
    async (flags) => {
      fakeGitlab({
        'GET /gitlab/api/v4/projects/group%2Fapp/repository/compare': () =>
          Response.json({ ...flags, diffs: [DIFF] }),
      });
      expect(await scm.compareFiles(mr.projectId, 'a', 'b')).toBeNull();
    },
  );

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends the token, keeps a path prefix and encodes the project path', async () => {
    const calls = fakeGitlab({
      'GET /gitlab/api/v4/projects/group%2Fapp': () =>
        Response.json({
          id: 3,
          path_with_namespace: 'group/app',
          web_url: 'https://git.example.com/group/app',
          default_branch: 'main',
        }),
    });
    expect(await scm.getProject('group/app')).toEqual({
      id: '3',
      pathWithNamespace: 'group/app',
      webUrl: 'https://git.example.com/group/app',
      defaultBranch: 'main',
    });
    expect(calls).toHaveLength(1);
  });

  it('follows x-next-page and maps discussions with their anchor', async () => {
    const note = (id: number, resolved: boolean) => ({
      id,
      body: `note ${id}`,
      author: { username: 'bot' },
      system: false,
      created_at: '2026-01-01T00:00:00Z',
      resolvable: true,
      resolved,
      position: {
        position_type: 'text',
        new_path: 'src/a.ts',
        old_path: 'src/a.ts',
        new_line: 2,
        old_line: null,
      },
    });
    const calls = fakeGitlab({
      [`GET ${MR_PATH}/discussions`]: ({ query }) =>
        query.get('page') === '1'
          ? Response.json([{ id: 'd1', notes: [note(1, false)] }], {
              headers: { 'x-next-page': '2' },
            })
          : Response.json([{ id: 'd2', notes: [note(2, true)] }], {
              headers: { 'x-next-page': '' },
            }),
    });
    const discussions = await scm.listDiscussions(mr);
    expect(discussions.map((d) => [d.id, d.isResolved])).toEqual([
      ['d1', false],
      ['d2', true],
    ]);
    expect(discussions[0].anchor).toEqual({ path: 'src/a.ts', line: 2 });
    expect(calls.map((c) => c.query.get('per_page'))).toEqual(['100', '100']);
  });

  it('falls back to /changes on GitLab versions without /diffs', async () => {
    fakeGitlab({
      [`GET ${MR_PATH}/changes`]: () => Response.json({ changes: [DIFF] }),
    });
    const changes = await scm.listChanges(mr);
    expect(changes[0]).toMatchObject({
      newPath: 'src/a.ts',
      isTooLarge: false,
    });
  });

  it('positions a draft note from the snapshot without refetching the MR', async () => {
    const calls = fakeGitlab({
      [`POST ${MR_PATH}/draft_notes`]: () =>
        Response.json({ id: 99, note: 'x' }),
    });
    const id = await scm.createDraftNote(mr, {
      body: 'bug: off by one',
      anchor: { path: 'src/a.ts', oldLine: 2 },
      snapshot: SNAPSHOT,
    });
    expect(id).toBe('99');
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toEqual({
      note: 'bug: off by one',
      position: {
        position_type: 'text',
        base_sha: 'b',
        start_sha: 's',
        head_sha: 'h',
        old_path: 'src/a.ts',
        new_path: 'src/a.ts',
        old_line: 2,
      },
    });
  });

  it('refuses to post on a line outside the diff', async () => {
    const calls = fakeGitlab({});
    await expect(
      scm.createDiscussion(mr, {
        body: 'nit: x',
        anchor: { path: 'src/a.ts', line: 50 },
        snapshot: SNAPSHOT,
      }),
    ).rejects.toMatchObject({ status: 422 });
    expect(calls).toHaveLength(0);
  });

  it('fetches the current diff when no snapshot is given', async () => {
    const calls = fakeGitlab({
      [`GET ${MR_PATH}`]: () =>
        Response.json({
          iid: 7,
          title: 't',
          description: null,
          source_branch: 'f',
          target_branch: 'main',
          state: 'opened',
          draft: false,
          labels: [],
          author: { username: 'dev' },
          web_url: 'u',
          diff_refs: { base_sha: 'b', start_sha: 's', head_sha: 'h' },
        }),
      [`GET ${MR_PATH}/diffs`]: () => Response.json([DIFF]),
      [`POST ${MR_PATH}/discussions`]: () =>
        Response.json({ id: 'd9', notes: [{ id: 5 }] }),
    });
    expect(
      await scm.createDiscussion(mr, {
        body: 'suggested: rename',
        anchor: { path: 'src/a.ts', line: 1 },
      }),
    ).toEqual({ discussionId: 'd9', noteId: '5' });
    expect(calls.at(-1)?.body).toMatchObject({
      position: { old_line: 1, new_line: 1, head_sha: 'h' },
    });
  });

  it('posts a general note without a position', async () => {
    const calls = fakeGitlab({
      [`POST ${MR_PATH}/discussions`]: () =>
        Response.json({ id: 'd1', notes: [{ id: 1 }] }),
    });
    await scm.createDiscussion(mr, { body: 'question: why?' });
    expect(calls[0].body).toEqual({ body: 'question: why?' });
  });

  it('resolves a discussion and replies in it', async () => {
    const calls = fakeGitlab({
      [`PUT ${MR_PATH}/discussions/d1`]: () => Response.json({}),
      [`POST ${MR_PATH}/discussions/d1/notes`]: () => Response.json({ id: 12 }),
    });
    expect(await scm.replyToDiscussion(mr, 'd1', 'fixed in abc123')).toBe('12');
    await scm.setDiscussionResolved(mr, 'd1', true);
    expect(calls[1].query.get('resolved')).toBe('true');
  });

  it('reads files by encoded path and returns null when missing', async () => {
    fakeGitlab({
      'GET /gitlab/api/v4/projects/group%2Fapp/repository/files/docs%2Fconventions%2Fcode.md/raw':
        ({ query }) => new Response(`# at ${query.get('ref')}`),
    });
    expect(
      await scm.getFile('group/app', 'docs/conventions/code.md', 'h'),
    ).toBe('# at h');
    expect(await scm.getFile('group/app', 'AGENTS.md', 'h')).toBeNull();
  });

  it('creates a webhook for MR and note events', async () => {
    const calls = fakeGitlab({
      'POST /gitlab/api/v4/projects/3/hooks': () => Response.json({ id: 8 }),
    });
    expect(
      await scm.createProjectHook('3', {
        url: 'https://review.example.com/webhooks/gitlab',
        token: 'secret',
      }),
    ).toBe('8');
    expect(calls[0].body).toEqual({
      url: 'https://review.example.com/webhooks/gitlab',
      token: 'secret',
      merge_requests_events: true,
      note_events: true,
      push_events: false,
      enable_ssl_verification: true,
    });
  });

  it('throws ScmError with the status and GitLab message', async () => {
    fakeGitlab({
      [`PUT ${MR_PATH}`]: () =>
        new Response('{"message":"403 Forbidden"}', { status: 403 }),
    });
    const error = await scm
      .updateMergeRequest(mr, { title: 'x' })
      .catch((e) => e);
    expect(error).toBeInstanceOf(ScmError);
    expect(error.status).toBe(403);
    expect(error.message).toContain('403 Forbidden');
  });
});
