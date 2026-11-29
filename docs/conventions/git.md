# Git and commits

## Branches

```
main                 → always releasable
<type>/<name>        → feature work, PR into main
```

- `<type>`: a conventional-commit type (`feat`, `fix`, `refactor`, `chore`, `docs`, …). Not `feature`.
- `<name>`: kebab-case description, e.g. `feat/gitlab-draft-notes`, `fix/webhook-token-check`.
- Rebase on `main` before merging (`git pull --rebase origin main`).

## Commit message

```
<type>(<scope>)!?: <imperative subject>
```

- `<scope>` = directory name under `apps/` or `packages/` (`server`, `web`, `shared`). One scope per commit; split commits that touch several.
- Omit the scope for workspace-root changes (root configs, `docs/`, lockfile, Docker files): `chore: bump fastify`.
- `!` = breaking change (changed env var, API, plugin SDK export).
- Types: `build chore ci docs feat fix perf refactor revert style test`.
- Checked by `.husky/commit-msg`.

**Agents:** suggest the commit(s) after a job; commit only after the developer accepts. No `Co-Authored-By` trailer.

## Pre-commit

`lint-staged`: ESLint `--fix` + Prettier on staged files.

## Large mechanical changes

Renames, reformatting, codemods: commit them separately from behaviour changes and add the SHAs to `.git-blame-ignore-revs`.

## CI and releases (GitHub Actions)

| Workflow      | Runs on                                                  | Does                                                                                                                                                                                                                               |
| ------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml`      | PRs, pushes to `main`                                    | lint, Prettier check, build, typecheck, tests (Postgres service), docs build; Helm lint; Docker build                                                                                                                              |
| `release.yml` | pushes to `main`                                         | Changesets: opens or updates the "version packages" PR; once it's merged, publishes `@mergewise/plugin-sdk` to npm, tags the app version, pushes the multi-arch image to GHCR and the Helm chart to `oci://ghcr.io/ars2062/charts` |
| `docs.yml`    | pushes to `main` touching `docs/` or the default prompts | builds and deploys the docs to GitHub Pages                                                                                                                                                                                        |
| `links.yml`   | weekly                                                   | checks external links in the README and docs                                                                                                                                                                                       |

- User-facing changes need a changeset (`pnpm changeset`). `server`, `web` and `shared` share one version (the app version: image tag and chart `appVersion`); `plugin-sdk` has its own.
- Required repository secrets: `NPM_TOKEN` (publishing the SDK). GitHub Pages must use "GitHub Actions" as its source.
- The Helm chart's templates are Go templates, not YAML Prettier can parse; they're in `.prettierignore`. Check them with `helm lint deploy/helm/mergewise --set existingSecret=x`.
