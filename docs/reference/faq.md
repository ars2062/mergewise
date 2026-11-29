# FAQ and troubleshooting

## Does my code leave my network?

Only to the AI provider you configure. Point mergewise at a model you host (LiteLLM, vLLM, Ollama) and nothing leaves. Before anything is sent, API keys, tokens, private keys and quoted password literals in diffs and files are masked.

## Will it approve or merge my MRs?

No. It comments, replies in its own threads, resolves its own threads and edits titles and descriptions when asked by a marker or command. It never approves, merges, or resolves threads it didn't start.

## Why didn't my MR get a review?

Look under **Reviews** first: a failed or skipped run says why. If there's no run at all:

- the MR is a draft, has the skip label, or the project is paused;
- the webhook isn't arriving: check _Settings → Webhooks → Recent events_ in the GitLab project;
- the head was already reviewed; comment `/ai-review` to force a new one.

## The comments are on the wrong lines

Comments are positioned against the diff the review read. If the MR got new commits during the review, nothing is posted and a follow-up review starts, so this shouldn't happen. If it does, open an issue with the run's trace.

## It keeps raising the same point

It shouldn't repeat a point already made or dismissed on the same MR. If it raises a variation, dismiss it in the inbox, reply `won't fix` in the thread, or add the rule to your project prompt.

## Reviews are slow or expensive

- Use a faster model for the project, or lower **Max steps** and **Max tokens** (project → Review).
- Put rarely needed skills on _On demand_ instead of _Always_.
- Large generated files (lockfiles, snapshots) cost tokens; ask in the project prompt to skip them, or mark them in `.gitattributes` so GitLab collapses them.

## "The project has no AI provider"

Pick one under the project's **General** tab.

## Webhooks fail with 401

The webhook secret doesn't match: the hook was edited in GitLab, or the project was reconnected. Disconnect and connect the project again.

## I lost SECRET_KEY

The stored credentials can't be decrypted. Set a new key, restart, and enter each AI provider key, GitLab token and SSO client secret again.

## Can I run several replicas?

Not yet. Run one instance; see [Kubernetes](/install/kubernetes#replicas).

## Logs

JSON on stdout. `LOG_LEVEL=debug` adds request details. Each run's tool calls are in the UI under **Reviews → the run → Agent trace**.
