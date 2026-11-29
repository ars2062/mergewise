# Using skill packs

A skill is a piece of written expertise the reviewer can use: how to review for over-engineering, how to weigh pushback, your team's checklist for database migrations. Skill packs are git repositories of skills, in the same layout Claude Code plugins use.

## Presets

**Settings → Plugins → Presets** installs these with one click:

| Preset          | Skills                                            | Used for                                                                                             |
| --------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| **ponytail**    | `ponytail-review`                                 | The review's over-engineering pass loads it: what to delete, what the standard library already does. |
| **superpowers** | `requesting-code-review`, `receiving-code-review` | How to review a change; how to weigh a reply to a comment (thread replies).                          |

## Installing from git

**Install → Skill pack from git**: a git URL (`https://`, `ssh://`, `git@` or `file://`) and a branch, tag or commit. mergewise fetches it, **pins the exact commit**, and stores each skill's text in the database, so reviews never depend on the repository being reachable. **Update** fetches the same ref again and pins the new commit; the modes you set are kept.

Private repositories over https need credentials in the URL or a git credential helper in the container; over ssh, mount a deploy key.

## Modes

Each skill has a global mode, and projects can override it on their **Skills** tab:

| Mode          | Effect                                                                                                                      |
| ------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **Always**    | The skill's text is part of every prompt (the `skills.always` variable). Use sparingly; it costs tokens on every run.       |
| **On demand** | Listed by name and description (the `skills.catalog` variable); the model loads it with the `load_skill` tool when it fits. |
| **Off**       | Not used.                                                                                                                   |

## Tool names

Skills written for Claude Code mention its tools. mergewise rewrites `` `Read` `` to `read_file`, `` `Grep` `` to `search_code` and `` `Skill plugin:name` `` to `load_skill name`, and tells the model to skip steps that need tools it doesn't have (shell, sub-agents, asking the user).
