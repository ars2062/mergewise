# Environment variables

Everything else is configured in the web app. The server refuses to start when a required variable is missing or invalid, and says which one.

| Variable              | Default               | Description                                                                                                                                        |
| --------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`        | required              | Postgres connection URL, e.g. `postgres://user:pass@host:5432/mergewise`. The job queue uses the same database (schema `pgboss`).                  |
| `SECRET_KEY`          | required              | 32 random bytes, base64 (`openssl rand -base64 32`). Encrypts stored API keys, tokens and client secrets with AES-256-GCM.                         |
| `EMBEDDING_URL`       | unset                 | Full OpenAI-compatible embeddings endpoint reachable by the server.                                                                                |
| `EMBEDDING_MODEL`     | unset                 | Model served at the endpoint. Both settings are required for [semantic search](/configuration/project-memory).                                     |
| `EMBEDDING_API_KEY`   | unset                 | Optional bearer token. Supply through a secret.                                                                                                    |
| `PUBLIC_URL`          | origin of the request | Address GitLab and browsers reach mergewise on. Webhook URLs and SSO callback URLs are built from it. Set it whenever mergewise is behind a proxy. |
| `TRUST_PROXY`         | `false`               | Trust `X-Forwarded-*` headers from a reverse proxy (client address, https detection for secure cookies).                                           |
| `PORT`                | `3000`                | HTTP port.                                                                                                                                         |
| `HOST`                | `0.0.0.0`             | Address to listen on. Use `127.0.0.1` behind a local proxy.                                                                                        |
| `LOG_LEVEL`           | `info`                | `fatal`, `error`, `warn`, `info`, `debug` or `trace`. Logs are JSON on stdout.                                                                     |
| `NODE_ENV`            | `development`         | `production` in the image.                                                                                                                         |
| `ALLOW_CODE_PLUGINS`  | `false`               | Lets admins install code plugins (npm packages that run inside the server). See [Security model](/plugins/security).                               |
| `PLUGINS_DIR`         | `./data/plugins`      | Where code plugins are installed. Keep it on persistent storage.                                                                                   |
| `NODE_EXTRA_CA_CERTS` |                       | Node's standard variable: a PEM bundle of extra CAs for GitLab, AI or SSO endpoints with private certificates.                                     |

AI providers, GitLab connections, sign-in options, prompts and projects are stored in the database, edited in the UI, and covered by your database backups.
