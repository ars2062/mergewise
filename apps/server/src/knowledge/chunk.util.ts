import { Lang, parse } from '@ast-grep/napi';

import { redactSecrets } from '../agent/model-input.util.js';

export const indexable = (path: string) =>
  /\.(?:[cm]?[jt]sx?|py|go|rs|java|kt|cs|rb|php|cpp|c|h|swift|sql|mdx?|rst|txt|css|html|vue|svelte)$/i.test(
    path,
  ) &&
  !/(^|\/)(?:\.|node_modules\/|vendor\/|coverage\/|dist\/|build\/|target\/|generated\/)|(?:secret|credential|password|private[_-]?key)|\.(min|generated|bundle)\./i.test(
    path,
  ) &&
  redactSecrets(path) === path;

export const chunkFile = (path: string, raw: string) => {
  if (
    !indexable(path) ||
    Buffer.byteLength(raw) > 128 * 1024 ||
    /[\0\uFFFD]/.test(raw) ||
    /auto.?generated|do not edit|BEGIN .*PRIVATE KEY/i.test(raw.slice(0, 512))
  )
    return [];
  const text = redactSecrets(raw);
  const lines = text.split('\n');
  if (lines.some((line) => line.length > 1800)) return [];
  const boundaries = new Set<number>();
  const lang = /\.tsx$/.test(path)
    ? Lang.Tsx
    : /\.[cm]?ts$/.test(path)
      ? Lang.TypeScript
      : /\.[cm]?jsx?$/.test(path)
        ? Lang.JavaScript
        : null;
  if (lang) {
    const root = parse(lang, text).root();
    for (const node of root.children()) {
      if (!node.isNamed()) continue;
      if (/declaration|export_statement/.test(String(node.kind())))
        boundaries.add(node.range().start.line);
    }
  }
  const chunks: { first: number; last: number; content: string }[] = [];
  let start = 0,
    size = 0;
  const flush = (end: number) => {
    const content = lines.slice(start, end).join('\n');
    if (content.trim()) chunks.push({ first: start + 1, last: end, content });
    start = end;
    size = 0;
  };
  for (const [i, line] of lines.entries()) {
    if (boundaries.has(i) || size + line.length + 1 > 2000 || i - start >= 80)
      flush(i);
    size += line.length + 1;
  }
  flush(lines.length);
  return chunks;
};
