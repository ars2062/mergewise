import type { ModelMessage } from 'ai';

const REDIRECT_AFTER = 3;
const RESTRICT_AFTER = 5;
export const FINALIZE_AFTER = RESTRICT_AFTER + 1;

export const reviewGuidance = (stalled: number, system: string) => {
  if (stalled < REDIRECT_AFTER) return { system };
  const restricted = stalled >= RESTRICT_AFTER;
  const instruction = restricted
    ? 'Evaluate the evidence already gathered. Report verified findings, complete inspected groups or finish with a summary identifying unchecked work. Do not invent findings.'
    : 'Investigation has stalled. Change focus to an unchecked change or record your assessment. Avoid repeating reads and failed calls.';
  return {
    system: system + '\n\n' + instruction,
    ...(restricted && {
      activeTools: ['add_finding', 'complete_review_task', 'finish_review'],
      toolChoice: 'required' as const,
    }),
  };
};

/** Only intact tool results in the current conversation can replace another read. */
export const visibleReads = (messages: ModelMessage[]) => {
  const ranges = new Map<
    string,
    { start: number; end: number; total: number }[]
  >();
  const metadata = new Set<string>();
  const excerpts = new Set<string>();
  const diffs = new Set<string>();
  const searches = new Map<string, string>();
  const queries = new Set<string>();
  for (const message of messages) {
    if (message.role === 'assistant' && Array.isArray(message.content)) {
      for (const part of message.content) {
        if (part.type === 'tool-call' && part.toolName === 'search_code') {
          const input = part.input as { query?: string } | null;
          if (input?.query) searches.set(part.toolCallId, input.query);
        }
      }
    }
    if (message.role !== 'tool') continue;
    for (const part of message.content) {
      if (part.type !== 'tool-result' || part.output.type !== 'json') continue;
      const value = part.output.value;
      if (!value || typeof value !== 'object' || 'error' in value) continue;
      if (
        (part.toolName === 'get_mr_overview' && 'headSha' in value) ||
        (part.toolName === 'list_changed_files' && Array.isArray(value))
      )
        metadata.add(part.toolName);
      if (part.toolName === 'search_code' && Array.isArray(value)) {
        const query = searches.get(part.toolCallId);
        if (query) queries.add(query);
      }
      if (!('path' in value) || typeof value.path !== 'string') continue;
      if (
        part.toolName === 'get_review_evidence' &&
        'anchors' in value &&
        Array.isArray(value.anchors) &&
        'excerpt' in value
      )
        for (const anchor of value.anchors)
          excerpts.add(JSON.stringify([value.path, anchor]));
      if (part.toolName === 'get_file_diff' && 'diff' in value)
        diffs.add(value.path);
      if (
        part.toolName !== 'read_file' ||
        !('content' in value) ||
        typeof value.shownLines !== 'string' ||
        typeof value.totalLines !== 'number'
      )
        continue;
      const [start, end] = value.shownLines.split('-').map(Number);
      const list = ranges.get(value.path) ?? [];
      list.push({ start, end, total: value.totalLines });
      ranges.set(value.path, list);
    }
  }
  return {
    metadata,
    excerpts,
    diffs,
    queries,
    covers: (path: string, start: number, end: number) => {
      const list = ranges.get(path);
      if (!list || start > end) return false;
      const last = Math.min(end, list[0].total);
      if (start > last) return false;
      let next = start;
      for (const range of list.sort((a, b) => a.start - b.start)) {
        if (range.start > next) break;
        next = Math.max(next, range.end + 1);
        if (next > last) return true;
      }
      return false;
    },
  };
};
