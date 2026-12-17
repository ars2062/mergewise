# REST API

The web app is built on this API; everything it does, you can script. Requests and responses are JSON. The request and response types are defined in [`packages/shared`](https://github.com/ars2062/mergewise/tree/main/packages/shared/src).

## Authentication

The API uses the same session cookie as the web app:

```sh
curl -c cookies.txt -H 'Content-Type: application/json' -H 'X-Requested-With: script' \
  -d '{"email":"you@example.com","password":"…"}' \
  https://review.example.com/api/auth/login

curl -b cookies.txt https://review.example.com/api/reviews
```

Every request that changes something (`POST`, `PUT`, `PATCH`, `DELETE`) must send an `X-Requested-With` header with any value; that's the CSRF protection. Errors come back as `{ "message": "…" }` with a 4xx or 5xx status; validation errors (400) add `issues`.

## Endpoints

Roles: **V** viewer, **M** maintainer, **A** admin. Every role includes the ones below it.

### Setup and session

| Method | Path                                     | Role   |                                    |
| ------ | ---------------------------------------- | ------ | ---------------------------------- |
| GET    | `/api/setup`                             | public | `{ needsSetup }`                   |
| POST   | `/api/setup`                             | public | Create the first admin (only once) |
| POST   | `/api/auth/login`                        | public | `{ email, password }`              |
| POST   | `/api/auth/logout`                       |        |                                    |
| GET    | `/api/auth/me`                           | V      | The signed-in user                 |
| GET    | `/api/auth/providers`                    | public | Sign-in buttons                    |
| GET    | `/api/auth/sso/:slug/start`, `/callback` | public | Browser redirects of the SSO flow  |

### Reviews

| Method | Path                    | Role |                                                                    |
| ------ | ----------------------- | ---- | ------------------------------------------------------------------ |
| GET    | `/api/reviews`          | V    | Runs; filters `projectId`, `jobType`, `status`, `page`, `pageSize` |
| GET    | `/api/reviews/:id`      | V    | One run: findings, trace, threads                                  |
| GET    | `/api/dashboard`        | V    | Totals and charts; `days`, `projectId`                             |
| GET    | `/api/inbox`            | V    | Pending findings of approval-mode projects                         |
| PATCH  | `/api/findings/:id`     | M    | `{ tag?, text?, state? }`                                          |
| POST   | `/api/reviews/:id/post` | M    | `{ findingIds, as: "draft" \| "publish" }`                         |

### Projects and prompts

| Method        | Path                                               | Role          |                                                                       |
| ------------- | -------------------------------------------------- | ------------- | --------------------------------------------------------------------- |
| GET           | `/api/projects`, `/api/projects/:id`               | V             |                                                                       |
| GET           | `/api/scm-connections/:id/projects?search=`        | M             | Search GitLab projects to connect                                     |
| POST          | `/api/projects`                                    | M             | Connect (creates the webhook)                                         |
| PATCH, DELETE | `/api/projects/:id`                                | M             | Settings; disconnect (removes the webhook)                            |
| GET           | `/api/projects/:id/skills`                         | V             | Skill modes for the project                                           |
| GET           | `/api/prompts/:kind`, `/api/prompts/:kind/history` | V             | `kind`: `review`, `thread-reply`, `mr-title`, `mr-description`, `ask` |
| PUT           | `/api/prompts`                                     | M (global: A) | Save a new version                                                    |
| POST          | `/api/prompts/preview`                             | M             | Render for a real MR                                                  |

### Project memory

| Method | Path                                            | Role | Behavior                                                                                                                        |
| ------ | ----------------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/projects/:projectId/memory`               | V    | `{ items, total }`; `status` defaults to `active`, `offset` defaults to 0; 50 per page                                          |
| POST   | `/api/projects/:projectId/memory`               | M    | Create active entry: `{ title, explanation, paths?, findingId? }`; optional finding must be rejected and belong to this project |
| GET    | `/api/projects/:projectId/memory/:id`           | V    | Entry with provenance, revision and verification date                                                                           |
| GET    | `/api/projects/:projectId/memory/:id/revisions` | V    | Immutable revision history, newest first                                                                                        |
| PATCH  | `/api/projects/:projectId/memory/:id`           | M    | `{ title, explanation, paths?, revision }`                                                                                      |
| POST   | `/api/projects/:projectId/memory/:id/actions`   | M    | `{ action: "approve" \| "reject" \| "archive" \| "confirm", revision }`                                                         |
| DELETE | `/api/projects/:projectId/memory/:id`           | M    | Body `{ revision }`; deletes entry and revisions                                                                                |
| GET    | `/api/projects/:projectId/knowledge`            | V    | Index availability, indexed files, checked and total paths, last sync and error                                                 |
| POST   | `/api/projects/:projectId/knowledge`            | M    | Send `{ "action": "rebuild" }` to clear for the next sync or `{ "action": "delete" }` to clear and disable                      |

Enable tools with `PATCH /api/projects/:id` and `{ "config": { "memoryEnabled": true } }`. Entries remain manageable while tools are disabled. Rejected proposals appear under `status=archived`. Stale revision numbers return 409. See [Project memory](../configuration/project-memory) for trust and retrieval behavior. Set `config.semanticEnabled` for hybrid memory retrieval and additionally `config.indexCode` for source indexing. Both default to false.

`GET /api/inbox?includeRejected=true` also returns dismissed findings, enabling the **Save as memory** workflow.

### Settings

| Method                   | Path                                                                        | Role          |                               |
| ------------------------ | --------------------------------------------------------------------------- | ------------- | ----------------------------- |
| GET                      | `/api/ai-providers`, `/api/scm-connections`                                 | M             |                               |
| POST, PATCH, DELETE      | `/api/ai-providers[/:id]`, `/api/scm-connections[/:id]`                     | A             |                               |
| POST                     | `/api/ai-providers/:id/test`, `/api/scm-connections/:id/test`               | A             |                               |
| GET, POST, PATCH, DELETE | `/api/users[/:id]`                                                          | A             |                               |
| GET, POST, PATCH, DELETE | `/api/auth-providers[/:id]`                                                 | A             |                               |
| GET                      | `/api/plugins`                                                              | A             | Installed plugins and presets |
| POST                     | `/api/plugins/skill-packs`, `/api/plugins/presets/:id`, `/api/plugins/code` | A             | Install                       |
| POST                     | `/api/plugins/:id/update`                                                   | A             | Re-fetch a skill pack         |
| PATCH, DELETE            | `/api/plugins/:id`                                                          | A             | Enable, settings; uninstall   |
| PUT                      | `/api/skills/:id/mode`                                                      | M (global: A) | `{ mode, projectId? }`        |
| GET                      | `/api/audit-log`                                                            | A             |                               |

### Other

| Method | Path                          |                                                       |
| ------ | ----------------------------- | ----------------------------------------------------- |
| GET    | `/healthz`                    | 200 when the database answers, 503 otherwise          |
| POST   | `/webhooks/gitlab/:projectId` | GitLab webhooks; checked against the project's secret |
