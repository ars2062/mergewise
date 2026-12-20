# Concepts

## How a review runs

1. A developer opens a merge request or pushes to one.
2. GitLab calls the project's webhook; mergewise checks the secret, queues a job and answers `202`.
3. A worker reads the MR, its diff, the existing discussions and the repository guidance.
4. The model reviews it through tools (`get_file_diff`, `read_file`, `search_code`, `add_finding`…).
5. Guardrails check every finding: tag, anchor, repeats, comment limit.
6. If the MR head hasn't moved, the findings are posted as drafts or discussions, or kept for the inbox.

The webhook answer never waits for the model. Jobs run in a queue inside the same Postgres database, at most one waiting and one running per merge request and job type, so ten quick pushes still mean one review of the latest head.

## Triggers

| Event                                                                        | What happens                                                              |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| MR opened or reopened                                                        | Full review, unless it's a draft or has the skip label (`skip-ai-review`) |
| New commits pushed                                                           | Follow-up review of changed, unfinished and affected files                |
| Draft marked ready                                                           | Full review                                                               |
| Title contains `ai-auto-subject`, description contains `ai-auto-description` | Autofill runs first, then the review, so it sees the new text             |
| Reply in a thread the bot started                                            | Thread reply                                                              |
| Comment `/ai-review` or `/ai-review review`                                  | Full review, even of a draft or an already reviewed head                  |
| Comment `/ai-review describe`                                                | Rewrites the generated part of the description                            |
| Comment `/ai-review ask <question>`                                          | Answer in the same thread                                                 |

Explicit commands also work when posted by the account used for the GitLab connection, so you can use your own token and request reviews from the same account. Other comments and MR edits from that account are ignored to prevent automatic replies from triggering more work. System notes and commands on closed MRs are ignored. Markers, the skip label and the command prefix are [per project](/configuration/project-settings).

## Comments and tags

Every comment starts with one tag:

- `bug:` broken behaviour or a regression. Fix it before merging.
- `suggested:` a better way to do it, open to discussion.
- `question:` asks why, or asks for the intent.
- `nit:` minor and non-blocking: naming, comments, formatting.

The review prompt asks for short, plain comments with the concrete fix, one point each. These rules are enforced in code, whatever the prompt says:

- A comment without a tag is refused.
- A comment must sit on a line of the diff (or be a note on the MR as a whole).
- A point already made on the MR, or dismissed in the inbox, isn't repeated.
- Past the project's comment limit, the least severe go first.
- If the MR gets new commits during the review, nothing is posted; a follow-up review is queued for the new head.

## Delivery modes

Set per project:

| Mode                      | Comments…                                                                                                                            |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| **Draft notes** (default) | land as GitLab draft notes. You read them and press _Submit review_.                                                                 |
| **Publish**               | are posted right away, with a summary note that later runs update in place.                                                          |
| **Approval**              | wait in the **Inbox**, grouped by category. Pick the ones worth posting, change tags, reword, then post them as drafts or published. |

**Dry run** (a project setting) runs everything and stores the findings but posts nothing.

## Threads

When someone replies in a thread the bot started:

1. A short reply that plainly dismisses it (`ignore`, `wontfix`, `won't fix`, `intentional`, `by design`; configurable) resolves the thread without asking the model. "Don't ignore this" doesn't count.
2. After the reply limit (3 by default) the bot stops and lists the thread under _Threads waiting for a person_ on the dashboard.
3. Otherwise the model reads the thread and the code at the current head, checks the reply's claims, and picks one outcome:
   - **reply**: answer the question or clarify the fix;
   - **accept and resolve**: the reason is valid;
   - **fixed and resolve**: the new code addresses it;
   - **hold**: the point stands; the thread stays open for a person.

On a follow-up review, the bot also re-checks its own open threads on changed files and resolves the ones the new commits fixed, with a short "fixed in `abc1234`." The bot only ever resolves threads it started, and never approves or merges.

## Autofill

- **Title**: the marker is replaced with a generated title; a `Draft:` prefix stays. Conventional-commit style or plain, per project.
- **Description**: only the marker is replaced; the rest stays. If the project has `.gitlab/merge_request_templates/Default.md`, its sections are filled in. The generated text sits between hidden markers with a hash, so `/ai-review describe` replaces it later, unless someone edited it by hand, in which case it's left alone.

## Context the reviewer gets

- `AGENTS.md` (or `CLAUDE.md`, `CONTRIBUTING.md`) and the list of docs in your convention folders (`docs/conventions` by default). It reads only the ones that apply to the changed paths.
- All of this is read from the **target branch**, never from the MR itself, so a merge request can't rewrite the instructions its own review runs under.
- Everything people wrote (descriptions, diffs, files, comments) reaches the model fenced off as untrusted data, with API keys, tokens and private keys masked.

## Manual runs and budget recovery

Open **Projects → your project → Merge requests** to see open GitLab MRs. Maintainers and admins can run a full review even on drafts, skipped MRs and previously reviewed commits. The project’s delivery settings still apply. **Generate title** and **Generate description** work without markers. Compare the preview with the original and choose **Apply** to update GitLab. Regenerate if the commit or field has changed. Dry runs cannot apply changes.

Open the latest run to see tokens, steps and active time. **Pause after step** lets the current model step finish. **Resume** uses the last saved checkpoint, including after a server restart. Time spent paused does not count. Project pause blocks new runs and resumes.

For large changes, Mergewise reviews groups of files in separate conversations. Each group gets a share of the project limits. After every group has had a turn, unused capacity can go to unfinished work. Mergewise reserves time, steps and tokens to check interactions between groups and write the report. An interrupted comparison leaves the review partial even when every file was checked.

During the comparison, the reviewer can request short excerpts from diffs it inspected on this revision. Each excerpt shows numbered lines, the group completion step and how many lines were omitted. The reviewer can request another location, read the current file or open the full diff. A group summary alone cannot satisfy the comparison check.

A **Partial review** means the reviewer ran out of budget, stopped making progress or ended before it confirmed all changes and submitted a summary. Open the run to see unchecked files. Zero comments on a partial review leave those changes unverified.

Mergewise saves accepted findings after each step. When a partial review ends, approval projects show the findings in the inbox. Draft and publish projects send them to GitLab. Dry runs keep them in Mergewise. If budget remains, choose **Resume** to continue on the same revision. Previously posted comments count toward the run’s limit, and dismissed findings stay dismissed.

On a new push, Mergewise keeps completed groups whose files and recorded dependencies are unchanged. It checks unfinished files, new changes, affected groups and pending findings against the new revision. If the base changes or GitLab cannot reliably compare revisions, Mergewise reviews the whole merge request.

**Compact & resume** appears on paused or partial reviews with older file, diff or search results to trim. It works even when automatic compaction is off. A summary can use one model turn. For large manual requests, the model may receive excerpts from each read. The run shows the last estimated change in history size.

After compaction or resume, Mergewise tells the reviewer which groups are complete, which files still need review, which lines it inspected, and which findings and open questions it recorded. This progress survives even if the summary fails. The reviewer can retrieve exact lines again when needed. The full trace remains available.

If the provider reports a context overflow and a saved review has removable results, Mergewise pauses it. Manual compaction can then trim even the newest batch. Used tokens still count. Admins can select **Compact saved context before continuing** when raising limits.

When a budget runs out, an admin can raise the total above usage and choose **Update limits and continue**. This changes only that run. Limits are 10 million tokens, 200 steps and 60 active minutes. If the MR head changed or the run predates checkpoints, start a fresh review. Check GitLab before retrying an interrupted delivery.
