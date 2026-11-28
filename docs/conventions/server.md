# Server (`apps/server`)

## Run it

```sh
cp .env.example .env
docker compose up -d db
pnpm dev                     # tsx watch, loads ../../.env
```

`docker compose up --build` runs the production image against the same database. If port 5432 is taken locally, set `DB_PORT` in `.env` and update `DATABASE_URL` to match.

## Env vars

1. Add the variable to `envSchema` in `src/env.ts` with a default when one is safe.
2. Add it to `.env.example` (and `docker-compose.yml` when the container needs a different value).
3. Read it through `env` from `src/env.ts`, never `process.env`.

## Entities and migrations

- One entity per `src/db/entities/<name>.entity.ts`; the data source picks them up by glob.
- Always pass an explicit column `type` (`@Column({ type: 'text' })`): `tsx` doesn't emit decorator metadata, so TypeORM can't infer it in dev.
- Primary keys: `@PrimaryGeneratedColumn('uuid')` (uses `gen_random_uuid()`).
- Schema changes only through migrations, never `synchronize`:
  ```sh
  pnpm --filter @mergewise/server migration:generate src/db/migrations/<PascalName>
  ```
  Review the generated SQL and commit the file with the entity change. Migrations run on boot (`migrationsRun: true`); `migration:run` / `migration:revert` exist for manual use.

## Routes

- A route group is a Fastify plugin in `src/routes/**/x.route.ts`, registered in `buildApp` (`src/app.ts`). Dependencies (data source, queue) come in through the plugin options, so tests can pass stubs.
- Test routes with `buildApp(...)` + `app.inject(...)`; no listening server.

## Queue

`src/queue/boss.ts` exports the single `PgBoss` instance (same Postgres database, `pgboss` schema). `main.ts` starts and stops it. Job handlers go in `src/jobs/<name>.job.ts`.
