# Summary File Rewind Safety Precheck

## Background

The file-change button in a message summary undoes this round's file modifications. The old path called workspace rewind directly, relying only on the checkpoint's `beforeContent` to write back, with no way to confirm whether the file had already been changed by another process when the user clicked. When the same file is modified consecutively by multiple tools in the same round, the write-back must also replay in reverse checkpoint creation order, rather than writing back once using only the final aggregated diff.

## Goals

- Clicking the summary's file rewind button first opens a confirmation dialog.
- The dialog shows per file which files can be safely rewound and which cannot.
- File modifications produced by bash/shell-class tools do not participate in summary file rewind and do not appear in the rewindable list.
- When a file is modified by multiple non-bash tools, executing the rewind must replay in reverse checkpoint order.
- Before applying the rewind, the precheck must run again; as long as any unsafe file exists, no file is written this time.
- Desktop and mobile remote control both reuse the current session host and do not create an independent runtime.

## Non-goals

- "Re-apply" is not implemented. Current checkpoint artifacts reliably store only pre-change content and cannot safely restore post-change content.
- No partial rewind. P0 is all-or-nothing: the confirm button is disabled when an unsafe file exists.
- Write-back content is not inferred from the UI's `fileChanges.snapshots` or tool results; the real precheck and write-back are performed by the agent runtime.

## Boundary with the editUserQuery Combined Reset

- The summary's `applyFileRewind` stays workspace-only; it can display ignored shell files and rewind the remaining safe files.
- The `editUserQuery(workspaceMode=rewind)` issued by the editing state's "conversation + file reset" requires a complete rollback of the target round: unsafe, ignored shell, unsupported, or missing safe checkpoints all return a structured blocked result, writing no files, cutting no conversation, and sending no model request.
- Combined mode must re-run the precheck, write files, and commit the branch cut within the same Agent command; the UI must not chain two CAS commands.
- Multi-file writes use a compensation journal; if branch/admission fails before the commit point, the pre-command file contents and old branch metadata are restored.

## Protocol

Two PixCode Protocol session methods are added:

- `session/previewFileRewind`
- `session/applyFileRewind`

The parameters reuse the session history target:

```ts
{
  sessionId: string;
  target: PixCodeSessionHistoryTarget;
  expectedRevision?: number;
}
```

preview returns file-level results:

```ts
{
  sessionId: string;
  target: PixCodeSessionHistoryTarget;
  canApply: boolean;
  safeFiles: Array<{
    path: string;
    action: "restore" | "delete";
    operationCount: number;
    toolNames: string[];
  }>;
  unsafeFiles: Array<{
    path: string;
    reason:
      | "external_modified"
      | "checkpoint_missing"
      | "checkpoint_unreadable"
      | "unsupported_checkpoint"
      | "file_read_failed";
    operationCount: number;
    toolNames: string[];
  }>;
  ignoredFiles: Array<{
    path: string;
    reason: "bash_ignored";
    operationCount: number;
    toolNames: string[];
  }>;
}
```

`applyFileRewind` returns the preview after re-running the precheck, whether it was applied, and the snapshot after applying.

## Runtime Algorithm

1. Locate the checkpoint owner from the target. The checkpoint's owner is this round's user message; when the UI passes an assistant message, the protocol layer first normalizes it to the parent user message, then falls back to matching the raw assistant step under the same parent. A `turn` target likewise resolves to the corresponding round's user message.
2. Read the workspace/both checkpoints corresponding to that owner. If the round has multiple checkpoints, keep them in creation order.
3. Read all checkpoint artifacts; files involved in checkpoints that fail to read are marked unsafe.
4. Ignore bash/shell/terminal-class artifacts.
5. Build the operation sequence for non-bash artifacts and check in reverse checkpoint creation order.
6. Each file's current content must equal that checkpoint's after content before it may be written back to the before content. After content is preferentially provided by explicit artifact fields; old artifacts can rebuild it from `beforeContent + structuredPatch`.
7. The precheck stage only simulates the write-back and does not modify the disk. The apply stage re-executes the same precheck; when `canApply=false`, no file is written.
8. Apply write-back likewise executes step by step in reverse checkpoint order, ensuring that when multiple tools modify the same file it is restored to the state before this round began.

## UI Behavior

- The summary header button only opens the dialog.
- The dialog shows rewindable files; the not-safely-rewindable section is shown only when unsafe files exist. File rows show the file path, action, and involved tool count/operation count.
- When unsafe files exist, the confirm button is disabled and prompts that these files must be handled manually first.
- After a successful apply, the session snapshot is refreshed and the summary's `fileState` updates to `reverted`.

## Remote-Control Boundary

This capability is a session command and does not change task realtime transport semantics. The desktop keeps the `desktop-continuous` main path; mobile remote control calls the same session host through the shared-host attachment and then restores the UI from the replayable snapshot, without spreading replayable runtime recovery logic to the desktop.
