# Message attachments and multi-modal input

## background

The gaps originally documented in this article were: PixCode's external input and provider-visible history
Basically it's still plain text. Original questions include:

- `PixCodeApp.submitPrompt(prompt: string)` / `sendInput(input: string)` only receives text.
- `AgentRuntime.executeTurn(input, attachments?)` already has attachment parameters, but bootstrap, CLI, TUI, and PixCode app-server do not pass in attachments.
- `ModelInputMessage.content` is `string`, `toAiSdkMessages()` directly converts the user/system content into a string.
- The session store already has `FilePart`, `persistUserPrompt()` will also convert the attachment into `file` part, but when resume, `session-history-hydrator` will only restore the file part into `[Attached file: ...]` text.
- PixCode app-server spec explicitly rejects embedded resources, images, and audio until runtime attachments have a stable schema.

## Current implementation status

Status as of 2026-05-08: The main line of image input has been implemented, and files/resources/big media are still capabilities in stages.

Already implemented:

- `PromptInput = string | { text, attachments }` is exposed in bootstrap; both `submitPrompt()` and `sendInput()` will pass attachments to the runtime. Active turn steering is still a text queue, and input with attachments is stably rejected during active turn.
- CLI supports `--attach <path>`, passing common images as `image` by extension, and other paths as `file`; TUI image pasting passes in data URL-backed `image` attachment through `TuiReadClipboardImage`.
- PixCode app-server `prompt` has declared image capability and converted PixCode app-server `image` content block into runtime `image` attachment; `text` and `resource_link` are still processed as text content and do not automatically read remote resources.
- `ModelInputMessage.content` has been extended to `string | ModelMessageContentBlock[]` and has runtime JSON schema overriding the `text`, `reasoning`, `image`, `file` and `resource_link` blocks.
- The runtime resolver will convert the inline/local image attachment into a provider-neutral image block. Before the image enters the model, it will limit the longest side to 2000 pixels through `ImageProcessorPort.resizeToFit`; WebP maintains the original bytes in the Jimp adapter without resize/transcode.
- Local text/file attachment is currently read as text block according to the `text/plain` budget; if it exceeds the limit, preview and truncated fallback will be written. Non-files, oversized images, bad data URLs, or read failures are converted to stable text placeholders and metadata instead of handing bad payloads to the provider.
- User message is persisted as text part plus file parts; file part saves `mime`, `url`, `source`, size/hash/preview/image/error metadata. `session-history-hydrator` can restore available image file parts to structured user image blocks.
- `toAiSdkMessages()` has supported user image block, PDF file block, `stripMedia` placeholder, empty/bad data URL fallback, and generates model visible error text according to Active Model's `properties.input_format.support_image` / `support_pdf`.

Still not implemented or only partially implemented:

- There is no independent user attachment artifact store; small data URLs and parsed images can still be inlined into the file part, and large media snapshots, GC, fork reference counting, and missing artifact fallbacks are still advanced as designed in the subsequent stages of this article.
- TUI placeholder binding is still maintained by exact placeholder string, not `TextElement` byte range.
- The local file resolver currently only covers text files and images; the complete prompt expansion, MIME sniff, artifactization and provider capability gate of PDF/SVG/directory/resource are not yet unified resolver capabilities.
- compact boundary does not yet record attachment statistics, `attachmentMessageIds`, strip refs or specialized media-strip replay after context overflow.
- debug/trace has not fully displayed the attachment storageKind, projection result, downgrade reason and hash prefix.

Status update as of 2026-05-14: Media budget projection prior to provider request has entered the current stage. PixCode will count the number of bytes of the provider-visible image/PDF data URL before actually calling the model, give priority to retaining the media in the latest real user messages, and replace older media with readable placeholders; if the latest user messages themselves have exceeded the budget, a recoverable invalid input error will be thrown locally and the request will not be sent to the provider.

Status update as of 2026-06-06: The file selection entry of the desktop GUI is changed to pass `localPath` first, and ordinary files are no longer serialized into `dataBase64` attachments. PixCode app-server will convert the GUI's `kind/localPath/dataBase64/textContent` protocol attachment into core's `TurnAttachment { type, path/content }` at the `session/send` boundary. TUI/CLI shares the core resolver with the GUI: small text is still inlined as synthetic Read results by `inlineTextMaxBytes = 64 KiB`; text that exceeds this threshold, non-text ordinary files, and images that exceed `INLINE_MEDIA_ATTACHMENT_MAX_BYTES = 20 MiB` are only delivered with local path references, allowing the model to use the reading tool on demand instead of stuffing large file contents into the prompt.

Status update as of 2026-07-31: The inline/paste image continues to have the data URL artifact as a restore fact while also
`<storageRoot>/cli/image-cache/<sessionId>/` eager materializes real image files that can be reconstructed; durable artifact
Still saved in `<storageRoot>/cli/artifacts/<sessionId>/`. Press artifact URI before model request
singleflight ensure this path: when supporting images, user content is query, image block,
`[Image: source: <path>]`; When images are explicitly not supported, the image block is replaced with the existing omitted text, but the path is retained.
path is the ordinary user text of request-local. It is not persisted and does not enter system reminder or runtime attachment.
or MCS. resume rebuilds from the durable data URL artifact when the cache is missing; directly reuses the local file path if it already exists.
The derived cache only handles MIMEs that can generate real image extensions; unsupported image MIMEs continue along the original image/base64
The provider link is sent, but cache/path is not generated and the request is not interrupted. Supported MIME real read and write or durable
Artifact failures still fail explicitly before provider calls to avoid sending invalid paths.
Only inline images with `pixcode-artifact://` URI and local-file images with real `path` participate in the above
path projection; other provider-ready inline images (including missing URI or URI as data URL) retain the original image block,
It only continues to project existing media capabilities without attempting to generate a path, nor does it block model requests due to lack of durable artifact identity.
This path isolation does not add regular cleanup or old path migration semantics.

Status update as of 2026-08-20: user video and image share request-local path projection. There is already local file path
Direct reuse; inline video is materialized from durable data URL artifact lazy before model request.
`<storageRoot>/cli/video-cache/<sessionId>/`. Keep video block with `properties.input_format.support_video=true`
`[Video: source: <path>]`, when `false`, the video block is replaced with the existing omitted text and the path is retained.
The video path is not persistent like the image; re-ensure from the durable artifact during cold recovery. Only bring
`pixcode-artifact://` URI of inline video or local-file video with real path participates in projection, unsupported MIME
Keep the original base64/capability link and do not generate a path. There are no new cache cleaning, migration or other media type semantics this time.

Status update as of 2026-08-19: The video input has been connected to the current mainline as an independent modality. CLI, V4
`AttachmentRef`, composer inline upload and Read can all generate provider-neutral video block; model catalog
Capabilities and provider wire capabilities are gated separately, and strip is not supported. Model capabilities are provided by Active Model’s
`properties.input_format.support_video` expression, the 30MiB input limit is the PixCode global product policy of the same type as image, and does not come with catalog, session or
turn model configuration. User and tool-result
video all uses `FilePart + pixcode-artifact://` as a durable fact across provider/cold-resume, the current provider
The required base64 is only projected during request time. The video input strategy of core/Read is 30MiB; V4 upload continues to use the existing 20MiB,
64 chunks and 64MiB staging boundaries, desktop continuous, mobile replayable and shared-host boundaries remain unchanged.
Web/mobile large video transmission is outside the scope of this issue. The follow-up article "No video in the first stage" only describes the initial stage and no longer represents the current implementation status.

Status update as of 2026-08-21: composer shares media preview with image/video sent user row
Dialog. Video does not build a UI whitelist based on containers or codecs, and leaves it to the browser's native `<video controls playsInline>`;
If native decoding fails, only the prompt "The current device does not support preview" will be displayed, and attachment uploading, sending, persistence, and model input will not be changed.
Reading of sent attachments is authorized with the stable identity and attachment serial number of the current row; when the target FilePart has been persisted, priority is given to parsing the round of
durable artifact. The authorized message is read only when the new message has not yet formed a persistent message anchor, or when the old history has no artifact.
Original stable ref. Therefore, hot state, cold recovery and repeated transmission on the same path will not
Drift due to source file deletion or change. Both hot original ref and hydrated previewRef can prove the same row/index
Attachments, but other paths are not authorized; session store accurately reads the target message/parts by session/message, not once
Preview scan or decode an entire session. A single read failure will only be reported in the Dialog and the preview entry will not be permanently disabled. Upload and image reading
Continue to use the V4 20MiB total boundary. When previewing a sent video in a local Desktop session, first query the video authorized by the current row/index
Local playback source: Durable artifacts are given priority to reuse `cli/video-cache/<sessionId>` derived files; those without artifacts
`metadata_only/local_ref` only uses the persisted stable path. Both are delivered natively via the Desktop-specific media protocol
`<video>` will not read the entire file into gateway/renderer, so it is not subject to the 30MiB model input limit. artifact
When the playback path exists but cannot be materialized, it cannot be returned to the mutable original path and can only be downgraded to existing fragmented reading. Web, mobile phone remote control and
SSH/WSL/Docker workspace does not return the remote path, continues to use 512KiB query, and continues to use 30MiB video preview
upper limit. When closing, switching or uninstalling the shard preview, subsequent chunks will still be canceled; upload staging will not be expanded, and large file copies will not be added.
Transcoding, PDF/audio preview, relay state or standalone runtime.

Desktop-specific media scheme must be registered with `standard + secure + stream` before `app.ready`. `standard`
Causes Chromium to treat this as a fully qualified URL and initiate end-of-file metadata reads for non-fast-start MP4s; in the absence of this permission,
Videos with `moov` after `mdat` will be mistakenly determined as undecodable by the media stack in the sent message. Official VI06 E2E use
Playable MP4 of tail `moov`, while verifying loading and seeking of artifact-backed and over 30MiB local-ref videos.

## Design points

### Input layer

User input is broken into explicit variants:

- `Text { text, text_elements }`
- `Image { image_url }`
- `LocalImage { path }`
- `Skill` / `Mention`

Where `Image` is provider-ready data URL or remote URL; `LocalImage` is just a local path, which is only read, compressed/converted into data URL when constructing provider request. This distinction is critical: local paths are good for UI editing and local history replay, but should not be treated as stable content that can be sent directly to the provider.

The input layer also needs to pay attention to several details:

- `TextElement` uses byte range + placeholder to bind UI placeholders to avoid attachment mapping misalignment after the image placeholder text is edited.
- local image generates the ordered content of `<image name=[Image #N]>`, `input_image`, `</image>` before entering the model, giving the model a stable label.
- Model capabilities are expressed through `input_modalities`; TUI attach/submit paths will check, disable or warn models that do not support images.
- History that does not support images will revert image parts to placeholder text instead of silently discarding them.
- The first layer of the SDK only supports text + local_image, and merges text into prompt, and passes local image to CLI as `--image`. This is a simple but stable portal compatibility strategy.
- When estimating the context, the base64 image payload will be replaced with the token cost estimated by detail/size to avoid the raw JSON size misleading the compact judgment.

### Persistence and provider projection

The current session store form of PixCode is: the message is composed of `MessageInfo + Part[]`, and the attachment is `FilePart`:

```typescript
type FilePart = {
  type: "file";
  mime: string;
  filename?: string;
  url: string;
  source?: FilePartSource;
};
```

`FilePartSource` is divided into `file`, `symbol`, `resource`, and records the start/end/value of the placeholder text. This is better for resume, MCP resource, symbol references and UI restoration than just saving `path`.

Rules for provider transform:

- `text/plain` and directory file are not directly entered into the model as file parts, but are converted to text or synthetic Read results during the prompt construction phase.
- Media such as image/PDF enters the AI ​​SDK as file/media part.
- `ProviderTransform.message()` will use `model.capabilities.input` to determine whether image/audio/video/pdf is supported; if it is not supported, it will be replaced with clear error text, requiring the model to inform the user.
- Empty base64 images will be replaced with `"ERROR: Image file is empty or corrupted..."` to avoid obscure errors reported by the provider.
- If the provider supports tool-result media, media attachments from tool results are placed in tool result content; if unsupported, extract them and append a synthetic user message: `Attached image(s) from tool result:`.
- compact/replay Yes `stripMedia`, replace the media with `[Attached image/png: file]` This type of placeholder.
- TUI uses virtual placeholders `[Image N]` / `[PDF N]` for images/PDFs. Deleting the placeholder deletes the corresponding part; SVG is pasted as text and is not treated as an image base64.

### Trade-offs for PixCode

PixCode uses the durable part model as the main persistence line, because the current warehouse already has the `FilePart` / `FilePartSource` shape; it also uses explicit input variant and local image delayed encoding to avoid the entry layer directly disguising the local path as provider content.

Specific trade-offs:

- Use `UserPromptInput` / `UserAttachmentInput` for external input, retaining the differences in local path, data URL, and resource link.
- The session store continues to use `MessageInfo + Part[]` to enhance `FilePart` metadata, source, hash, and size.
- provider-visible history using `MessageContentBlock[]`, projected from parts by hydration/prompt builder.
- UI placeholders are bound using `TextElement` / `source.text` and do not rely on string scanning to guess attachments.
- When the media is not supported, the first stage returns a stable error or a visible fallback, and does not discard it silently.

## Architecture placement point

The main skeleton of this version: `MessageInfo + Part[]` in the session event log is the source of fact; it is projected into a provider message before entering the model. This allows TUI, resume, compact, rewind, fork, and debug to all work around the same durable part model, instead of spelling out strings for each path.

### Source of news

The persistence layer retains three types of information:

- `MessageInfo`: meta information such as role, session, time, cost/token, parent/fork/compact boundary, etc.
- `TextPart`: user-visible text, synthetic read results, error fallback, compact placeholder.
- `FilePart`: attachment fact, not equal to provider file part. It logs `mime`, `filename`, `url`, `source`, `sizeBytes`, `sha256`, storage location and recoverable status.

`FilePart.url` should be treated as a stable URI, not a string that can be sent directly to the model:

- `file://...`: Local file reference when submitted by the user, which can only be read by the attachment resolver.
- `data:<mime>;base64,...`: small size, provider-ready inline content.
- `pixcode-artifact://<artifactId>`: The content of the attachment artifact store has been entered.
- `mcp-resource://...` or `resource` source: content from MCP/resource link.

`FilePart.source.text` retains the placeholder's byte range and value in user input. TUI deletes the corresponding `FilePart` when deleting `[Image 1]` / `[PDF 1]` instead of guessing by rescanning the text with the same name.

### Prompt extension

The key point is: when the user part enters the session, it is first expanded into a "context that the model can understand", but the original `FilePart` is still retained.

- `resource`: read through MCP/resource adapter; text content generates synthetic `TextPart`, binary content generates `[Binary content: <mime>]` fallback, while retaining `FilePart`.
- `file://` + `text/plain`: use unified Read capability or equivalent `FileSystemPort` to read, support `start/end`, symbol range and budget limit; the model sees the synthetic text + file content with "Called Read..." semantics, and the session still retains `FilePart`.
- `file://` + directory: In the first stage, the directory is not sent to the model as a file part, and the directory summary/Read result is used or the error is cleared.
- `image/*` / `application/pdf`: Do not convert to synthetic text; parse into media attachments, enter `data:` or `pixcode-artifact:` according to size, and then load in the provider projection stage.
- Empty base64, corrupted images, MIME mismatch: generate stable error text part and do not hand over bad payload to the provider.

Pay attention to module boundaries here: prompt expansion can only call controlled adapter/port, and cannot directly call `fs.readFile`, `fetch` or shell in session/core.

### Storage tiering

Large files cannot be stuffed directly into SQLite part JSON, nor can provider-ready base64 be used as long-term history. It is recommended to divide it into four layers:

| Layers | What to store | What not to store | Purpose |
| ------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------- | ----------------------------------- |
| SQLite/session store | message/part metadata, text part, short preview, artifact URI, hash, size, MIME, source range | large base64, full binary, full large text | resume, rewind, compact boundaries, debug |
| Attachment artifact store | Original media, small/medium binary, extracted text preview, reusable provider payload | session business status, user input full-text log | resume/fork stable replay, large file reference |
| Workspace reference | Local path, mtime, size, hash when user selects | provider payload | Entry draft, error message, re-parse if necessary |
| Provider projection | AI SDK `text` / `image` / `file` part | Persistent source of truth | Single model request |

The Provider projection must also ensure that the user message on the wire is not empty. The boundaries for attachment-only input are as follows:

```text
SQLite: a user(text="", file)
                    │
      ┌─────────────┴──────────────────┐
      │ live                           │ resume / rewind /
      │                                │ fork child resume
      ▼                                ▼
 real_user("")                  hydrate raw parts
 prompt_attachment                     │
      └─────────────┬───────────────────┘
                    ▼
              Agent memory history
                    │
                    ▼
              provider adapter
                    │
                    ▼
               "(no content)"

UI snapshot─Always read SQLite original message──> A user bubble with attachments
```

Persistence does not split messages; splitting only occurs during the runtime/provider projection phase of live/hydrate. successfully expanded to
Text attachments in `prompt_attachment` may leave `real_user` empty, and media such as images remain in structured user content. hydrate
The reconstructed empty `real_user` envelope only exists in Agent memory and is not written back to the session store or entered into the UI.
snapshot. The fork commit itself only copies the persistence facts; it only enters hydrate when the child session is subsequently opened/restored.

If the real user content is an empty string, or there are no AI SDK user parts after conversion, the adapter will only
The wire serialization boundary projects it as fixed English `"(no content)"`, to avoid
The blank space is still judged as missing prompt after being trimmed by some providers. Non-zero length strings such as spaces and newlines retain their original values;
User content that already contains images, files, resource links or non-empty text does not have a fallback appended. session store,
User-visible query, title seed and attachment facts always retain their original values, `"(no content)"` is only allowed to appear in providers
Wire or model-io diagnostics in progress.

Default policy:

- Small text can be directly inlined as text part; if it exceeds the budget, only preview will be inlined, and the complete content or retrievable reference will be put into the artifact store.
- The media is snapshotted to the attachment artifact store when submitted, ensuring that resume/fork does not depend on whether the user's local files are renamed or deleted later.
- For files that exceed the upper limit of attachments, only metadata and stable errors are saved, and no snapshot is taken to avoid unusable large files secretly occupying local storage.
- Small data URLs can be saved in the part; data URLs exceeding `sqliteInlineDataUrlMaxBytes` must be included in the artifact, and only `pixcode-artifact://...` is stored in the part.
- The provider-ready data URL is a projection, not a source of truth; unless it is small enough and is user input itself.
- Video provider payload uniformly generates data URL/base64 from artifact; intra-session switching and cold recovery must be re-pressed
  With the current provider wire projection, the message DB cannot only save the temporary payload of a certain request.
- When the renderer restores inline image/video from draft, history or replayable payload, `sizeBytes` is only for display
  metadata; before decoding, the actual number of bytes must be calculated based on the base64 text and the corresponding media upper limit must be implemented. Missing or underreported data must not be allowed
  `sizeBytes` bypasses validation.
- Project input history is an independent legacy input recall capability, not a session media fact source. This issue only saves its existing
  file/image/url projection; video must not pretend to be persistent by expanding the InputHistory contract, the entry layer should be explicitly projected
  Supported attachment types.

It is recommended that the initial threshold be expressed in code constants or configuration items, and no new environment variables are added:

- `inlineTextMaxBytes`: 64 KiB, directly converted to text part within budget.
- `textPreviewMaxBytes`: 32 KiB, the upper limit of large text preview.
- `sqliteInlineDataUrlMaxBytes`: 256 KiB, if it exceeds 256 KiB, it must be artifacted.
- `mediaSnapshotMaxBytes`: 20 MiB, if it exceeds, it will be rejected or only metadata will be retained. Lower limits for specific providers are again gated by the provider adapter.
- `toolAttachmentMaxBytes`: 20 MiB, tool product media enters the same artifact store.

If you want to expose these thresholds as configurations later, you must write additional configuration priorities, error behaviors, and test coverage; do not add `PIXCODE_*` environment variables directly.

### Projection layer

Add an independent projection entrance to avoid `session-history-hydrator`, compact, and provider transform each having to make their own set of rules:

```typescript
interface MessageProjectionOptions {
  mode: "live" | "resume" | "compact" | "replay";
  stripMedia?: boolean;
  toolOutputMaxChars?: number;
  maxAttachmentBytes?: number;
}

interface MessageProjector {
  toModelMessages(
    messages: StoredMessage[],
    model: ModelDescriptor,
    options: MessageProjectionOptions,
  ): Promise<ModelInputMessage[]>;
}
```

Projection rules:

- `live/resume` will try to retain the media supported by the current model by default.
- `compact` inherits the model capabilities and media budget projection for the first request; after encountering a media too large error, retry only passing the placeholder and necessary metadata.
- `replay` If the attachment artifact does not exist, it is converted to `[Missing attachment: <name> <mime>]`.
- When the provider does not support a certain modality, a stable error text part is generated, such as “Cannot read image/png because this model does not support image input.”
- Tool result media is given priority in tool-result content; when the provider does not support tool-result media but supports user media, synthetic user message is appended.

### 413 Request body defense line

The 413 caused by the picture is an HTTP request body problem, and you should not rely solely on token compact. Even if the image token estimate is low, the base64 JSON body may still exceed provider, proxy or gateway limits. Therefore the provider request projection layer must bear a hard byte budget:

- Before each call to provider, images, PDFs, other binary files and videos share a `40MiB`
  Request a media budget. Unified statistics of UTF-8 bytes of complete data URL, including base64 and URL prefix;
  Attachments that have been projected as text are not included in the media budget. Videos no longer have their own request budget.
- `media-budget.ts` is the only request budget implementation; normal dialogue, compact/summary, Memory and
  The target completion verification is first projected according to the model capability, and then the budget is applied. Only modify the current request copy, do not modify it
  Session message, tool result or artifact, persistence and recovery links maintain the original semantics.
- The media in the latest real user messages are regarded as the current round of input and are retained with priority to prevent the screenshots just uploaded by the user from being crowded out by historical pictures.
- Historical media are retained according to their recency; old media that exceeds the budget are replaced with attachment placeholders generated by `modelMessageContentToText()`, and a description of "omitted due to media budget" is added.
- If the current round of media itself exceeds the budget, a recoverable `invalid_input` will be thrown immediately, and the error code will be uniform
  `MEDIA_BUDGET_CURRENT_ATTACHMENT_TOO_LARGE` does not split the files by attachment type, and the provider is no longer called.
- compact/summary follows the same budget for the first request; after encountering a provider media too large error, the existing
  placeholder retry strategy.
- Record debug logs when media omission occurs, including the number of media bytes before and after projection, the number of reservations, and the number of omissions.

Single image resize and single video `30MiB` raw file limit continues to be implemented at the attachment input/Read layer;
The request layer is only responsible for the total budget after encoding and does not repeatedly calculate the original bytes of the video. Exactly `30MiB` of video encoded
There is already `40MiB` base64, and adding the URL prefix will exceed the request budget, so passing the single file verification does not guarantee that the request can be sent.

`40MiB` reserves space for non-media content such as text, but does not count text, tool definitions and JSON packaging, and cannot be guaranteed
The entire HTTP body is always smaller than `50MiB`. No provider-specific budget or persistent state is added.

## Target

The first stage supports user messages to carry local files, images and resource links, and safely injects content that can be consumed by the current model into model requests.

Core goals:

1. Create provider-neutral message content block and attachment schema.
2. Let CLI/TUI/PixCode app-server/bootstrap/runtime/session store use the same attachment contract.
3. The image enters the provider as image content block on models that support image input; when it is not supported, stable and explainable degradation is given.
4. Text files can be inlined according to budget; large files and binary files only retain summaries, metadata and traceable references, and do not insert large content directly back into the context.
5. Resume, compact, rewind, debug, and event log can all observe and restore the attachment status.
6. UI placeholders and attachment references must have explicit range/source bindings so that images or files will not be mismatched after editing.

Non-target:

- In the first stage, batch upload of audio, video, and directories and automatic download of remote URLs will not be performed.
- In the first stage, the business layer is not allowed to directly read `fs` or access the network; attachment resolution must go through adapter/port.
- The first stage does not promise all provider private formats, and only supports text/image/PDF/file-like content that can be stably expressed by the AI ​​SDK. Provider differences are placed in the model adapter.

## Contract

Add new entry layer input contract:

```typescript
type UserPromptInput = {
  text: string;
  textElements?: TextElement[];
  attachments?: UserAttachmentInput[];
};

type UserAttachmentInput =
  | { type: "local_file"; path: string; placeholder?: string }
  | { type: "image"; imageUrl: string; placeholder?: string }
  | { type: "resource_link"; uri: string; name?: string; title?: string; mimeType?: string };

interface TextElement {
  byteRange: { start: number; end: number };
  placeholder?: string;
  attachmentId?: string;
}
```

The `local_file` in the entry layer only expresses that the user has selected a local file, not the provider-ready content. Only the attachment adapter/prompt builder can parse this into text, data URL, artifact ref or fallback.

Added provider-neutral content block:

```typescript
type MessageContentBlock =
  | { type: "text"; text: string }
  | {
      type: "image";
      mediaType: "image/png" | "image/jpeg" | "image/gif" | "image/webp";
      dataUrl: string;
      detail?: "auto" | "low" | "high" | "original";
      source: AttachmentRef;
    }
  | {
      type: "file";
      mediaType: string;
      name?: string;
      uri?: string;
      dataUrl?: string;
      text?: string;
      source: AttachmentRef;
    }
  | { type: "resource_link"; uri: string; name?: string; title?: string };

interface AttachmentRef {
  id: string;
  kind: "local_file" | "resource" | "inline";
  uri?: string;
  path?: string;
  mimeType?: string;
  sizeBytes?: number;
  sha256?: string;
  placeholder?: string;
}
```

Session `FilePart` needs to be supplemented with storage metadata, extending the existing `FilePart` shape to make it more suitable for large files:

```typescript
interface AttachmentStorageMetadata {
  sizeBytes?: number;
  sha256?: string;
  storageKind: "inline" | "artifact" | "local_ref" | "remote_ref" | "metadata_only";
  artifactUri?: string;
  originalUrl?: string;
  recoverability: "provider_ready" | "rebuildable" | "preview_only" | "metadata_only" | "missing";
  preview?: {
    text?: string;
    truncated?: boolean;
    originalBytes?: number;
  };
  errorCode?: string;
}
```

`metadata_only` is not a successful attachment. It means that the user did submit the attachment, but PixCode did not save the original content, and the model can only see the interpretable fallback.

`ModelInputMessage.content` expands from `string` to:

```typescript
type ModelMessageContent = string | MessageContentBlock[];
```

Compatibility strategy:

- System, assistant, and tool continue to use string first in the first phase.
- user message uses a block array; plain text input can remain a string or be normalized into a single text block.
- text/plain files convert to text blocks first; image/PDF converts to file/image blocks; directories serve only as textual descriptions or explicit rejections.
- `modelInputMessageJsonSchema` must be extended synchronously across process and session boundaries and cannot rely solely on TypeScript types.

## Attachment parsing boundaries

Add a new `AttachmentPort` or put it into an existing controlled I/O adapter layer, responsible for:

- Normalize local paths, relative paths are based on session cwd, and absolute paths must go through the workspace/sandbox policy.
- Read metadata: file name, MIME, size, hash, mtime.
- Determine by MIME and size whether it can be inline, can be converted into an image, can be used as a text summary, or can only be quoted.
- The image is read in the form of base64/data URL, and the file is not read directly in the core.
- The image uses `ImageProcessorPort.resizeToFit` by default, and the longest side should be limited to 2000 pixels before entering the model; subsequent support for original detail must be gated by the model's capabilities. The default implementation of Node/SEA uses the pure JS Jimp adapter to avoid relying on the platform's native binary for image processing.
- WebP does not do resize/transcode in the first stage. Jimp does not support WebP encoding output by default. The adapter must return WebP bytes as is, `resized: false`, and retain `image/webp` MIME; if WebP resize is subsequently introduced, new WASM/native resource loading, SEA packaging and downgrading behaviors must be defined in this spec first.
- SVG is not sent as an image base64, it is processed as a text file first.
- PDF first stage available as media file block or fallback; models that do not support PDF must receive an explicit error text.
- The text file is read according to a unified budget, and preview + artifact ref is returned when the limit is exceeded.
- Verify that the base64 of the data URL is not empty and the MIME is legal; empty or damaged images will cause stable errors, and bad payloads will not be sent to the provider.
- MIME takes precedence by content sniff, file extension only as fallback.

The business layer only expresses the intention of "the user attached this resource" and does not directly call `fs`, `fetch` or `process.env`.

## Entry path

### CLI / TUI

In the first stage, it is recommended to add explicit input forms instead of magically parsing all text:

- `pixcode --attach path --prompt "..."`.
- TUI supports generating attachment lists after pasting or selecting files; images/PDFs are rendered with virtual placeholders `[Image N]` / `[PDF N]`.
- After deleting placeholders with an external editor or manually, delete or rearrange the corresponding attachments according to `TextElement` / `FilePart.source.text`.
- If `@file`, drag path, etc. appear in plain text, UX can be processed later, but the parsing result must also be converted into the same `AttachmentRef`.

### Bootstrap API

Change the app API to accept attachments:

```typescript
interface UserPromptInput {
  text: string;
  attachments?: UserAttachmentInput[];
}

submitPrompt(input: string | UserPromptInput, options?: SubmitPromptOptions): Promise<TurnResult>;
sendInput(input: string | UserPromptInput, options?: SendInputOptions): Promise<SendInputResult>;
```

`UserAttachmentInput` is the entry layer schema, which is parsed into a stable `MessageContentBlock[]` by the adapter before runtime.
For compatibility with the current API, `string` is equivalent to `{ text: string, attachments: [] }`.

### PixCode app-server

PixCode app-server currently supports `text` and `resource_link`. Next step:

- `text` -> text block.
- `resource_link` -> resource_link block, do not automatically read the network first.
- embedded image/resource -> resolves to attachment block.
- Unsupported blocks return `invalid_params` and the error contains a stable `unsupported_content_block` reason.

## Provider Transform

`toAiSdkMessages()` is responsible for converting PixCode content blocks into AI SDK `ModelMessage`:

- text block -> `{ type: "text", text }`.
- image block -> AI SDK image part.
- resource/file text preview -> text part.
- unsupported file/audio/video -> text fallback, which contains the file name, MIME, size and the prompt "The model did not receive the original binary".

Model capability judgment:

- Use Active Model's `properties.input_format`; do not re-infer from model ID, Provider type or independent capability map.
- When the target model does not support image, the image part is not sent; stable error or downgrade text is used instead.
- By default, it is recommended that the first stage return a user-actionable error for "the user explicitly attached a picture but the model does not support the picture" instead of silently ignoring it.
- The judgment of `mime -> modality` is concentrated on the transform layer: `image/* -> image`, `application/pdf -> pdf`, and audio/video will be expanded later.
- When the tool result comes with media, it is given priority as tool-result content; if the provider does not support tool-result media but the model supports user-side media, a synthetic user message will be added to carry the attachment.
- compact, summary, and cross-model resume can pass the `stripMedia` option to convert media into `[Attached <mime>: <name>]` text.

## Session Store and Recovery

### Consistency between starting and cold recovery

Under the same model configuration and the same recoverable attachment fact, ordinary sending, queue consumption and resume / rewind / fork
Recovery must share user message assembly logic. The main text comes first, ordinary attachments are arranged in the order of submission, and pasted pictures come last;
Text files are still projected as independent `prompt_attachment`, without changing synthetic reminder or empty body anchor semantics.
Whether the image comes from the paste is determined by the persistent attachment source and cannot be determined by the temporary media `source.kind` after restoration.

```text
CLI / Desktop / mobile input → Agent parsing → Unified user message assembly → provider projection
                                  ↓
                        TextPart + FilePart (the only persistent fact)
                                  ↓
resume / rewind / fork → hydrate content → same user message assembly → provider projection
```

The path reference attachment is saved as `metadata.pathReferenceText`, which contains the complete three-line description sent to the model for the first time.
Includes path, reason for downgrade, and read hint. Restoration gives priority to using this original text, without re-reading the file or based on the current
Parse rules to regenerate copy. `preview` still represents the file content preview and is not reused as the attachment description field.
This optional field is saved with the existing FilePart JSON without database migration; it is verified to be a string when consuming.

Old messages also use the same order. If there is no valid `pathReferenceText`, the existing single-line placeholder is retained.
No guessing the cause of loss, no backfilling, or rewriting history. Switching old history to the post-repair projection for the first time may change the cache prefix;
The newly saved message must maintain the same attachment order and description text in the final provider request after hot state and cold recovery.
Existing downgrade rules for missing media artifacts, model capability changes, and compact still apply.

Return coverage path reference, clipboard text, PDF, local images and pasted images mixed, video, plain text and attachments are sent separately;
Also covers queue consumption, MCS switching, actual SQLite shutdown and reopening, and final provider payload.
Desktop cold recovery is verified by sending attachments, continuing the conversation, restarting and renewing; mobile replayable uses the same Agent
Persistent facts do not add client message assembly status.

When persisting:

- The user's original text is saved as text part.
- Each attachment is saved as `FilePart`, complete with `filename`, `mime`, `url/source`, hash, size metadata; `source` must retain the `file` / `resource` / `symbol` type and not degenerate into a single path.
- Local files can be saved as `file://`/workspace-relative source; provider-ready data URL or artifact ref are saved as parsing products to avoid repeated guessing when resume.
- Large volumes or conversion products are entered into the artifact store and only references are saved in the part.

When restoring:

- `session-history-hydrator` cannot just generate `[Attached file: ...]`.
- Revert to content blocks for text/image blocks that are still safe to rebuild.
- For attachments that are missing, exceed the limit, or are not supported by the model, restore the stable text fallback and record the recoverability metadata.
- Local UI draft/history can restore local path and placeholder; provider history can only use parsed security content or fallback, and cannot treat local path as image URL.

When Compact:

- summary model defaults to `stripMedia: true`, which does not accept raw images, PDFs, binary or large base64.
- Media in compact input is replaced with `[Attached <mime>: <filename> <size>]`, and large text files are replaced with preview + truncated tags.
- compact boundary records `attachmentMessageIds`, the number of stripped attachments, the total number of bytes and recoverable artifact refs to facilitate debugging and subsequent forks.
- Attachments before the compact boundary are still in the artifact store, but do not re-enter the active model context by default; when the user needs to continue the discussion, the model should know that "there was an attachment before but the media content has been removed from the summary context".
- The most recent context attachments after the compact boundary are still retained as normal blocks until the next compact.
- If the model context is still exceeded after `stripMedia`, return a stable compact failure reason, such as `context_too_large_after_media_strip`, and prompt the user to shrink the input or restart the session.
- Automatic continuation after provider context overflow can be re-projected with `stripMedia` again and appended with synthetic user text to indicate that the media has been removed; do not re-read large files in the error recovery path.
- Context token estimation cannot be roughly calculated based on base64 original text length, image data URL should use fixed or size-related estimation, and PDF/large text should be estimated based on preview and provider-specific.

## Rewind, Fork and Attachments

The relationship between attachments and rewind/compact must be designed separately, otherwise large files can easily be accidentally deleted, misread, or repeatedly stuffed into context.

- Conversation rewind deletes or hides the message/part after the target point, but does not delete the attachment artifact immediately; the artifact enters an unreferenced state and will be processed by subsequent GC.
- file-only rewind restores the workspace checkpoint and does not change the submitted attachment snapshot. The image/file content when submitted by the user is subject to the artifact and will not be reinterpreted due to changes after the workspace file is rewinded.
- If the user attaches only `metadata_only` large files, rewind/fork can only retain metadata and error fallback, and cannot pretend to be recoverable.
- The session rewind before compact boundary still forks according to the rules of `rewind-compact.md`; when forking, the message/part metadata is copied, and the immutable artifact URI is shared or the reference count is increased.
- If fork finds that the parent session artifact is missing, the corresponding `FilePart` must be converted to `[Missing attachment: ...]` fallback, and `attachment_artifact_missing` must be recorded in the fork debug event.
- `partID` level rewind/cleanup should delete the corresponding attachment part based on `FilePart.source.text`; after deleting the placeholder in the user text, orphan attachments cannot be left and continue to be sent to the model.
- The checkpoint snapshot is an audit record of workspace file changes, not a user attachment storage. The two sets of artifacts should not be mixed, but trace/debug should be able to associate the checkpoints and attachments of the same turn.
- compact records `attachmentMessageIds` when generating summaries. After rewinding to compact boundary, it can still explain "which attachments participated in the summary but the original media was not in the active context".

## Security and Errors

Key error code:

- `attachment_not_found`
- `attachment_outside_workspace`
- `attachment_too_large`
- `attachment_unsupported_mime`
- `attachment_model_unsupported`
- `attachment_read_failed`

Logs and events:

- Record the number of attachments, MIME, size, hash prefix, parsing results, and reasons for downgrade.
- Do not record complete base64, complete file content, complete user privacy content.
- All attachment parsing, artifact writing, and provider transform carry the same `traceId`.

## Implementation phase

### Phase 0: spec and fixture

1. Solidify this spec and add attachments, compact boundary, and fork artifact relationships in `docs/design/v2/rewind-compact.md`.
2. Add test fixtures: small text, large text, PNG, JPEG, WebP, empty base64, damaged images, PDF, SVG, directories, missing files, and space paths.
3. Define default threshold constants and error codes, and do not add new environment variables.

### Phase 1: Contract and projection skeleton

1. Extend `ModelInputMessage`, JSON schema, and session event payload of `@pixcode/contracts`.
2. Extend session `FilePart` metadata to keep old part JSON readable.
3. Add `MessageProjector` to project stored messages into provider-neutral `MessageContentBlock[]`.
4. Update `MessageHistory` to support user content blocks while maintaining plain text path compatibility.
5. Single test covers plain text compatibility, block JSON schema, unsupported modality fallback, and `stripMedia` placeholder.

### Phase 2: Attachment artifact store

1. Extract or add `ArtifactStorePort` from the existing `ToolArtifactStorePort`, supporting binary/text artifact, metadata, hash, size, MIME, stream/buffer reading.
2. SQLite part only saves artifact URI and metadata, but does not save large base64.
3. `NodeToolArtifactStore` can continue to serve tool text products; user attachment media goes through the same infrastructure or sibling namespace, such as `cli/attachments/<sessionId>`.
4. Add artifact GC design entry: only unreferenced queries can be performed at this stage and will not be automatically deleted.
5. Single test covers writing, reading, hash deduplication, missing artifact fallback, and cross-platform paths.

### Phase 3: Prompt expansion / attachment resolver

1. Added `AttachmentResolver`, accepts `UserAttachmentInput` / `FilePart`, and outputs synthetic text parts, file parts and artifact refs.
2. `text/plain` files adopt Read equivalent semantics and support preview/truncated.
3. image/PDF Walk MIME sniff, size gate control,artifact snapshot,data URL Preparation for projection.
4. For SVG, use the text path; for directories, use summary or clear errors.
5. The resource link is read through the MCP/resource adapter, and a stable error text is generated when it fails.
6. Single test covers path normalization, MIME sniff, empty/bad data URL, over-limit, missing, resource failure.

### Phase 4: Entrance access

1. Bootstrap API supports `submitPrompt(string | UserPromptInput)`, `sendInput(string | UserPromptInput)`.
2. CLI adds `--attach <path>`, which will generate `FilePart` in sequence if passed in multiple times.
3. TUI supports attachment draft list and virtual placeholder. Deleting the placeholder will delete the part simultaneously.
4. PixCode app-server accesses `text`, `resource_link`, and embedded image/resource; audio/video continues to return to stable unsupported.
5. All entries use the same resolver, and the reading logic is not repeated.

### Phase 5: Provider transform

1. Update `toAiSdkMessages()` to support text/image/PDF/file preview.
2. Gate image/PDF by the model catalog's `modalities.input` or existing supports field.
3. Implement the tool-result media strategy: if it is supported, it will stay in tool result, if it is not supported, it will be synthetic user message.
4. Provider transform does not read local files directly, but only obtains provider payload through artifact store.
5. Single test covers image-capable, non-image, PDF-capable, tool-result media, empty base64, and unsupported modality.

### Phase 6: compact, overflow and rewind/fork

1. compact calls `MessageProjector` and forces `stripMedia: true`.
2. The compact boundary records attachment statistics, `attachmentMessageIds` and stripped refs.
3. Context overflow recovery uses the same strip-media projection and does not parse local files repeatedly.
4. Rewind cleanup only removes message/part references, and artifact delays GC.
5. Fork copies part metadata and shares immutable artifacts, and converts missing artifacts to fallback.
6. Update `docs/design/v2/rewind-compact.md` to incorporate the above rules into the existing compact boundary and file checkpoint designs.
7. Single test covers compact stripMedia, resume after compact, rewind to part, artifact is not accidentally deleted after rewind, and artifact fallback is missing after fork.

### Phase 7: debug, observation and closing

1. The debug event displays the number of attachments, MIME, size, hash prefix, storageKind, projection result, and downgrade reasons.
2. Trace covers resolver, artifact write/read, provider projection, compact strip, rewind cleanup.
3. Documentation supplements user-visible behavior: which files will go into the model and which will only keep preview/metadata.
4. Supplement OpenAI, Anthropic, and OpenAI-compatible compatibility tests based on provider differences.

## Testing requirements

Before completing the implementation run at least:

```text
npm run lint
npm test
```

Must-test scenarios:

- Plain text messages still maintain existing behavior.
- User messages formed by empty strings, empty arrays, or empty text parts are converted to `"(no content)"` on the provider wire; whitespace, newlines, non-empty text, and media-only content remain unchanged.
- user message contains both text + image.
- image-capable models receive image parts.
- Non-image-capable models return stability errors or are degraded in stability.
- Empty base64 / Corrupted images will not be sent to the provider and stable error text will be returned.
- PDF model capability gating and fallback.
- SVG is handled as text.
- tool result image is converted correctly under providers that support/do not support tool-result media respectively.
- compact stripMedia Replace media with placeholder text.
- compact boundary records attachment message id and strip statistics.
- Large files will not be re-read after context overflow, but artifact/fallback will be reused.
- conversation rewind does not delete attachment artifacts immediately.
- file-only rewind does not change the submitted attachment snapshot.
- fork will preserve or downgrade attachment references.
- Local file paths are parsed across platforms, and Windows/macOS/Linux delimiters and space paths are not broken.
- Large files do not go directly into the model context, but artifact/ref + preview.
- Attachments will not be lost, repeated, or replayed incorrectly after session resume.
- PixCode app-server unsupported content block returns stable invalid params.
- Logs and events do not leak base64 or full file contents.

## Composer PDF alignment (2026-08-29)

Composer PDF uses independent `TurnAttachment.type = "pdf"` and shared
`PixCodePromptPdfAttachment`. Local/remote paths and Web V4 bytes are verified during admission. MIME, 20MiB
boundaries and `%PDF` magic, and writes durable artifacts; session `part.data` only saves FilePart's
`pixcode-artifact://` link, MIME, filename and metadata. `pdf-cache/<sessionId>/` is used for requests and previews
Rebuildable derived `.pdf` path without writing to DB, snapshot or replayable event.

Cold recovery and model switching rematerialize path according to artifact-first; before provider request when `supportsPdf=false`
omit PDF data and retain `[PDF: source: <path>]`, and restore from the same artifact when switching back to supported models. Composer and
The sent row maintains the document card form, but uses PdfViewer uniformly with the exact row/part authorized attachment range
read; relay/main does not save PDF bytes or session business status.
