# Selection annotation

An annotation = a selected text + optional comments. This module provides annotation input/editing floating layer, text numbering mark and shared numbering bubble;
The caller (`v4/ConversationSelectionTooltip.tsx`) freezes the selected original text, text anchor point and floating layer position, and the comment is referenced along with a conversation
`comment` is sent to the model.

Invariants:

- The floating layer does not follow the selection state of `useTextSelection`: focusing on the input will collapse the text selection and trigger keyup/selectionchange, and the following will be turned off when the first word is typed.
- Comments are optional: add new time and space comments = only add the original text; clear comments when editing = return to only retain the original text without deleting comments. Deletion is only triggered by "Delete Comment" in the edit state or the list trash can, and is given 6 seconds to undo.
- The saved value has been trimmed; Enter in the input method group is not saved, Shift+Enter breaks the line, and Esc/Cancel/click outside the floating layer is closed by the caller.
- When `onSave` returns false (the number of comments or the total length is full), the floating layer is not closed, the input is retained, and the caller displays the localization reason through `error`.
- The Range restored from the read-only text anchor of the text mark is drawn on the message layer overlay without changing the line component; if the restoration fails (the line is not mounted and the text has changed), it will not be drawn. number = composer list position.
- Entry capabilities are determined by `useSelectionCommentSupport`: only the CLI of the current workspace declares `conversationQuoteComment` in `runtime/capabilities` to display the "comments" and edit entries; if the query fails, the old Host or the remote end is not implemented, they will be hidden.
- Does not hold reference scope or draft; deduplication, maximum number of items, rewind pruning, undo recovery and sent records belong to `lib/conversationSelectionReference.ts`.

Rely on `ui` button, toast, i18n and selection float positioning hooks. Behavior based on: [selection annotation](../../../../docs/ui/conversation-selection-side-chat.md).
