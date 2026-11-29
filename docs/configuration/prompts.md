# Prompts and variables

::: v-pre

mergewise has five prompts: **review**, **thread reply**, **MR title**, **MR description** and **questions** (`/ai-review ask`). Each comes with a [built-in default](/configuration/default-prompts) you can extend or replace.

## Layers

A prompt is built from up to four layers, lowest first:

1. the built-in default;
2. the **global** override (**Prompts** page, admins);
3. the **project** override (project → **Prompts** tab, maintainers);
4. the **repository** file, if the project allows it.

Each override either **adds to** what's below it or **replaces** it. Every save is a new version; the history shows a diff against the editor and can load an older version back. _Reset to default_ saves an empty version, so it stays in the history too.

**Preview** renders the prompt, including unsaved edits, for a real merge request, and shows which layers it came from.

## Template syntax

```md
Review "{{mr.title}}" in {{language}}.

{{#if conventions}}
Repository guidance:
{{conventions}}
{{else}}
No guidance file in this repository.
{{/if}}
```

- `{{name}}` inserts a variable.
- `{{#if name}}…{{else}}…{{/if}}` keeps the first part when the variable isn't empty. Blocks don't nest.
- An unknown variable is flagged in the editor and blocks saving.

## Variables

| Variable                             | Content                                                                                                                |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `mr.title`, `mr.description`         | Title and description                                                                                                  |
| `mr.sourceBranch`, `mr.targetBranch` | Branches                                                                                                               |
| `mr.author`                          | Username of the author                                                                                                 |
| `conventions`                        | `AGENTS.md` (or `CLAUDE.md`, `CONTRIBUTING.md`) and the list of docs in the convention folders, from the target branch |
| `tags`                               | The four tags and what each means                                                                                      |
| `language`                           | The project's language setting                                                                                         |
| `maxComments`                        | The project's comment limit                                                                                            |
| `skills.always`                      | Text of the skills set to _Always_                                                                                     |
| `skills.catalog`                     | Name and description of the skills set to _On demand_                                                                  |
| `mrTemplate`                         | `.gitlab/merge_request_templates/Default.md`, if any                                                                   |
| `titleStyle`                         | How to write titles (from the project setting)                                                                         |

## Repository prompts

With _Allow prompts from the repository_ on, these files on the **target branch** become the top layer:

| Prompt         | File                           |
| -------------- | ------------------------------ |
| Review         | `.ai-review/prompt.md`         |
| Thread reply   | `.ai-review/thread-reply.md`   |
| MR title       | `.ai-review/mr-title.md`       |
| MR description | `.ai-review/mr-description.md` |
| Questions      | `.ai-review/ask.md`            |

They add to the prompt by default. To replace it, start the file with front matter:

```md
---
mode: replace
---

Only review SQL migrations…
```

They're read from the target branch, so a change to them takes effect once it's merged; an MR can't change the instructions for its own review. Anyone who can merge to that branch can still change what the bot is told, which is why the setting is off by default.

:::
