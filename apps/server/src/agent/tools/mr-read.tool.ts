import { tool } from 'ai';
import { z } from 'zod';

import type {
  Commit,
  DiffSnapshot,
  MergeRequest,
  MrRef,
  ScmProvider,
} from '../../scm/index.js';
import { parseUnifiedDiff } from '../../scm/index.js';
import { formatDiff, numberLines, wrapUntrusted } from '../model-input.util.js';
import type { visibleReads } from '../review-loop.util.js';

const MAX_FILE_LINES = 400;
const MAX_NOTE_CHARS = 1_500;

export type MrReadContext = {
  reviewScope?: ReadonlySet<string>;
  visible?: () => ReturnType<typeof visibleReads>;
  scm: ScmProvider;
  mrRef: MrRef;
  mr: MergeRequest;
  snapshot: DiffSnapshot;
  commits: Commit[];
  /** Files changed since the last review; `null` for a full review. */
  changedSinceLastReview: string[] | null;
};

const status = (change: DiffSnapshot['changes'][number]) => {
  if (change.isNew) return 'added';
  if (change.isDeleted) return 'deleted';
  if (change.isRenamed) return 'renamed';
  return 'modified';
};

/**
 * Read-only tools over one MR: overview, changed files, diffs, files at the head, code search and
 * existing discussions. Everything written by people is wrapped as untrusted data.
 */
export const createMrReadTools = (context: MrReadContext) => {
  const { scm, mrRef, mr, snapshot, commits, changedSinceLastReview } = context;
  const headSha = snapshot.diffRefs.headSha;

  return {
    get_mr_overview: tool({
      description:
        'Title, description, branches, labels, author and commit messages of the merge request.',
      inputSchema: z.object({}),
      execute: async () => ({
        title: mr.title,
        author: mr.authorUsername,
        sourceBranch: mr.sourceBranch,
        targetBranch: mr.targetBranch,
        labels: mr.labels,
        headSha,
        description: wrapUntrusted('mr description', mr.description),
        commits: wrapUntrusted(
          'commit messages',
          commits
            .map((c) => `${c.sha.slice(0, 8)} ${c.message.trim()}`)
            .join('\n\n'),
        ),
      }),
    }),

    list_changed_files: tool({
      description:
        'Files changed by the MR with their status and size. On follow-ups, needsReview includes outstanding work, changed files and affected groups.',
      inputSchema: z.object({}),
      execute: async () =>
        snapshot.changes.map((change) => {
          const lines = parseUnifiedDiff(change.diff);
          return {
            path: change.newPath,
            ...(change.isRenamed && { oldPath: change.oldPath }),
            status: status(change),
            added: lines.filter((l) => l.kind === 'added').length,
            removed: lines.filter((l) => l.kind === 'removed').length,
            ...(change.isTooLarge && { isTooLarge: true }),
            ...(context.reviewScope && {
              needsReview: context.reviewScope.has(change.newPath),
            }),
            ...(changedSinceLastReview && {
              isNewSinceLastReview: changedSinceLastReview.includes(
                change.newPath,
              ),
            }),
          };
        }),
    }),

    get_file_diff: tool({
      description:
        'The diff of one changed file. Each line shows: old line number, new line number, +/-/space, text. Anchor findings to these numbers.',
      inputSchema: z.object({ path: z.string() }),
      execute: async ({ path }) => {
        const change = snapshot.changes.find(
          (c) => c.newPath === path || c.oldPath === path,
        );
        if (!change) return { error: `${path} is not changed in this MR.` };
        if (context.visible?.().diffs.has(path))
          return {
            alreadyRead: true,
            path,
            message:
              'Use the earlier get_file_diff result in this conversation.',
          };
        if (change.isTooLarge) {
          return {
            error: `The diff of ${path} is too large to show. Use read_file instead.`,
          };
        }
        return {
          path,
          diff: wrapUntrusted(`diff of ${path}`, formatDiff(change.diff)),
        };
      },
    }),

    read_file: tool({
      description: `A file at the MR head, with line numbers. At most ${MAX_FILE_LINES} lines per call; ask for a range to read more.`,
      inputSchema: z.object({
        path: z.string(),
        startLine: z.number().int().min(1).default(1),
        endLine: z.number().int().min(1).optional(),
      }),
      execute: async ({ path, startLine, endLine }) => {
        const limit = Math.min(
          endLine ?? Infinity,
          startLine + MAX_FILE_LINES - 1,
        );
        if (context.visible?.().covers(path, startLine, limit))
          return {
            alreadyRead: true,
            path,
            message:
              'These lines are already in the conversation. Use the earlier read_file results.',
          };
        const text = await scm.getFile(mrRef.projectId, path, headSha);
        if (text === null)
          return { error: `${path} does not exist at the MR head.` };
        const totalLines = text.split('\n').length;
        const end = Math.min(limit, totalLines);
        return {
          path,
          totalLines,
          shownLines: `${startLine}-${end}`,
          content: wrapUntrusted(
            `file ${path}`,
            numberLines(text, startLine, end),
          ),
        };
      },
    }),

    search_code: tool({
      description:
        'Searches the repository at the MR head for text. Use it to find how the codebase already does something.',
      inputSchema: z.object({ query: z.string().min(2).max(200) }),
      execute: async ({ query }) => {
        if (context.visible?.().queries.has(query))
          return {
            alreadyRead: true,
            message: 'Use the earlier search_code results for this query.',
          };
        const hits = await scm.searchCode(mrRef.projectId, query, headSha);
        return hits.map((hit) => ({
          path: hit.path,
          startLine: hit.startLine,
          snippet: wrapUntrusted(`search hit in ${hit.path}`, hit.snippet),
        }));
      },
    }),

    list_discussions: tool({
      description:
        'Existing discussions on the MR (open and resolved) and pending draft notes. Never raise a point already made here.',
      inputSchema: z.object({}),
      execute: async () => {
        const [discussions, drafts] = await Promise.all([
          scm.listDiscussions(mrRef),
          scm.listDraftNotes(mrRef),
        ]);
        const clip = (text: string) =>
          text.length > MAX_NOTE_CHARS
            ? `${text.slice(0, MAX_NOTE_CHARS)}…`
            : text;
        return {
          discussions: discussions
            .filter((d) => d.notes.some((n) => !n.isSystem))
            .map((d) => ({
              anchor: d.anchor ?? null,
              isResolved: d.isResolved,
              notes: d.notes
                .filter((n) => !n.isSystem)
                .map((n) => ({
                  author: n.authorUsername,
                  body: wrapUntrusted(
                    `comment by ${n.authorUsername}`,
                    clip(n.body),
                  ),
                })),
            })),
          drafts: drafts.map((d) => ({
            anchor: d.anchor ?? null,
            body: wrapUntrusted('draft note', clip(d.body)),
          })),
        };
      },
    }),
  };
};
