# Composer editing state

Editing the last message and queued messages both use the bottom composer (see [composer-edit-mode.md](../../../../docs/ui/composer-edit-mode.md) for product rules).
This module only has the editing state of the initiating renderer: editing target, edit scope and status bar; it does not add authoritative data sources.

- **Single owner**: Invalid read-only CLI projections (`row.actions.canEdit`, queue item, `queueItem.editLock`); queue freeze locks arbitrated by CLI,
  This module only sends `lockQueueItemEdit` / `releaseQueueItemEdit`, and the submission is routed by SessionPane to `editUserQuery` / `editQueueItem`.
- **edit scope**: Each time you enter the editing state, a new scope (`createComposerEditScopeId`) is generated, and the editing content is only in memory; the original draft scope is never rewritten.
  Exiting the editing state switches back to the original scope and restores the draft; when the submission is successful, the original draft is switched to the model and mode of the editing state (Plan is not changed), which are rendered and synthesized by `useDraftConfigControl` at the same time.
- **Apply to other queued messages**: After the edit submission is accepted, `useQueueConfigApplyPrompt` derives candidates and change fields according to the current projection
  (`planQueueConfigApply`), only prompted on the initiator; recalculate concurrent `applyQueueItemsConfig` when confirming.
- **Timing**: Queued messages wait for lock ACK before entering the editing state; if the task is removed before ACK, the lock will be released immediately. After refreshing, the projection belongs to this editor (`editorId`,
  sessionStorage) but the local non-editing state lock is released immediately without using a timeout. The editing state does not exit until composer settles (attachment adopt).
- **Multi-terminal**: The editing state does not enter snapshot/relay; other terminals only see `editLock`.
