# Chat Long Paste Text Attachment

## Background

Chat input box uses Lexical to load the body. When a user glues a long text directly into the input box, it weighs the editor ' s serialization, synchronizing drafts and moving-end input experience. Existing attachment links are ready to be sent `text/plain` Annex to the document, therefore, long text pasting should enter the syntax of the annex, rather than continuing to expand the text.

## Product rules

- Only handles the plain text contents of the clipboard.
- When plain text is greater than or equal to 5120 UTF-16 The paste does not insert content into the main text of the box, but rather writes into the host's temporary directory and creates a local file attachment.
- Trigger does not rely on rows: single rows are super long JSON, log or base64 will also be annexed; Keeps the browser and Lexical default paste for multiple row text below the threshold.
- Lines still press `\n` / `\r\n` / `\r` Compatible calculations, but only display meta-information as an attachment, do not participate in the determination of whether or not to transfer an attachment.
- If the same document is pasted, the document ' s annex logically gives priority to avoiding miscalculation of the screenshot, the text file to be drawn or the other attachment form as the original text.
- If the host's temporary file fails to be created, the paste stays blocked and displays an attachment error, without backing back and plugging a long text into the body.
- The text of the input box is not automatically rewritten by the trans-annex; The empty text also allows for the submission of annexes only.
- Number of attachments continues to use chat attachment ceilings: up to 8.

## Attachment Data

Paste attachments long text on UI side record as `sourceKind: "clipboard-text"`, and retains:

- `lineCount`: Number of original clipboard lines.
- `charCount`: Number of original clipboard text characters.
- `sizeBytes`: after the host has written the temporary file UTF-8 bytes.
- `filename`: Machine traceable `.txt` File name, for example `pasted-text-20260627-153012.txt`.
- `localPath`: Host's temporary file path.

Long text content set to `{PIXCODE_DATA_BASE_DIR || HOME}/.pixcode/tmp/paste-attachments/YYYY-MM-DD/`. The name is used to place a random suffix on the file to avoid exposing the body or conflict. Send protocol to reuse existing `kind: "file"`,`mimeType: "text/plain"`,`localPath` Path, and carry `sourceKind: "clipboard-text"` Mark, no more carrying `textContent`, avoids long text entering the context of the prompt Payload or model.

Agent After receiving the tag, it must be treated as a temporary local file attachment for uploading by the user: only references to file path attachments appear in model requests, neither automatically read the text of the file nor generate `prompt_attachment` system reminder. Only when the model follows the visible call to the file to read the tool will the temporary document content enter the context. A small text file that is uploaded by a normal user remains active and can continue to be projected Read-like Annex, context.

Normal Web does not support this capability when there is no host file system; Cell phone, Web, remote control must pass. shared-host/platform Proxy writes about a connected temporary desktop host directory and does not forge a path locally on a mobile browser.

## UI Presentation

Composer, keep one row of attachments.

```text
[clipboard-pen-line] Paste text · 128 lines [x]
```

- Use lucide for icon `ClipboardPenLine`.
- The title uses an international script and does not directly display the name of the machine file.
- Line numbers are displayed as information on the same row; Cuts the title/meta message as a whole when space is insufficient, and the remove buttons are fixed to the right.
- Chip main and delete button floats are used `background` As the background colour, avoids a different surface level for the right mask and attachment body.
- Delete buttons for reference side pane tab: use right of the chip hover/focus Displays the float closure area and covers the end of the text with a gradient mask, avoiding the crowding of line text and buttons.
- Visual style reuses the existing inline attachment Chip without adding card containers.

## Multi-Eternity Boundary

- Desktop end, Web end, remote control of mobile phones follow the same UI paste logic and protocol, without adding runtime, without changing shared-host Attachment architecture.
- This function only affects the pre-submission coposer input organization, without changing the syntax of the desktop content and webremote replayable
