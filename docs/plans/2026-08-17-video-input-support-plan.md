# Video input support Spec()base64-only)

> Request for budget update: The independent video budget barrel below is a historical program. All media currently shared `40MiB` Encoding requests budget, and individual videos are still based on original files `30MiB` Verification; Here. [Annex budget request](../../apps/pixcode-cli/docs/design/v2/message-attachments.md#413-request-body-defense-line) Yes.

- Date: 2026-08-17
- Status: first phase in the portal (links are in place); This round fills the gap between provider effective capacity, strict schema, catalog integration, Read border, tool result media sustainability and observation. Web/mobile The big video upload structure is not adjusted in the current round)
- Branch:`feat/video-input-support`
- Scope: video input (excluding audio); Enter two scenarios of the box attachment + Read tool
- Realize Remarks:
  - Double Patch landed in **root** `patches/`(root package.json `pnpm.patchedDependencies`) — Tests CLI Parsing from root node_modules while running `@ai-sdk/*`(`node-linker=hoisted`); apps/pixcode-cli My own. node_modules/.pnpm It's a legacy.
  - V4 Upload continues to follow the existing 20MiB, 64chunks, 64MiB status; Not for the current period Web/mobile Big Video Extension Protocol resource cap
  - Sent image/video Read the same media preview, Dialog; V4 Uploading is still limited to 20MiB, preview read, by type of media, image 20MiB, video 30MiB, each frame continuing to exceed 512 KiB
  - patch-commit After-show `pnpm install` Only apply to the hoisted directory

## Background and findings

### 1.1 Existing media input only image pipe

Existing media input only **image base64 pipe**: local read file resize/Byte Budget `{type:"image", source:{type:"base64", media_type, data}}`No, I don't. video/audio Constructive path to enter block. Ben spec extended this mode to the video.

### 1.2 Wire-format fact-finding

| Format                  | Wire Shape                                                                          | Origin and facts                                                                                                                                                                                                                                                                                                                                        |
| ----------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| openai-chat-completions | `{"type":"video_url","video_url":{"url":"data:video/mp4;base64,..."}}`              | GLM-5V-Turbo / Kimi K3 official document format; This realization sends only case64 data URL                                                                                                                                                                                                                                                            |
| anthropic-messages      | `{"type":"video","source":{"type":"base64","media_type":"video/mp4","data":"..."}}` | **Anthropic Official Messages API Currently no video block** (Input side media only) image/document). This shape is constructed with animage block (Image block)`type`/`media_type`/`data`) is a consensus shape of the Anthropic-style compatible layer of ecology; Whether or not third-party anthropic compatible endpoints are accepted is measured |

End acceptance cannot be found in a model directory only `supportsVideo` Decision: Model capability means "model semantic acceptable video", providerwire capability means "current adapter can encode video into target" API "and a legitimate request."(a) Intersection of the two at running time; The request does not fail when any floor is clearly unsupported and the existing strip-dominating mechanism is followed.

### 1.3 AI SDK Block.

- `@ai-sdk/anthropic@3.0.81`: file part recognition only `image/*`,`application/pdf`,`text/plain`The rest mediaType Direct `throw UnsupportedFunctionalityError`.
- `@ai-sdk/openai-compatible@2.0.60`: No video branch (same throw).
- Solve: pnpm check and one for each package `video/*` Branches (stories already exist) `patches/vitest@4.1.7.patch` (c) Precedents).

### 1.4 pixcode Status of agreements (before access)

- Full link, Image, is accurate. `mime.startsWith("image/")` Or a picture extension, video does not hit any image branch: UI serialize drop `kind:"file"`, CLI ref mapdown `type:"file"`"Care" `binary_file` Path Reference, Read Drop `looksLikeBinary` Fuzzy reporting of errors. **video is unable to ride the Image Passage and has to open the Channel.**
- `ModelProviderModality` Equation and storage zod already contained `"video"`; models-dev Quickshot. `glm-5v-turbo` It's... `modalities.input` Declaration `video`. All that's missing is the projection collection. `PROTOCOL_MEDIA_INPUT_MODALITIES`) with downstream capability fields.

## 2. Structure

### 2.1 Data flows

```
Scenario A input box attachment Scenario B Read tool
[Drag/Paste .mp4] Read(file.mp4)
  │ Desktop: localPath zero copy │ inferVideoMimeFromPath
  │ Web: dataBase64 (inherit V4 20MiB upper limit) │ readBinaryFile (≤ global 30MiB, no compression)
  ▼                                          ▼
PixCodePromptVideoAttachment{kind:"video"}   ReadVideoOutput{type:"video"}
  ▼ mapProtocolPromptAttachment /            │ formatReadVideoOutput
    attachment-refs(isVideoRef)              ▼
TurnAttachment{type:"video"} ──────► ModelVideoContentBlock{type:"video",
  ▼ resolveLocalFileAttachment/inline          mediaType, dataUrl,
  30MiB verification→read base64→artifact persistence source}
  ▼                                            ▼
user message content ◄──────────── tool-result-media-projection
  │ (video tool result media unified dismantling
  ▼ Post user part, all provider kind
transform.ts: video block → AI SDK file part{mediaType:"video/mp4", data: base64}
  │ consistent; image maintains image-data path)
  ├─ openai-compatible(patch) → {type:"video_url",
  │    video_url:{url:"data:video/mp4;base64,..."}}
  └─ anthropic(patch)        → {type:"video", source:{type:"base64",
                                media_type:"video/mp4", data}}
```

### 2.2 Internal type (provider-neutral, co-conscion with image)

```ts
interface ModelVideoContentBlock {
  type: "video"; // Not called "video_url" - that's the openai wire dialect
  mediaType: string; // "video/mp4" etc.
  dataUrl: string; // data:video/mp4;base64,... (unique content form)
  source?: AttachmentRef;
}
```

### 2.3 Modelling capacity and provider fire capability

```text
Model catalog supportsVideo
          │
          ├── false ───────────────────────────────► strip placeholder
          │
          └── true / unknown
                    │
                    ▼
          provider adapter wire capability
                    │
                    ├── unsupported ───────────────► effective false → strip placeholder
                    └── supported / not explicitly restricted ──► Enter existing video transform
```

- `openai-compatible` Use Chat Rules Wire, relying on the repository watch output `video_url`, which is the first support path.
- `anthropic` Compatibility program depends on repository watch to output compatible endpoints `video` Block, still to be measured by specific endpoint.
- `providerKind: "openai"` Current go AI SDK OpenAI Responses; The adapter will refuse before sending a request. `video/*` File part, so the issue is clearly marked as a free unsuppleted, without entering video transform.
- `gateway` / `custom` There is not enough evidence of unity not being supported, and there is no increase in speculative interceptions in this round.

### 2.4 Provider-neutral Endurance and Model Switch

This post is part of our special coverage Global Voices 2011. `FilePart` It's... MIME Metadata, file name, size/summarization, and snapshot to complete media `pixcode-artifact://` URI. Base64wire is not a message fact and can only be generated when currently requesting a projection.

```text
live tool/user media
        │ snapshot
        ▼
session DB: FilePart ───────► artifact store: immutable source media
        │                                      │
        │ hydrate / model switch               └─ read ─► data URL / base64
        ▼
current-provider request projection
```

- Continue with user message `file` part; Media use of tools `ToolStateCompleted.attachments` And both point to the same factual source.
- in-conversation MOdel switch and cold recovery first provider-neutral block, then press current projecter; No use of the last white payload of provider can be used as historical fact.
- Tool result provider-visible Content if by text with data-backed image/video/file block composition, media writing in order `attachments`, and save only the content in the packaged metadata text/attachment Small for index `modelContentLayout`; is restored in the same order. It only covers the pure media that exists today. MCP text/media And hook text/media form, no generic message sequence layer is introduced.
- The successful media must not be downgraded when writing failed metadata-only History, otherwise the subsequent transition/rehabilitation cannot be rebuilt; The current turn should be visible failure by existing interrupted-tool Restore semantic closed tool call.
- Real user video shared with image request-local Path projection: local-file Reuse current runtime accessabsolute path, inline visualize to razy before requesting `cli/video-cache/<sessionId>`. Capability `true`/`undefined` Sends video block + path, explicitly `false` + path; Path does not write to session DB, but re-establishes the fact that the cold recovers.

### 2.5 Preview of pre-send and sent media

Reuse before sending and sent attachments `ChatMediaAttachmentPreviewDialog`♪ Just put ♪ image/video Considers it as a preview media. Preview is from Enderer best-effort Show, do not change the syntax for uploading, sending, lasting or provider:

```text
Composer File/object URL ────────────────┐
                                         ├─> shared media dialog
sent user row + attachment index         │      ├─ image: existing preview
        │                                │      └─ video: controls + playsInline
        ▼                                │                 │
CLI authorizes row/entity/ref            │                 ├─ loadedmetadata -> player
        │                                │                 └─ error -> codec/format notice
        ├─ message anchor not persisted ─┼─ authorized original stable ref
        ▼                                │
persisted user FilePart                  │
        ├─ durable artifact exists
        │      ├─ Desktop local -> .pixcode video-cache path ─┐
        │      └─ remote/web or path unavailable -> chunked artifact read
        └─ no artifact
               ├─ Desktop local_ref -> authorized local path ─┤
               └─ remote/web -> chunked stable-ref read
                                                            ▼
                                        Host asks Main to authorize realpath
                                                            │
                                                            ▼
                                      exact authorized path -> media protocol
```

- All Supported `video/*` MIME It's all allowed to enter the original. `<video>`, packagings may not be maintained/MIME (a) The white list was accidentally killed in advance; Browser cannot decode MOV Or a specific codec display of a clear device preview does not support the file, but the attachments can still be sent normally.
- Sended attachment query must be authorized with user row stable identity and attachment serial number, then read the wheel as long as possible `FilePart.metadata.artifactUri`(or artifact) URL). This ensures that thermal, cold recovery, and multiple transmissions of the same path preview the inflexible media that were in storage at the time. Hot orginal ref after hydrate previewRef As long as it's the same. row/index The mandate is open to all. New messages are not read as approved until they form a permanent message anchor, or old history is not available. One-time read failed only in the current Dialog display error and can be opened again and retried after closing.
- V4 upload and image preview read still capped at 20MiB. Desktop local sent-video Requested local source: description `.pixcode` The derivative path first, and the next is no artifact `metadata_only/local_ref`; Local players don't do full read, so they're not allowed. `VIDEO_INPUT_MAX_BYTES = 30MiB` No limits, no limits. local-ref Copy one more document. Artifact exists but the derivative path is not available only from the original 512 KiB fraction and cannot be returned to the original path.
- Web, cell phones. `web-remote-replayable` and SSH/WSL/Docker Workspace does not receive service path, maintains already-established fractional queries, 30MiB preview caps and cancel semantics. DesktopMain provides only local media protocol mapping with Range, not saving session/task/replay State, and no more runtime. Agent Press row/index After authorizing and selecting local paths, Host must request Main to put it first `realpath` The precise path collection within the life cycle of the accession process, which is then shown only on the canonical path; The media agreement is not to be based on URL Carry any absolute path or declaration `video/*` Just let go. The path authorization failed to display a preview error directly and does not return the fraction.

## 3. Provider Requested Projection base64-only)

- `ModelVideoContentBlock` Only carried `dataUrl`; capt and strict JSON Schema is not available URL/file-id field.
- openai-compatible Patch always encode the video bytes as `video_url.url` , and then you can't use the base64 data URL.
- Always encode video bytes as `source:{type:"base64"}`.
- provider Files API, URL Quoting, uploading caches and failure strategies are not currently designed; If the demand is to be re-established in the future, it must be updated with a separate spec and cross-provider re-test before it can be realized.

## 4. Key decision-making

| Decision-making             | Conclusions                                                                                                                                                             | Basis                                                                                                                |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Content Form                | Base64()dataUrl)                                                                                                                                                        | User decision-making; (a) Co-constructed with existing image tubes; No upload infrastructure dependency              |
| video ceiling               | PixCode Global fixed 30MiB, no model catalog/session Capacity                                                                                                           | Consistent with image: the model only states whether it supports the model and the product policy limits input sizes |
| Web/mobile Transfer         | Maintain V4 existing 20MiB Annex Upper limit                                                                                                                            | Large video transmission is pending, no expansion chunk/staging Resource boundary                                    |
| Wire Overwrite              | openai `video_url` + anthropic `video` block double format, convert layer pair apiFormat General, no-specialized endpoints                                              | User decisions                                                                                                       |
| Modular mutually exclusive. | Not processed in first session (%2)GLM Clear "not to support simultaneous understanding of files, videos and images" and mixed attachment gateway for mistransformation | User decisions                                                                                                       |
| audio                       | Not in the current period                                                                                                                                               | User decisions                                                                                                       |
| Video of the tool result    | Unlike all provider kind unscathed user part (reused) tool-result-media-projection)                                                                                     | AI SDK Tool result part no video variant, watch minimum                                                              |
| Budget                      | video separate budget barrel (default 30MiB), image 4MB barrel remains intact                                                                                           | 4MB buckets are not loaded. They'll be incorporated directly into the picture.                                       |

## 5. Implementation checklist (Phaase 1-4 summary)

### Phase 1 Type and Capability Link

- contracts:`ModelVideoContentBlock` + union + text projection; `media-policy` Add `supportsVideo` Enter a maximum limit constant with global video; `ModelProperties`/`ModelCapability` Add `supportsVideo`;`ReadVideoOutput` + schema + `READ_VIDEO_MAX_INPUT_BYTES`
- shared:`PROTOCOL_MEDIA_INPUT_MODALITIES` Add video + `supportsVideo` Projection + zod schemea fields; `PixCodePromptVideoAttachment`; V4 Continue to use the existing 20MiB upload border
- core:`TurnAttachment.type` Add `"video"`

### Phase 2 core link

- `attachments.ts` video branch (30MiB validation, uncompressed, artifact durability, ultra-restrictive reference downgrade); `inferAttachmentMimeFromPath` Add viideo extensions; `conversation.ts` Additional; `media-capability` strip;`media-budget` video bins; hydrator replay; `read-video.ts` + Read program update; Quite a bit of a bit of luminous media. bootstrap `mapProtocolPromptAttachment`/`attachment-refs` video branch; `prompt-command.ts` `VIDEO_EXTENSIONS`

### Please 3 adapter + double watch

- patch `@ai-sdk/openai-compatible`: file part plus `video/*` → `video_url`
- patch `@ai-sdk/anthropic`: file part plus `video/*` → `video` block (same as inimage branch)
- `transform.ts` video case(user/assistant Degraded); `tool-result-media-projection` video part; `model.ts` Verification;`runner-options`/`registry` (b) Transmissible; `models-dev.ts` Modeality Wizard
- (b) A model statement intersects with the ability of the model to collect information; OpenAI Responses

### Reaching closure (current round)

- strict JSON Schema Accept `ModelVideoContentBlock`, and continues to reject the unknown field.
- catalog/provider Override to merge and allow override `supportsVideo`.
- `FileSystemPort.readBinaryFile(maxBytes)` Maintain the level of coverage at the physical reading stage and avoid it stat/read (a) Document growth between documents bypassing restrictions; Local video attachment reuses this entry.
- `readBinaryFile(maxBytes)` Only read it. `0` Bytes to determine EOF; A single short reading will continue to be read from the current location and will avoid miscalculation of the legitimate media.
- Read returns the stability error of zero-by-word video, and no longer produces empty media that will be subsequently discarded by the adapter.
- Inline video only MIME Yes. `video/*` Strict Base64 data URL; Missing base64 tags, text is illegal or MIME Unique conversion when matching `attachment_video_invalid`, shall not fall into the subdivision of the General Texts Annex.
- Read/tool The resulting pure media results complete. data-backed Block snapshot to artifact, and used in a session `attachments` ; and The cold recovery is re-projected according to the current model/provider.
- Media Capability and Model I/O Abstract to complete the video count without changing the projection results.
- Web/mobile It's... shared-host,`replayable`/`continuous` Delivery of boundary and existing 20MiB V4 upload resource ceilings to remain the same; Web inline video returns the structural exceeding error by this upper limit before the base64 code; Do not introduce new upload channels, chunk/staging I'm not sure if I'm going to be able to do that.

### Phase 4 UI

- `chatAttachments.ts`: mime infer + serialiize video branch (desktop local path 30MiB; Web inline subject to V4 20MiB ceiling)
- Composer and sent image/video Share media previews, Dialog; video use native controls/playsInline, the loading or decoding failure only changes the preview hint; Sending attachments to give priority to durable reading; i18n; Two themes

## 6. Testing and certification

- Single first line: `model-transform.test.ts`(video case/strip/unsupported),`model-transform-tool-media.test.ts`(video later part, double) providerKind New `video-wire.test.ts`(mock setch claiming two base64 fire shapes)`prompt-attachments.test.ts`(resolve/I'm downgraded. `media-budget.test.ts`(squares), read tools, `chatAttachments.test.ts`(serialize/restore, filesystem short readed, packaged tool media
- `media-capability.test.ts`, artifact-store Tests with bootstrap practice to fix image behaviour and overwrite user video in `true`,`undefined`,`false` Keep both below request-local Path, and inline video cold reconstruction.
- `pnpm typecheck` + `pnpm lint` Yes, sir.
- Manualend to end: Desktop drag mp4 mp4 pom GLM-5V-Turbo(openai end + an anthropic compatible endpoint); Read mp4;(a) Historical replay; Web End Video
- e2e: First on review case catalog/matrix Fixed Composer Video with Read Video switch/cold-resume Representative configurations; Specific pending spec to write and use after the cut has been confirmed case-local fixture.

## 7. Risk table

| Risk                                           | Annotations                                                                                                        | Mitigation                                                                                                                               |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Anthropic compatible endpoint video acceptance | Anthropic, official API No video block; Whether the consensus shape is accepted by the endpoints as undocumentated | (a) Conversion layer general; After the test, supportsVideo Zero, unsupported strip position                                             |
| 30MiB base64 Request (dataUrl About 40MiB)     | Possible gateway single field entry limit (%2)ZCT-2085774 The same lesson)                                         | (a) Measurement; Update global product policy and spec if adjustments are needed; Fluid/reference uploads need to be designed separately |
| Web End Big Video Transfer                     | Existing V4 upload service cap of 20MiB cannot load global 30MiB video input cap                                   | (b) No expansion of the agreed resource boundary during this period; Update the spec and design the transfer scheme if support is needed |
| Double watch maintenance cost                  | AI SDK Package upgrade required re-patch                                                                           | Ben spec § 3 + patches/ Catalog watch content                                                                                            |
| Modular retortures not addressed               | Mixed Attachment Gateway Reporting Misperform                                                                      | Misreporting of files (user confirmation)                                                                                                |
| OpenAI Reviews do not accept video file part   | AI SDK Unsuppleted, directory capacity does not represent wire capability                                          | (a) Clear downgrading of effective capacity; Not at all. `openai-compatible` Chat Rules Path                                             |
