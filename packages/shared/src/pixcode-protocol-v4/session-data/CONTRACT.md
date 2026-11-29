# protocol-session-data

Payload schemas for `v4/storage/sessionData/measure` and `v4/storage/sessionData/purge`: Host asks CLI to measure and delete sessions and directory memory for "Settings → Projects" permanent data deletion. See `docs/superpowers/specs/2026-10-24-project-management.md` ("Permanent Data Deletion").

Invariants:

- CLI is project-unaware: the payload contains only root session IDs and directories (`workspacePath` + optional `workspaceIdentity`). Descendant sessions are located by CLI via its own `parent_id` types and `session_task_link`; forks do not count as descendants.
- Size counts only files actually deleted from disk; deleted database rows are not counted (the DB file does not shrink).
- `purge` is idempotent: non-existent sessions succeed with 0 bytes deleted. Running sessions are kept as a whole tree and returned in `kept` (`reason: "running"`); sessions whose attachments are still referenced by sessions not deleted in this run are kept as a whole tree (`reason: "referenced"`); sessions whose files fail to delete keep their rows and return an error code in `failed` for retry.
- Method names are frozen in `V4_METHODS` in `transport.ts`; older CLIs return method-not-found, and Host hides the option accordingly.
- Archive permanent deletion separately uses `deletionPreview` / `deletionPreviewBatch` / `deletionExecute`. Batch preview takes `{ items }` (1–100 items) and returns `{ preview }` or `{ error: { code } }` in order, matching single-item preview results; see `docs/superpowers/specs/2026-09-11-archive-management.md` ("Batch preview single scan").
