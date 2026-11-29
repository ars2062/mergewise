# Changesets

Run `pnpm changeset` to describe a user-facing change. The files in this folder become the release notes when the "Version packages" pull request is merged.

`@mergewise/server`, `@mergewise/web` and `@mergewise/shared` share one version (the app version, used for the image and the Helm chart). `@mergewise/plugin-sdk` is versioned and published to npm on its own.
