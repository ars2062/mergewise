import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

const TIMEOUT_MS = 120_000;

const git = (args: string[], cwd?: string) =>
  run('git', args, {
    cwd,
    timeout: TIMEOUT_MS,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    maxBuffer: 10 * 1024 * 1024,
  });

/**
 * Shallow-fetches one ref of a repository into a temporary folder. Arguments go to git as an
 * array (no shell); callers validate that the URL and ref don't start with `-`.
 * @returns The folder, the commit SHA it holds, and `cleanup` to delete the folder.
 * @throws When git fails (unknown repo or ref, no access, timeout).
 */
export const fetchGitRef = async (url: string, ref: string) => {
  const dir = await mkdtemp(join(tmpdir(), 'mergewise-git-'));
  const cleanup = () => rm(dir, { recursive: true, force: true });
  try {
    await git(['init', '--quiet', dir]);
    await git(['fetch', '--quiet', '--depth', '1', url, ref], dir);
    await git(['checkout', '--quiet', 'FETCH_HEAD'], dir);
    const { stdout } = await git(['rev-parse', 'HEAD'], dir);
    return { dir, sha: stdout.trim(), cleanup };
  } catch (error) {
    await cleanup();
    const stderr =
      typeof error === 'object' && error && 'stderr' in error
        ? String(error.stderr).trim()
        : '';
    throw new Error(
      `git could not fetch ${ref} from ${url}${stderr ? `: ${stderr}` : ''}`,
      { cause: error },
    );
  }
};
