# Repository map

## Layout

| Path                                                          | Contents                                                                                                |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `apps/`                                                       | Deployable applications.                                                                                |
| `packages/`                                                   | Shared libraries. Source-only unless published (only `plugin-sdk` is published to npm).                 |
| `docs/`                                                       | The VitePress user docs (`pnpm docs:dev`); `docs/conventions/` (these files) is excluded from the site. |
| `deploy/`                                                     | `helm/mergewise` (chart, published to `oci://ghcr.io/ars2062/charts`), `systemd/mergewise.service`.     |
| `.github/`                                                    | CI, release, docs and link-check workflows; issue and PR templates.                                     |
| `release-please-config.json`, `.release-please-manifest.json` | Release configuration and current app/SDK versions.                                                     |

Package name = `@mergewise/<dir-name>`. Commit scope = `<dir-name>`.

The root `Dockerfile` builds the single production image; `docker-compose.yml` runs it with Postgres.

## Apps

| App      | Stack                                                   | Notes                                                                                                                                                               |
| -------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `server` | Fastify 5, TypeORM (Postgres), pg-boss, zod             | HTTP API, webhooks, queue workers. Entry `src/main.ts`; app factory `src/app.ts`. Serves the built web app from `public/` in the image. See [server.md](server.md). |
| `web`    | Vite, React 19, Mantine 9, TanStack Query, React Router | Admin UI (SPA). Dev server on 5173 proxies `/api` to 3000. See [web.md](web.md).                                                                                    |

## Packages

| Package  | Use it for                                                       | Key exports                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `shared` | Request schemas (zod) and response DTO types for server and web. | `ROLES`, `hasRole`, user/auth schemas, `AI_PROVIDER_KINDS` + AI provider schemas, `REQUIRED_GITLAB_SCOPES` + SCM connection schemas, `DELIVERY_MODES`, `projectConfigSchema` (trigger and review settings with defaults) + project schemas, `PROMPT_KINDS`, `PROMPT_VARIABLES`, `REVIEW_TAGS` + prompt schemas, `renderTemplate`/`findUnknownVariables`, `FINDING_CATEGORIES`, `REVIEW_TAG_NAMES` + finding/inbox schemas, `nullableTextSchema`/`nullableUrlSchema` (blank input → `null`), all `*Dto` types |

Packages export a `@mergewise/source` condition (TS, used by `tsx`, Vite, Vitest and typecheck) and `default` (built `dist`, used by the production server). Run `pnpm build` once after cloning so `dist` exists for the server build.

| `plugin-sdk` | The public API for code plugins; published to npm. | `definePlugin`, `ReviewPlugin`, `PluginContext`, `PluginReviewResult` |

Dependency direction: `server → shared, plugin-sdk`, `web → shared`. `shared` depends only on `zod`.
