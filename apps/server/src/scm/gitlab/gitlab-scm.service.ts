import {
  type CodeSearchHit,
  type Commit,
  type CreateHookOptions,
  type Discussion,
  type DraftNote,
  type FileChange,
  type MergeRequest,
  type MrRef,
  type NewComment,
  ScmError,
  type ScmProject,
  type ScmProvider,
} from '../scm.type.js';
import {
  fromGitlabPosition,
  type GitlabPositionResponse,
  toGitlabPosition,
} from './gitlab-position.util.js';

const TIMEOUT_MS = 30_000;
const PAGE_SIZE = 100;
const MAX_PAGES = 50;

type Query = Record<string, string | number | boolean | undefined>;

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  query?: Query;
  body?: unknown;
};

type GitlabProject = {
  id: number;
  path_with_namespace: string;
  web_url: string;
  default_branch: string | null;
};

type GitlabMergeRequest = {
  iid: number;
  project_id: number;
  title: string;
  description: string | null;
  source_branch: string;
  target_branch: string;
  state: MergeRequest['state'];
  draft: boolean;
  labels: string[];
  author: { username: string };
  web_url: string;
  diff_refs: { base_sha: string; start_sha: string; head_sha: string } | null;
};

type GitlabDiff = {
  old_path: string;
  new_path: string;
  new_file: boolean;
  deleted_file: boolean;
  renamed_file: boolean;
  diff: string;
  too_large?: boolean;
  collapsed?: boolean;
};

type GitlabNote = {
  id: number;
  body: string;
  author: { username: string };
  system: boolean;
  created_at: string;
  resolvable: boolean;
  resolved?: boolean;
  position?: GitlabPositionResponse;
};

type GitlabDiscussion = { id: string; notes: GitlabNote[] };

type GitlabDraftNote = {
  id: number;
  note: string;
  discussion_id: string | null;
  position?: GitlabPositionResponse;
};

const toProject = (project: GitlabProject): ScmProject => ({
  id: String(project.id),
  pathWithNamespace: project.path_with_namespace,
  webUrl: project.web_url,
  defaultBranch: project.default_branch,
});

const toChange = (diff: GitlabDiff): FileChange => ({
  oldPath: diff.old_path,
  newPath: diff.new_path,
  isNew: diff.new_file,
  isDeleted: diff.deleted_file,
  isRenamed: diff.renamed_file,
  diff: diff.diff ?? '',
  isTooLarge: Boolean(diff.too_large || diff.collapsed) && !diff.diff,
});

const toDiscussion = (discussion: GitlabDiscussion): Discussion => {
  const first = discussion.notes[0];
  return {
    id: discussion.id,
    isResolvable: first?.resolvable ?? false,
    isResolved: first?.resolved ?? false,
    anchor: fromGitlabPosition(first?.position),
    notes: discussion.notes.map((note) => ({
      id: String(note.id),
      body: note.body,
      authorUsername: note.author.username,
      isSystem: note.system,
      createdAt: note.created_at,
    })),
  };
};

/**
 * {@link ScmProvider} over the GitLab REST API v4 (gitlab.com and self-managed).
 */
export class GitlabScm implements ScmProvider {
  private readonly apiUrl: string;

  constructor(
    baseUrl: string,
    private readonly token: string,
  ) {
    this.apiUrl = new URL(
      'api/v4/',
      baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`,
    ).toString();
  }

  private async send(path: string, options: RequestOptions = {}) {
    const url = new URL(path, this.apiUrl);
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    const response = await fetch(url, {
      method: options.method ?? 'GET',
      headers: {
        'PRIVATE-TOKEN': this.token,
        ...(options.body !== undefined && {
          'Content-Type': 'application/json',
        }),
      },
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new ScmError(
        response.status,
        `GitLab answered ${response.status} for ${options.method ?? 'GET'} /api/v4/${path}${detail ? `: ${detail.slice(0, 300)}` : ''}`,
      );
    }
    return response;
  }

  private async request<T>(path: string, options?: RequestOptions) {
    const response = await this.send(path, options);
    return (response.status === 204 ? undefined : await response.json()) as T;
  }

  private async paginate<T>(path: string, query: Query = {}, strict = false) {
    const items: T[] = [];
    let page: string | null = '1';
    for (let count = 0; page && count < MAX_PAGES; count++) {
      const response = await this.send(path, {
        query: { ...query, per_page: PAGE_SIZE, page },
      });
      items.push(...((await response.json()) as T[]));
      page = response.headers.get('x-next-page') || null;
    }
    if (strict && page) throw new Error('Repository exceeds tree page limit');
    return items;
  }

  private project(projectId: string) {
    return `projects/${encodeURIComponent(projectId)}`;
  }

  private mr(mr: MrRef) {
    return `${this.project(mr.projectId)}/merge_requests/${mr.iid}`;
  }

  async getCurrentUser() {
    const user = await this.request<{ id: number; username: string }>('user');
    return { id: String(user.id), username: user.username };
  }

  async getTokenScopes() {
    const self = await this.request<{ scopes: string[] }>(
      'personal_access_tokens/self',
    );
    return self.scopes;
  }

  async searchProjects(query: string) {
    const projects = await this.request<GitlabProject[]>('projects', {
      query: {
        search: query,
        membership: true,
        simple: true,
        order_by: 'last_activity_at',
        per_page: 20,
      },
    });
    return projects.map(toProject);
  }

  async getProject(projectId: string) {
    return toProject(
      await this.request<GitlabProject>(this.project(projectId)),
    );
  }

  async createProjectHook(projectId: string, options: CreateHookOptions) {
    const hook = await this.request<{ id: number }>(
      `${this.project(projectId)}/hooks`,
      {
        method: 'POST',
        body: {
          url: options.url,
          token: options.token,
          merge_requests_events: true,
          note_events: true,
          push_events: false,
          enable_ssl_verification: options.url.startsWith('https://'),
        },
      },
    );
    return String(hook.id);
  }

  async deleteProjectHook(projectId: string, hookId: string) {
    await this.request(`${this.project(projectId)}/hooks/${hookId}`, {
      method: 'DELETE',
    });
  }

  async listOpen(id: string, page: number) {
    const rows = await this.request<GitlabMergeRequest[]>(
      this.project(id) + '/merge_requests',
      {
        query: {
          state: 'opened',
          scope: 'all',
          page,
          per_page: 25,
          order_by: 'updated_at',
        },
      },
    );
    return rows.map((m) => ({
      iid: m.iid,
      title: m.title,
      isDraft: m.draft,
      webUrl: m.web_url,
    }));
  }
  async getMergeRequest(mr: MrRef): Promise<MergeRequest> {
    const data = await this.request<GitlabMergeRequest>(this.mr(mr));
    if (!data.diff_refs) {
      throw new ScmError(
        409,
        'GitLab has not computed the diff of this MR yet',
      );
    }
    return {
      iid: data.iid,
      projectId: mr.projectId,
      title: data.title,
      description: data.description ?? '',
      sourceBranch: data.source_branch,
      targetBranch: data.target_branch,
      state: data.state,
      isDraft: data.draft,
      labels: data.labels,
      authorUsername: data.author.username,
      webUrl: data.web_url,
      diffRefs: {
        baseSha: data.diff_refs.base_sha,
        startSha: data.diff_refs.start_sha,
        headSha: data.diff_refs.head_sha,
      },
    };
  }

  async listChanges(mr: MrRef) {
    try {
      const diffs = await this.paginate<GitlabDiff>(`${this.mr(mr)}/diffs`);
      return diffs.map(toChange);
    } catch (error) {
      if (!(error instanceof ScmError) || error.status !== 404) throw error;
      const legacy = await this.request<{ changes: GitlabDiff[] }>(
        `${this.mr(mr)}/changes`,
      );
      return legacy.changes.map(toChange);
    }
  }

  async listCommits(mr: MrRef): Promise<Commit[]> {
    const commits = await this.paginate<{
      id: string;
      title: string;
      message: string;
    }>(`${this.mr(mr)}/commits`);
    return commits.map((commit) => ({
      sha: commit.id,
      title: commit.title,
      message: commit.message,
    }));
  }

  async compareFiles(projectId: string, from: string, to: string) {
    const result = await this.request<{
      compare_timeout?: boolean;
      overflow?: boolean;
      diffs: {
        new_path: string;
        old_path?: string;
        renamed_file?: boolean;
        deleted_file?: boolean;
      }[];
    }>(`${this.project(projectId)}/repository/compare`, {
      query: { from, to, straight: true },
    });
    if (result.compare_timeout || result.overflow || !result.diffs?.length)
      return null;
    const paths = new Set<string>();
    for (const diff of result.diffs) {
      if (
        !diff.new_path ||
        ((diff.renamed_file || diff.deleted_file) && !diff.old_path)
      )
        return null;
      paths.add(diff.new_path);
      if (diff.old_path) paths.add(diff.old_path);
    }
    return [...paths];
  }

  async updateMergeRequest(
    mr: MrRef,
    changes: { title?: string; description?: string },
  ) {
    await this.request(this.mr(mr), { method: 'PUT', body: changes });
  }

  async getFile(projectId: string, path: string, ref: string) {
    try {
      const response = await this.send(
        `${this.project(projectId)}/repository/files/${encodeURIComponent(path)}/raw`,
        { query: { ref } },
      );
      return await response.text();
    } catch (error) {
      if (error instanceof ScmError && error.status === 404) return null;
      throw error;
    }
  }

  async knowledgeTree(
    projectId: string,
    branch: string,
    previous?: string | null,
  ) {
    const base = this.project(projectId) + '/repository';
    const { commit } = await this.request<{ commit: { id: string } }>(
      base + '/branches/' + encodeURIComponent(branch),
    );
    if (commit.id === previous) return null;
    const entries = await this.paginate<{
      path: string;
      type: string;
      id: string;
      mode: string;
    }>(base + '/tree', { recursive: true, ref: commit.id }, true);
    return {
      sha: commit.id,
      files: entries.filter((e) => e.type === 'blob' && e.mode !== '120000'),
    };
  }

  async listFiles(projectId: string, path: string, ref: string) {
    try {
      const entries = await this.paginate<{ path: string; type: string }>(
        `${this.project(projectId)}/repository/tree`,
        { path, ref, recursive: true },
      );
      return entries
        .filter((entry) => entry.type === 'blob')
        .map((entry) => entry.path);
    } catch (error) {
      if (error instanceof ScmError && error.status === 404) return [];
      throw error;
    }
  }

  async searchCode(
    projectId: string,
    query: string,
    ref: string,
  ): Promise<CodeSearchHit[]> {
    const hits = await this.request<
      { path: string; startline: number; data: string }[]
    >(`${this.project(projectId)}/search`, {
      query: { scope: 'blobs', search: query, ref, per_page: 20 },
    });
    return hits.map((hit) => ({
      path: hit.path,
      startLine: hit.startline,
      snippet: hit.data,
    }));
  }

  async listDiscussions(mr: MrRef) {
    const discussions = await this.paginate<GitlabDiscussion>(
      `${this.mr(mr)}/discussions`,
    );
    return discussions.map(toDiscussion);
  }

  async listDraftNotes(mr: MrRef): Promise<DraftNote[]> {
    const drafts = await this.paginate<GitlabDraftNote>(
      `${this.mr(mr)}/draft_notes`,
    );
    return drafts.map((draft) => ({
      id: String(draft.id),
      body: draft.note,
      discussionId: draft.discussion_id ?? undefined,
      anchor: fromGitlabPosition(draft.position),
    }));
  }

  /**
   * Maps a comment's anchor to a GitLab position, against its snapshot or the MR's current diff.
   * @throws {ScmError} 422 when the anchor is not on a line of the diff.
   */
  private async position(mr: MrRef, comment: NewComment) {
    const { anchor } = comment;
    if (!anchor) return undefined;
    const snapshot = comment.snapshot ?? {
      diffRefs: (await this.getMergeRequest(mr)).diffRefs,
      changes: await this.listChanges(mr),
    };
    const position = toGitlabPosition(
      snapshot.changes,
      anchor,
      snapshot.diffRefs,
    );
    if (!position) {
      throw new ScmError(
        422,
        `${anchor.path}:${anchor.line ?? anchor.oldLine} is not part of the diff`,
      );
    }
    return position;
  }

  async createDiscussion(mr: MrRef, comment: NewComment) {
    const position = await this.position(mr, comment);
    const discussion = await this.request<GitlabDiscussion>(
      `${this.mr(mr)}/discussions`,
      { method: 'POST', body: { body: comment.body, position } },
    );
    return {
      discussionId: discussion.id,
      noteId: String(discussion.notes[0].id),
    };
  }

  async createDraftNote(mr: MrRef, comment: NewComment) {
    const position = await this.position(mr, comment);
    const draft = await this.request<GitlabDraftNote>(
      `${this.mr(mr)}/draft_notes`,
      { method: 'POST', body: { note: comment.body, position } },
    );
    return String(draft.id);
  }

  async replyToDiscussion(mr: MrRef, discussionId: string, body: string) {
    const note = await this.request<GitlabNote>(
      `${this.mr(mr)}/discussions/${discussionId}/notes`,
      { method: 'POST', body: { body } },
    );
    return String(note.id);
  }

  async setDiscussionResolved(
    mr: MrRef,
    discussionId: string,
    isResolved: boolean,
  ) {
    await this.request(`${this.mr(mr)}/discussions/${discussionId}`, {
      method: 'PUT',
      query: { resolved: isResolved },
    });
  }

  async createNote(mr: MrRef, body: string) {
    const note = await this.request<GitlabNote>(`${this.mr(mr)}/notes`, {
      method: 'POST',
      body: { body },
    });
    return String(note.id);
  }

  async updateNote(mr: MrRef, noteId: string, body: string) {
    await this.request(`${this.mr(mr)}/notes/${noteId}`, {
      method: 'PUT',
      body: { body },
    });
  }
}
