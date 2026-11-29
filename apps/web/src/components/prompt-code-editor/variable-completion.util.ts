import type {
  Completion,
  CompletionContext,
  CompletionResult,
} from '@codemirror/autocomplete';
import { PROMPT_VARIABLES } from '@mergewise/shared';

const OPTIONS: Completion[] = PROMPT_VARIABLES.map((variable) => ({
  label: variable.name,
  detail: variable.description,
  type: 'variable',
  apply: (view, completion, from, to) => {
    const hasClosing = view.state.sliceDoc(to, to + 2) === '}}';
    const insert = hasClosing ? completion.label : `${completion.label}}}`;
    view.dispatch({
      changes: { from, to, insert },
      selection: { anchor: from + insert.length },
    });
  },
}));

/**
 * Suggests template variables after `{{` and `{{#if `.
 */
export const variableCompletion = (
  context: CompletionContext,
): CompletionResult | null => {
  const match = context.matchBefore(/\{\{\s*(?:#if\s+)?[\w.]*/);
  if (!match) return null;
  const nameLength = /[\w.]*$/.exec(match.text)?.[0].length ?? 0;
  return {
    from: match.to - nameLength,
    options: OPTIONS,
    validFor: /^[\w.]*$/,
  };
};
