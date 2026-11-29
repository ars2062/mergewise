# Upgrades and backups

## Upgrading

1. Read the release notes for the version you're moving to.
2. Back up the database (below).
3. Change the image tag (or chart version) and restart.

Database migrations run automatically on start, in order, inside transactions. A failed migration stops the server before it serves anything, and the previous version keeps working against the untouched database.

Run one instance during an upgrade; don't run two versions at once against the same database.

## What to back up

| What                  | Where                            | Why                                                                          |
| --------------------- | -------------------------------- | ---------------------------------------------------------------------------- |
| The Postgres database | all of it                        | Users, settings, prompts, reviews, the job queue                             |
| `SECRET_KEY`          | your `.env` or Kubernetes Secret | Without it the stored API keys, tokens and client secrets can't be decrypted |
| `/app/data`           | volume                           | Installed code plugins (they can also be reinstalled)                        |

```sh
docker compose exec db pg_dump -U mergewise -Fc mergewise > mergewise-$(date +%F).dump
```

Restore into an empty database:

```sh
docker compose exec -T db pg_restore -U mergewise -d mergewise --clean --if-exists < mergewise-2026-01-01.dump
```

## Changing SECRET_KEY

There's no key rotation yet. With a new key, mergewise can't read the stored credentials: enter each AI provider key, GitLab token and SSO client secret again after the change.
