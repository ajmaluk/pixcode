# Web Element Context

PixCode . The built-in browser supports adding web elements to the chat context on the desktop end.

## Flow

1. The element selection button in Browner Toolbar enters a pick-up mode.
2. `EmbeddedBrowserPane` Through Electron `webview.executeJavaScript` Temporary injection to picker.
3. Highlight and basic information floats inside the page when you're over, pick up the current element and exit; Esc will cancel the selection.
4. Renderer distribution `pixcode:web-element-context-add-to-chat` event.
5. Chat Composer displays web-based elements Chip, while sending the context as Markdown text block.

## V4 Composer Wiring

V4 does not add protocol fields, Web environment context remains the context of the protocol text; Chip is just a composter with transcript's visualised shell.

```
EmbeddedBrowserPane
  -> pixcode:web-element-context-add-to-chat
  -> ConversationComposer/useWebElementContexts
       workspaceKey = workspaceIdentity?.trim() || workspacePath
       transient in-memory contexts[]
  -> WebElementContextAttachmentChip
  -> submit:
       visible text + buildPromptWithWebElementContexts(...)
       contextAttachmentCount > 0
  -> SessionPane:
       parseV4VisibleSlashCommand(..., { contextAttachmentCount })
       contextAttachmentCount > 0 => do not consume /goal or /compact locally
  -> createSession/sendText
  -> ConversationRowView:
       parsePromptWebElementContexts(row.text)
       visible content + read-only WebElementContextAttachmentChip
```

## V4 State Boundaries

- Composer Chip is only stored in the current reality memory; This post is part of our special coverage Global Voices 2011.
- Protracted Drafts Only Save Text/editorState, don't save web element subject.
- emptied after successful sending Could not close temporary folder:%s
- `contextAttachmentCount` Only for app side slash-command Protect, do not enter v4 protocol payload.
- Transcript copy/edit/retry Use original `row.text`, so Markdown constext block won't be lost.

## Boundaries

- Collect logic only on the desktop end `webview` Inside, without going past host process or service.
- Web / Cellular does not read directly across stations DOM Release 1 does not support this capability.
- Context by `workspaceIdentity?.trim() || workspacePath` Attribution to current workspace.
- V4 Remote workspace must continue. `workspaceIdentity`; Ban only press `workspacePath` Filter context.
- Do not read cookies, localStorage, sessionStorage, does not collect current value; Password input will be mask.
- Send PixCode Agent The content is plain text Markdown, compatible with the current provider.

## Captured Fields

- page URL and title
- tag name, role, accessible name
- selector and XPath
- visible text and nearby text
- safe attribute whitelist
- visible bounding rect
- computed style summary: color, background color, font family, font size, font weight, display
- sanitized HTML excerpt

All large text fields are truncated before entering the prompt.
