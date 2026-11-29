# Goal Query Readonly

## Background

Although `/goal` and `/target` appear in the chat area in the form of user queries, they are not ordinary prompts:

- The send entry routes them to session goal control commands.
- set / replace write the current session target and may trigger goal continuation.
- pause / resume / clear / show are goal state controls and should not be treated as retryable natural-language queries.

## Interaction constraints

User messages produced by plain-text `/goal ...` or `/target ...` in the chat area remain read-only:

- No edit / retry action is shown for the user message.
- Read-only operations such as copy, time display, and expanding long text remain available.
- The `/goal` / `/target` at the start of the query body is submission control syntax; the read-only user bubble continues to show the `goal` / `target` label with the Goal icon and command semantic color, but does not render the leading `/`, and the following target body keeps ordinary user-text styling.
- Copy, inline editing, and command intent still use the original `UserInputRow.text`; the original `/goal` / `/target` must not be lost because the display layer omits the `/`.
- Mentioning `/goal` in ordinary body text is unaffected.
- A `/goal ...` with attachments is not handled as a goal slash command and keeps ordinary message behavior.
- A `/goal ...` with context attachments such as web elements or conversation selections is likewise displayed as an ordinary message; it must not be misrendered as a goal query merely because the context block was stripped from the visible body.

Omitting the command token's `/` changes only the renderer's read-only body; it does not change the message text, copy content, edit target, or the projection semantics of desktop continuous / web remote replayable. Desktop and phone Web share the same row-rendering component and use the existing semantic colors to stay compatible with light and dark themes.

## Implementation constraints

The UI determination must reuse the same visible slash command semantics as the send entry and must not judge by string containment of `/goal` alone. This avoids misjudging ordinary discussion text, internationalized copy, and messages with file or context attachments as goal queries. Display parsing serves only to identify a confirmed goal query and omit the leading `/` in the command label; the authoritative original text still uses `UserInputRow.text`, and command intent must not be reverse-derived or rewritten from the rendering result.
