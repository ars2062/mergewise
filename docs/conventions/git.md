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
