# Docker Compose

The repository's `docker-compose.yml` runs the published image next to Postgres 17. It's the simplest production setup for one server.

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
