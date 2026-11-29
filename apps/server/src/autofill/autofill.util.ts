import { createHash } from 'node:crypto';

const DRAFT_PREFIX = /^\s*(?:draft:|\[draft\]|\(draft\))\s*/i;
const BLOCK =
  /<!-- ai-autofill:v1 sha=(\w+) hash=(\w+) -->\n([\s\S]*?)\n<!-- \/ai-autofill -->/;

const hash = (text: string) =>
  createHash('sha256').update(text.trim()).digest('hex').slice(0, 12);

/**
 * Wraps generated description text in hidden markers that record the head it was made from and a
 * hash of the text, so a later run can tell whether someone edited it.
 */
export const autofillBlock = (text: string, headSha: string) =>
  `<!-- ai-autofill:v1 sha=${headSha.slice(0, 8)} hash=${hash(text)} -->\n${text.trim()}\n<!-- /ai-autofill -->`;

/**
 * Puts a generated title in place of the marker. A `Draft:` prefix on the MR stays; one the model
 * added is dropped, as are a trailing period and anything after the first line.
 */
export const fillTitle = (title: string, marker: string, generated: string) => {
  const clean = generated
    .trim()
    .split('\n')[0]
    .replace(DRAFT_PREFIX, '')
    .replace(/\.+$/, '')
    .trim();
  const prefix = DRAFT_PREFIX.exec(title)?.[0] ?? '';
  const rest = title.slice(prefix.length);
  const filled = rest.trim() === marker ? clean : rest.replace(marker, clean);
  return `${prefix.trim()}${prefix ? ' ' : ''}${filled.trim()}`;
};

/**
 * Replaces the marker in a description with the generated text; the author's other text stays.
 */
export const fillDescription = (
  description: string,
  marker: string,
  generated: string,
  headSha: string,
) => description.replace(marker, autofillBlock(generated, headSha));

/**
 * For `/ai-review describe`: replaces the earlier generated block, or appends one when there is
 * none. A block whose text no longer matches its hash was edited by hand and is left alone.
 */
export const refreshDescription = (
  description: string,
  generated: string,
  headSha: string,
): { description: string } | { isEditedByHand: true } => {
  const match = BLOCK.exec(description);
  if (match) {
    if (hash(match[3]) !== match[2]) return { isEditedByHand: true };
    return {
      description: description.replace(
        match[0],
        autofillBlock(generated, headSha),
      ),
    };
  }
  const block = autofillBlock(generated, headSha);
  return {
    description: description.trim()
      ? `${description.trimEnd()}\n\n${block}`
      : block,
  };
};
