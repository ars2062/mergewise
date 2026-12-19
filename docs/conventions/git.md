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

| Workflow      | Runs on                                                  | Does                                                                                                                                                                   |
| ------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml`      | PRs, pushes to `main`                                    | lint, Prettier check, build, typecheck, tests (Postgres service), docs build; pgvector integration; Helm and Compose validation; native AMD64 and ARM64 Docker builds  |
| `release.yml` | pushes to `main`                                         | Release Please: opens or updates the release PR; merging it creates GitHub releases/tags, publishes changed SDK versions to npm, and pushes app images and Helm charts |
| `docs.yml`    | pushes to `main` touching `docs/` or the default prompts | builds and deploys the docs to GitHub Pages                                                                                                                            |
| `links.yml`   | weekly                                                   | checks external links in the README and docs                                                                                                                           |

- Conventional squash commits drive Release Please (`fix`, `feat`, `!` for breaking changes); no changeset files or manual version bumps/tags. `server`, `web` and `shared` share the app version, which also updates the Helm chart version and `appVersion`; `plugin-sdk` has its own version.
- Config: `release-please-config.json` and `.release-please-manifest.json`. Existing tags remain `@mergewise/server@<version>` and `@mergewise/plugin-sdk@<version>`. Pre-1.0 breaking changes bump the minor.
- Release Please owns the formatting of `CHANGELOG.md` and `packages/plugin-sdk/CHANGELOG.md`. Both generated changelogs are excluded in `.prettierignore` so release PRs pass formatting checks without manual edits.
- Release PR CI is explicitly dispatched with `actions: write` because PRs created using `GITHUB_TOKEN` do not start CI automatically. Allow Actions to create PRs in Settings → Actions → General. `RELEASE_PLEASE_TOKEN` is optional.
- Required repository secrets: `NPM_TOKEN` (publishing the SDK). GitHub Pages must use "GitHub Actions" as its source.
- The Helm chart's templates are Go templates, not YAML Prettier can parse; they're in `.prettierignore`. Check them with `helm lint deploy/helm/mergewise --set existingSecret=x`.
