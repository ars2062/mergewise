# Project settings

Open a project under **Projects**. Viewers can read the settings; maintainers and admins change them.

## General

| Setting               | Default        |                                                                     |
| --------------------- | -------------- | ------------------------------------------------------------------- |
| Review merge requests | on             | Pause to ignore webhooks without disconnecting.                     |
| AI provider           | first provider | Without one, runs fail with "The project has no AI provider".       |
| Delivery              | Draft notes    | [Draft notes, Publish or Approval](/guide/concepts#delivery-modes). |
| Webhook URL           |                | Shown with a copy button; added to GitLab on connect.               |

## Triggers

| Setting            | Default               |                                                                            |
| ------------------ | --------------------- | -------------------------------------------------------------------------- |
| Skip label         | `skip-ai-review`      | MRs with this label are never reviewed (autofill still works).             |
| Title marker       | `ai-auto-subject`     | In the title, asks for a generated title.                                  |
| Description marker | `ai-auto-description` | In the description, asks for a generated description.                      |
| Command prefix     | `/ai-review`          | Comment commands: `/ai-review`, `/ai-review describe`, `/ai-review ask …`. |

## Review

| Setting                           | Default                                                      |                                                                                                                           |
| --------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Language                          | `English`                                                    | Comments, replies, titles and descriptions are written in it.                                                             |
| Comments per review               | 15                                                           | The least severe are dropped first (`nit`, then `question`, `suggested`, `bug`).                                          |
| Convention folders                | `docs/conventions`                                           | Markdown files here are listed for the reviewer, who reads the ones that apply.                                           |
| Title style                       | Conventional commits                                         | Or a plain sentence.                                                                                                      |
| Allow prompts from the repository | off                                                          | Lets `.ai-review/*.md` on the target branch change the prompts. See [Prompts](/configuration/prompts#repository-prompts). |
| Bot replies per thread            | 3                                                            | After this, the thread waits for a person.                                                                                |
| Dismissal words                   | `ignore`, `wontfix`, `won't fix`, `intentional`, `by design` | A short reply with one of these resolves the bot's thread without the model.                                              |
| Dry run                           | off                                                          | Run and store findings, post nothing.                                                                                     |
| Max steps                         | 40                                                           | Model turns per run.                                                                                                      |
| Max tokens                        | 1,000,000                                                    | Input plus output tokens per run.                                                                                         |
| Time limit                        | 10 minutes                                                   | Per run.                                                                                                                  |

A run that hits a limit is marked failed and posts nothing.

### Compact reviews at (tokens)

**Max tokens** counts input and output across all turns, including repeated history. Set **Compact reviews at (tokens)** separately to trim older file, diff and search results in merge request reviews. The default of 0 disables compaction. For a 128,000-token context window, try 96,000 to leave room for replies and estimation error.

Mergewise estimates the next request from provider usage and new tool results. When the estimate reaches the threshold, it trims older reads toward 65% of that threshold. The review model summarizes the removed evidence into notes on inspected files, confirmed and suspected issues, dependencies and remaining checks. These notes stay in the encrypted checkpoint when a run pauses.

A summary uses an extra model turn and counts toward the run's token and time limits. Mergewise falls back to trimming alone for small savings, insufficient budget, oversized summary requests or a failed summary call.

The model keeps the original requests, recent results and reported findings. It can repeat a read for exact evidence. The full trace stays available. This threshold is approximate. A single large batch of results or a long initial prompt can still exceed the window.

## Prompts and skills

Each project can add to or replace the global prompts (**Prompts** tab) and change which skills it uses (**Skills** tab). See [Prompts](/configuration/prompts) and [Skill packs](/plugins/skill-packs).

## Project memory

Memory is disabled by default. In the **Memory** tab, enable retrieval of approved project knowledge and agent proposals. Maintainers approve proposed lessons, manage entries and their revisions, and archive outdated decisions. See [Project memory](./project-memory) for the workflow and limits.
