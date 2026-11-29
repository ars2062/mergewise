import type { PromptMode } from '@mergewise/shared';

export type PromptLayer = {
  source: 'global' | 'project' | 'repo';
  mode: PromptMode;
  /** `null` means the layer is reset and doesn't apply. */
  body: string | null;
};

/**
 * Stacks prompt layers on the built-in default, lowest first (global, project, repo).
 * `append` adds to what's below; `replace` drops it.
 * @returns The combined template and the sources that are part of it.
 */
export const resolvePromptTemplate = (
  defaultBody: string,
  layers: PromptLayer[],
) => {
  let template = defaultBody;
  let sources = ['default'];
  for (const layer of layers) {
    if (layer.body === null) continue;
    if (layer.mode === 'replace') {
      template = layer.body;
      sources = [layer.source];
    } else {
      template = `${template}\n\n${layer.body}`;
      sources.push(layer.source);
    }
  }
  return { template, sources };
};

const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

/**
 * Reads a repo prompt file (`.ai-review/<kind>.md`). Optional front matter `mode: replace`
 * replaces the prompt; without it the file is appended.
 * @returns `null` for an empty file.
 */
export const parseRepoPrompt = (
  text: string,
): { mode: PromptMode; body: string } | null => {
  const frontMatter = FRONT_MATTER.exec(text);
  const body = (frontMatter ? text.slice(frontMatter[0].length) : text).trim();
  if (!body) return null;
  const isReplace = /^mode:\s*replace\s*$/m.test(frontMatter?.[1] ?? '');
  return { mode: isReplace ? 'replace' : 'append', body };
};
