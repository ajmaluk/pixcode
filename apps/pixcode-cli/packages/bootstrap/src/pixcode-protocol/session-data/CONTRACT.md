# cli-session-data

CLI execution surface for `v4/storage/sessionData/measure` / `purge`. Use the session store, session file port, and the session resident fact of this process through the `SessionDataHost` narrow interface. See `docs/superpowers/specs/2026-10-24-project-management.md` "Completely delete data" for specifications, and see `apps/pixcode-cli/docs/design/v2/session-persistence.md` "Completely delete data" for storage details.

Invariants:

- Taking the session root as the unit: the root and its own descendants (excluding forks) form a tree, and the entire tree can be deleted or retained.
- When any session in the tree is busy (turn in transit, pending interaction or queued command), the entire tree is retained and `kept` (`running`) is returned; when the attachment of any session in the tree is still referenced by the undeleted session that is not deleted this time (`pixcode-artifact://<sid>/…` in part), the entire tree is retained (`referenced`) and passed according to the fixed point. Idle loaded sessions are only resident deactivated (same path as resident capacity deactivation), and `session.removed` is not issued.
- Delete the file first and then delete the line: if the file deletion fails, keep the line and return `failed`. If you try again, you can still find the file by session. After deleting the files and rows, they are removed from all sessions-index projections of this process to prevent the next snapshot from being resurrected; the list and Host image remain unchanged in case of failure.
- The Host is responsible for handing the session to the process that holds its running state (when the cwd already has an Agent process); other processes can only see the sessions they have loaded.

`deletionPreview` / `deletionExecute` are also provided for permanent archive deletion, which returns revision, owned tree to be deleted, retained fork/attachment and blocking reason. Execution must carry full workspace identity, revision and operationId; status is deleted / blocked / incomplete. Shared attachments only retain files and do not prevent body deletion; admission credentials and write barriers support retries and prevent old upserts from being revived. The whole-tree referenced semantics of the old `purge` remain unchanged. See the archive specification and CLI persistence spec for details.
