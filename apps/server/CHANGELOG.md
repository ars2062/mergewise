# @mergewise/server

## 0.2.1

### Patch Changes

- 6956566: Unify subscription OAuth and API keys under OpenAI and Anthropic in the provider form. Allow browser sign-in before saving, attach temporary authorization on Save, and preserve project assignments when switching authentication.
- Updated dependencies [6956566]
  - @mergewise/shared@0.2.1

## 0.2.0

### Minor Changes

- 621124f: Add opt-in project memory with maintainer-approved agent proposals, scoped search and read tools, revision history, and a Memory settings tab. Save lessons from dismissed inbox findings without automatically trusting agent findings.
- 70fda58: Add experimental admin-managed ChatGPT/Codex and Claude subscription connections with browser OAuth, encrypted tokens, serialized refresh, reconnect/disconnect controls and provider-specific review adapters. Keep API-key providers available and document future provider authentication options.

### Patch Changes

- Updated dependencies [621124f]
- Updated dependencies [70fda58]
- Updated dependencies [fe0505e]
  - @mergewise/shared@0.2.0
