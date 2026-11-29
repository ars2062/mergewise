# Writing a skill pack

A skill pack is a git repository:

```txt
my-review-skills/
├── .claude-plugin/plugin.json      optional: { "name": "team-review" }
└── skills/
    ├── migrations/
    │   ├── SKILL.md
    │   └── checklist.md            supporting files the skill refers to
    └── api-errors/
        └── SKILL.md
```

A repository with a single `SKILL.md` at its root works too. The pack's name comes from `.claude-plugin/plugin.json`, or the repository name.

## SKILL.md

```md
---
name: migrations
description: >
  Use when the change adds or edits a database migration. Checks locking,
  backfills and rollbacks.
---

# Reviewing migrations

1. For each new migration, check whether it locks a large table…
2. Read `checklist.md` with load_skill for the full list.
```

- `name` (required) and `description` come from the YAML front matter. The description is all the model sees until it loads the skill, so say **when** to use it.
- The body is what `load_skill` returns. Write it as instructions to a reviewer who can read files and search the code but can't run anything.
- Other `.md` files in the skill's folder are supporting files: `load_skill` with `file: "checklist.md"` returns one. Files over 100 KB and non-markdown files are ignored.

## Tips

- One skill per concern. Several small on-demand skills cost less than one big always-on skill.
- Point at your repository's conventions instead of copying them; the reviewer reads `AGENTS.md` and your convention docs anyway.
- Keep the comment style rules out of skills; the prompt owns tone and tags.

Install it with **Settings → Plugins → Skill pack from git** and pin a tag for reproducible reviews.
