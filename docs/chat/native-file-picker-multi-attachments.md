# Native file picker multi-attachment spec

## Background

The chat input attachment model already supports multiple attachments, and the Web file input and drag-and-drop entries can add several files at once; but the desktop native file picker returns only a single local path through `selectFile()`, so clicking the attachment button can add only one file at a time.

## Goals

- The desktop chat input's native file picker supports selecting multiple files at once.
- The existing attachment cap `MAX_CHAT_ATTACHMENTS = 8` continues to apply; when the remaining slots are exceeded, the existing truncation and notice behavior is retained.
- The single-file semantics of `selectFile()` are retained for single-file selection scenarios such as an SSH private key.
- Web, phone remote, and drag-and-drop attachment entry behavior is unchanged.

## Plan

- The platform layer adds `selectFiles(): Promise<string[]>`, expressing only "select multiple local absolute paths accessible to the agent".
- The Desktop main process adds the corresponding IPC handler; Electron `showOpenDialog` uses `["openFile", "multiSelections"]` and returns an empty array on cancel.
- Desktop preload / renderer platform exposes `selectFiles()`.
- The chat input prefers `selectFiles()` when `canSelectFilePath` is true; if a legacy host lacks the method, it falls back to `selectFile()`.
- Each returned path reuses the existing `createChatComposerPathAttachment` and `addPreparedAttachments`, avoiding a new attachment model.

## Non-goals

- Do not change single-file/single-directory pickers such as the remote connection form, private-key selection, or directory selection.
- Do not change the Web `<input type="file" multiple>` or drag-and-drop attachment parsing logic.
- Do not raise the attachment count cap.
