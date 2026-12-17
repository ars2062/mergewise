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

## Optional semantic search

::: warning Experimental search and repository indexing
Both options are off by default. You can keep using approved project memory and keyword search without either option.

The embedding provider receives approved decision text and queries. Repository indexing also sends eligible file paths and source excerpts. Secret masking can miss sensitive data. Check your provider’s retention policy and pricing before enabling either option. Initial indexing, rebuilds and searches may incur charges. Re-enabling project memory resumes saved settings.

Retrieval quality and indexing costs have yet to be measured on live projects. [Share sanitized feedback and benchmark results in issue #11](https://github.com/ars2062/mergewise/issues/11).
:::

Use semantic search to find a decision even when a reviewer uses different words. For example, a search for “rotate tokens” can retrieve a decision about renewing credentials. Try it on one project first.

1. Install pgvector on the PostgreSQL server and run `CREATE EXTENSION IF NOT EXISTS vector;` in the Mergewise database as a database administrator. The default Compose database image lacks pgvector. Use a compatible pgvector image for your PostgreSQL major version or an external database with the extension. Back up existing data before changing images.
2. Set `EMBEDDING_URL` to the full OpenAI-compatible embeddings endpoint, `EMBEDDING_MODEL` to the model name and optionally `EMBEDDING_API_KEY` on all workers and servers. Restart them. For Ollama running on the same host as a native server, use `http://localhost:11434/v1/embeddings` and a locally installed `nomic-embed-text`. Containers need an address reachable from the container.
3. In **Projects → your project → Memory**, enable memory and **Semantic search**. Approved decision text and search queries go to the configured endpoint. Use a trusted service and HTTPS for remote endpoints.
4. Optionally enable **Index default branch code and documentation**. This sends eligible paths and source excerpts to the same endpoint. Secret masking is best effort. Use a local endpoint when code must stay on your infrastructure.

A background job checks enabled projects every five minutes. It embeds active decisions, checks the default branch commit, and processes changed blobs. The Memory tab shows progress and the last successful sync. A changed endpoint or model triggers a fresh index on the next sync. Use **Rebuild index** after replacing a model under the same name. Rebuilding clears the index first.

### Known limitations

The index stores masked text and vectors in PostgreSQL. JavaScript and TypeScript use Tree-sitter declaration boundaries. Other supported source and documentation formats use line chunks. Chunks have at most 80 lines and 2,000 characters. The worker skips hidden, generated and dependency paths, suspected binary data, files over 128 KiB and lines over 1,800 characters (the whole file is skipped). Repository trees exceeding 50 pages of 100 entries fail the sync. Start with a small project because vector search compares all eligible chunks in the project.

With both options enabled, `search_project_knowledge` combines semantic, keyword and exact path rankings. Reviews and thread replies check up to three candidate files against the MR head and omit changed or missing excerpts. Consult the review trace for sources. If embeddings are unavailable, ordinary project memory search still works.

Turning off semantic search pauses indexing and retains stored data. Turning off code indexing removes stored code. **Delete index** disables both options and removes all derived data, preserving decisions and past review traces. Requests already sent to a provider cannot be recalled.
