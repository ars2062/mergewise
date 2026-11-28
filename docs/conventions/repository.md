# Repository map

## Layout

| Path        | Contents                                                                                     |
| ----------- | -------------------------------------------------------------------------------------------- |
| `apps/`     | Deployable applications.                                                                     |
| `packages/` | Shared libraries. Source-only unless published (only `plugin-sdk` will be published to npm). |
| `docs/`     | `conventions/` (these docs). The VitePress user docs will live next to it.                   |
| `deploy/`   | Helm chart, systemd units (not yet).                                                         |

Package name = `@mergewise/<dir-name>`. Commit scope = `<dir-name>`.

The root `Dockerfile` builds the single production image; `docker-compose.yml` runs it with Postgres.

## Apps

| App      | Stack                                       | Notes                                                                                                         |
| -------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `server` | Fastify 5, TypeORM (Postgres), pg-boss, zod | HTTP API, webhooks, queue workers. Entry `src/main.ts`; app factory `src/app.ts`. See [server.md](server.md). |

## Packages

None yet. Planned: `shared` (zod DTOs and types used by server and web), `plugin-sdk` (public plugin API).
