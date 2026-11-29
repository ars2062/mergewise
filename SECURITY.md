# Security policy

## Reporting a vulnerability

Please don't open a public issue. Report it privately through GitHub: **Security → Report a vulnerability** on this repository ([advisories](https://github.com/ars2062/mergewise/security/advisories/new)).

Include what's affected, how to reproduce it, and the impact you see. You'll get an acknowledgement within a few days, and we'll agree on a disclosure date once a fix is ready. Credit is given in the advisory unless you'd rather not.

## Supported versions

Security fixes go into the latest release. Upgrade to it to get them.

## Scope

In scope: the server, the web app, the container image, the Helm chart and the plugin SDK.

Out of scope:

- Code plugins you install. They run with the server's permissions by design; see the [plugin security model](https://ars2062.github.io/mergewise/plugins/security).
- What an AI model writes in a comment. Report prompt-injection paths that make mergewise take actions it shouldn't (resolving others' threads, posting outside the MR, leaking data), not wording.
- Findings that need admin access to the instance, unless they escalate beyond it.

## Hardening checklist

- Keep `SECRET_KEY` out of version control and back it up separately from the database.
- Serve mergewise over https, set `PUBLIC_URL` and `TRUST_PROXY=true` behind a proxy.
- Give the GitLab bot user only the projects it reviews, with the Developer role.
- Leave `ALLOW_CODE_PLUGINS` off unless you need code plugins, and review what you install.
- Use SSO with allowed email domains for teams.
