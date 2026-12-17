# Docker Compose

The repository's Compose file builds Mergewise from source. The example below runs the published image alongside Postgres 17.

## Run the published image

Create a folder with this `docker-compose.yml`:

```yaml
services:
  db:
    image: postgres:17-alpine
    environment:
      POSTGRES_USER: mergewise
      POSTGRES_PASSWORD: change-me
      POSTGRES_DB: mergewise
    volumes:
      - db:/var/lib/postgresql/data
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U mergewise']
      interval: 5s
      retries: 10
    restart: unless-stopped

  app:
    image: ghcr.io/ars2062/mergewise:latest
    environment:
      DATABASE_URL: postgres://mergewise:change-me@db:5432/mergewise
      SECRET_KEY: ${SECRET_KEY:?Set SECRET_KEY in .env}
      PUBLIC_URL: https://review.example.com
    ports:
      - '3000:3000'
    volumes:
      - data:/app/data
    depends_on:
      db:
        condition: service_healthy
    restart: unless-stopped

volumes:
  db:
  data:
```

Then:

```sh
echo "SECRET_KEY=$(openssl rand -base64 32)" > .env
docker compose up -d
docker compose logs -f app
```

Pin a version (`ghcr.io/ars2062/mergewise:0.1.0`) instead of `latest` so upgrades happen when you choose. The image is built for `linux/amd64` and `linux/arm64`.

## What runs where

- **One container** serves the web app, the API and the webhook endpoint on port 3000, and runs the job workers.
- **Postgres** holds everything: users, settings, reviews, and the job queue (pg-boss, in its own `pgboss` schema).
- **`/app/data`** holds installed code plugins. Skill packs live in the database and need no volume.

Migrations run on start. `GET /healthz` answers 200 when the database responds, for load balancer checks.

## Next

- Put it behind TLS: [Reverse proxy](/install/reverse-proxy).
- All settings: [Environment variables](/configuration/environment).
- [Backups and upgrades](/install/upgrades).

## Semantic search with local Ollama (experimental)

For a **fresh local installation**, run the following in a source checkout with Docker Compose 2.24.4 or newer. The override creates a separate database volume named `memory-db`. It does not copy an existing installation. Follow the [upgrade guide](/install/upgrades#adding-pgvector) for existing data.

Set `SECRET_KEY` once in your local `.env`. Keep it private and preserve it across upgrades. Run these commands in the same shell.

```sh
export COMPOSE_FILE=docker-compose.yml:docker-compose.memory.yml
docker compose config -q
docker compose up -d --build
docker compose ps -a
docker compose exec db psql -U mergewise -c "SELECT extversion FROM pg_extension WHERE extname='vector'"
docker compose exec ollama ollama list
```

The override keeps PostgreSQL and Ollama internal to Compose. It uses the repository's development database credentials. Use a private host and replace the credentials before production use. The first run downloads `nomic-embed-text` into a persistent model volume. The app waits for both `enable-vector` and `pull-model` to exit successfully. If either fails, inspect `docker compose logs enable-vector pull-model` and retry after fixing connectivity.

Open **Projects → your project → Memory**. Enable project memory and semantic search, then opt into source indexing separately. Check the first sync after five minutes. See [project memory](/configuration/project-memory) for data handling and limits.

Keep using both files for subsequent commands. Use `docker compose down` to stop the stack and retain its volumes. Omitting the override selects the original database volume.

### Published image with an existing provider

Use a pgvector-capable database and enable the extension as described in [Adding pgvector](/install/upgrades#adding-pgvector). Add the following under the published app's `environment` mapping and recreate the app with `docker compose up -d app`.

```yaml
EMBEDDING_URL: ${EMBEDDING_URL}
EMBEDDING_MODEL: ${EMBEDDING_MODEL}
EMBEDDING_API_KEY: ${EMBEDDING_API_KEY:-}
```

Use the full endpoint reachable from the container. For example, use `http://ollama:11434/v1/embeddings` for a service named `ollama` on the same network. Keep credentials outside version control.
