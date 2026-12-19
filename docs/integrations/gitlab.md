# GitLab setup

mergewise works with gitlab.com and self-managed GitLab (16.0 or newer; older versions fall back to the deprecated `/changes` API). It acts as one **bot user** per GitLab connection.

## 1. Create the bot user

Create a regular user, for example `review-bot`. Its name and avatar are what people see on comments. On gitlab.com, a [service account](https://docs.gitlab.com/user/profile/service_accounts/) or a group/project access token's bot user also works.

Add it to each project (or group) with at least the **Developer** role: it needs to read code, comment, edit MR descriptions and resolve threads. To let mergewise create the webhook for you, give it **Maintainer** on those projects.

You can also use your own account's token. Explicit commands such as `/ai-review` work from that account; its other comments and MR events are ignored to prevent loops. A dedicated bot account lets your own MR opens, pushes and thread replies trigger work automatically.

## 2. Create a token

As the bot user, create a personal access token with the **`api`** scope. Group and project access tokens work too. Set an expiry you'll remember to renew.

## 3. Add the connection

**Settings → GitLab → Add connection**: the GitLab URL (`https://gitlab.example.com`, with a sub-path if GitLab lives under one) and the token. Then **Test**: it shows who the token belongs to and whether the `api` scope is there. The test also records the bot's user id, which mergewise uses to ignore its own comments; connect projects only after a passing test.

## 4. Connect projects

**Projects → Connect project** searches the projects the bot is a member of. Connecting one:

- stores the project and picks the AI provider and delivery mode;
- adds a webhook to it for **merge request** and **comment** events, with a random secret mergewise checks on every call. The webhook URL is `PUBLIC_URL/webhooks/gitlab/<project id>`.

Disconnecting removes the webhook again.

## Draft notes

The default delivery mode uses GitLab's draft notes API (on every supported version). Draft notes are visible only to the bot user until submitted, and **Submit review** is done by whoever is signed in as the bot. In practice:

- if your team reviews as themselves, use **Approval** mode and post from the mergewise inbox;
- if someone checks the bot's work in GitLab, sign in as the bot, or use **Publish** mode.

## Troubleshooting

| Symptom                               | Likely cause                                                                                                                  |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Test says "missing these scopes: api" | The token was created with `read_api` only.                                                                                   |
| Webhook delivery shows 401            | The webhook was edited by hand, or the project was reconnected. Disconnect and connect it again.                              |
| Webhook delivery fails with "blocked" | Your GitLab doesn't allow webhooks to local addresses. See [Reverse proxy](/install/reverse-proxy#gitlab-and-local-networks). |
| No review on a new MR                 | It's a draft, has the skip label, or the project has no AI provider. Check **Reviews** for a skipped or failed run.           |
