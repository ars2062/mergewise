# Project memory

Project memory preserves specific corrections and architectural decisions across reviews. It is off by default. Enable it in **Projects → your project → Memory**.

## Build useful knowledge

Add a short, reusable lesson with its supporting explanation and optional exact repository file paths. For example:

> The client retries 5xx responses from this endpoint. A retry in the server handler would duplicate requests; the maintainer confirmed this in the linked discussion.

Maintainer-created entries are active immediately. Review and thread-reply agents can propose lessons, but proposals stay **Pending** until a maintainer approves them. Rejecting a proposal moves it to **Archived**. The agent's own findings do not establish facts worth remembering.

In the review inbox, turn on **Show dismissed findings**, then choose **Save as memory** on a dismissed finding. Supply the explanation for why the finding was wrong. Mergewise links the new entry to the actual finding and source review.

A short dismissal such as `intentional, ignore` still resolves the thread without calling a model or automatically creating memory.

## Review and maintain entries

Viewers can read entries and their revision history. Maintainers can add, edit, approve, reject, archive, confirm, and delete entries. Editing a pending proposal does not approve it. Content and lifecycle changes advance the revision; concurrent changes require a refresh before saving.

Each entry shows its source, revision, and last verification date. Use **Confirm still valid** after checking an active entry against current code. Archive outdated knowledge so reviews stop retrieving it. Entries do not expire automatically. Delete removes the entry and revision history; existing review traces remain.

Disabling memory stops retrieval and proposals while preserving entries. Disconnecting a project removes its entries and revision history.

## How agents use memory

Reviews and thread replies receive three tools when memory is enabled:

- `search_memory`: search active entries in the current project by topic and optional exact file paths; at most ten short results.
- `read_memory`: read an active entry and its source and verification date.
- `propose_memory`: propose a specific lesson for maintainer approval; at most five per run.

Search uses PostgreSQL full-text search and boosts exact path matches. Memory bodies are retrieved on demand instead of all being added to each prompt. The normal step, token, and time budgets apply.

Proposals are saved only after successful work; failed or superseded runs do not save proposals. Dry runs trace proposals without saving them. Identical proposals from retries of the same source are deduplicated. A review's tool trace records consulted entry IDs and revisions; consultation does not prove that an entry influenced a finding.

## Boundaries

Memory is contextual evidence. Current code and approved repository conventions take precedence; memory alone must not suppress a finding. Content entering the model is wrapped as untrusted text and passed through Mergewise's existing secret redaction. Matching secrets are also redacted before storage in entries, revisions, and memory tool traces; avoid entering credentials or sensitive material.

Entries support titles up to 200 characters, explanations up to 4,000 characters, and up to 20 relevant paths. This version supports only the current project's memory. A project name mentioned in a prompt does not grant access to another project's knowledge. User permissions follow Mergewise's existing global viewer, maintainer, and admin roles.
