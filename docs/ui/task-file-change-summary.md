# Task File Change Summary

## Objective

After the end of the mandate, changes to the documents covered by the mandate are consolidated under the title of the mandate and under the entry on the mandate, while maintaining the information on the rotation required for subsequent access to the rollback function.

The conversation files capsule is scoped to the active task's persisted `changeSummary`: its count, `+/-` totals, and file list contain only files the task changed. Unrelated dirty files in the workspace Git checkout are not shown, and the capsule is hidden when the task has no file changes. Git branch switching still uses the workspace dirty count for its safety check.

## Data stream

1. Agent Runtime file writing continues to record original only `fileChanges`
   - Session file tracker in `packages/services/src/session/fileChangeTracker.ts`
   - Every time I write, I put `beforeContent` / `afterContent` Remember the session file change tracker

2. Task summary dynamically aggregates when reading the task list
   - Aggregation: `packages/services/src/session/taskChangeSummary.ts`
   - Injection position: `packages/services/src/session/pixcodeTaskService.ts`
   - Summary field hung on `PixCodeTaskMeta.changeSummary`

3. UI only consumes summaries, not scans the complete snapshot.
   - Formatting achieved: `packages/ui/src/lib/taskChangeSummary.ts`
   - \_Other Organiser `packages/ui/src/TaskList.tsx`
   - Top title: `packages/ui/src/App.tsx`

## Summary structure

- `fileCount`: Only files covered by the task
- `added` / `removed`: Total number of lines aggregated by mission end result
- `files[]`
  - `path`
  - `added` / `removed`
  - `writeCount`
  - `lastTurnIndex`

## Rollback set

- The real rollback still depends on it. `fileChanges`
- `changeSummary.files[].lastTurnIndex` It's just UI, fast-tracking entrance.
- Follow-up to "rollback the whole job" or "rollback the single file" directly to return session file change tracker rewind/truncate Capacity

## v4 Summary of documents per round and cancellation planning

v4 conversion does not use old `session/previewFileRewind` / `session/applyFileRewind` (b) Entry points; v4 projector and command/search boundary per round of files summarized and withdrawn. The syntax of the product is fixed to "Undo workspace file changes only": without deletion, without interruption, without rewrite of chat history after cancellation has been successful, only the file status of the corresponding rotation is marked as cancelled.

### Status and Event Link

```text
File tools such as Write/Edit
  -> core writes workspace checkpoint artifact
  -> SessionEvent.CheckpointCreated(snapshotRef/diffRef/messageId/targetMessageId/toolMessageId)
  -> Synchronously write the existing session_entry (runtime/workspace_checkpoint), and rebuild the checkpoint event during cold recovery
  -> v4 ProductProjection belongs to turnHeader according to stable messageId/turnId
  -> TurnHeader.fileChanges = { files, additions, deletions }
  -> UI shows file summary at the end of the round

User clicks to undo file
  -> previewFileRewind(turn/message target)
  -> core previewWorkspaceFileRewind does hash security check
  -> UI pop-up window displays safe / unsafe / ignored files
  -> applyFileRewind
  -> core applyWorkspaceFileRewind writes back or deletes files
  -> SessionEvent.RewindTriggered(scope=workspace, reason=file_summary_rewind)
  -> Synchronously write to the existing session_entry (runtime/workspace_file_rewind), and reconstruct the undo event during cold recovery
  -> v4 ProductProjection marks this round of files as being revoked and does not trigger row.removed
```

### Projection Boundaries

- `turnHeader.fileChanges` Only light summary: number of documents, total new lines, total deletion lines, and subsequent need for revocation status; Do not complete the watch or before/after Grant in replayable snapshot.
- Detailed files, actual Diff Patch, preview safe/unsafe List from host/core Queries; Expands the panel or click to cancel to read checkpoint description.
- `CheckpointCreated` , which is the running memory book; Checkpoint payload and write it down. `session_entry`, child/main Runtime, re-establishment of the incident before execution when cold recovery occurs preview/apply. This persistent reuse of existing tables without adding new database tables or migration; Still, artifact before/after The source of the only big object of content.
- workspace-only `RewindTriggered` It's written in the same way. `session_entry`; Otherwise closes details or restarts to recast the aborted turn into an active project. When the new Raw event epoch was created, `SessionResumed` Resets the gateway Raw Cursor, but translate sequence continues to increase in a single way.
- When multiple changes are made to the same document in the same round, the summary is calculated as the round's original before-after; The middle checkpoint is used only for the safe order of cancellations and does not repeat the cumulative display of rows.
- Attribution and withdrawal target priority `messageId` / `turnId` / checkpoint id;`turnIndex` Only as old data compatibility fallback, not as the main location for the new agreement.
- `CheckpointCreated(scope=workspace|both)` (a) Can contribute a summary of the document; shell/bash Checkpoint if core finds ignored, reverse preview only displays ignored, not as a safe document to write back.

### Undo the border.

- Only cancels a document while the session is free; running, compacting, permission/elicitation When the entry point below active status is denied, avoids competition with the document file-writing tool loop. This session lockdown `availability.rewindFiles` Expression, line `canRewindFiles` It is only possible to state whether the round can be withdrawn.
- When the session lock is disabled, the " Undo" button for the file summary and the "Undo File" button for the bullet window are shown at the length of the file: the session is running or pending requests can be withdrawn after completion. No distinction is made between cases. (a) Undo file buttons are simultaneously disabled and no orders are issued when the window is unlocked; Restore available after unlocking. Other reasons for the disablement (revoked, not operational, read-only files in pane, preview) do not show this hint. The "Reset with the file" button is used when editing messages because the same lock is disabled. The cell phone touch screen does not have a cover and only displays a disabled state.
- If any of the files has external modifications, checkpoint missing, checkpoint unread or unsuppleted watch, confirm buttons Apply don't do part of the writing back.
- Apply remains the dialogue line after success, only displays the cancelled status on the file summary panel for turn and can keep the diff review entrance.
- Subagent file undos a child prevention `canRewindFiles` and `availability.rewindFiles` (b) Doors are prohibited; Whether the father task is still running does not add a parent guard. The changes to the same document by the parent job or external process continue to be determined as unsafe by the existing Hash preview.
- Right Child Keep details read-only, only preview/apply As a visible workspace capacity; Open for this reason. edit/retry/fork/stop or permission/elicitation response.
- When detached live child does not have a direct Bootstrap record, first preview can bring durable child record, but no new turn can be started; Follow-up apply still `childSessionId` To order session.
- Only restore real workspace and mark the target child turn as cancelled, without changing the father Agent Lines, directories, fathers task aggregate or any chat history.
- Desktopend `desktop-continuous` Update summary and withdrawal status through live delta; Cell phone. `/remote` It's... `web-remote-replayable` Through the same host projection/snapshot Restore, not sink in relay or Main process session/task/stream/file Status.
- Remote workspace must be followed `workspaceIdentity` / `remoteSessionId` Cross-bridge, snapshot, unset target and cache key; Identity separation `workspaceKey = workspaceIdentity?.trim() || workspacePath`.

### UI form

- A summary of each round of files at the end of the ansistant field in the turn `N files changed +A -D`; Keeps the same information on the moving side, but the buttons and file lines are tighter.
- Show the relative path of each file after expansion `+/-` Number of lines, without displaying the number of times written/modified; Click on the file line or Review to open code viewer diff.
- The number of times you write/modify is shown only in the pre-screening window of the document, which explains the withdrawal of the operational boundary and is not used as summary line information.
- Unbutton first opens the preview dialog; Dialog distinguishes between safe, unsafe, ignored files, unsafe reasons must be visible.
- The remote control continues to hide the " Select App Open " dropdown and only the application diff review and file revocation capability is maintained.

## Message change summary interactive

- The change summary in message is by default extended only to the file list and continues within line diff is no longer supported
- Individual file line clicks, Enter, Space behavior and the line `Review` Button Align: Open a diff preview of code viewer on the right
- `Review` Buttons keep text portals, do not display icons, and avoid repeating visual emphasis with line click entrances
- The file line still keeps the normal file opening entrance; Cellular remote control continues to hide Select App Open drop-downs and only maintains application preview capability
- Diff preview source continues to prioritize redonally Patch, using the round checkpoint when there is no check before/after snapshot

## Additional Amendments

- `task_error` It's going to last forever. `fileChanges`
- So that the failed task will also show the file aggregation and will not lose the data required for the subsequent rollback.
