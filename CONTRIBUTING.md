# Contributing

Thanks for helping. This file gets you from a clone to a merged pull request; the [conventions](docs/conventions/) answer "how do we do X here?".

## Setup

You need Node.js 24.7+, pnpm 12 and Docker (for Postgres).

```sh
pnpm install                     # also installs the git hooks
cp .env.example .env
echo "SECRET_KEY=$(openssl rand -base64 32)" >> .env
docker compose up -d db
pnpm dev                         # server on :3000, web app on :5173
```

Open <http://localhost:5173>. The web app proxies `/api` to the server.

| Command                       |                                                                                                |
| ----------------------------- | ---------------------------------------------------------------------------------------------- |
| `pnpm test`                   | All tests. Server tests need the Postgres container; they use a separate `<db>_test` database. |
| `pnpm lint`, `pnpm typecheck` |                                                                                                |
| `pnpm build`                  | Every package, the server and the web app                                                      |
| `pnpm docs:dev`               | The docs site                                                                                  |
| `docker compose up --build`   | The production image against the same database                                                 |

## Where things are

- `apps/server`: Fastify API, webhooks, job workers, the review agent.
- `apps/web`: the React + Mantine web app.
- `packages/shared`: request schemas and response types used by both.
- `packages/plugin-sdk`: the public API for code plugins, published to npm.
- `docs/`: this documentation site; `docs/conventions/` holds the code conventions.
- `deploy/`: Helm chart and systemd unit.

[repository.md](docs/conventions/repository.md) maps it in more detail.

## Making a change

1. Branch from `main`: `<type>/<name>`, e.g. `feat/github-adapter`, `fix/webhook-token`.
2. Follow the [conventions](docs/conventions/): file names, component shape, how routes, jobs and prompts are written. Tests come with behaviour changes: route tests use `createTestApp()`, job tests a scripted model and a fake GitLab.
3. Commit as `<type>(<scope>): <subject>`, one scope per commit (`server`, `web`, `shared`, `plugin-sdk`; no scope for root files). The commit hook checks the format. See [git.md](docs/conventions/git.md).
4. If the change is user-facing, add a changeset: `pnpm changeset`. It asks which packages changed and how (patch, minor, major) and writes a short note that ends up in the release notes.
5. Open a pull request. CI runs lint, typecheck, tests, the build and the docs build.

## Releases

Merging changesets into `main` opens a "Version packages" pull request. Merging that one tags the release, publishes the plugin SDK to npm, pushes the multi-arch image to GHCR, publishes the Helm chart and deploys the docs.

## Changing a convention

Propose it in a pull request that updates the matching file in `docs/conventions/`.

## Code of conduct

Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).
