import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

import type { ReviewPlugin } from '@mergewise/plugin-sdk';
import type { z } from 'zod';

/** A plugin with settings of any shape. */
export type AnyReviewPlugin = ReviewPlugin<z.ZodType>;

import { env } from '../env.js';

const run = promisify(execFile);

const NPM_TIMEOUT_MS = 300_000;

type PackageJson = {
  name?: string;
  version?: string;
  main?: string;
  exports?: unknown;
  dependencies?: Record<string, string>;
};

const readJson = async <T>(path: string) =>
  JSON.parse(await readFile(path, 'utf8')) as T;

/** Picks the ESM entry of a package: `exports["."]` (import/default) or `main`. */
const entryOf = (pkg: PackageJson) => {
  const root =
    typeof pkg.exports === 'object' &&
    pkg.exports !== null &&
    '.' in pkg.exports
      ? (pkg.exports as Record<string, unknown>)['.']
      : pkg.exports;
  if (typeof root === 'string') return root;
  if (typeof root === 'object' && root !== null) {
    const conditions = root as Record<string, unknown>;
    const entry = conditions.import ?? conditions.default ?? conditions.node;
    if (typeof entry === 'string') return entry;
  }
  return pkg.main ?? 'index.js';
};

/**
 * Imports a code plugin's default export and checks its shape. A query string busts Node's
 * module cache, so a reload picks up an updated install.
 * @throws When the package can't be imported or doesn't export a plugin.
 */
export const loadPluginModule = async (
  installDir: string,
  packageName: string,
) => {
  const packageDir = join(installDir, 'node_modules', packageName);
  const pkg = await readJson<PackageJson>(join(packageDir, 'package.json'));
  const url = pathToFileURL(join(packageDir, entryOf(pkg)));
  url.search = `v=${Date.now()}`;
  const module = (await import(url.href)) as { default?: unknown };
  const plugin = module.default as AnyReviewPlugin | undefined;
  if (
    !plugin ||
    typeof plugin !== 'object' ||
    typeof plugin.name !== 'string'
  ) {
    throw new Error(
      `${packageName} must default-export a plugin (definePlugin from @mergewise/plugin-sdk).`,
    );
  }
  for (const hook of [
    'tools',
    'promptFragment',
    'beforeReview',
    'afterReview',
  ] as const) {
    if (plugin[hook] !== undefined && typeof plugin[hook] !== 'function') {
      throw new Error(`${packageName}: ${hook} must be a function.`);
    }
  }
  return plugin;
};

/**
 * Installs a code plugin into its own folder under `PLUGINS_DIR` with
 * `npm install --ignore-scripts`, so no install script runs. The resolved version and the
 * tarball's integrity hash are read back from the lockfile.
 * @throws When npm fails or the package isn't a valid plugin; the folder is removed again.
 */
export const installCodePlugin = async (spec: string) => {
  const installDir = resolve(env.PLUGINS_DIR, 'code', randomUUID());
  await mkdir(installDir, { recursive: true });
  try {
    await writeFile(
      join(installDir, 'package.json'),
      JSON.stringify({ private: true, type: 'module' }),
    );
    await run(
      'npm',
      [
        'install',
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        '--save-exact',
        '--omit=dev',
        '--',
        spec,
      ],
      { cwd: installDir, timeout: NPM_TIMEOUT_MS, maxBuffer: 10 * 1024 * 1024 },
    ).catch((error: { stderr?: string }) => {
      throw new Error(
        `npm could not install ${spec}: ${String(error.stderr ?? error)
          .trim()
          .slice(0, 500)}`,
      );
    });

    const manifest = await readJson<PackageJson>(
      join(installDir, 'package.json'),
    );
    const [packageName] = Object.keys(manifest.dependencies ?? {});
    if (!packageName) throw new Error(`npm installed nothing for ${spec}.`);
    const lock = await readJson<{
      packages?: Record<string, { version?: string; integrity?: string }>;
    }>(join(installDir, 'package-lock.json'));
    const locked = lock.packages?.[`node_modules/${packageName}`];
    await loadPluginModule(installDir, packageName);
    return {
      packageName,
      version: locked?.version ?? 'unknown',
      integrity: locked?.integrity ?? null,
      installDir,
    };
  } catch (error) {
    await rm(installDir, { recursive: true, force: true });
    throw error;
  }
};
