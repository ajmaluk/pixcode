# Message-Level Rewind Entry Removal

## Current State

The message-level "rewind" entry in the message card footer has been removed and is no longer displayed below user or assistant messages. V4 has no conversation cascade rewind command.

This removal targets the chat message-level cascade rewind entry and does not affect the "rewind / reapply" capability in `MessageChangeSummaryPanel` based on file change summaries. The file-level entry is still used to switch the workspace file state of an assistant turn.

## Background

This entry was originally introduced by the following commit:

| commit      | Author | Time                        | Title                                                              |
| ----------- | ------ | --------------------------- | ------------------------------------------------------------------ |
| `a9e3ace78` | —      | `2026-06-24 18:20:03 +0800` | `feat(ui): support message-level rewind with preview confirmation` |

The same feature later had multiple fix commits, such as `ab1a92254`, `daed7eb81`, `51889364a`, and `fc764779b`. The current product semantics decide to first remove the UI entry, avoiding users mixing "message history rollback + file rollback" with single-turn file switching in the file summary.

## Constraints

- V4 `ConversationRowView` does not provide a conversation rewind action.
- The independent `session/rewind` / `session/rewindCascade` have been deleted from the protocol and call chain.
- Editing historical queries uses `editUserQuery`; retry uses `retryTurn`.
- File state rollback uses `applyFileRewind` and does not implicitly truncate chat history.

## Verification Focus

- Message actions only retain actions allowed by the current row projection, such as copy, edit, retry, and fork.
- The file change summary panel can still trigger file-level rewind / reapply with the original semantics.
- Mobile remote control does not add any replayable rewind entry.
