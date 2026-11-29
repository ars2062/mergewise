import type { ToolSet } from 'ai';
import type { z } from 'zod';

export type PluginLogger = {
  info: (message: string, details?: Record<string, unknown>) => void;
  warn: (message: string, details?: Record<string, unknown>) => void;
  error: (message: string, details?: Record<string, unknown>) => void;
};

export type PluginMergeRequest = {
  iid: number;
  title: string;
  description: string;
  sourceBranch: string;
  targetBranch: string;
  headSha: string;
  webUrl: string;
};

/** What every hook receives. `settings` are the values an admin saved, parsed by `settingsSchema`. */
export type PluginContext<Settings> = {
  project: { id: string; path: string };
  mr: PluginMergeRequest;
  settings: Settings;
  logger: PluginLogger;
};

export type PluginFinding = {
  tag: string;
  text: string;
  path?: string;
  line?: number;
  oldLine?: number;
  state: string;
};

export type PluginReviewResult = {
  status: string;
  summary: string | null;
  findings: PluginFinding[];
};

/**
 * A code plugin. Every part is optional.
 */
export type ReviewPlugin<
  Schema extends z.ZodType = z.ZodType<Record<string, never>>,
> = {
  name: string;
  /** Settings an admin fills in; the UI renders a form from it. */
  settingsSchema?: Schema;
  /** Extra tools for the review agent. Their names get the plugin name as a prefix. */
  tools?: (
    context: PluginContext<z.infer<Schema>>,
  ) => ToolSet | Promise<ToolSet>;
  /** Text appended to the review prompt. */
  promptFragment?: (
    context: PluginContext<z.infer<Schema>>,
  ) => string | undefined | Promise<string | undefined>;
  /** Runs before the agent. Return `{ skip }` to skip the review with that reason. */
  beforeReview?: (
    context: PluginContext<z.infer<Schema>>,
  ) => void | { skip: string } | Promise<void | { skip: string }>;
  /** Runs after the review is stored and delivered. */
  afterReview?: (
    context: PluginContext<z.infer<Schema>>,
    result: PluginReviewResult,
  ) => void | Promise<void>;
};

/**
 * Declares a plugin with typed settings. Export the result as the package's default export.
 * @example
 * export default definePlugin({
 *   name: 'tests-required',
 *   beforeReview: ({ mr }) => (mr.title.startsWith('docs') ? { skip: 'docs only' } : undefined),
 * });
 */
export const definePlugin = <Schema extends z.ZodType>(
  plugin: ReviewPlugin<Schema>,
) => plugin;
