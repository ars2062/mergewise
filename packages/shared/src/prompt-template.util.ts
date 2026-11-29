export type TemplateVariables = Record<string, string | number | undefined>;

const VARIABLE = /\{\{\s*([\w.]+)\s*\}\}/g;
const IF_BLOCK =
  /\{\{#if\s+([\w.]+)\s*\}\}([\s\S]*?)(?:\{\{else\}\}([\s\S]*?))?\{\{\/if\}\}/g;
/** `{{name}}` or `{{#if name}}`; `{{/if}}` doesn't match, `{{else}}` is filtered out. */
const ANY_NAME = /\{\{\s*(?:#if\s+)?([\w.]+)\s*\}\}/g;

const isTruthy = (value: TemplateVariables[string]) =>
  value !== undefined && value !== '' && value !== 0;

/**
 * Renders a prompt template: `{{name}}` is replaced by the variable (empty when missing) and
 * `{{#if name}}…{{else}}…{{/if}}` keeps the first branch when the variable is non-empty.
 * `if` blocks don't nest.
 */
export const renderTemplate = (
  template: string,
  variables: TemplateVariables,
) =>
  template
    .replace(IF_BLOCK, (_, name: string, whenSet: string, whenEmpty = '') =>
      isTruthy(variables[name]) ? whenSet : whenEmpty,
    )
    .replace(VARIABLE, (_, name: string) => String(variables[name] ?? ''));

/**
 * Lists the variable names a template uses that aren't in `known`, in first-use order.
 */
export const findUnknownVariables = (
  template: string,
  known: readonly string[],
) => {
  const names = [...template.matchAll(ANY_NAME)].map((match) => match[1]);
  return [
    ...new Set(
      names.filter((name) => name !== 'else' && !known.includes(name)),
    ),
  ];
};
