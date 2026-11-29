# Chat File Attachments (current facts)

The attachments are managed by V4 Composer. Advance immediately after user selects, pastes or drags the attachment; Only acquired `AttachmentRef` It's... `ready` The attachments will follow you. `sendText.attachments` Submitted.

Send access using at least one text or attachment: `text.trim()` It's not empty, or there's at least one effective. `AttachmentRef` And both meet one of them just fine. Only attachments of draft, dle send, running queue and query edit are valid; The text and attachments return when they are empty. `proto.invalidPayload`.

## Status & Door Ban

```text
waitingSession -> queued -> uploading -> committing -> ready
                              |
                              +-> transient failure -> automatically retry after 500ms
                              +-> failed -----------> User manually retries
```

Renderer by `workspaceKey + composer scope` (a) Save upload status; `workspaceKey` Unanimously `workspaceIdentity?.trim() || workspacePath`. The state is not in. relay/main, and don't perpetuate the browser `File`, but the task switch or partial upload can be restored and continues with current upload.

- Upload and issue a maximum of 2; Progress is single, with a maximum of 99% before the start of the session and 100% after success of the session is about 300 ms.
- None of the annexes `ready` , send buttons and held-queue Both options are disabled; Submit entrance again, no creation. `sendText` Or any queue command.
- (b) Automatically retry up to one attempt; Start a new trial budget manually. Upload successfully does not automatically send.
- Deletes the attachments in transit and clears the pending contents. CLI/runtime Replaces the non-submission of the ref and reloads the original retry budget.
- The above-mentioned clean-up only applies to the non-submission of the Composer attachments. Edits the query sent by deleting attachments to update only the list of references for new active brancy, without deleting local files, artifact or remote temporary files used by old brancy.
- Draft attachment and upload status by `workspaceKey + composer scope` Segregation; Toggle the tab not cancel uploading backstage, and then continue displaying.

## Transfer route

```text
local desktop localPath ----------------------------> ready (zero copy)
SSH/WSL/Docker localPath -> host transfer -> remote stage -> ready
Web/inline bytes --------> V4 begin/chunk/commit ---------> ready
```

- Local desktop true path does not forge upload progress.
- Web/inline Use the existing V4 chunk transfer, wre schema unchanged; Upper put to provide progress and cancellation.
- SSH/WSL/Docker by desktop host host-local Path to readable temporary path; desktop path is not allowed to go directly to remote Agent.
- Relay and desktop Main RPC, does not save the draft annex, progress, queue or session business status.

## Derivative Path to Paste Pictures

Clipboard Pictures Continue With session-scoped data URL And as a lasting fact. After completion of the article, the blogger says: CLI It'll be independent. session-scoped Image by eager, used with permission. The file is just a recreateable derivative cache, not written in. `AttachmentRef`................................................................................................................................

```text
<storageRoot>/cli/
  ├─ artifacts/<sessionId>/...                              # durable artifact
  └─ image-cache/<sessionId>/image-<artifact-uri-hash>.<ext> # derived image
```

This section defines only the path separation of derivative images from the digital artifact; Do not add a syntax for regular clean-up or old path migration.

```text
paste -> durable data URL artifact -> eager image file
send  -> ensure image file path
          ├─ Writing: Waiting for the same task
          ├─ Already exists: reuse
          └─ Does not exist: rebuild once from durable artifact
```

URI Singleflight's life cycle is independent of a single query, not receiving caller-owned `AbortSignal`. Paste and send directly reuse and wait for the same object to avoid the request's cancellation spreading to the shared cache task.

## Composer PDF Annex

PDF is a stand-alone prompt Attachment type, but reused image/video In the past few years, the government has been able to provide information on the impact of the project, including on the impact of the project, and the impact of the projection on the ability to recover and request. PDF Maintain document card in UI without entering the photo media palace; The current PdfViewer can be opened both in the Composer draft and in the sent userrow.

```text
local/staged path or V4 upload bytes
  -> TurnAttachment(type=pdf)
  -> Check MIME, 20MiB limit and %PDF magic
  -> durable pixcode-artifact:// URI
  -> FilePart link + metadata in part.data
  -> <storageRoot>/cli/pdf-cache/<sessionId>/pdf-<uri-hash>.pdf
  -> materialize path before request, and then press supportsPdf to do omit/restore
```

- Web/inline PDF Follow V4 20MiB, 512 KiB chunk and existing upload transfer; Desktop local/staged PDF Not in renderer base64, by Agent There are boundaries to read while on admission.
- Artificial is an annexed source of fact; `part.data` Do not save base64 or carche path, `pdf-cache` It's recreateable derivatives, not enter transcript, snapshot or replayable event.
- Current Live Turn Retrievable Runtime Available local/staged path; Cold recovery, historical news and model switching must be done by `artifact -> pdf-cache` Priority, cannot allow old local path to overwrite artifact content.
- Sent PDF Preview by Precision session/row/part Authority, pass. `attachment/read` It's... offset/limit (a) Speciogram reading; Artifact exists but is downgraded to artifact chunks, without retreating to variable original paths.
- `supportsPdf=true` Reservations PDF File block with `[PDF: source: <path>]`;`supportsPdf=false` Only omit provider-visible PDF Data, retain source text. Each request is re- projected without changing the history of durability.
- Do not add an attachment DB table. Existing `application/pdf` FilePart directly hydrate; Only the historical attachments of the old local path try to re-artifit before requesting, leaving the source file with a clearly unusable source text and prohibiting pressing UTF-8 Regular file decodes.

Final provider request to add normal text to the same real user condition `[Image: source: <absolute-path>]`: model to support pictures received image block and path; Only clear. `supportsImages === false` When I'm old, I'm old, I'm old, I'm old. media-omitted Text, path remains. Pass without system reminder, runtime attachment or MCS. Multi-chart Keep All image/omitted block in front, all available path block in the back. A picture with a real local path is directly reused and no derivative copy is generated. The sentinel cache does not support a picture MIME Best effort: Keep original image/base64 Provider link, only skips the map. cache/path; Supported MIME The real IO or digital failure is still clearly unsuccessful before provider calls.

## UI

- The picture follows a compact thumbnail, with central coverage of round progress rings and percentages.
- Desktop attachment buttons obtained through existing file input `File` to display the thumbnails of the draft picture; `getPathForFile` Keep local path while sending the original path path continues, without bytes of the picture RPC. The local non-photo attachments in the selectr continue to be only path-based, and this optimization should not be used to drag, paste or program attachments.
- drag, paste or program into `File` Reservations `objectUrl`, even if the desktopend resolves the local path, this does not cause the video to be discarded and PDF The Composer preview; Sending still gives preference to local path references.
- Non-pictogram attachments showing the same text status; Failure provides for retesting and deletion.
- The state is not just based on color, but must provide localized `aria-label` / `role=status|alert`.
- The V4 file drop is taken over by the entire dialogue pane root node: timeline, empty state, status zone and coposer are all in the same place; The main input box does not repeat the registration file drop. The light title bar for the new desktop task displays a temporary drop mark after the window-level Drag status is activated and receives the master draft. This structure and the old version `ChatView` Unanimously.
- Workspace file tree. `WORKSPACE_FILE_DRAG_MIME` Not as an upload attachment, but rather by inserting a working-space file The operating system file only enters the attachment preview queue. The semantics and the old version `ChatView` Unanimously.
- (a) Wib does not have a system file drag/select entry; This time only renderer local loop path for V4 Composer, do not add runtime, host, relay or `web-remote-replayable` Transfer syntax.
- Edits the editing position when sending query or queued messages (composer edits the position, see [Composer Edit State](composer-edit-mode.md)), the attachment capacity is fully consistent with the normal compost: it can be deleted, or it can select, drag, paste, and long paste can also be converted to text attachments. It's an attachment. session-owned Ref, don't re upload.
- Excel/System clipboard may be exposed when table software replicates cells `text/plain`, Excel HTML And synthesis. `image/png`. Normal Composer detected Excel HTML Mark or tab separator text with priority: Short content is pasted to the editor and 5120 characters are rotated clipboard-text Annexes; Do not synthesize the same payload PNG Use this as a user-active image to paste. No screenshots, photocopies, and no table text evidence `.xlsx` The document is still annexed.

## Attached Edit sent to Query

```text
row.attachments
  -> Copied as renderer-local editAttachments when opening edit
       -> Delete one or more refs
          -> accepted: editUserQuery.attachments replace active branch as is
          -> failed/stale/blocked: retain local editing status
          -> cancel: Discard local state and reinitialize from row next time
```

`editUserQuery.attachments` Three-State contract: the default of the field indicates that the original annex to the document is retained; Non-empty arrays are shown to replace them in given order; Visible `[]` indicates that all attachments are emptied. Delete sent attachments without calling attachment transfer, abort or cleanup API, avoid destroying old history and other references to brancy.

## Sended Photo Preview

Sended user row to continue saving only `AttachmentRef`. Picture Attachment (Photo Attachment)`mime` Here. `image/` (c) Clickable; Non-photo attachments remain static and do not provide button, hand cursor or keyboard opening semantics. Ender doesn't send the one before. `File`, object URL Or base64, as historical fact, lives, cold resume and app restart go from the current row ref to the same read-only query.

```text
ConversationRow.userInput.attachments
  -> Image click
     -> workspace service (along the current workspaceIdentity/remoteSessionId attachment)
        -> v4/attachment/read(sessionId, previewRef ?? ref, offset, limit)
           -> CLI first verifies that ref belongs to the image row of the current session
              -> pixcode-artifact:// ref: read persistence artifact
              -> local/SSH/WSL/Docker path: read by the runtime where the session is located
           -> <= 512 KiB decoded chunk, NDJSON returns base64
        -> renderer spelled into Blob URL -> image preview dialog
        -> close / target change / unmount -> URL.revokeObjectURL
```

```text
desktop-continuous row -------------------+
                                          +-> The same read-only attachment/read query
web-remote-replayable row -> attached host+

relay / desktop main: only forwards, does not save bytes, cache, row or preview status
```

- Qury must be precise. `sessionId`, CLI Only accept attachments to the current projection of the session `ref` or `previewRef`; Prohibits the conversion of any renderer path into a file reading interface.
- wire returns up to 512 KiB decoded bytes; UI senior transfer to press `nextOffset` Finish and avoid 20MiB attachment breach 1MiB NDJSON envelope. CLI Short-term, well-defined ref to read caches, but not to last relay/main, and no access snapshot/event.
- When reading failed, digog displays localized "photograms without preview" and maintains file names to explain history; The card is then removed from the open semantics and forged hand. Failed to change row, brancy, protocol context or attachment file.
- Cell phone. `/remote` Do not add an independent Agent runtime; It's through. shared-host Access desktop window already exists local/remote workspace session host. Long-range identity segregation is still in use. `workspaceIdentity?.trim() || workspacePath` Path execution is still in use `workspacePath`/runtime ref.
- Old history does not read ref, files moved/ deleted or retrieved without trying to guess paths or backing back case 64 into row; Explicitly enter unforeseeable state.

```text
Drag the file into the pane/desktop draft title bar
  -> Target SessionPane's ConversationComposer drop controller
       -> workspace-file MIME -> insert mention
       -> OS File[] -> Attachment pre-upload (original V4 routing)

The main input box is not registered separately drop
  -> The same event is consumed only once by the outer SessionPane
```

Achieved entry:`packages/ui/src/v4/ConversationComposer.tsx` and `packages/ui/src/v4/composer/useComposerAttachments.ts`.
