# Prompt Editor reuse notes

> **Current status**: `ChatPromptEditor` is used only by the V4 main composer. User-message editing no longer uses an inline editor; it reuses the bottom main composer's edit mode instead. See [Composer edit mode](../ui/composer-edit-mode.md).

`ChatPromptEditor` is the lightweight shared editor for the chat input box, hosting `LexicalChatInput`, the submit/cancel buttons, optional shortcut entries, and workspace file drop.

The main `packages/ui/src/v4/ConversationComposer.tsx` keeps session-level capabilities such as the toolbar, prompt enhance, attachment selection, and stop generation; `ChatPromptEditor` handles only generic editing capabilities. When editing the last message or a queued message, the main composer enters edit mode: an edit status bar with "Cancel" appears at the top, and "Conversation + file reset" also sits in the status bar; the original message position shows only an "Editing below" placeholder.

The logic for appending a mention by dragging from the workspace file tree is centralized in `workspaceFileComposer`, keeping the `@file` mention semantics consistent between edit mode and ordinary input.
