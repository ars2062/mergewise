/** Identifies a merge request: the project (numeric id or `group/path`) and the MR number in it. */
export type MrRef = {
  projectId: string;
  iid: number;
};

export type DiffRefs = {
  baseSha: string;
  startSha: string;
  headSha: string;
};

export type MergeRequest = {
  iid: number;
  projectId: string;
  title: string;
  description: string;
  sourceBranch: string;
  targetBranch: string;
  state: 'opened' | 'closed' | 'merged' | 'locked';
  isDraft: boolean;
  labels: string[];
  authorUsername: string;
  webUrl: string;
  diffRefs: DiffRefs;
};

export type FileChange = {
  oldPath: string;
  newPath: string;
  isNew: boolean;
  isDeleted: boolean;
  isRenamed: boolean;
  /** Unified diff hunks; empty when the SCM didn't send them (`isTooLarge`). */
  diff: string;
  isTooLarge: boolean;
};

export type Commit = {
  sha: string;
  title: string;
  message: string;
};

/** Where a comment points. No line fields means a comment on the file as a whole is not allowed; use a general note. */
export type Anchor = {
  path: string;
  /** Line in the new file (added or unchanged line). */
  line?: number;
  /** Line in the old file (deleted line). */
  oldLine?: number;
};

export type Note = {
  id: string;
  body: string;
  authorUsername: string;
  isSystem: boolean;
  createdAt: string;
};

export type Discussion = {
  id: string;
  isResolvable: boolean;
  isResolved: boolean;
  /** Set for discussions on a diff line. */
  anchor?: Anchor;
  notes: Note[];
};

export type DraftNote = {
  id: string;
  body: string;
  discussionId?: string;
  anchor?: Anchor;
};

export type CodeSearchHit = {
  path: string;
  startLine: number;
  snippet: string;
};

export type ScmProject = {
  id: string;
  pathWithNamespace: string;
  webUrl: string;
  defaultBranch: string | null;
};

export type CreateHookOptions = {
  url: string;
  token: string;
};

/** The diff a review was based on; anchors are positioned against it, not against the current head. */
export type DiffSnapshot = {
  diffRefs: DiffRefs;
  changes: FileChange[];
};

export type NewComment = {
  body: string;
  /** Omit for a general MR note. */
  anchor?: Anchor;
  /** Diff to position `anchor` against. Fetched from the MR when omitted. */
  snapshot?: DiffSnapshot;
};

/**
 * Everything the reviewer needs from a code host. GitLab implements it now; GitHub later.
 * Methods throw {@link ScmError} on HTTP failures.
 */
export type ScmProvider = {
  getCurrentUser(): Promise<{ id: string; username: string }>;
  getTokenScopes(): Promise<string[]>;

  searchProjects(query: string): Promise<ScmProject[]>;
  getProject(projectId: string): Promise<ScmProject>;
  createProjectHook(
    projectId: string,
    options: CreateHookOptions,
  ): Promise<string>;
  deleteProjectHook(projectId: string, hookId: string): Promise<void>;

  listOpen(
    projectId: string,
    page: number,
  ): Promise<import('@mergewise/shared').OpenMrDto[]>;
  getMergeRequest(mr: MrRef): Promise<MergeRequest>;
  listChanges(mr: MrRef): Promise<FileChange[]>;
  listCommits(mr: MrRef): Promise<Commit[]>;
  /** @returns Changed paths, including both sides of renames, or null for incomplete comparisons. */
  compareFiles(
    projectId: string,
    from: string,
    to: string,
  ): Promise<string[] | null>;
  updateMergeRequest(
    mr: MrRef,
    changes: { title?: string; description?: string },
  ): Promise<void>;

  /** @returns The file at `ref`, or `null` when it doesn't exist there. */
  getFile(projectId: string, path: string, ref: string): Promise<string | null>;
  /** @returns Paths of the files under `path` at `ref`, recursively; empty when the folder doesn't exist. */
  listFiles(projectId: string, path: string, ref: string): Promise<string[]>;
  searchCode(
    projectId: string,
    query: string,
    ref: string,
  ): Promise<CodeSearchHit[]>;

  listDiscussions(mr: MrRef): Promise<Discussion[]>;
  listDraftNotes(mr: MrRef): Promise<DraftNote[]>;

  /** Starts a published discussion, on a diff line when `anchor` is given. */
  createDiscussion(
    mr: MrRef,
    comment: NewComment,
  ): Promise<{ discussionId: string; noteId: string }>;
  /** Adds a draft note that the human publishes with "Submit review". */
  createDraftNote(mr: MrRef, comment: NewComment): Promise<string>;
  replyToDiscussion(
    mr: MrRef,
    discussionId: string,
    body: string,
  ): Promise<string>;
  setDiscussionResolved(
    mr: MrRef,
    discussionId: string,
    isResolved: boolean,
  ): Promise<void>;

  createNote(mr: MrRef, body: string): Promise<string>;
  updateNote(mr: MrRef, noteId: string, body: string): Promise<void>;
};

export class ScmError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
