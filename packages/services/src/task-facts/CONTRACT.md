# task-facts

The only application entry point for session fact ingestion and command handover. No SQLite, agent processes, timers, UI, or second state cache; storage, CLI sources, and event publishing are injected through ports.

- CLI has title/source, created/updated, lastOutcome and deleted; Host only projects these facts.
- `ingest` Receive passed agreement schema Verified sessions-index Summary, not used Host clock. Summary and reconcile durable `parentSessionId` for `forkedFromTaskId`, allowing the storage layer to accept the same parent identity for the first time; this module does not infer the project.
- `mutate` first executes the CLI native command, and then reconciles and confirms it; if it fails, it will be thrown directly. It is not optimistic to write SQLite.
- `reconcile` only queries rows for which the snapshot is absent or has downgrade handover intent, up to 256 per batch. Absence/non-existence marks orphan and retains rows, explicitly deleted only hides them.
- Check subscription generation/water level after each await; late results cannot overwrite new frames. The organization state is owned by the project service, and this module does not modify pin/archive/read/project.
- Desktop continuous / mobile phone replayable share the CLI owner; protocol transmission, READY, CommandInbox FIFO and deduplication are retained in the original protocol layer.
- Title/removal intent is old version handover only. bit 1=delete, bit 2=title, bit 4=orphan, bit 8=ownership determined; bit cleaning after confirmation is completed by storage transaction.

Cold recovery child index repair is performed through the minimum listSessions/listTaskMetas/removeSubagentIndexRow port, each batch is 64 entries, existing-only, and checks the workspace identity and subscription generation one by one; only the hidden indexes clearly marked as subagent_child, workflow_child, nested_workflow_child, selection_side_chat by the CLI are deleted, and the text is not deleted. Records of fork, workflow_parent, unknown types and unconfirmed identities are retained; list hiding does not change the chat capabilities of auxiliary conversations.
