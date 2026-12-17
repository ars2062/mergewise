<p align="center">
  <img src="docs/public/logo.svg" width="72" alt="" />
</p>

<h1 align="center">mergewise</h1>

<p align="center">
  Self-hosted AI code review for GitLab merge requests.<br />
  Tagged comments you approve, replies that know when to resolve, descriptions written for you.
</p>

<p align="center">
  <a href="https://github.com/ars2062/mergewise/actions/workflows/ci.yml"><img src="https://github.com/ars2062/mergewise/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license" /></a>
  <a href="https://github.com/ars2062/mergewise/pkgs/container/mergewise"><img src="https://img.shields.io/badge/image-ghcr.io-2496ed" alt="Container image" /></a>
  <a href="https://www.npmjs.com/package/@mergewise/plugin-sdk"><img src="https://img.shields.io/npm/v/@mergewise/plugin-sdk?label=plugin-sdk" alt="Plugin SDK on npm" /></a>
  <a href="https://ars2062.github.io/mergewise/"><img src="https://img.shields.io/badge/docs-vitepress-646cff" alt="Docs" /></a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/public/screenshot-dark.png" />
    <img src="docs/public/screenshot-light.png" alt="The mergewise dashboard: reviews per day, comments by tag and thread outcomes" />
  </picture>
</p>

---

Connect a GitLab project and every merge request gets a review the way a careful teammate would write it: a few short comments, each tagged `bug:`, `suggested:`, `question:` or `nit:`, on the exact line, with the fix. You decide whether they go out as GitLab draft notes, straight to the MR, or through an inbox where you pick and reword them first. Reply to a comment and the bot answers, accepts a good reason, confirms a fix, or holds its point.

It runs on your infrastructure with the model you choose, including one you host yourself.

## Features

- **Reviews that respect your codebase.** Reads `AGENTS.md` and your convention docs, searches for how the code already does things, and makes four passes: correctness, consistency, over-engineering, description vs diff.
- **[Project memory](docs/configuration/project-memory.md).** Save team decisions across reviews. Semantic search and repository indexing are experimental and opt-in.
- **Guardrails in code, not in the prompt.** Untagged comments, lines outside the diff and points already made are refused; a comment limit keeps the most severe; nothing is posted if the MR moved during the review.
- **Three delivery modes.** GitLab draft notes (default), publish, or an approval inbox.
- **Conversations.** The bot answers replies in its threads, resolves when the point is settled or fixed, and stops after a reply limit. `won't fix` resolves without asking the model.
- **Autofill.** `ai-auto-subject` in the title or `ai-auto-description` in the description gets filled in from the diff, following your MR template, without touching your other text.
- **Commands.** `/ai-review`, `/ai-review describe`, `/ai-review ask <question>`.
- **Subscription connections (experimental).** Admin-managed browser login for ChatGPT/Codex and Claude, alongside API keys. [Setup and limitations](https://ars2062.github.io/mergewise/integrations/ai-providers#chatgpt-and-claude-subscriptions-experimental).
- **Any model.** LiteLLM, vLLM, Ollama, OpenRouter, OpenAI, Azure, Anthropic, Gemini, Bedrock.
- **Prompts you control.** A strong default, layered with global, project and repository overrides, with a versioned editor, live preview against a real MR and variable autocomplete.
- **Plugins.** Skill packs from git (ponytail and superpowers presets) and code plugins that add tools and hooks, behind admin-only guardrails and an audit log.
- **Visibility.** Every run with its agent trace, tokens and cost; a dashboard of volume, tags, thread outcomes and cost per project.
- **Teams.** Local accounts and single sign-on (OIDC, GitLab, GitHub) with viewer, maintainer and admin roles.

## Quickstart

```sh
git clone https://github.com/ars2062/mergewise.git && cd mergewise
cp .env.example .env
echo "SECRET_KEY=$(openssl rand -base64 32)" >> .env
docker compose up -d
```

Open <http://localhost:3000>. The setup wizard creates the admin, adds an AI provider and your GitLab bot token (each with a test), and connects the first project. Open a merge request and the review shows up as draft notes.

GitLab has to reach mergewise for webhooks: set `PUBLIC_URL` to an address it can call. See the [quickstart](https://ars2062.github.io/mergewise/guide/quickstart) for details, and [Docker Compose](https://ars2062.github.io/mergewise/install/docker-compose), [Helm](https://ars2062.github.io/mergewise/install/kubernetes) or [bare metal](https://ars2062.github.io/mergewise/install/bare-metal) for production.

## How it works

```mermaid
sequenceDiagram
  participant GL as GitLab
  participant MW as mergewise
  participant AI as AI provider
  GL->>MW: webhook (MR opened, pushed, commented)
  MW-->>GL: 202, job queued
  MW->>GL: MR, diff, discussions, AGENTS.md, conventions
  MW->>AI: prompt + tools
  AI->>MW: read_file, search_code, add_finding…
  MW->>MW: guardrails: tag, anchor, repeats, limit
  MW->>GL: head unchanged? draft notes / discussions
```

One container serves the web app, the API and the webhook endpoint, and runs the job workers. Postgres holds everything, including the job queue. Repository guidance is read from the target branch, so an MR can't rewrite its own review instructions, and everything people wrote reaches the model fenced off as untrusted data with secrets masked.

## Supported

|              |                                                                                                                       |
| ------------ | --------------------------------------------------------------------------------------------------------------------- |
| Code hosts   | GitLab.com and self-managed GitLab. GitHub is on the roadmap.                                                         |
| AI providers | OpenAI-compatible (LiteLLM, vLLM, Ollama, OpenRouter), OpenAI, Azure OpenAI, Anthropic, Google Gemini, Amazon Bedrock |
| Sign-in      | Local accounts, OpenID Connect (Keycloak, Authentik, Entra ID, Google…), GitLab, GitHub                               |
| Deploy       | Docker Compose, Kubernetes (Helm chart), Node.js + systemd                                                            |

## Configuration

A handful of [environment variables](https://ars2062.github.io/mergewise/configuration/environment) (`DATABASE_URL`, `SECRET_KEY`, `PUBLIC_URL`); everything else lives in the web app: providers, connections, [project settings](https://ars2062.github.io/mergewise/configuration/project-settings) (triggers, markers, language, limits, delivery), [prompts](https://ars2062.github.io/mergewise/configuration/prompts) and [plugins](https://ars2062.github.io/mergewise/plugins/skill-packs).

## Plugins

- **Skill packs** are git repositories of `SKILL.md` files, the layout Claude Code plugins use. Each skill is always on, loaded on demand, or off, globally and per project. [Using](https://ars2062.github.io/mergewise/plugins/skill-packs) · [Writing](https://ars2062.github.io/mergewise/plugins/writing-skill-packs)
- **Code plugins** are npm packages built with [`@mergewise/plugin-sdk`](packages/plugin-sdk): tools for the reviewer, prompt text, and hooks before and after a review. Off unless the server sets `ALLOW_CODE_PLUGINS=true`. [Writing](https://ars2062.github.io/mergewise/plugins/code-plugins) · [Security model](https://ars2062.github.io/mergewise/plugins/security)

## Roadmap

- Additional provider authentication: OpenRouter OAuth, Azure Entra ID, Google Vertex AI identity, and AWS Bedrock roles/temporary credentials

- GitHub pull requests (the code host layer is an interface; GitLab is the first implementation)
- API tokens for scripts and CI
- First-party plugins: security review, semgrep, gitleaks, linters, tests-required, changelog check, Jira and Linear context, Slack notifications
- Several replicas (workers and rate limits are single-instance today)
- `SECRET_KEY` rotation

## FAQ

**Does my code leave my network?** Only to the AI provider you configure. Host the model yourself and nothing leaves.

**Will it approve or merge?** Never. It comments, replies in and resolves only its own threads, and edits titles and descriptions only when asked by a marker or command.

**What does a review cost?** Each run shows tokens and cost (set the provider's prices); the dashboard sums them per project. Steps, tokens and time per run are capped per project.

More in the [FAQ](https://ars2062.github.io/mergewise/reference/faq).

## Security

Credentials are encrypted at rest with AES-256-GCM. Sessions are httpOnly cookies with CSRF protection; SSO uses PKCE, state and nonce, and links accounts only by verified email. Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

## Contributing

Issues and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) covers the setup, the conventions and how changes are released.

## Testing

[![CI](https://github.com/ars2062/mergewise/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ars2062/mergewise/actions/workflows/ci.yml?query=branch%3Amain)

Use Node.js 24.7 or newer and the pnpm version pinned in `package.json`, with `.env` configured as described in the [development setup](CONTRIBUTING.md#setup). From the repository root:

```sh
pnpm install --frozen-lockfile
docker compose up -d db
pnpm test
```

| Suite                          | Command                                | Covers                                                                                                                                                                                                             |
| ------------------------------ | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Backend (Vitest)               | `pnpm --filter @mergewise/server test` | API routes, authentication and permissions, migrations, review jobs and guardrails, webhooks, and real PostgreSQL/pg-boss integration. AI and GitLab calls are mocked.                                             |
| Shared (Vitest)                | `pnpm --filter @mergewise/shared test` | Request schemas, configuration updates, roles, and prompt templates.                                                                                                                                               |
| Browser (Playwright, Chromium) | `pnpm test:browser`                    | Setup and login, session expiry and logout, permissions, project lifecycle and failures, review history and filters, findings/threads/trace, settings management, loading and retry states, and mobile navigation. |

`pnpm test` runs the backend and shared suites. Install Chromium once, then run the browser suite separately:

```sh
pnpm --filter @mergewise/server exec playwright install chromium
pnpm test:browser
```

Backend tests use `TEST_DATABASE_URL` when set, otherwise the database name from `DATABASE_URL` with `_test` appended. Browser tests create a separate temporary database, build the web app, and start their own servers on ports 3100 and 3101. Both suites need PostgreSQL credentials that can create databases; local defaults match Docker Compose. Browser tests use a local fake GitLab service, an in-memory queue, and seeded review data, so no external AI or SCM credentials are needed.

The CI badge shows the latest `main` workflow status. Open the linked workflow for test results; failed browser runs upload an HTML report, screenshots, and traces. Local browser reports are in `apps/server/playwright-report` and `apps/server/test-results`.

## License

[MIT](LICENSE)

## Acknowledgements

- [superpowers](https://github.com/obra/superpowers) and [ponytail](https://github.com/dietrichgebert/ponytail), whose review skills ship as presets.
- [Fastify](https://fastify.dev), [TypeORM](https://typeorm.io), [pg-boss](https://github.com/timgit/pg-boss), the [AI SDK](https://ai-sdk.dev), [Mantine](https://mantine.dev), [openid-client](https://github.com/panva/openid-client) and [VitePress](https://vitepress.dev).
