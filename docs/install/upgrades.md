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

## Adding pgvector

Standard reviews and keyword search continue without pgvector. For semantic search, schedule a maintenance window and record your application version, database major version, deployment settings and encryption key location.

1. Stop the application and workers. Take a final database backup and verify a restore in isolation. Keep the old database and volumes intact.
2. For a managed database, enable pgvector support with the provider. For the stock Alpine Compose image, restore the dump into a **new** pgvector-capable PostgreSQL instance on the same major version. Use a separate volume. Avoid mounting the Alpine data directory into a different distribution. Restore the database roles and grants needed by Mergewise.
3. In the target Mergewise database, have a database administrator run the SQL below. Confirm the application role can access the vector type.
4. Point one application instance at the target with the original `SECRET_KEY`. Let startup migrations complete. Check `/healthz`, project counts, saved decisions and a test review before accepting new traffic. Configure [Docker](/install/docker-compose#semantic-search-with-local-ollama-experimental) or [Helm](/install/kubernetes#semantic-search-experimental) and enable one project first.

```sql
CREATE EXTENSION IF NOT EXISTS vector;
SELECT extversion FROM pg_extension WHERE extname = 'vector';
SELECT ARRAY[1, 0]::real[]::vector;
```

### Rollback

For retrieval problems, turn off semantic search in the project and keep the existing database. To remove derived data, use **Delete index** while project memory is enabled. Saved decisions and prior review traces remain.

For a failed deployment, stop writes and preserve a snapshot of the failed target. Restore the previous image and database connection together, or restore the verified backup to a separate database. Reuse the original encryption key. A Helm rollback changes Kubernetes resources only. Reconcile any writes made since cutover before switching back. Verify health and project data before reopening traffic. Leave the extension installed if other objects depend on it.
