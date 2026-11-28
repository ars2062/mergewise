# Code: files, exports, functions

Applies to every package. React specifics: [web.md](web.md).

## Which file do I create?

Name = `<kebab-name>.<kind>.ts`. The kind suffix is **singular**, except `constants`.

| Creating…                                         | File                                                          | Example                 |
| ------------------------------------------------- | ------------------------------------------------------------- | ----------------------- |
| Fastify route plugin                              | `x.route.ts`                                                  | `health.route.ts`       |
| TypeORM entity                                    | `x.entity.ts`                                                 | `project.entity.ts`     |
| Queue job handler                                 | `x.job.ts`                                                    | `review.job.ts`         |
| Agent tool                                        | `x.tool.ts`                                                   | `read-file.tool.ts`     |
| Fastify plugin (hooks, decorators)                | `x.plugin.ts`                                                 | `auth.plugin.ts`        |
| Data access / side effects (functions or a class) | `x.service.ts`                                                | `session.service.ts`    |
| Zod schemas                                       | `x.schema.ts`                                                 | `project.schema.ts`     |
| Types only                                        | `x.type.ts`                                                   | `scm.type.ts`           |
| Constants                                         | `x.constants.ts`                                              | `tags.constants.ts`     |
| Pure helpers                                      | `x.util.ts`                                                   | `diff-position.util.ts` |
| React component / page / hook / API hooks         | `x.component.tsx` / `x.page.tsx` / `x.hook.ts` / `x.query.ts` | see [web.md](web.md)    |
| Unit test (next to the file)                      | `x.test.ts`                                                   | `health.route.test.ts`  |

Exceptions (fixed or bootstrap names): `src/main.ts`, `src/app.ts`, `src/env.ts`, `src/db/data-source.ts`, `src/queue/boss.ts`, `src/test/global-setup.ts`, web `src/main.tsx` / `src/app.tsx`, TypeORM migrations (`<timestamp>-<Name>.ts`, generated), config files, `index.ts`.

## `index.ts`

A directory that other directories import from gets an `index.ts` re-exporting its public contents (`export * from './gitlab.service.js';`). Import from the directory, not the file. Inside a directory, import siblings by file to avoid cycles. `db/entities/` and `db/migrations/` need one too: the data source reads its lists from them (see [server.md](server.md)). Skip it for single-file bootstrap dirs and for web `src/pages/` (lazy routes).

## Imports

- Server and packages: ESM with `nodenext` resolution, so relative imports end in `.js` (`'./app.js'`), even from `.ts` files. The web app uses bundler resolution: no extension.
- Type-only imports use `import type`.
- Order and unused imports are fixed by ESLint; don't hand-sort.

## Functions and types

- Named `const` arrow exports: `export const buildApp = (options: AppOptions) => { … }`. No default exports unless a tool requires one.
- Options and props objects: `export type XOptions = {…}` (not `interface`), param named `options`, destructured on the first line when used more than once.
- Classes only where a library wants them (TypeORM entities, `PgBoss`) or for real stateful services.
- Booleans read as booleans: `isDraft`, `hasConflicts`, `canResolve`. External APIs keep their names at the boundary.
- Validate at trust boundaries (env, HTTP bodies, webhooks, LLM tool arguments) with zod; trust internal types after that.

## Comments

Only documentation comments (TSDoc: what a function does, `@param`/`@returns`/`@throws` when not obvious). No narration (`// now we…`, `// this ensures…`) and no commented-out code.
