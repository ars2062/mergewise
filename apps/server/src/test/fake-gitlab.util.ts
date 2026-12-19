import { vi } from 'vitest';

export type FakeGitlabCall = {
  method: string;
  path: string;
  query: URLSearchParams;
  body: Record<string, unknown> | undefined;
};

export type FakeGitlabOptions = {
  /** Head SHAs returned by successive MR reads; the last one repeats. */
  heads?: string[];
  diff?: string;
  comparison?: string[] | null;
  extraDiffs?: { path: string; diff: string; isNew?: boolean }[];
  files?: Record<string, string>;
  isDraft?: boolean;
  labels?: string[];
  title?: string;
  description?: string;
  discussions?: unknown[];
};

/** A discussion as GitLab returns it; the first note is the thread starter. */
export const fakeDiscussion = (
  id: string,
  notes: { author: string; body: string }[],
  options: { isResolved?: boolean; line?: number } = {},
) => ({
  id,
  notes: notes.map((note, index) => ({
    id: Number(`${id.replace(/\D/g, '') || 1}${index}`),
    body: note.body,
    author: { username: note.author },
    system: false,
    created_at: '2026-01-01T00:00:00Z',
    resolvable: true,
    resolved: options.isResolved ?? false,
    position: {
      position_type: 'text',
      new_path: 'src/a.ts',
      old_path: 'src/a.ts',
      new_line: options.line ?? 3,
      old_line: null,
    },
  })),
});

export const FAKE_DIFF = [
  '@@ -1,3 +1,4 @@',
  " import x from 'x';",
  '-const a = 1;',
  '+const a = 2;',
  '+const b = a / 0;',
  ' export { a };',
  '',
].join('\n');

const MR = '/api/v4/projects/3/merge_requests/12';

/**
 * Stubs `fetch` for `gitlab.example.com` (other hosts pass through) with a GitLab holding project 3 and MR !12 (`feature` into `main`) that changes
 * `src/a.ts`. Writes get increasing ids; every call is recorded in `calls`.
 */
export const stubFakeGitlab = (options: FakeGitlabOptions = {}) => {
  const heads = [...(options.heads ?? ['head1'])];
  const calls: FakeGitlabCall[] = [];
  let nextId = 100;

  const realFetch = globalThis.fetch;
  vi.stubGlobal('fetch', async (input: URL, init?: RequestInit) => {
    const url = new URL(input);
    if (url.hostname !== 'gitlab.example.com') return realFetch(input, init);
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const path = decodeURIComponent(url.pathname);
    calls.push({ method, path, query: url.searchParams, body });
    const route = `${method} ${path}`;
    const id = () => nextId++;
    const file =
      /^GET \/api\/v4\/projects\/3\/repository\/files\/(.+)\/raw$/.exec(route);
    if (file && options.files && Object.hasOwn(options.files, file[1])) {
      return new Response(options.files[file[1]]);
    }

    if (route === `GET ${MR}`) {
      const head = heads.length > 1 ? heads.shift()! : heads[0];
      return Response.json({
        iid: 12,
        title: options.title ?? 'Change constants',
        description: options.description ?? 'Bumps a.',
        source_branch: 'feature',
        target_branch: 'main',
        state: 'opened',
        draft: options.isDraft ?? false,
        labels: options.labels ?? [],
        author: { username: 'dev' },
        web_url: 'https://gitlab.example.com/group/app/-/merge_requests/12',
        diff_refs: { base_sha: 'base', start_sha: 'start', head_sha: head },
      });
    }
    if (route === `GET ${MR}/diffs`) {
      return Response.json([
        {
          old_path: 'src/a.ts',
          new_path: 'src/a.ts',
          new_file: false,
          deleted_file: false,
          renamed_file: false,
          diff: options.diff ?? FAKE_DIFF,
        },
        ...(options.extraDiffs ?? []).map(({ path, diff, isNew }) => ({
          old_path: path,
          new_path: path,
          new_file: isNew ?? true,
          deleted_file: false,
          renamed_file: false,
          diff,
        })),
      ]);
    }
    if (route === `GET ${MR}/commits`) {
      return Response.json([{ id: 'c1', title: 'bump a', message: 'bump a' }]);
    }
    if (route === `GET ${MR}/discussions`) {
      return Response.json(options.discussions ?? []);
    }
    if (route === `GET ${MR}/draft_notes`) return Response.json([]);
    if (route === `POST ${MR}/draft_notes`) return Response.json({ id: id() });
    if (route === `POST ${MR}/discussions`) {
      return Response.json({ id: `d${id()}`, notes: [{ id: id() }] });
    }
    if (route === `POST ${MR}/notes`) return Response.json({ id: id() });
    if (route.startsWith(`PUT ${MR}/notes/`)) return Response.json({});
    if (method === 'POST' && /\/discussions\/[^/]+\/notes$/.test(path)) {
      return Response.json({ id: id() });
    }
    if (method === 'PUT' && /\/discussions\/[^/]+$/.test(path)) {
      return Response.json({});
    }
    if (route === `PUT ${MR}`) return Response.json({});
    if (route === 'GET /api/v4/projects/3/repository/compare') {
      if (options.comparison === null)
        return new Response(null, { status: 404 });
      return Response.json({
        diffs: (options.comparison ?? ['src/a.ts']).map((new_path) => ({
          new_path,
        })),
      });
    }
    if (route === 'GET /api/v4/projects/3/search') return Response.json([]);
    return new Response('{"message":"404 Not found"}', { status: 404 });
  });

  return {
    calls,
    writes: () => calls.filter((call) => call.method !== 'GET'),
  };
};
