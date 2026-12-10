# Agent guide — mergewise

pnpm monorepo: a Fastify + TypeORM server (`apps/server`), a React + Mantine web app (`apps/web`), shared packages, the user docs (`docs/`, VitePress) and deployment files (`deploy/`).
This file is a **router**: find your task below and read only the linked doc. Don't scan the repo to rediscover conventions.

## Rules for agents

1. **Keep these docs current.** When a convention changes, a new one is agreed, or the user asks to "add a rule", update the matching file in `docs/conventions/` (and this router if a new task appears) in the same job. When you fix an item from `docs/conventions/todo.md`, remove it.
2. **Deviation found?** Follow the documented convention in new code; add the old spot to `docs/conventions/todo.md` instead of fixing unrelated code.
3. **Commits:** after finishing a job, _suggest_ a commit (message + files). Only commit after the developer accepts. **No `Co-Authored-By` trailer.** Format: [git.md](docs/conventions/git.md).
4. **No agent artifacts in the repo.** Plans, specs, ledgers and scratch notes stay out of git. The only agent-facing files are this one, `CLAUDE.md` and `docs/conventions/`.
5. **No company-specific names**, hostnames or paths in code, docs or tests.

## Decision tree

| I need to…                                           | Read                                                                                                              |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Find where something lives / what a package does     | [repository.md](docs/conventions/repository.md)                                                                   |
| Create a file, route, entity, job, type, `index.ts`  | [code.md](docs/conventions/code.md)                                                                               |
| Add an env var, entity or migration, or a queue job  | [server.md](docs/conventions/server.md)                                                                           |
| Protect a route, check a role, write a server test   | [server.md](docs/conventions/server.md#auth)                                                                      |
| Install or load plugins, skill modes, the plugin SDK | [server.md](docs/conventions/server.md#plugins)                                                                   |
| Change thread replies, dismissal or autofill         | [server.md](docs/conventions/server.md#threads-and-autofill)                                                      |
| Add an agent tool, change a guardrail or delivery    | [server.md](docs/conventions/server.md#agent-and-reviews)                                                         |
| Change project memory, proposals or retrieval        | [server.md](docs/conventions/server.md#project-memory)                                                            |
| Change a default prompt, add a prompt variable       | [server.md](docs/conventions/server.md#prompts)                                                                   |
| Change what a webhook triggers, add a job type       | [server.md](docs/conventions/server.md#webhooks-and-jobs)                                                         |
| Store a secret, add an AI provider kind              | [server.md](docs/conventions/server.md#secrets-api-keys-tokens)                                                   |
| Add a page, component, form or API hook              | [web.md](docs/conventions/web.md)                                                                                 |
| Write user docs, change the Helm chart or a workflow | [git.md](docs/conventions/git.md#ci-and-releases-github-actions), [repository.md](docs/conventions/repository.md) |
| Name a branch, write a commit, understand the hooks  | [git.md](docs/conventions/git.md)                                                                                 |
| Know what's inconsistent and pending cleanup         | [todo.md](docs/conventions/todo.md)                                                                               |

Enforced by tooling (don't re-check by hand): unused imports and import order (ESLint; `eslint --fix` on commit), formatting (Prettier on commit), commit messages (`.husky/commit-msg`).
