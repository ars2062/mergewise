import type { PluginContext, PluginReviewResult } from '@mergewise/plugin-sdk';
import type { ToolSet } from 'ai';
import type { FastifyBaseLogger } from 'fastify';
import type { DataSource } from 'typeorm';
import { z } from 'zod';

import { Plugin } from '../db/entities/plugin.entity.js';
import { env } from '../env.js';
import type { MergeRequest } from '../scm/index.js';
import {
  type AnyReviewPlugin,
  loadPluginModule,
} from './code-plugin.service.js';

type LoadedPlugin = {
  plugin: Plugin;
  module: AnyReviewPlugin | null;
  error: string | null;
};

const loaded = new Map<string, LoadedPlugin>();

/**
 * (Re)imports every installed code plugin. Does nothing when `ALLOW_CODE_PLUGINS` is off. A
 * plugin that fails to load is kept with its error so the UI can show it.
 */
export const reloadCodePlugins = async (dataSource: DataSource) => {
  loaded.clear();
  if (!env.ALLOW_CODE_PLUGINS) return;
  const plugins = await dataSource
    .getRepository(Plugin)
    .findBy({ kind: 'code' });
  for (const plugin of plugins) {
    try {
      const module = await loadPluginModule(plugin.installDir!, plugin.name);
      loaded.set(plugin.id, { plugin, module, error: null });
    } catch (error) {
      loaded.set(plugin.id, {
        plugin,
        module: null,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
};

/** The load error of a code plugin, if it has one. */
export const codePluginError = (pluginId: string) =>
  loaded.get(pluginId)?.error ?? null;

/** The loaded module of a code plugin, if it loaded. */
export const codePluginModule = (pluginId: string) =>
  loaded.get(pluginId)?.module ?? null;

/**
 * JSON Schema of a plugin's settings for the UI form.
 * @returns `null` when it has none or it can't be converted.
 */
export const settingsJsonSchema = (module: AnyReviewPlugin | null) => {
  if (!module?.settingsSchema) return null;
  try {
    return z.toJSONSchema(module.settingsSchema as z.ZodType) as Record<
      string,
      unknown
    >;
  } catch {
    return null;
  }
};

const toolPrefix = (name: string) => name.replace(/[^a-zA-Z0-9]+/g, '_');

export type ActiveCodePlugins = Awaited<ReturnType<typeof activeCodePlugins>>;

/**
 * Prepares the enabled code plugins for one job: each gets its context (with settings parsed by
 * its own schema; invalid settings skip the plugin). Hooks that throw are logged, never fatal.
 */
export const activeCodePlugins = async (
  dataSource: DataSource,
  target: { projectId: string; projectPath: string; mr: MergeRequest },
  logger: FastifyBaseLogger,
) => {
  if (!env.ALLOW_CODE_PLUGINS) return null;
  const enabled = await dataSource
    .getRepository(Plugin)
    .findBy({ kind: 'code', isEnabled: true });
  const prepared: {
    name: string;
    module: AnyReviewPlugin;
    context: PluginContext<unknown>;
  }[] = [];
  for (const plugin of enabled) {
    const module = loaded.get(plugin.id)?.module;
    if (!module) continue;
    const settings = module.settingsSchema
      ? module.settingsSchema.safeParse(plugin.settings)
      : { success: true as const, data: plugin.settings };
    if (!settings.success) {
      logger.warn(
        { plugin: plugin.name },
        'plugin settings are invalid; skipping it',
      );
      continue;
    }
    const log = logger.child({ plugin: module.name });
    prepared.push({
      name: module.name,
      module,
      context: {
        project: { id: target.projectId, path: target.projectPath },
        mr: {
          iid: target.mr.iid,
          title: target.mr.title,
          description: target.mr.description,
          sourceBranch: target.mr.sourceBranch,
          targetBranch: target.mr.targetBranch,
          headSha: target.mr.diffRefs.headSha,
          webUrl: target.mr.webUrl,
        },
        settings: settings.data,
        logger: {
          info: (message, details) => log.info(details ?? {}, message),
          warn: (message, details) => log.warn(details ?? {}, message),
          error: (message, details) => log.error(details ?? {}, message),
        },
      },
    });
  }

  const guard = async <T>(
    name: string,
    hook: string,
    call: () => Promise<T> | T,
  ) => {
    try {
      return await call();
    } catch (error) {
      logger.error({ error, plugin: name, hook }, 'plugin hook failed');
      return undefined;
    }
  };

  return {
    /** @returns The first skip reason a plugin gives, if any. */
    beforeReview: async () => {
      for (const { name, module, context } of prepared) {
        const result = module.beforeReview
          ? await guard(name, 'beforeReview', () =>
              module.beforeReview!(context),
            )
          : undefined;
        if (result && 'skip' in result) return `${name}: ${result.skip}`;
      }
      return null;
    },
    tools: async () => {
      const tools: ToolSet = {};
      for (const { name, module, context } of prepared) {
        const own = module.tools
          ? await guard(name, 'tools', () => module.tools!(context))
          : undefined;
        for (const [toolName, definition] of Object.entries(own ?? {})) {
          tools[`${toolPrefix(name)}__${toolName}`] = definition;
        }
      }
      return tools;
    },
    promptFragments: async () => {
      const fragments: string[] = [];
      for (const { name, module, context } of prepared) {
        const fragment = module.promptFragment
          ? await guard(name, 'promptFragment', () =>
              module.promptFragment!(context),
            )
          : undefined;
        if (fragment?.trim()) fragments.push(fragment.trim());
      }
      return fragments.join('\n\n');
    },
    afterReview: async (result: PluginReviewResult) => {
      for (const { name, module, context } of prepared) {
        if (module.afterReview) {
          await guard(name, 'afterReview', () =>
            module.afterReview!(context, result),
          );
        }
      }
    },
  };
};
