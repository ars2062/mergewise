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

`SECRET_KEY` (32 bytes, base64) encrypts stored credentials. Losing or changing it makes every stored API key and token unreadable; there's no rotation yet.

## Secrets (API keys, tokens)

- Store them in a column with `transformer: encryptedColumn` (`src/crypto/secret.util.ts`). The entity holds plaintext; the database holds `v1.<iv>.<tag>.<ciphertext>` (AES-256-GCM).
- Never send them back: DTOs expose `hasApiKey`-style booleans. Update bodies treat an omitted secret as "keep" and `null` as "remove".
- Test that the raw column doesn't contain the plaintext (see `ai-providers.route.test.ts`).

## AI providers and SCM

- `createLanguageModel(provider)` (`src/ai/ai-provider.service.ts`) is the only place that turns an `AiProvider` row into an AI SDK model. A new provider kind: add it to `AI_PROVIDER_KINDS` in `@mergewise/shared`, a `case` there, and a row in the web's `AI_PROVIDER_KIND_INFO`.
- Subscription providers (`openai-subscription`, `anthropic-subscription`) use `subscription-auth.service.ts` for OAuth and `subscription-model.service.ts` for model transport. Endpoints are fixed; never send these credentials to a configurable base URL. Credentials and pending attempts are encrypted; DTOs expose status/account labels only. Refresh, reconnect and disconnect take a database row lock. Return sanitized errors without upstream response bodies. Keep the existing agent loop and delivery guardrails; subscription runs have unknown monetary cost and never fall back to API billing.
- Unsaved subscription logins live in `subscription_logins`, with encrypted credentials, admin ownership and a 30-minute expiry. Provider saves consume them once within the same database transaction. Cleanup removes expired rows on the next login. Authentication may switch only within the same provider family, clearing the old credentials while preserving the provider id.
- Code hosts go through `ScmProvider` (`src/scm/scm.type.ts`), built with `createScmProvider(connection)`. Never call the GitLab API with `fetch` elsewhere; add a method to the interface and to `GitlabScm` instead.
- Anchors (`{ path, line }` for added or unchanged lines, `{ path, oldLine }` for deleted ones) are mapped to GitLab positions by `toGitlabPosition`. An anchor outside the diff is a `ScmError` 422, never a silently misplaced comment. Pass the review's `snapshot` (diff refs + changes it read) when posting, so comments land on the diff that was reviewed.
- GitLab tests stub `fetch` with a fake GitLab (see `gitlab-scm.service.test.ts`) and check the exact request bodies.
- "Test" endpoints return `{ ok, error? }` with status 200 even when the check fails; only a missing record or a bad request is an HTTP error.

## Entities and migrations

- One entity per `src/db/entities/<name>.entity.ts`, exported from `src/db/entities/index.ts`. No globs: TypeORM would load them with Node's own `import()`, which can't run decorators from `.ts` in tests.
- Always pass an explicit column `type` (`@Column({ type: 'text' })`): `tsx` doesn't emit decorator metadata, so TypeORM can't infer it in dev.
- Primary keys: `@PrimaryGeneratedColumn('uuid')` (uses `gen_random_uuid()`).
- Schema changes only through migrations, never `synchronize`:
  ```sh
  pnpm --filter @mergewise/server migration:generate src/db/migrations/<PascalName>
  ```
  Run `migration:run` first so the dev database is current (otherwise the generated file repeats older migrations). Add the generated class to the array in `src/db/migrations/index.ts`, review the SQL, and commit both with the entity change. Migrations run on boot (`migrationsRun: true`); `migration:run` / `migration:revert` exist for manual use.

## Routes

- A route group is a Fastify plugin in `src/routes/**/x.route.ts`, registered in `buildApp` (`src/app.ts`). Dependencies (data source, queue) come in through the plugin options, so tests can pass stubs.
- Validate bodies and params with the zod schemas from `@mergewise/shared` (`schema.parse(request.body)`); a `ZodError` becomes a 400 in `buildApp`'s error handler.
- Errors the client should show: `reply.code(4xx).send({ message })`. The web app displays `message` as is, so write it for a person.
- Test routes with `buildApp(...)` + `app.inject(...)`; no listening server.
- Partial project config updates use the default-free patch schema in `@mergewise/shared`. Omitted settings must stay omitted; applying config defaults during PATCH would overwrite settings saved by other tabs.

## Auth

- Every `/api/*` request passes through `registerAuth` (`src/auth/auth.plugin.ts`): it loads `request.user` from the session cookie and rejects state-changing requests without an `X-Requested-With` header (CSRF).
- Protect a route with `preHandler: requireRole('viewer' | 'maintainer' | 'admin')`, or a whole route file with `app.addHook('preHandler', requireRole(...))`. Read the user with `currentUser(request)`.
- Never return entities directly; map them to the DTOs in `@mergewise/shared` (`toUserDto`), so secrets like `passwordHash` can't leak.
- Login and setup are rate-limited per IP with `config: { rateLimit: … }` (in-memory, single instance).
- Single sign-on (`src/auth/sso.service.ts`): OIDC and GitLab go through `openid-client` (discovery, PKCE S256, state and nonce checked); GitHub uses its own OAuth with PKCE and only a verified primary email. The pending sign-in lives in the `mergewise_sso` cookie, sealed with `encryptSecret` and valid for 10 minutes. Redirect targets go through `safeReturnTo` (same-site paths only).
- `resolveSsoUser` is the only place that maps a provider profile to a user: known identity → that user; else a user with the same **verified** email gets linked; else sign-up with the provider's default role if allowed. Allowed email domains apply first. Never link on an unverified email.
- SSO-only users have `passwordHash: null`; the password login treats them like a wrong password. Callback URLs come from `publicUrl` (`src/http/public-url.util.ts`), so set `PUBLIC_URL` behind a proxy.
- SSO tests run a fake OIDC provider (`sso.route.test.ts`): real RS256 ID tokens from `jose`, a token endpoint that checks the PKCE verifier.

## Tests

- `pnpm --filter @mergewise/server test` needs Postgres (`docker compose up -d db`). Tests use `<DATABASE_URL>_test` (or `TEST_DATABASE_URL`); the global setup creates it.
- Route tests: `const t = await createTestApp()` (`src/test/app.util.ts`) in `beforeAll` recreates the schema from migrations (so migrations are tested too), creates an admin and gives you `t.inject(...)` with the admin cookie and CSRF header. Pass `cookie: ''` to test as anonymous. Test files run one at a time.
- Outside calls: mock the model with `MockLanguageModelV4` from `ai/test` (`vi.mock` the service that builds it) and HTTP with `vi.stubGlobal('fetch', …)`. Tests never reach a real provider or GitLab.

## Prompts

- Built-in prompts are `src/prompts/defaults/<kind>.md` (copied to `dist` by the build, kept out of Prettier so their exact text survives). They're system prompts for the agent: tool names in them must match the agent's tools.
- Hybrid phases select sections from the built-in review template before resolving layers or substituting variables. Keep the boundaries in `review.md` stable. Investigation and verification share `review-hybrid.md` and the full finding rules. Investigation and retries also include `review-group.md`. Reporting uses saved work and the server's unchecked count and verification status. Keep plugin and memory guidance in every phase. A replacement template bypasses built-in section selection.
- A prompt is resolved from layers, lowest first: default, global override, project override, repo file (`.ai-review/prompt.md` for review, `.ai-review/<kind>.md` for the rest, only when the project allows it). Each layer either appends or replaces. Logic: `resolvePromptTemplate` (`src/prompts/prompt-layer.util.ts`).
- Repository content that goes into a prompt (AGENTS.md, convention list, repo prompts, MR template) is read from the **target branch**, never the MR's head, so an MR can't rewrite its own review instructions.
- Templates use `{{name}}` and `{{#if name}}…{{else}}…{{/if}}` (no nesting), rendered by `renderTemplate` in `@mergewise/shared`. A new variable: add it to `PROMPT_VARIABLES` (shared, drives validation and editor autocomplete) and fill it in `buildPromptVariables` (`src/prompts/prompt.service.ts`). Saving a template with an unknown variable is a 400; `prompt.service.test.ts` checks the defaults.
- Every save inserts a new `PromptTemplate` version; the newest is current. "Reset to default" is a version with `body: null`.

## Review benchmarks

- Compare total and peak serialized prompt bytes on the same fixtures. Phase totals cover investigation, verification and reporting. System messages and tool results are subsets of the prompt. Count tool schemas separately. These byte measurements do not measure billed tokens or model accuracy.

- Run `REVIEW_BENCHMARK_STATS=1 pnpm --filter @mergewise/server exec vitest run src/test/review-benchmark.test.ts --reporter=verbose --silent=false` against the test database. For the pre-coverage server, copy the same benchmark test, case utility and fake GitLab utility into its test directory and set `REVIEW_BENCHMARK_BASELINE=1`. The two large workloads exercise full diff rereads, focused file reads and reviewed diff excerpts separately. Track successful excerpt reads independently from full diff reads. The scripted model receives the expected findings. Only use these tests to assess orchestration, delivery and serialized prompt bytes.
- From `apps/server`, run `pnpm exec tsx src/test/review-benchmark.util.ts cases` to print the fixed changes and answer key. Keep the key out of model inputs. The boundary case rejects the last available seat. The contract case passes seconds into a millisecond timer. The clean and refactor cases have no seeded defect.
- Score human-reviewed results locally with `pnpm exec tsx src/test/review-benchmark.util.ts score /path/to/pairs.json`. Use a JSON array with one object per case. Each object has `caseId`, `baseline` and `candidate`. Both sides contain the full review API response under `review` and a `labels` object mapping every finding ID to a seeded defect ID, `other-confirmed` or `false-positive`. Use `verifiedFiles` beside `review` for manually verified baseline paths when coverage tracking was unavailable. Keep exports outside git.
- Use identical revisions per pair, one pinned model version and matching limits. Check provider settings and compaction configuration separately. Missing coverage cannot establish token savings. Inspect individual regressions, repeat reads, partial runs, lost results and duplicate deliveries before rollout. The scorer exits nonzero on invalid inputs or quality blockers. The token target is secondary. Four synthetic cases provide a smoke test only.

## Agent and reviews

- Diff tool results use `+N` for additions, `-N` for deletions and `M:N` for context (old and new numbers). Keep source whitespace after the separator and preserve every anchor. Use `DIFF_ANCHORS` for tool and validation guidance.

- Review coverage lives in `RunProgress.coverage` for the current base and head. Record successful reads only after each model step. Only `complete_review_task` can mark a group reviewed, after checking every changed path against earlier evidence. Keep findings separate from coverage. A file read cannot prove removed lines were reviewed.
- Route large, multi-file scopes through sequential conversations. Group adjacent paths by estimated diff cost. Deterministic planning uses no model calls. Allow groups 75% of each run limit, reserve 15% for cross-group checks and 10% for reporting. Retry unfinished groups once from released capacity. Keep one cumulative trace and checkpoint. Require evidence from every batch in earlier comparison steps before accepting verification. Reopen groups with unfinished verification on a new revision.
- In hybrid reviews, defer group completion on the opening turn of a fresh multi-step group without prior inspections. Retain it on retries and omit it during cross-group verification. Expose saved progress for pagination and recovery. Hide MR overview and file listing only while successful results remain visible. Budget and stall restrictions can narrow the available tools further. Final reporting exposes only `finish_review`.
- Only cross-group verification may request `get_review_evidence`. Reconstruct numbered windows from the current revision for files in explicitly completed groups with prior full diff evidence. Redact before slicing, mark omissions and keep full diffs available. An excerpt never establishes file coverage. Only successful source reads from earlier verification steps count toward comparison. Keep excerpts out of progress JSON and suppress repeated requests only while the result remains visible.
- Review loop prevention uses intact results in the current conversation to suppress duplicate ranges, diffs and searches. Permit rereads after compaction. Count stalls once per model step, excluding compaction. After three stalled steps redirect the reviewer, after five allow only reporting and group completion, and after six finalize a resumable partial review. New evidence and accepted findings or groups restore exploration.

- `runAgent` (`src/agent/agent.service.ts`) is the only tool loop. It enforces the step, token and time budgets from the project config and reports every tool call, which jobs store as `ReviewStep` rows (the trace).
- Persist accepted findings in the same transaction as the step trace and checkpoint. Finalize as `partial` on exhausted budgets, persistent stalls, missing summaries or incomplete coverage. Keep the checkpoint, list unchecked files, respect delivery mode and count posted findings against the run limit on resume. Only completed reviews resolve threads or commit memory proposals.
- On a new push, reuse whole validated groups from the latest completed or partial review with matching base and dry-run mode. Keep carried groups separate from current evidence. Reopen changed paths, pending findings and transitive dependents using recorded repository paths. A missing or unreliable comparison requires full coverage.
- Review compaction runs in `prepareStep` and stores the resulting history in the encrypted checkpoint. Count summary calls against the remaining run budget and treat generated notes as untrusted. Keep tool calls paired with results, preserve the newest batch except during manual context overflow recovery and leave trace records and cumulative budgets intact.
- Keep unresolved group questions in encrypted checkpoint state. Rebuild the model's progress summary from that state, recorded findings and revision coverage after compaction or resume. Inject it into step instructions only, including during reporting. Use `get_review_progress` for additional pages. A generated summary cannot mark files complete or resolve questions.
- Tools live in `src/agent/tools/*.tool.ts` as factories over a context object (`createMrReadTools`, `createReviewReportTools`). Read tools are shared by every job; tool names must match the default prompts.
- Guardrails are code, not prompt text: tag required, anchor must be a diff line (`checkAnchor`), repeats dropped by fingerprint, the comment limit trims by tag severity (`selectFindingsToPost`), head checked before posting. A refusal is returned as `{ error }` so the model can correct itself.
- Anything people wrote (descriptions, diffs, files, comments) reaches the model through `wrapUntrusted`, which also runs `redactSecrets`. New tools must do the same.
- Delivery goes through `postFindings` / `upsertSummaryNote` (`src/reviews/delivery.service.ts`), for jobs and the inbox alike. Each posted comment is a `ReviewComment`, which thread replies and dedupe rely on.
- Job tests drive `runReviewJob` with `scriptedModel` (`src/test/scripted-model.util.ts`) and `stubFakeGitlab` (`src/test/fake-gitlab.util.ts`), and assert the exact GitLab writes.

## Threads and autofill

- Only threads the bot started are handled (`isBotThread`: first note by the connection's bot user). `linkBotThreads` maps each to its `ReviewComment`, linking submitted draft notes by their text, so call it before reading or updating thread state.
- Order in `runThreadReplyJob`: plain dismissal (`isExplicitDismissal`, no model) → reply limit (`needsHuman`) → agent with `conclude_thread`. Every outcome is stored on `ReviewComment.threadOutcome`.
- Incremental reviews get `resolve_fixed_thread` for the bot's open threads on changed files; ids not in that list are refused.
- Autofill never overwrites people: markers are replaced in place, `Draft:` stays, generated description text sits in an `<!-- ai-autofill:v1 sha=… hash=… -->` block, and a block whose text no longer matches its hash is left alone (`src/autofill/autofill.util.ts`). The bot's own MR edit is ignored by the webhook, so the autofill job enqueues the review itself (`thenReview`).
- Autofill requires tool calls and reserves the last model step for its output tool through `runAgent`'s `requireStopTool` option. A missing title or description fails the run; it must not be reported as a successful no-op.
- Every job run is a `Review` row with its `jobType`; start one with `startJobRun` and load the MR with `loadJobContext` (`src/jobs/job-run.util.ts`). `finish` stores `costUsd` from the provider's per-million prices at that moment (`costOf`); it stays `null` when prices aren't set, and the UI shows `—`.
- Dashboard numbers are SQL aggregates in `src/routes/dashboard.route.ts`, bucketed by UTC day (`to_char(... AT TIME ZONE 'UTC')`, never `date_trunc` → `Date`, which the driver reads in local time).

## Plugins

- **Skill packs** are fetched with `fetchGitRef` (git as an argument array, no shell; URLs and refs that start with `-` are refused by the shared schemas), pinned to the commit, and their `skills/<name>/SKILL.md` files plus companion `.md` files are stored in the database. Nothing is read from disk at review time.
- Skill text gets Claude Code tool names mapped to ours (`mapToolNames`). A skill's effective mode for a project is its `SkillSetting` override, else its global mode; `always` skills go into `{{skills.always}}`, `on_demand` ones into `{{skills.catalog}}` and `load_skill`.
- **Code plugins** only exist when `ALLOW_CODE_PLUGINS=true`. They're installed with `npm install --ignore-scripts` into their own folder under `PLUGINS_DIR`, recorded with exact version and integrity, start disabled, and are (re)imported by `reloadCodePlugins` at startup and after each install or removal.
- Jobs reach code plugins only through `activeCodePlugins` (`src/plugins/plugin-registry.service.ts`): it parses settings with the plugin's own schema, prefixes tool names with the plugin name, and catches hook errors so a broken plugin never fails a review.
- Every plugin change is written with `recordAudit` (`src/audit/audit.service.ts`). Add an entry for any new admin action on plugins.
- The public plugin API is `@mergewise/plugin-sdk` (`packages/plugin-sdk`). Changing its types is a breaking change for plugin authors: mark the commit with `!`.

## Webhooks and jobs

- GitLab calls `POST /webhooks/gitlab/:projectId` (one URL per project, registered on connect). The route checks `X-Gitlab-Token` against the project's stored hash, then enqueues and answers 202. It never does work inline.
- What an event triggers is decided by `decideGitlabJobs` (`src/webhooks/gitlab-event.util.ts`), a pure function. Change trigger rules there and in its test, nowhere else. Explicit commands using the configured prefix are accepted from the connection's bot user, so a personal token can issue commands. Other bot-authored notes and all bot-authored MR events are ignored, using `ScmConnection.botUserId` (set by the connection test). System notes, non-MR notes and notes on closed MRs never trigger commands.
- Job names and payloads live in `src/jobs/job.type.ts`. Payloads carry ids only (project, MR iid, discussion); a job reads the current MR when it runs.
- Queues are `stately` and deduped by `singletonKey`: one waiting + one running job per MR and job type. A second push while a review waits is dropped on purpose; the waiting review reads the new head when it starts.
- Route tests get a fake queue from `createTestApp()` (`t.sentJobs`). `src/queue/boss.test.ts` checks the dedupe against real pg-boss.

## Queue

`src/queue/boss.ts` exports the single `PgBoss` instance (same Postgres database, `pgboss` schema), `ensureQueues` (run at startup) and `enqueueJobs`. `buildApp` takes the queue as `JobQueue` so tests can pass a fake. Job handlers go in `src/jobs/<name>.job.ts`.

## Project memory

- Memory is opt-in (`config.memoryEnabled`). Review and thread-reply jobs expose `search_memory`, `read_memory`, and `propose_memory` only when enabled; every lookup also checks the current setting and scopes active entries to the job's project.
- Memory is contextual, untrusted evidence. Use `wrapUntrusted` for retrieval and existing secret redaction before storing entries, revisions, or memory tool traces. Current code and repository conventions take precedence.
- Agents only propose pending entries. Stage at most five in the run and call `persistMemoryProposals` after successful work, after the review head check. Persist proposals and mark the run completed in one transaction using `finish`'s callback. Dry runs never persist them; retries dedupe by project, source identity, and content. Plain dismissal remains model-free.
- Maintainers manage lifecycle through the memory service. Entry mutations lock the row and check its revision; immutable snapshots and audit records are saved in the same transaction. Pending edits do not approve entries. Deleting a project cascades its entries and revisions.
- Memory storage failures stop the job visibly, including failures caught as tool errors by the AI SDK. Tools must notify the job through `onFailure` so a subsequent model response cannot hide the failure.
- Semantic retrieval requires project memory, explicit `semanticEnabled`, configured embeddings and pgvector. Code additionally requires `indexCode`. The scheduled knowledge worker scopes writes by project and generation. Check the current MR head before returning repository excerpts. Provider failures fall back to text search.

### Run controls

Pass mutable tool state to the job run's agent wrapper. It stores encrypted conversation and tool checkpoints with trace rows and cumulative usage. Never expose a checkpoint in a DTO. Manual jobs and resumes use a queued Review ID and transactional pg-boss send. Only admins may increase per-run limits. Manual autofill produces a preview and requires a separate checked apply.
