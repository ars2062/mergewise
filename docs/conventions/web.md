# Web (`apps/web`)

## Run it

```sh
pnpm dev        # server on 3000 + Vite on 5173 (proxies /api)
```

Open http://localhost:5173. On an empty database you land on `/setup`.

## Which file do I create?

| Creating…                | File                      | Example                     |
| ------------------------ | ------------------------- | --------------------------- |
| Route page (lazy)        | `src/pages/x.page.tsx`    | `users.page.tsx`            |
| Component                | `x.component.tsx`         | `users-table.component.tsx` |
| Hook                     | `x.hook.ts`               | `debounced-value.hook.ts`   |
| API query/mutation hooks | `src/api/x.query.ts`      | `users.query.ts`            |
| Router config            | `src/router/x.router.tsx` | `app.router.tsx`            |

## Folders

```
src/pages/                          # one flat <name>.page.tsx per route, no subfolders, no barrel
src/components/<component>/         # shared across pages (app-layout, require-auth, …)
src/components/pages/<feature>/     # one page's components
  <component>/<component>.component.tsx + index.ts
  index.ts
src/api/                            # fetch client + TanStack Query hooks
src/router/app.router.tsx           # routes
```

Reuse before you build: check `src/components/` first, then Mantine. Shared so far: `AppLayout`, `RequireAuth`, `AuthCard`, `EmptyState` (every empty list uses it and says what to do next), `TestResultAlert` + `describe*Test`, `AiProviderForm`, `ScmConnectionForm`, `ConnectProjectForm` (used by both their pages and the setup wizard), `DeliveryModeInput` + `DELIVERY_MODE_INFO`, `PromptCodeEditor` (CodeMirror with variable autocomplete and an optional diff), `PromptEditor` / `PromptKindTabs` (used by the Prompts page and the project's Prompts tab), `DiffSnippet`, `SkillModeInput`, `RunStatusBadge` + `JOB_TYPE_LABELS`. Number and date formatting lives in `src/utils/format.util.ts` (`formatCost`, `formatCompact`, `formatPercent`, `formatDateTime`, `formatDuration`).

## Component shape

```tsx
export type UsersTableProps = {
  users: UserDto[];
  onSetPassword: (user: UserDto) => void;
};

export const UsersTable = (props: UsersTableProps) => {
  const { users, onSetPassword } = props;
  …
};
```

- Props: `export type XProps = {…}`, named `const` arrow export, `props` param destructured on the first line.
- Default exports only for `*.page.tsx` (`export default function UsersPage()`), because the router lazy-loads them.
- Booleans read as booleans: `isOpen`, `isAdminOnly`. Mantine's own props keep their names at the boundary (`opened={isOpen}`).
- Define handlers as named functions in the component body (`const submit = …`); keep JSX callbacks to one-liners that pass arguments.

## Styling

- Mantine components, style props (`p="md"`, `c="dimmed"`) and theme values (`src/app.tsx`). No hex colors or pixel spacing outside the theme.
- Need real CSS? Add `x.module.css` next to the component and set up `postcss-preset-mantine` then. There's none yet.
- Every page must work in light and dark mode and down to phone width (`AppShell` collapses the navbar below `sm`).

## Dependencies

- All `@mantine/*` packages are pinned to the same exact version (`@mantine/charts` requires it). Upgrade them together.
- pnpm refuses releases younger than its minimum release age. Wait or pick the previous version; never add a `minimumReleaseAgeExclude` entry.

## Charts

- Pick the form before the color: a stat tile for a headline number, a meter list (name, bar, figure) for parts of a whole, a table for ranked rows, a chart only for change over time.
- Charts use `@mantine/charts` with one series color, `var(--mw-series-1)`, set per color scheme in `src/app.tsx` (`cssVariablesResolver`) and checked for contrast on both surfaces. A second series needs a validated categorical palette first; don't pick another Mantine color by eye.
- A single series has no legend (the title names it). Every chart has the same numbers in a table, at least for screen readers (`VisuallyHidden`).
- Status is a labelled badge (`RunStatusBadge`), never color alone.

## Data

- All requests go through `api()` in `src/api/client.util.ts`; it sends the cookie and the `X-Requested-With` header the server requires. Never call `fetch` directly.
- One hook per endpoint in `src/api/<domain>.query.ts` (`useUsersQuery`, `useCreateUserMutation`). Mutations invalidate or update the queries they affect.
- Failed mutations show a red toast automatically (`MutationCache` in `src/app.tsx`). Don't add your own for the same error.
- Request and response types come from `@mergewise/shared`; don't redeclare them.

## Forms

- AI provider selectors show services once (OpenAI, Anthropic); OAuth and API keys are choices inside the form. Browser login must work before Save, without creating a gateway. Temporary authorizations attach on Save, and changing authentication preserves the entered name/model and existing project assignments.

`@mantine/form` with the shared zod schema: `useForm({ initialValues, validate: schemaResolver(loginBodySchema, { sync: true }) })`. The server validates with the same schema.

## Auth in routes

Wrap routes in `<RequireAuth />` (signed in) or `<RequireAuth role="admin" />` in `src/router/app.router.tsx`. Inside, `useCurrentUser()` returns the user. Hiding a nav item is cosmetic; the server enforces roles.

## Browser tests

- Run `docker compose up -d db`, install Chromium once with `pnpm --filter @mergewise/server exec playwright install chromium`, then run `pnpm test:browser`. Playwright builds the web app and starts a dedicated Fastify server at `http://127.0.0.1:3100`; port 3101 hosts fake GitLab. Both ports must be free.
- Configuration: `apps/server/playwright.config.ts`; browser scenarios and the test server: `apps/server/e2e/`. These are separate from Vitest's `src/**/*.test.ts` suites.
- Each run creates a uniquely named `mergewise_e2e_<uuid>` Postgres database, using connection credentials from `TEST_DATABASE_URL`, then `DATABASE_URL`, then local defaults. The configured database itself is never reset. The database user needs permission to create databases. Normal shutdown drops the generated database; a forced kill may leave it behind.
- Every browser test clears application tables in the generated database; migration history stays intact. The optional `admin` fixture seeds an administrator and a session directly, while setup and login scenarios exercise the real forms. Tests run with one worker because they share that database.
- Coverage lives in separate scenario files:
  - `onboarding.test.ts`: first-admin setup, optional wizard skips, login/session persistence, project connection and review navigation.
  - `auth.test.ts`: validation, completed setup, wrong credentials, protected redirects, logout, session expiry, viewer/maintainer UI and API permissions.
  - `projects.test.ts`: duplicate protection, GitLab webhook refusal, settings and pause persistence, cancellation and confirmed disconnect.
  - `reviews.test.ts`: empty history, pagination and project/job/status filters, failed reviews, findings, thread outcomes and agent trace.
  - `settings.test.ts`: AI provider and GitLab connection management, connection checks, users and roles, password changes, prompt validation, persistence, history and reset.
  - `subscriptions.test.ts`: ChatGPT and Claude connection creation, pending sign-in recovery, cancellation, state validation, expiry, failed reconnect recovery, project assignment, disconnect and admin-only access.
  - `memory.test.ts`: maintainer memory management and history, settings persistence, proposal approval/rejection, project isolation, viewer restrictions and dismissed-finding provenance.
  - `reliability.test.ts`: failed mutation recovery, delayed loading and phone navigation in dark mode.
- Synchronize mutation checks with the specific response and the end of the pending form. A status that was already visible (for example, an account remaining connected during reconnect) does not prove a new mutation has completed. Subscription scenarios delay one reconnect request to guard this distinction.
- Browser/API traffic is real; GitLab is a local HTTP fake, the queue is in memory, and review data is seeded directly in Postgres. The browser test server redirects fixed subscription token endpoints to a local OAuth fake; subscription scenarios use distinct forwarded IPs to isolate login rate limits. Mutation-failure, delayed-loading and reconnect-race scenarios intercept browser requests; subscription authorization pages are stubbed so no real sign-in is opened. No external AI or SCM credentials are needed. Real subscription login, refresh and background review still need live-account verification before release.
- CI installs Chromium and runs `pnpm test:browser`. Failed runs upload the HTML report, screenshots and traces. Local reports are under `apps/server/playwright-report` and `apps/server/test-results` (ignored by git).

## Project memory

The project's Memory tab uses shared memory schemas and the reusable `MemoryEditor`. Viewers read; maintainers mutate. Send the entry revision with edits and lifecycle actions so concurrent changes return a conflict. The inbox's optional dismissed-findings view offers **Save as memory** with an empty lesson form; do not copy a rejected finding into trusted knowledge automatically.

### Run controls

The project Merge requests tab links to the latest run. Keep role checks in sync with server routes. Show the original and proposed text before applying manual autofill.

Use the server’s `canCompact` flag for manual review compaction. Offer it alongside resume and in the admin limit form. Show history estimates separately from cumulative usage.

### Agent trace

Show agent messages inline. Group consecutive tool calls into a collapsed “Used N tools” disclosure; agent messages separate groups. Each call has its own collapsed, keyboard-accessible technical details. Keep group identity stable as new calls arrive, preserve both expansion levels, and show error counts and a short error preview in collapsed group summaries. Keep complete input/output payloads copyable and errors visible while collapsed. Use page scrolling: active traces follow the latest activity until the user scrolls up, expands details or selects Go to top. Follow latest resumes following; polling and tab changes preserve expanded details and follow state. Keep status visible below the app header and floating controls confined to the active trace tab. Use immediate scroll positioning to respect reduced motion.
