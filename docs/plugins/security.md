# Plugin security model

## Skill packs

Skill packs are text. They change what the model is told, not what the server can do:

- Only admins install, update or remove them; every change is in the **audit log** with the pinned commit.
- Installing runs `git fetch` of one ref into a temporary folder, with no shell; URLs and refs that look like git options are refused.
- The text is stored in the database. A compromised repository can't change your reviews until an admin presses **Update**.
- The model treats everything it reads from a merge request as untrusted data. A skill is trusted instructions, so install packs you'd let edit your review prompt.

## Code plugins

Code plugins are code that **runs inside the mergewise server process** with its permissions: the database, every stored token (decrypted in memory), the network, and every repository the bot can read. There is no sandbox. The guardrails are about who can install what, and knowing what was installed:

| Guardrail             |                                                                                                                                              |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Kill switch           | Nothing can be installed or loaded unless the server runs with `ALLOW_CODE_PLUGINS=true`. Turning it off and restarting unloads all of them. |
| Admins only           | Only admins install, enable, configure or remove plugins.                                                                                    |
| Confirmation          | The UI spells out what a code plugin can access before installing.                                                                           |
| No install scripts    | `npm install --ignore-scripts`.                                                                                                              |
| Pinned and hashed     | The exact version and npm's integrity hash are stored and shown.                                                                             |
| Off at install        | A new plugin is disabled until an admin turns it on.                                                                                         |
| Audit log             | Installs, updates, setting changes and removals, with who and when.                                                                          |
| Isolation of failures | Hook errors are logged and never fail a review.                                                                                              |

Treat installing a code plugin like adding a dependency to the server: read the code, pin the version, and prefer plugins from authors you trust or that you wrote yourself.

## Reporting a vulnerability

See [SECURITY.md](https://github.com/ars2062/mergewise/blob/main/SECURITY.md).
