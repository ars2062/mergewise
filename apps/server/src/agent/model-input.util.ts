import {
  type Anchor,
  type DiffLine,
  findDiffLine,
  parseUnifiedDiff,
} from '../scm/index.js';

const SECRET_PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\bglpat-[A-Za-z0-9_-]{20,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/g,
  /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}/g,
  /\bxox[abpr]-[A-Za-z0-9-]{10,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{35}\b/g,
];

/** `password = "…"`-style assignments of a quoted literal. */
const ASSIGNED_SECRET =
  /\b((?:password|passwd|secret|api[_-]?key|token|private[_-]?key)\w*\s*[:=]\s*)(["'])([^"'\s]{8,})\2/gi;

/**
 * Masks credentials (API keys, tokens, private keys, quoted password literals) before text is sent
 * to a model.
 */
export const redactSecrets = (text: string) =>
  SECRET_PATTERNS.reduce(
    (result, pattern) => result.replace(pattern, '[redacted]'),
    text,
  ).replace(ASSIGNED_SECRET, '$1$2[redacted]$2');

/**
 * Fences text written by other people so the model treats it as data. A forged closing tag inside
 * the text is defused.
 */
export const wrapUntrusted = (source: string, text: string) =>
  `<untrusted source="${source.replace(/"/g, "'")}">\n${redactSecrets(text).replace(/<\/untrusted>/gi, '</ untrusted>')}\n</untrusted>`;

const pad = (value: number | undefined) =>
  (value === undefined ? '' : String(value)).padStart(4);

const formatLine = (line: DiffLine) => {
  const oldLine = line.kind === 'added' ? undefined : line.oldLine;
  const newLine = line.kind === 'removed' ? undefined : line.newLine;
  const marker =
    line.kind === 'added' ? '+' : line.kind === 'removed' ? '-' : ' ';
  return `${pad(oldLine)} ${pad(newLine)} ${marker} ${line.text}`;
};

/**
 * Renders a unified diff with explicit numbers: old line, new line, marker, text. A jump in new
 * line numbers between hunks shows as `⋮`. This is what anchors refer to.
 */
export const formatDiff = (diff: string) => {
  const output: string[] = [];
  let lastNewLine: number | undefined;
  for (const line of parseUnifiedDiff(diff)) {
    const newLine = line.kind === 'removed' ? undefined : line.newLine;
    if (
      newLine !== undefined &&
      lastNewLine !== undefined &&
      newLine > lastNewLine + 1
    ) {
      output.push('   ⋮');
    }
    if (newLine !== undefined) lastNewLine = newLine;
    output.push(formatLine(line));
  }
  return output.join('\n');
};

/**
 * Numbers lines `start` to `end` (1-based, inclusive) of a file.
 */
export const numberLines = (text: string, start: number, end: number) =>
  text
    .split('\n')
    .slice(start - 1, end)
    .map((line, index) => `${String(start + index).padStart(4)}  ${line}`)
    .join('\n');

/**
 * Returns the diff lines around an anchor in unified-diff form, for showing next to a finding.
 * @returns `null` when the anchor is not in the diff.
 */
export const diffContext = (
  diff: string,
  anchor: Pick<Anchor, 'line' | 'oldLine'>,
  radius = 3,
) => {
  const lines = parseUnifiedDiff(diff);
  const target = findDiffLine(lines, anchor);
  if (!target) return null;
  const index = lines.indexOf(target);
  return lines
    .slice(Math.max(0, index - radius), index + radius + 1)
    .map((line) => {
      const marker =
        line.kind === 'added' ? '+' : line.kind === 'removed' ? '-' : ' ';
      return `${marker}${line.text}`;
    })
    .join('\n');
};

/** Redacts individual strings before memory tool arguments and results are stored in traces. */
export const redactMemoryTrace = (value: unknown): unknown => {
  if (typeof value === 'string') return redactSecrets(value);
  if (Array.isArray(value)) return value.map(redactMemoryTrace);
  if (value !== null && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        redactMemoryTrace(item),
      ]),
    );
  return value;
};
