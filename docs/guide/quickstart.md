# Quickstart

This gets mergewise running with Docker Compose and reviewing its first merge request. You need Docker, a GitLab you can create a bot user on, and an AI provider (a LiteLLM or Ollama URL works, or an API key for OpenAI, Anthropic and the like).

## 1. Start it

```sh
git clone https://github.com/ars2062/mergewise.git
cd mergewise
cp .env.example .env
echo "SECRET_KEY=$(openssl rand -base64 32)" >> .env
docker compose up -d
```

Open <http://localhost:3000>. mergewise runs as one container (API, web app and job workers) next to Postgres.

::: warning Keep SECRET_KEY safe
It encrypts every API key and token mergewise stores. If you lose it, you have to enter them again; if it leaks, rotate those credentials.
:::

## 2. Run the setup wizard

The first visit opens the setup wizard:

1. **Admin account.** Your email and a password of 12+ characters.
2. **AI provider.** Pick the kind, the model and the key. _Save and test_ sends one request that has to come back with a tool call, so a model that can't call tools fails here instead of in your first review.
3. **GitLab.** Your GitLab URL and the token of a bot user with the `api` scope (see [GitLab setup](/integrations/gitlab)). The test shows which user the bot is.
4. **Project.** Search for a project the bot can see and connect it. mergewise adds a webhook to it for you.

Each step after the first can be skipped and done later under **Settings**.

::: tip GitLab must reach mergewise
GitLab sends webhooks to the URL you opened mergewise on. If that's `localhost`, GitLab can't reach it; set `PUBLIC_URL` in `.env` to an address GitLab can call (and, for a self-managed GitLab, allow webhooks to local networks if needed). See [Reverse proxy](/install/reverse-proxy).
:::

## 3. Open a merge request

Push a branch and open a merge request in the connected project. Within a minute or so:

- The bot's comments appear as **draft notes**, visible only to you until you press **Submit review** in GitLab. That's the default delivery mode; projects can [publish directly or use the inbox](/guide/concepts#delivery-modes).
- The run shows up under **Reviews**, with every tool call the model made, the tokens and the cost.

Then try:

- Reply to one of the bot's comments with a reason. It answers, accepts it or holds its point.
- Reply `won't fix`. The thread resolves right away.
- Put `ai-auto-description` in a description. It gets filled in from the diff.
- Comment `/ai-review ask why is this a Map?`. You get an answer in the thread.

## Next

- [Concepts](/guide/concepts): triggers, delivery modes, threads, autofill.
- [Install for real](/install/docker-compose): TLS, a proper `PUBLIC_URL`, backups.
- [Prompts](/configuration/prompts): tune what the reviewer looks for.
