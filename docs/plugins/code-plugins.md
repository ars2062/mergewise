# Writing a code plugin

A code plugin is an npm package that adds **tools** for the reviewer, **text** for its prompt, and **hooks** before and after a review. It runs inside the mergewise server, so it's only available when the server sets `ALLOW_CODE_PLUGINS=true` (see [Security model](/plugins/security)).

## A minimal plugin

```sh
npm init -y
npm install --save-peer @mergewise/plugin-sdk ai zod
```

```js
// index.js (ESM: set "type": "module" in package.json)
import { definePlugin } from '@mergewise/plugin-sdk';
import { tool } from 'ai';
import { z } from 'zod';

export default definePlugin({
  name: 'tests-required',
  settingsSchema: z.object({
    testGlob: z.string().default('**/*.test.ts'),
  }),

  beforeReview: ({ mr }) => (mr.title.startsWith('docs') ? { skip: 'docs-only change' } : undefined),

  promptFragment: ({ settings }) => `Changes to source files should come with tests matching ${settings.testGlob}. Flag missing tests as suggested:.`,

  tools: ({ settings }) => ({
    test_glob: tool({
      description: 'Returns the glob that test files must match.',
      inputSchema: z.object({}),
      execute: async () => ({ glob: settings.testGlob }),
    }),
  }),

  afterReview: async ({ mr, logger }, result) => {
    logger.info('review finished', { mr: mr.iid, findings: result.findings.length });
  },
});
```

Publish it to npm (or your registry), then **Settings → Plugins → Code plugin from npm** with `tests-required@1.0.0`. It installs **disabled**; turn it on after checking its settings.

## API

`definePlugin(plugin)` returns the plugin unchanged and types its settings. Every field except `name` is optional.

| Field                          | Called                                    | Returns                                                                                                       |
| ------------------------------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `name`                         |                                           | Prefix for its tool names (`tests-required__test_glob`) and its log lines.                                    |
| `settingsSchema`               | when an admin saves settings, and per run | A zod schema. The settings form is generated from it; invalid settings skip the plugin.                       |
| `beforeReview(context)`        | before the model runs                     | `{ skip: reason }` to skip the review (recorded on the run), or nothing.                                      |
| `promptFragment(context)`      | per review                                | Text appended to the review prompt.                                                                           |
| `tools(context)`               | per review                                | AI SDK tools, available to the model next to the built-in ones.                                               |
| `afterReview(context, result)` | after findings are stored and delivered   | Nothing. `result` has `status`, `summary` and `findings` (`tag`, `text`, `path`, `line`, `oldLine`, `state`). |

`context` has `project` (`id`, `path`), `mr` (`iid`, `title`, `description`, `sourceBranch`, `targetBranch`, `headSha`, `webUrl`), `settings` and `logger`.

Errors thrown in a hook are logged and the review continues, as if the hook weren't there.

## Installing

- From npm: `name@1.2.3`. From git: `git+https://github.com/org/plugin.git#v1.2.3`. From a tarball on the server: an absolute path.
- npm runs with `--ignore-scripts`: install scripts never run. The exact version and the package's integrity hash are recorded and shown.
- The plugin gets its own folder under `PLUGINS_DIR`, with its own dependencies. Declare `ai` and `zod` as dependencies or peer dependencies; npm installs them.
