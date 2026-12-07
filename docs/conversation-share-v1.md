# Conversation Sharing and Continuing Work V1

## Status

- Current factual spec, dated 2026-10-28 (added "Share validity period and share management").
- API baseline: conversation sharing API revision 27, plus the 2026-08-12 integration agreement.
- This document simultaneously constrains the publishing end, the Desktop import end, and the standalone share landing-page contract in the same repository's `packages/web`.

## Text URI Sharing Rules

`file:` and `data:` URIs in ordinary text and tool input/output are retained as-is and do not block precheck or publishing because of URI prefix. This allowance adds no URI read or decode path; existing file-candidate discovery logic is unchanged, and formal attachments still obey share artifact references, manifests, and upload validation. Existing constraints on Base64 binary fields, unfinished lines, and session artifact references are unchanged.

## Product Boundaries

V1 supports initiating shares from Desktop local, SSH, WSL, and Docker workspaces. Mobile `/remote` and ordinary Web must not initiate shares; `packages/web`'s `/cn/share/:share_code` only consumes the preview API and wakes Desktop through a deep link. Desktop Server Remote is not supported in the first phase.

A running session can share previously completed product turns; a running turn may be displayed but cannot be selected. Share selection uses `productTurnId` as identity, and `rowId` is only for timeline positioning. The title defaults to the current task title and may be edited for this share only; when a new share draft opens the settings popover, permission defaults to `public_importable` (anyone with the link can import and continue); after the user explicitly switches permission, adjusting share scope or reopening the same draft retains that choice.

```text
Desktop UI
  -> workspace-scoped ConversationShareService
       |- Target Environment JWT / Share API
       |- local/remote Conversation Rows + fileChanges
       `- local/remote artifact staging
  -> prepare -> upload -> confirm -> share URL

Web preview
  -> https://pixcode.uthakkan.in/cn/share/<share_code>
  -> pixcode://share/import?code=<share_code>
  -> Desktop continuation
  -> New task/session in current local workspace + shared_context + all artifacts
```

The Share landing page is a standalone static build: `pnpm run build:web-share` uses Vite `base=/cn/share/` and is published by `Dockerfile.web-share` and `nginx.web-share.conf` to the two language entries `/cn/share` and `/share`. Both share the same SPA and static assets, with the path prefix deciding Chinese or English UI locale; it uses an independent image, Deployment, CI Job, and rollback version from `/remote/v4`; public Preview is anonymous, and private Preview uses same-origin Web OAuth.

The trimmed build installs only the `@pixcode/web-share` dependency closure. Reused Web/UI source files cannot depend on the full workspace's `node_modules` links; Vite uses an exact-match source alias for the `@pixcode/shared` root entry to avoid resolution failure from the Web directory, while not rewriting `@pixcode/shared/*` subpaths to `index.ts/*`. Every `@pixcode/shared/*` subpath used by the Share closure (such as `test-ids` and `pixcode-protocol-v4`) must register an exact source alias in `packages/web-share/vite.config.ts`. Isolated-build regression covers this constraint.

Manual acceptance of image and nginx routing uses `scripts/test-web-share-build.sh` (requires local Docker, not CUA Git credentials). It verifies build artifacts land in `/cn/share/assets` and confirms the `/cn/share` and `/share` entries and callback are accessible while not serving `/remote/v4`; these base paths and route isolation are not covered by unit tests and should be run once after changing the Dockerfile or nginx configuration.

OAuth callbacks are provided by language entry as `/cn/share/callback` and `/share/callback`, and login credentials are still written to the same-origin `BrowserOAuthCredentialRepo`, so after login both Share entries, `/remote`, and other Web paths share the same Web session. The Web JWT does not enter the Deep Link or pass to Desktop. The two entries do not redirect to each other, avoiding an English page being switched to Chinese locale; static assets and callbacks are both independently hosted by the share image.

Permission mapping is fixed: `private` requires owner Web OAuth before Preview/import; Preview for `public_readonly` and `public_importable` is fully anonymous. When an anonymous request hits private, either `401/3213` or `404/3211` under concealment policy may show only a generic login prompt; if it remains `404` after login, share existence or owner information must not leak. Desktop continuation carries optional login state, and the client must not skip the request because local JWT is missing; final import permission is judged by the server from share code, access mode, and optional user identity.

### Share Content Not Found Page

When signed in and Preview returns `not_found`, reuse the centered status card showing "Share content not found" and "The link may be invalid, the share may have been removed, or the currently signed-in account cannot access it."; a separate paragraph prompts "PixCode and the account provider do not share account data. Please check whether you selected the wrong sign-in platform or used another account." The account prompt is troubleshooting advice and does not infer whether the share exists, its platform, or its owner. Chinese and English provide synonymous copy.

The action area from left to right is an outlined "Retry" and primary button "Back to home". Home reuses the existing official site URL `https://pixcode.uthakkan.in`, navigates in the same tab, and does not clear login state. Buttons prefer side-by-side layout, with narrow screens or long copy allowed to wrap; existing theme and UI font-size tokens are used, compatible with desktop, mobile Web, and light/dark themes.

```text
Preview not_found → existing Loader
  ├─ no token → login selection page
  └─ has token → share content not found + account troubleshooting prompt
                   ├─ Retry → request Preview again with current token
                   └─ Back to home → official site navigation
```

State remains solely held by `ConversationShareLandingLoader`, and state components are responsible only for display. Error mapping, OAuth, other error pages, Desktop continuous, and mobile remote replayable paths are not modified.

Acceptance case SHARE-NF01 (pending): after starting `pnpm dev:web-share:mock`, run `node packages/web/test/e2e/sharing/content/manual-review/pending/share-not-found.mjs`. Through anonymous fixture access → login → checking the account prompt → retry → same-tab home navigation, verify the above boundaries; also cover Chinese/English, 320px mobile/desktop viewports, light/dark themes, no horizontal overflow, and the expired page not showing new content. Home requests are intercepted by the browser test and do not depend on the external network. Component unit tests add isolation assertions for other error states.

Local Share verification entries: `pnpm dev:web-share:test` starts the same `@pixcode/web-share` Vite entry as production, fixed to the test environment; after starting, manually open `http://localhost:5173/cn/share/<share_code>` or `http://localhost:5173/share/<share_code>`, with the share code read only from the URL path and no environment variable needed; the former shows Chinese and the latter English. `pnpm dev:web-share:mock` uses development fixtures `/cn/share/mock-private`, `/cn/share/mock-readonly`, `/cn/share/mock-importable`, `/cn/share/mock-expired`, and `/cn/share/mock-not-found`. Both start only Vite, not Desktop, relay, or a standalone Agent. Cross-version compatibility has two more fixtures: `/cn/share/mock-partial-unsupported` (unrecognized rows are skipped and a soft prompt appears at top) and `/cn/share/mock-outdated-client` (payload version higher than this build, showing "PixCode needs updating" rather than "invalid format").

The target Environment's share runtime always uses the real Share API, with the API address resolved by `PIXCODE_ENV`; no runtime Mock switch is provided anymore. `ConversationShareMockApiClient` is only for service unit tests and protocol fixtures and cannot generate cross-process accessible share links.

Public-page body display reuses `packages/ui`'s read-only presentation layer: through `buildConversationTurnRenderUnits` it keeps Desktop turn and work-segment order, using the same `ConversationUserInputBody`, `ConversationUserInputContent`, `MessageResponse`, `Reasoning`, `ToolLayout`, and `ToolSummaryRow`. Share injects only locale, theme, and code preview defaults, not Host, workspace, or file service; Desktop actions, file opening, editing, retry, and feedback remain only in Desktop. Consecutive tools such as Explore/Execute/CUA first pass through Desktop `buildAssistantWorkRenderItems` grouping, and the public page shows only safe summaries and read-only details, avoiding rendering each tool result as an independent large card.

Share handles page-level vertical scrolling itself without changing the global `body/#root { overflow: hidden }` Desktop/remote convention. The scroll root is also marked `data-markdown-table-layout-root`, keeping long Markdown tables independent between page vertical scrolling and internal table horizontal scrolling. `MessageResponse` public mode consists of a one-time `TooltipProvider`, read-only external-link handler, and citation cleanup: local citations do not leak paths, and protocol directives are not rendered when they cannot match a public artifact.

The public share page's top fixed bar always keeps a single-line 64px height. The `PixCode` brand, share title, and continue CTA use the same continuous geometry track; when the full CTA cannot reserve minimum visible width for the title, it switches to an icon CTA retaining an accessible name, then lets the title shrink through CSS ellipsis. The full title remains in the accessible name/`title`. `public_readonly` never shows a CTA; this responsive strategy affects only Web landing page display and does not change Deep Link, permissions, or Desktop/remote behavior.

When a share can continue importing, the end of the body timeline also shows a "Continue in PixCode" button consistent in style and behavior with the top CTA; the button is horizontally centered within the body content column and reuses the same `pixcode://share/import` deep link. Clicking either the top or bottom entry enters the same automatic-open prompt flow; `public_readonly` still shows no continue entry. The bottom button belongs to the body flow, cannot obscure the last share content item, and does not change the share content's read-only semantics.

The "artifact count" in public-page metadata counts only `kind: "artifact"` rows within public `rows`, namely Assistant artifact cards actually displayed in the timeline. `preview.artifacts` is the complete download manifest shared by artifacts and `userInput.attachments` and cannot directly serve as the artifact count; user-input attachments continue participating in URL/name mapping and downloads but do not count toward "artifacts".

User-input image attachments show thumbnails by `mime`, taking images from the existing artifact URL map preferentially through `previewRef` and secondarily through `ref`; clicking a thumbnail opens the original image through the address corresponding to the attachment `ref`. Ordinary attachments, no available image address, or image load failure retain filename, size, and the original-file download entry. Desktop read-only share preview and the public page reuse the same presentation, automatically wrapping and constraining width on narrow mobile screens; accessible names in both themes and Chinese/English come from existing rules, with no new host read or upload channel.

## Protocol Priority

When historical proposals, API examples, and this document conflict, use these rules:

1. Confirm submits only `selected_product_turn_ids`, `projection.rows`, two-hash integrity, and disclosure confirmation.
2. Title, schema version, access mode, client request ID, and payload hash are submitted only in preparation.
3. Preview / Continuation integrity has only `projection_sha256` and `artifact_set_sha256`.
4. An artifact upload success response must include a non-empty `safety_status`; the client does not branch on its value.
5. HTTP 409 / code `3215` means safety checking is non-terminal; the same preparation and byte-semantically identical confirm DTO poll serially, preferring a valid Retry-After and otherwise 5 seconds, with total wait no more than 2 minutes.
6. TTL, quotas, and artifact allowlists follow capabilities entirely; PDF opens only after the server explicitly declares it.

## Cross-Version Compatibility Discipline

Share content flows among **4 components that can each upgrade/roll back independently**: publishing-end Desktop, Share API backend, the independently deployed landing-page image (see "independent image, Deployment, CI Job, and rollback version" above), and importing-end Desktop. They cannot be the same version, so the public projection is in fact a **cross-version data exchange format**. The following discipline is not a suggestion:

1. **Responses tolerant, requests strict.** Inbound schemas (capabilities / preview / continuation / error envelope / artifact descriptor echo) are uniformly non-strict and pass unknown fields; outbound schemas (preparation / confirm / continuation request) keep `.strict()`, and extra fields are a local bug that must fail on the spot. Adding `.strict()` back to an inbound schema equals letting the backend's next field addition kill all installed clients.
2. **Integrity is verified only against values the server sent as-is**, not zod parse output (`verifyConversationShareIntegrity`). Zod strips unknown fields by default, and recomputing hashes from parse output would misreport purely additive row evolution as "share file verification failed". Digests and schema cognition must remain permanently decoupled.
3. **Rows may only be additive.** New fields must be `optional`; **never delete fields, never narrow enums, never change field semantics**—deleting fields and narrowing enums likewise make the peer lose content, only in the opposite direction.
4. **Adding a row kind or enum value = old clients skip that row** (`decodeConversationShareRows` degrades row by row, and the UI shows the soft prompt "Some content requires updating PixCode to view"). Before adding, ask: after this row is skipped, is the share still self-consistent? Only semantic changes needing "non-skippable" treatment warrant item 5.
5. **`schema_version` bumps only when rows have a non-skippable breaking change**, and before bumping confirm the version share of installed clients and deployed landing-page images—one bump equals making them simultaneously unable to view new shares. When the version is higher than local cognition, use `unsupported_schema_version` ("Please upgrade PixCode") and do not mix it into `invalid_contract` ("share format invalid").
6. **`projectRow`'s (`conversationSharePublicProjection.ts`) exhaustive switch is a deliberate compile-time gate; do not add `default` to it.** Adding a row kind must fail the build, forcing the developer to decide under item 4 rather than quietly starting to send old clients things they cannot read into the public projection.

Regression coverage is in the "cross-version forward compatibility" section of `packages/shared/test/conversationShareContract.test.ts` and the end-to-end case for "importing a share published by a newer version" in `conversationShareImportService.test.ts`. After changing inbound contracts, both places must run.

## Authority and Security Boundaries

### R3 Source Server Share Authority (2026-09-16)

Sharing for an R3 remote workspace is executed by the target Source Server, reading the target Environment's current OAuth/JWT, network configuration, sessions, and files. Desktop only forwards requests and provides trusted attachment context; a local account, even if different from the remote, must not change the share owner. Provisioning may first write remote credentials, but each share reads only the remote formal Store, does not read Desktop JWT online, and does not fall back to the local account when not signed in or expired. This rule replaces the old SSH mixed-service mode's "remote files + local JWT/API" combination; local workspaces continue executing locally.

```text
Desktop attachment (overrides untrusted caller context)
  → SSH/WSL/Docker → Source Server Share RPC
                    → Remote OAuth + remote HTTP + remote Rows/File
                    → Reuse the same V4 trusted carrier / handshaked connection
  Server direct connection → remains disabled in phase one
  Mobile attachment / Source ordinary Web entry → reject publishing and importing
```

Source Share RPC accepts only desktop-continuous downstream context under trusted Host transport; Rows/File queries follow that transport's existing Agent scope, which namespaces downstream connectionId, and cannot build another connection or handshake. Desktop raw renderer fields must be overridden by trusted attachment truth values, and Source Web clients must not forge that field. Source publishing state, precheck cache, temporary files, and HTTP are all managed by its existing ShareService; reconnect rebuilds the RPC attachment without adding stream, queue, or recovery semantics. Desktop continuous and mobile replayable keep their original boundaries.

Share data carries workspaceIdentity and remoteSessionId; the isolation key remains `workspaceIdentity?.trim() || workspacePath`. Source identity conversion reuses the existing canonical mapper. JWT, Signed URL, Rows body text, and file content must not enter logs. `remote:server:...` is an identity format and cannot be used to treat SSH as a user-selected Server direct connection.

Regression: the complete combination of real remote factory → Share RPC → trusted Agent; with local account A and remote B, only B must be used, and after remote sign-out it rejects without falling back to A; direct Web/mobile and Server direct connection still reject; handshake context must match the existing session. SHARE18 runs separately: first write the explicitly provided Team profile to the remote through existing Provisioning, then have the remote access the matching production Share API. The model uses case-local replay and must truly generate files and verify publishing success and artifact bytes.

### Public Share Page Defense Boundaries for Third-Party Content

The public share page (`/share`, `/cn/share`) renders **publisher-controllable body text** to anonymous visitors, so at this entry body text must be treated as untrusted content. Both lines of defense must be in place; neither is optional:

1. **Render-side stripping**: `normalizeConversationShareMarkdown` (`packages/ui/src/v4/conversationShareMarkdown.ts`) downgrades remote image syntax in body text and tool output to ordinary links (`![alt](https://x)` → `[alt](https://x)`) and removes raw HTML `<img ...>` tags. Raw HTML is allowed by the share renderer, so the Markdown-only rule did not cover `<img src="https://tracker">`; both forms are stripped at the same public projection choke point. It handles only `http:` / `https:` / protocol-relative `//` for Markdown images; `data:` does not use the network and relative paths land on the own origin, so they remain as-is; syntax inside code fences is protected by `findMarkdownCodeRanges` and not rewritten. Reason: the read-only timeline passes no `workspacePath` / `sessionId` / `readAttachment`, so `MarkdownImage` falls back to `<img src={remote} loading="lazy">`, and any visitor opening the page automatically requests a publisher-specified third party, leaking IP / UA / Referer—equivalent to a publisher-controllable tracking pixel. Placing it render-side has the benefit of taking effect immediately for **already published old shares**.

2. **Transport-side CSP**: `nginx.web-share.security-headers.conf`'s `img-src 'self' data: blob:` catches any form missed by the first line of defense. That file also provides `X-Frame-Options` / `X-Content-Type-Options` / `Referrer-Policy` and **must be explicitly included by every `location`**: nginx `add_header` does not inherit, and once a child level has any `add_header` (such as `Cache-Control`) it discards the whole server-level declaration set.

Two hard CSP constraints (read before changing, otherwise the live page breaks silently):

- `script-src` must include `'wasm-unsafe-eval'`: shiki code highlighting defaults to oniguruma wasm (`createHighlighter` in `packages/ui/src/lib/shikiHighlighter.ts`), and giving only `'self'` disables all code highlighting on the share page. It opens only wasm compilation; `eval` / `new Function` remain blocked (measured).
- `connect-src` remains `https:`: the API origin is injected at Vite build time by `PIXCODE_ENV` (`packages/web-share/vite.config.ts`), and hardcoding a specific origin would require separate conf files for test/production.

Artifacts open only through `window.open`, not `<img src>`, so they are unaffected by `img-src` tightening.

## Publishing Projection

The public projection is built from formal `ConversationRow[]`, not reverse-derived from DOM, legacy MessageWithParts, or Web DTOs.

- Allowed: `turnHeader`, `userInput`, `assistantText`, `reasoning`, `toolCall`, `timelineMarker`, `artifact`.
- `subagent` details are filtered, but the corresponding Agent toolCall and other public Rows in the same round are retained.
- Each Row type creates a new object through an allow-list, deleting actions, source/root command IDs, client IDs, approval IDs, active progress, and local artifact references.
- Deterministically rebuild public product-turn, turn, row, entity, tool-call, and artifact IDs; keep stable Row order and reference closure.
- Descriptors do not send `original_path`. Artifact refs are fixed as `pixcode-artifact://share/<artifact_id>`.

Selection includes at least one terminal product turn. Each selected ID must have exactly one `turnHeader` whose state is not `running`. Any pagination revision/log epoch inconsistency must fail before preparation.

### Workflow Tool Display

`toolCall.display` supports `create_workflow`, `get_workflow_run`, `list_workflow_runs`, `eval_workflow_snippet`, `saved_workflow_list`, `list_models`, and `resume_workflow_run`. The client validates and copies the complete display with the formal `toolCallDisplaySchema`, and the server mirrors its nested objects, enums, optional fields, array upper bounds, and UTF-16 string lengths field by field; unknown types, unknown fields, and illegal values still reject. Images continue through existing artifact conversion, without opening inline Base64 or local URIs.

What is shared here is the display snapshot at tool execution time: the tool row must be terminal, while workflow status in the snapshot may still be `running` and does not require the background workflow to end. runId, in-graph site and stage IDs are snapshot data, not execution authorization for the share end; no real-time workflowRuns state is published and no run, resume, or subscription action is added. The share page reuses existing workflow display components: Create/Amend static stage graph and compile diagnostics, Get run summary/stages/subagents/logs, List run inventory, Eval diagnostics/results, Saved workflow inventory, and Resume result explanation. Display represents only the snapshot at tool-call time; no local file, session, edit, run, or resume callback is injected. Historical rows lacking display use the generic tool card; ListModels uses the shared model catalog renderer. The import end retains display and schema_version remains 1. It is readable and expandable on desktop/mobile, light/dark themes, and Chinese/English; narrow-screen card headers may wrap, workflow names must not be squeezed invisible by status, and the page does not request Desktop host services.

Acceptance: all 7 display types project completely, server confirm validation and import decoding pass; nested unknown fields, type/enum errors, out-of-bounds arrays/strings/integers, and explicit null fail, with errors containing row and nested field paths; ordinary tools, image conversion, and share integrity validation do not regress. Both ends' tests use the same workflow display JSON samples. Browser acceptance SHARE-WF01 (pending): start `pnpm dev:web-share:test` and run `node packages/web/test/e2e/sharing/workflows/manual-review/pending/share-workflow.mjs`; the test intercepts the preview API and covers desktop/mobile, Chinese/English, PixCode Light/Dark basic display, expanded diagnostics, historical fallback, read-only behavior, and no horizontal overflow.

### Extensible Read-Only Content Blocks

Beyond `rows`, the public projection allows optional `content_blocks`, each block carrying `type`, independent `version`, public product-turn anchor, `fallback_row_id`, `captured_at`, and `resource_ids`. The first type is `workflow` v1: run graph and state, completion notifications, and six kinds of user artifacts. It is not a pass-through of real-time workflowRuns; after publishing it is an immutable snapshot. The publisher generates a summary Row of existing assistantText type that old readers can read; new readers replace the summary with a card only when the block is recognizable and renders successfully. Unknown or damaged blocks retain the summary without affecting same-round body text.

The server declares current capability through optional `content_block_versions: { workflow: 2 }`; version 1 remains compatible, and version 2 adds frozen text previews. When capability is absent, only the summary and allowed ordinary resources publish. `schema_version` remains 1. New block fields validate through a strict allow-list, resources must close within this manifest; blocks use independent `content_blocks_sha256`, and existing rows/artifact hashes are unchanged. Preview, continuation, and import archives all retain blocks, with integrity verified against wire original values before per-block decoding.

```text
Selected terminal rounds → Share Service → frozen read of original Agent journal events
                              → Same reducer generates run state and artifact versions
                              → Board entries at specified version bytes / cutoff sequence
                              → Public field projection + summary + upload → Server immutable snapshot
                                                           → Web / import read-only display
```

Workflow events are read paginated by `afterSequence`, with cross-page sequences strictly increasing; an empty unfinished page, duplicate cursor, read failure, or cumulative total over 20000 marks that run unavailable. Reading to `hasMore=false` forms an append-only prefix, and the last sequence is this cutoff point (not the first request time); continued appending is also subject to the total-count limit. Board pagination filters entries after that watermark, and files are read by the artifact version recorded by the reducer. Using conversation revision to impersonate the journal watermark is forbidden. A running background workflow does not block sharing completed product rounds; its card explicitly marks the share-time snapshot. When historical association or source data cannot be read, retain a summary with reason and do not fabricate success, zero counts, or an empty board. Unselected other conversations/subagent transcripts are not shared, and stop, resume, approval, or local directory operations are not enabled. Cards and boards reuse pure presentation components and algorithms, and the public bundle introduces no Desktop service/store.

Precheck and publishing use the same collector; publishing refreezes and does not reuse the previous precheck's runtime state. Files follow existing upload review; structured boards count toward payload limits with the block and participate in content review. Each new content type must declare public schema, collector, summary, resource policy, and read-only renderer; unknown types read only the summary and do not automatically execute plugin code.

Artifact download filenames use the extension corresponding to the source type; dots and version numbers in titles do not change file type. Only after text decoding and public schema validation all pass are content blocks, artifact rows, bytes, and resource budgets registered together; failed artifacts retain only a not-included note and do not enter the upload set. The synthesized workflow summary is for display only, and neither precheck nor publishing may treat its title or error text again as a workspace file reference. Real assistantText file discovery keeps original behavior.

Artifact URLs returned by the public API accept only HTTP(S). When a tool image lacks host read capability and a corresponding public resource, show static "Preview unavailable" and do not show Loading without an asynchronous task. Unknown HTTP errors are not classified as response-contract damage; a 403 without a business code follows the hidden-share not_found semantics, and known business codes take priority. Genuine success-response structure errors remain invalid_contract.

Acceptance SHARE-WF02: actual opening of complete run cards, completion cards, board/table/chart/metrics, Markdown, and files; selecting completed rounds, running snapshots, old-version summaries, resource closure/tampering, no Desktop dependency, and mobile/desktop, PixCode Light/Dark, Chinese/English layouts. Data not included in old shares can be filled only by republishing.

## Artifact Discovery and Upload

Share candidates include the current round's `userInput.attachments`, Assistant preview cards finally displayed in the current round, and embedded images in completed tool output. A formal `artifact` row is no longer an independent discovery source; only when it also forms a preview card does it enter sharing through the preview-card candidate.

Preview-card candidates must be uniformly generated by the shared candidate builder, with UI and Share Service using the same order, deduplication, and visible-count limits. Ordinary body-text `~/...` paths, Bash input/output, workspace scans, isolated `fileChanges`, and files that do not form preview cards are not candidates. `fileChanges` is used only for Markdown/HTML card active/reverted association and does not independently discover files.

Candidate files first undergo stat on their owning execution end, then the final visible card set is taken; nonexistent Assistant card files are treated as "card not displayed", do not enter sharing, and generate no warning. User-input attachments retain the attachment-nonexistent warning. PDF, Office, Markdown/HTML, video, and audio can all become preview candidates, but video/audio currently may enter only the "exists but type unsupported" warning and do not enter the uploadable artifact manifest. The same canonical path uploads only once.

Selection-stage precheck and publishing stage use the same criteria: files precheck says "will skip" must not upload at publishing, and files precheck allows must not fail at publishing for the same reason:

- For user-input attachments, both "whether changed" and the single-file limit are judged by the attachment's own byte count. When an attachment is saved as an artifact in data URL text, execution-end stat returns the decoded byte count, not the data URL text length (the latter is about 4/3 of the original file and would make all attachments falsely judged "changed before sharing" and near-limit attachments falsely judged over limit).
- Attachment types: no extension is unsupported, and missing MIME is `application/octet-stream`; the publishing stage no longer uploads them as `txt` / `text/plain`.
- When a visible, type-supported preview file exceeds the single-file limit, it is reported at precheck as a blocking item with filename and limit; when the same file appears in multiple rounds, every round reports it (deselecting only one round still fails). If the file grows at publishing and exceeds the limit, it likewise errors with filename.
- Artifact count and total-size limits are judged by the total files determined at precheck to upload: embedded images, user attachments passing checks, and visible supported preview files (deduplicated by canonical path). Workflow resources with separate publishing budgets are not counted, so precheck only undercounts and never falsely blocks.
- Count and total size are functions of the "currently selected rounds", not properties of one round. The Host returns `artifactBudget` in each round's precheck result: one item per file that round will upload (opaque dedup key + byte count) plus the two limits; these two aggregate blocking items are not written into per-round results. Like row count (`rowBudget`), the UI re-aggregates by currently selected rounds: merge by dedup key, compute count and total size, and generate a blocking item with actual value and limit when over limit. Dedup keys match publishing criteria: attachments by row and index, embedded images by source, preview files by canonical-path digest, with the same preview file referenced across rounds counted once. Thus old over-limit states disappear after deselecting rounds, and combined over-limit across batch-prechecked rounds can be found at selection stage. Old results without `artifactBudget` (or batches returned early due to other blocking items) do not participate in totals and only undercount.

```text
Check/uncheck ─► selected round set ─► per-round cache (turnFingerprint excludes selection)
                              │ rounds missing cache ─► preflight RPC ─► Host returns per-round issues + rowBudget + artifactBudget
                              ▼
               aggregateConversationShareBlockingIssues (recomputed on every selection change)
                 ├ rows: Σ rowBudget.count vs minimum limit
                 └ artifacts: artifactBudget.items deduplicated by key → count / total bytes vs minimum limit
```

```text
Formal attachment / assistant file references
                 |
                 v
    PreviewableArtifactCandidate (file preview candidate set)
                 |
       +---------+---------+
       |                   |
       v                   v
  UI preview card     Share Artifact Row
```

Files complete realpath containment, regular-file, type, size, and mtime validation on their owning execution end. Remote files enter Desktop temporary staging in chunks through `readFileRange`, computing SHA-256 while writing; before/after size/mtime changes, empty chunks, disconnects, or out-of-bounds all fail closed. After prepare, only staging's immutable bytes upload. Uploads are serial in stable manifest order, any failure does not confirm, and staging is cleaned in finally.

`userInput.attachments` are authorized for reading through the current Agent connection scope by `rowId + entityId + attachmentIndex`; the Renderer is not allowed to use an attachment path directly as a read target. Long-text pastes keep the existing `~/.pixcode/tmp/paste-attachments/<date>/<uuid>.txt` path handling and are not re-inlined into body text at send time; sharing reuses the same read path. When a file has been cleaned, reading fails, or bytes changed, skip only that attachment and show an `input_attachment_unavailable` warning in the publish-success state, without writing the invalid path into the public projection. Available attachments uniformly rewrite to `pixcode-artifact://share/<artifact_id>`, without inserting an extra `artifact` Row, closing directly through the manifest.

Share artifact types add `text`, corresponding to `txt` / `text/plain`; the server applies the same synchronous safety review as Markdown/HTML for UTF-8 text. The `text` type opens after client, server, and standalone share landing page upgrade in sync.

## UI State Machine

The top share button opens a non-modal popover anchored to the button (suggested width 360px, automatic edge avoidance), without a full-screen overlay or replacing the Composer. The popover shows title, a full-row share-scope button, permission, sensitive-information confirmation, and "Generate share link". The share-scope button merges summary, conversation icon, and right arrow; clicking the whole row opens the existing selection panel, and "Adjust" is no longer shown separately. During precheck (including stale), that button shows loading and "Checking share content…" without occupying another row; after checking completes it restores the scope summary with consistent button height. The precheck-issue entry uses a compact prompt (such as "Some content cannot be shared; view issues"), with detailed explanation retained in the popover after clicking. The prompt uses sm font size and left alignment, with a fixed 16px icon aligned to the first line; when wrapping in narrow windows text remains left-aligned. The scope arrow and permission dropdown arrow are uniformly 14px with 8px right padding; diagnostic details and repair actions retain existing entries. The popover main title uses text-ui-lg, field labels text-ui-base, and auxiliary explanations keep secondary font size. The popover uses 12px compact padding and field spacing, with input, scope button, and permission selection sharing lg control specs; the bottom generate-share-link primary button alone uses 40px height with text-ui-base text, while form controls above remain 32px. Sensitive-information confirmation uses no card background, border, or orange side line, presenting as an ordinary checkbox with secondary explanation. Confirmation copy, publishing-stage names, diagnostic body text, success-page fields, and links use text-ui-base; explanations, precheck prompts, and auxiliary actions use text-ui-sm without dropping auxiliary explanations to text-ui-xs; the main popover title keeps the confirmed text-ui-lg. The check-scope popover reuses shared Popover default offset, border, and shadow, using 12px padding, base body text, and sm grouping/explanations, without adding a pointed corner, divider line, orange dot, or independent background-color footer. On open it focuses the popover without automatically selecting the title. All completed rounds are selected by default, and permission defaults to public_importable. Running rounds cannot be selected, and the share title does not modify the task title.

```text
Top share → share settings popover → generate → collecting → uploading → checking → published / failed
                    │
                    └ Adjust → existing left selection panel (temporary checks)
                                  ├ Confirm → write back scope, close selection panel
                                  └ Cancel → discard temporary checks, close selection panel
```

ConversationShareSelectionStore uniquely holds confirmed scope, temporary checks, popover visibility, and publishing state by sessionId. Popover visibility is expressed by `open`, and scope editing by `pendingExcludedRowIds != null`; old scope/stage/view or global dropdown state is no longer maintained. Body text serves only positioning display, while checking and select-all are uniformly handled by the scope panel's transaction commands; `ConversationSharePreflightStatus` shows only issues and retry/whole-round removal actions, without retaining old next-step and batch-selection controls. "Adjust" copies confirmed scope to temporary selection; per-round checking uses productTurnId as identity, and multiple queries in the same round change together. The selection panel reuses existing question/reply summaries; clicking a list item (text, summary, or blank area) and the checkbox both toggle temporary selection; the independent positioning button on the right only jumps in body text without changing checks. Keyboard Enter/Space can toggle text buttons, and the positioning button can focus independently; running entries cannot be checked but can still be positioned. Share settings and the selection panel avoid each other by actual horizontal boundaries, without substituting conversation-container width thresholds for overlap judgment. In a 1024×768 desktop window with the sidebar expanded, when the two panels intersect horizontally, the selection panel goes below settings with an 8px gap; the list can scroll and positioning, cancel, and confirm are clickable. Wide windows restore side-by-side layout, with the same behavior in light/dark themes. Selection-panel rows uniformly use 8px vertical padding and 4px title-summary spacing, removing special first-item indentation; titles are base regular weight and summaries sm. The Checkbox is vertically centered with the first prompt line, and message and prompt are left-aligned. The selector is 320px wide and no wider than viewport minus 16px in narrow windows; prompt stays one line, message at most two lines truncated. The scroll viewport uses 32px opacity mask fades at top and bottom: shown only when content remains in that direction and removed at top/bottom; no fade when there is no overflow. The mask does not apply to the scrollbar or bottom action area. The top fixed select-all Checkbox is left-aligned with list Checkboxes: all-selected, none-selected, and half-selected states; clicking half-selected completes select-all, clicking all-selected clears, operating only completed selectable rows. Batch changes write only the current selection draft, take effect after confirm, and cancel rolls back; disabled when no selectable rows exist.

The panel uses a three-layer structure: top select-all, middle scrolling list, bottom status and actions. The bottom shows selected round count by default; when over limit it is replaced by warning-colored "N rows over limit" and confirm is disabled. During precheck it shows checking status and disables confirm; empty selection also disables confirm. Row count and limit come from existing service precheck, without hardcoding 500 or treating round count as row count.

Data path: check → selection store pendingExcludedRowIds draft → reuse per-round cache/precheck → aggregate row count → panel state. Confirm saves the draft; cancel discards the draft and restores the original selection's precheck; when no draft exists, use the confirmed selection. Workspace/session isolation and expired-response handling are retained. Acceptance covers select-all/half/empty, recovery after deselecting from over-limit, cancel rollback, confirm disabled while checking, and desktop/narrow windows and light/dark themes. Checking is expressed by the shared Checkbox; unchecked body text remains readable, with only running disabled items weakened; hover uses a uniform light background. The bottom fixedly shows "N rounds selected", "Cancel", and "Confirm", with sm count, uniform 32px buttons, and internal list scrolling; confirm is disabled when no round is selected. Only after confirm does the popover count update; cancel retains original scope and sensitive-information check, and scope changes reset the sensitive-information check after confirm. During adjustment the popover remains visible and generate is disabled; no second-level page, collapsible list, or selector is added.

Clicking outside both panels or pressing Esc first cancels temporary selection and closes only the selection panel; clicking outside again or pressing Esc collapses the popover. Clicking body-text positioning, the popover, and its permission/diagnostic popovers does not mistakenly close the selection panel. Collapsing the popover retains the current session draft, restored on reopen. Switching sessions must not cross-use selection, title, permission, publishing progress, or success results.

Before publishing, generation is forbidden when the title is empty, no content is selected, scope adjustment is in progress, or precheck has not passed. When sensitive information is unconfirmed, clicking generate only positions and focuses the checkbox, shows confirmation copy in warning color, and shakes the checkbox and copy row left-right slightly once (280ms, max 4px). It does not change background color or checkbox border and does not auto-publish; repeated clicks restart the animation without stacking, and checking or unmounting cancels immediately. With reduced motion enabled, only warning color remains. After checking, copy immediately returns to normal color and generate must still be clicked again. When the confirmation item is already visible it does not scroll; when positioning is needed, only the popover body scrolls, with the outer page and fixed bottom button stable. During publishing, modification and closing are locked; failure shows reason, diagnostics, and retry in place and retains the draft. The generating popover keeps 12px spacing and shows at most two lines of task title, a thin progress bar, and a three-step stage list; auxiliary progress explanation shows only for the current stage, current-stage progress (such as upload count) is primary information in text-ui-base, and the bottom round/permission summary uses text-ui-sm. Font size scales with interface settings while icon size remains unchanged. In-progress icons spin, completed states check, and pending states weaken. Duplicate top progress copy and the inoperable bottom generate button are removed, retaining the round/permission summary; after failure the retry entry returns. Success shows read-only title, real link, copy link, and browser view in place; after copying it briefly shows copied and the popover remains. The success popover removes duplicate explanation and the "Share title" label, with task title at most two lines; the link box is 32px and retains select-to-copy. Padding is uniformly 12px, the bottom divider is removed; the two actions are equal width and 40px high, browser view is secondary and copy link primary, with success icon and title center-aligned. After closing following success and clicking top share again, a new share-settings round starts: title and permission are retained, scope restores to all current completed rounds, the previous success link, diagnostics, progress, and publishing attempt are cleared, and sensitive-information confirmation resets to unchecked; content can be readjusted and generated again. A draft not successfully published still restores original settings after closing, and failure retry still reuses the original attempt. A new round resets only local state and does not revoke the old link. State ownership remains ConversationShareSelectionStore: published → closeShare (collapse) → openShare (new configuration) → publish (new attempt). Skipped files retain non-blocking warnings. Without a real confirm success result, no link may be shown.

The popover body scrolls independently and the generate button remains visible; selection-panel bottom buttons likewise cannot be squeezed out by the list. When narrow windows cannot accommodate side-by-side layout, during adjustment the settings popover height is limited and the selection panel avoids below it, with both panels retaining original actions. It is compatible with narrow windows, PixCode Light/Dark, and Chinese/English. Mobile remote and ordinary Web still provide no share entry, and Desktop continuous and mobile replayable permission/recovery boundaries are unchanged; publishing API, Host authority, and idempotent retry mechanisms are unchanged.

Acceptance SHARE34: open/collapse retains draft; temporary adjustment selection does not change confirmed scope; cancel rollback, confirm effect, and empty-selection disabled; text positioning does not close the panel; Esc/outside click closes layer by layer; running rounds cannot be selected; publishing lock, failure retry, success copy; cross-session isolation. Browser component integration cases remain in manual-review/pending and are not treated as real Desktop publishing or mobile remote-control tests.

Selection-stage `SharePreflight` is an independent read-only check; it does not upload files, read complete attachment content, or change the selection draft. It binds current `sessionId`, `workspaceIdentity/workspacePath`, `remoteSessionId`, selection, rows `revision/logEpoch`, capabilities fingerprint, and candidate fingerprint; after selection, candidate set, file-change state, or session watermark changes, old results must be marked stale.

Precheck results divide into four classes:

- **Blocking**: selection invalid, missing product turn, round/body/tool/subagent/compact/goal verification still running, local or inline URL, unclosed artifact reference, stale watermark, known capacity over limit, or no shareable content. Blocking items display in share settings and do not allow link generation.
- **Skippable**: existing but unsupported preview-card files, and user-input attachments explicitly nonexistent or changed. Continuation is allowed; at publishing the corresponding files are skipped and warnings show in the success state.
- **Card disappeared**: an Assistant preview candidate does not exist at stat time and is treated as a card the UI does not display; it does not enter sharing and generates no warning.
- **Deferred confirmation**: insufficient permission, remote disconnect, stat timeout, and other situations that cannot prove a file does not exist. Selection stage only prompts "will be confirmed again at publish time", and publishing stage uses actual read results.

Classification must use protocol-side stable fault codes (`PIXCODE_ATTACHMENT_FAULT_CODES`), not match error text. `conversationAttachmentStat` is a metadata-only probe whose `totalBytes` upper bound (`attachmentStatMaxBytes`) and byte-carrying read-channel upper bound (`attachmentPreviewMaxBytes`) are two independent boundaries: stat must be able to express a real file size beyond transfer capability, otherwise the determinate blocking item "known capacity over limit" would degrade into "deferred confirmation" and publishing would silently drop attachments. Type judgment comes before volume judgment—an unsupported type never uploads, its volume is unrelated to sharing, and it should not escalate into blocking.

- **Silent removal**: `forkNotice`, `forkCreated`, `checkpointRestored`, and other completed internal markers that cannot be expressed in a linear public timeline are deleted directly from the public projection, generating no warning, not counting toward skipped count, and not requiring the user to deselect rounds. Only if the whole selection has no other shareable content after silent removal does it block as "no shareable content".

The share popover shows `checking` state during precheck; blocking items show the specific round and a "Deselect this round" action (removing the whole round by the issue's `productTurnId`, with `turnOrdinal` only for display copy—the two numbering criteria differ, and reverse-looking up the catalog by ordinal would deselect the wrong round); when skippable files exist, the action row shows the skip count. Confirm and publishing stages must still reuse the same validation and recheck revision/log epoch, file stat, size, and SHA-256, preventing race changes to files or sessions after precheck.

Precheck results are cached by the current share flow's renderer-local owner per `productTurnId`, rather than repeatedly checking the whole selection. On first opening the share popover, only currently unhit rounds are batch-checked; later added selections check only newly added unhit rounds. Deselecting checked rounds, reselecting checked rounds, and confirming scope only read cache without reissuing preflight RPC. Cache binds `workspaceKey`, `remoteSessionId`, `sessionId`, `productTurnId`, rows revision/log epoch, turn/candidate fingerprint, fileChanges state, and capabilities fingerprint; when current-round content, candidate set, file-change state, or capabilities change, only affected rounds invalidate. Cache does not enter the database or conversation snapshot and is cleaned on cancel/complete share or session/workspace switch.

Share popover interaction belongs to the managed module `packages/ui/src/conversation-share-interaction/`. The module provides the popover, precheck prompts, scope transaction actions, and precheck request/response handlers; callers access it through registered entries. The selection store still exclusively owns scope drafts, SessionPane still exclusively owns precheck cache and publishing state, and the module adds no persistence or independent business state. Mobile remote control adds no share entry.

Precheck response-handling exceptions must also end checking: rounds unhit by the current request receive a retryable transport blocking item, selection is retained, generation is forbidden, and issue details provide "Recheck". Exception logs are recorded separately from server failure logs. Only after all response entries build successfully may metadata and cache commit, avoiding a failed response's capabilities fingerprint immediately invalidating recovery results; expired requests write no state. State order: `checking → ready (blocking) → recheck → checking → ready (success or blocking)`.

## Share Validity Period and Share Management

For the server contract, see section 17 of pixcode-server `docs/conversation-sharing-design.md`. This section constrains client and Web.

### Selecting Validity Period at Publishing

```text
Target Host / Source Server (same authority as publishing)
  capabilities { ttl_ms, min_ttl_ms?, max_ttl_ms? }
        │  preflight result carries ttlOptions (same capabilities)
        ▼
SessionPane precheck metadata (ref, resets with scope)
        │
        ▼
Share popover "Validity period" selection ── writes selection store draft ttlMs (by sessionId)
        │
        ▼
publish({ …, ttlMs }) → service layer validates against current capabilities → prepare { ttl_ms }
```

- The sole data source for the validity-period range is the precheck result's `ttlOptions`. Precheck and publishing execute on the same Host or Source Server, so R3 remote sharing reads the range of the server connected to the remote account. The UI does not separately call `getCapabilities()`.
- Options are the values among 1 hour, 1 day, 7 days, and 30 days that fall within `[min, max]`, plus the server default, in ascending duration order. The server default is selected by default (currently 7 days). When the server returns no `min_ttl_ms/max_ttl_ms`, the control is not shown and `ttl_ms` is not sent, matching old-version behavior.
- Draft `ttlMs` is at the same level as permission: isolated by sessionId; retained on collapse/reopen and when starting a new share round; participates in the publishing attempt key, generating a new clientRequestId after changes. `null` means use the server default.
- At publishing, the service layer validates again with current capabilities: when `ttlMs` is out of range or the server declares no range, it throws `feature_disabled` and does not silently use the default.
- The control sits below permission selection and reuses the permission selection's Select specs, label font size, and 32px control height.

### Revocation Error Code

- Business code `3218` (HTTP 410) maps to error type `revoked`.
- The Web landing page shows "Share revoked" without retry. Import shows synonymous prompt.
- Publishing or idempotent retry encountering `3218` is handled the same as `3211/3212`: clear the old attempt and prompt to regenerate the link.

### Share Management Page

Entries: `/share/manage` (English) and `/cn/share/manage` (Chinese), matched by the same web-share SPA before parsing share codes. nginx already has SPA fallback for `/share/` and `/cn/share/`, requiring no new location. When signed in, the landing page shows a "Manage my shares" entry in the metadata row, with the top bar unchanged.

```text
ConversationShareManagePage (sole state owner within the page)
  ├─ no token ─────────────► login selection page (two providers) → OAuth returns to management page
  ├─ GET /shares/mine ─────► items[], nextCursor
  ├─ GET /shares/capabilities ─► validity-period options (independent of first-screen list, does not block list, fetched once)
  │     └─ Load more ───────► GET /shares/mine?cursor=nextCursor, append deduplicated by share_id
  └─ Row actions (serial within same row; disable that row's actions while in progress)
        PATCH / revoke / restore ─► replace that row with response item
        DELETE ──────────────────► remove that row
        Failure ────────────────────► inline row error; 3211/3212 removes that row from list
```

- The server response is the sole source of truth. No optimistic updates are made and expiration state is not computed client-side; rows show remaining time only by `expires_at`.
- The list is one card with divider lines between rows, each row a compact three-line structure:

  ```text
  Title (single-line truncation)                              [Active / Revoked]
  Visibility scope · Import permission (shown only for "View with link") · Remaining time
  Creation time                                       [Copy] [Open] [⋯]
  ```

  - Remaining time displays by `expires_at - render time`: at least 1 day shows "N days remaining", at least 1 hour shows "N hours remaining", otherwise "Less than 1 hour". Hover shows the full expiration time. It is display-only and does not determine expiration.
  - Copy link and Open are icon buttons with `aria-label` and hover tooltips.
  - The "⋯" more menu lays out groups flat with divider lines between groups: visibility scope (single-select), import permission (single-select; disabled for self-only), validity period (from now) (submits immediately after selection), and revoke/restore and delete (danger style). No submenus are used because submenus would overflow the viewport at 320px.
  - The top bar uses the same brand combination as the share landing page: on the left a 32px app icon + wordmark (reusing the landing page's `ShareBrandMark`), after 16px spacing the `text-ui-lg` page title "My Shares" (single-line truncation), and on the right a theme button. The top bar and list use the same content width. The list is paginated and the server returns no total, so no share total is shown.

    ```text
    [■P PIXCODE]  My Shares ………………………………………… [☾]
    ```

- Visibility scope: "Self only" or "View with link". Import permission: "View only" or "Can import and continue". Mapping to `access_mode`: private → `private`; link + view only → `public_readonly`; link + importable → `public_importable`. When "Self only" is selected, the import-permission control is disabled; changing from "Self only" to "View with link" first sets "View only", and the user then opens import as needed.
- Secondary confirmation: changing from "Self only" to "View with link", revoke, and delete all show confirmation dialogs. Delete copy explains it is unrecoverable; revoke copy explains already-issued short-lived download links and already-imported copies are unaffected.
- Validity period: recalculated from the current time, submitting `ttl_ms`. Options follow the publishing-end rules: values among 1 hour / 1 day / 7 days / 30 days within the server `[min_ttl_ms, max_ttl_ms]`, plus the server default. The management page has no precheck, so it requests `GET /shares/capabilities` once when loading the first screen as the range source. That request is independent of the list and does not block it; the validity-period group is not shown before it returns, and if the login token has changed by return time the result is discarded. When the server declares no range or that request fails, the validity-period group is not shown, without affecting the list or other actions; when that request returns 401, it returns to the login page like the list.
- Pagination: 20 per page, with "Load more" at the bottom, hidden when there is no next page.
- On 401 or token invalidation, clear login state and return to the login page, consistent with the landing page.
- The first-screen list and validity-period requests run in parallel. When either request returns 401 first, the page returns to the login page and clears login state; the other late response (success or failure) is discarded entirely and cannot change the page back to the list or an error page. The criterion matches the validity-period request: at response return, the current token is no longer the token at request time.
- Compatible with Chinese/English, 320px mobile and desktop viewports, and PixCode Light / PixCode Dark.

Acceptance case SHARE-MG01 (pending): after starting `pnpm dev:web-share:mock`, run `node packages/web/test/e2e/sharing/content/manual-review/pending/share-manage.mjs`. Coverage: signed-out shows login page → list after login → load more → validity-period menu contains only options within the server range (mock cap 7 days, no 30 days; with `?mockTtlDelayMs` simulating a slow response the list appears normally and the group appears after return) → when the validity-period request returns 401 first and the list succeeds late (`?mockTtlAuthFail=1&mockListDelayMs=N`), the page stays on the login page without showing the list → change validity period from the more menu → confirmation and cancel for private-to-public → import permission disabled while private → state change and restore after revoke confirmation → removal after delete confirmation; Chinese/English, 320px/1280px, light/dark themes, and no horizontal overflow.

### Source Session (source_session_id)

At publishing, the source session ID is given to the server, and the management list uses it to provide "Jump to conversation". For the server contract, see section 17 of pixcode-server `docs/conversation-sharing-design.md`.

```text
SessionPane(sessionId) ─publish─► services ─prepare{…, source_session_id: sessionId}─► pixcode-server
                                                       preparation → confirm → share.source_session_id
GET /shares/mine ─► items[{…, source_session_id?}]   (returned only in management API; public preview/continuation do not return it)
```

- Only the opaque session ID uploads, not workspace path or workspaceIdentity. The server clears this field during expiration cleanup.
- `source_session_id` participates in idempotency comparison: the same `client_request_id` with a different source is a conflict. Retries from the same session keep the same value and do not affect existing attempts.
- R3 remote publishing likewise uploads the remote session ID. The Desktop local index does not contain it, so no jump is shown.
- An old server ignores this field and returned list items do not carry it, so the client shows no jump.

### Settings-Page Share Management (Desktop)

Entry: Settings → Data & Statistics → Share Management (after archive management). Shown only on Desktop; Web and mobile remote control continue using `/share/manage`.

```text
SettingsShareManagement (sole state owner within the page; server response is the sole source of truth)
  ├─ base services.conversationShareService (local Host, Desktop signed-in account JWT)
  │     listManagedShares({cursor?}) ─► GET /shares/mine
  │     revokeManagedShare / restoreManagedShare / deleteManagedShare ─► /shares/mine/{id}*
  ├─ Resolve jump targets (once after each page load)
  │     windowControllerService.listTaskList({workspaceScopes:"host", kind:"all", taskIds})
  │       └─ hit ─► {workspacePath, workspaceIdentity?, taskId}; miss ─► show no jump
  └─ Jump ─► onOpenTask ─► same navigation as automation "Open conversation" (fail-closed + toast when remote tab is not open)
```

- Read-only: no modification of visibility scope, import permission, or validity period is provided. List rows show the same summary as Web (visibility scope · import permission · remaining time), under the same rules as above.
- Row actions: copy link, open (open share page in browser), jump to conversation (shown only on resolution hit), stop sharing or restore in the "⋯" menu, and delete. App copy uses "Stop sharing", corresponding to server revoke; status shows "Active / Stopped".
- Both stop sharing and delete show confirmation dialogs with copy semantics matching Web.
- Row actions are serial within a row with no optimistic updates: revoke/restore replace the row with the response item, DELETE removes the row; `not_found`/`expired` remove from the list with a prompt; other failures show inline row errors.
- Signed out: show a login prompt and login button (reusing settings-page `onLogin`), reloading after login.
- Signed in but the request returns `authentication_required`: server 401 is handled by the Host global login-invalidation flow (`auth:pixcode-jwt-invalid` → Root clears user and shows re-login), and the page enters the signed-out branch accordingly. When the global flow does not trigger (for example, no token can be obtained locally, or the 401 belongs to already-replaced old credentials), the page shows a login prompt and "Retry" button; clicking reloads the first screen.
- Signed in but the first list request returns HTTP 404 (`not_found`): the server does not expose the conversation-share collection. The page shows "Sharing is not available" with an explanation and "Retry" instead of the generic load-failure message; a later server deployment can recover without restarting the app.
- "Load more" and row-action responses write back only to the same list generation at initiation; after first-screen reload or authentication invalidation, old requests' successes and failures are all discarded.
- Pagination is 20 per page with "Load more" at the bottom. Jump resolution queries only this page's new items' `source_session_id` and does not resident-subscribe to the task list.
- Jump resolution reads only existing rows in the Host local index (excluding deleted ones) and writes no session fields.
- Compatible with Chinese/English and PixCode Light / PixCode Dark; follows DESIGN.md settings-page content-area specs.

Acceptance case SHARE-MG02 (desktop E2E): follows SHARE18 in `packages/desktop/test/e2e/conversation-session/sharing/conversation-session-share-publish-import.test.ts`, reusing its truly published session A share; the mock share server additionally preseeds "other-device session" and "no source" shares (test-only `POST /shares/__e2e/seed-managed`). Coverage: on entering settings-page share management, the first list request's authentication is invalidated (injected by `POST /shares/__e2e/fail-next-manage`, without the global login-invalidation flow) → shows "Retry" → after retry the list loads → local session A's share shows jump while the two preseeded ones do not → no permission or validity-period controls appear → after stop-sharing confirmation the state becomes stopped and public preview returns 410, and after restore it is accessible again → removal after delete confirmation → clicking jump in session B leaves the settings page and switches to session A.

## Publishing Error Detail Contract

Publishing failure must not show only the first error or a context-free Toast. Before prepare, the Host must run one SharePreflight and on failure return at most 5 sanitized `issues`; excess returns only a count. Each issue may include round ordinal, filename (basename only), artifact type, extension, MIME, actual value, and capability limit, and must not include absolute paths, URLs, file content, hashes, Tokens, or internal persistence IDs.

Structural issues subdivide at least into running turn, streaming row, active tool call, active subtask, running compact/goal verification, user-input attachment, local/inline URL, unclosed artifact reference, and stale revision. Completed fork/checkpoint internal markers are not user-actionable errors and must be silently removed; embedded tool images follow the artifact conversion rules below. Blocking items merge by same round for display and provide an action to deselect that round. Artifact allow-list issues must show filename, actual type/extension/MIME, and formats allowed by current capabilities; Markdown's `html + text/markdown` combination and HTML's `html + text/html` combination must be distinguished.

Row count, artifact count, single-file size, total artifact size, and JSON payload size must report both actual values and limits and cannot uniformly degrade to "exceeds share limit". Network, upload, and safety-check errors must mark the failure stage; if the server returns no locatable information, show only stable error type, stage, and safe retry advice, without displaying raw server text.

HTTP error classification prioritizes fault source: 5xx non-JSON error pages returned by gateways/load balancers (502/504 HTML) are infrastructure faults and must classify as `service_unavailable`, distinct from the network class with no response received, and must not classify as `invalid_contract` because the body cannot parse (the latter means the server violated the API contract and would mislead troubleshooting and user prompts). Artifact upload is a large transfer the user actively waits for; single-request timeout widens dynamically by artifact byte count (minimum-bandwidth estimate) and cannot reuse ordinary JSON requests' default timeout; timeout-widening rules outside confirm share the same source.

The share dock retains its open state, publishing failure remains in the publishing-state dock, and scrollable error details display inline below progress information; publishing failure no longer shows a top error Toast. The error state retains "Adjust", popover close, and "Retry generating link"; after the user changes selection, title, or permission, old details clear. When the server has deterministically rejected content (3205/3207/3208/3209/3216), retrying as-is necessarily gets the same result: "Retry generating link" is grayed out, with a bottom prompt to first deselect problem rounds or adjust selection; deselecting that round, adjusting selection, or closing the error prompt restores availability. Network, 5xx, rate limiting, 3210, and similar remain directly retryable. All detail copy must support Chinese/English, light/dark themes, and narrow-screen layouts.

Publishing, import, and Web preview share business-code and HTTP-status classification: 3216 prompts that content did not pass safety checks and content must be adjusted; 3217 prompts that the safety-check service is temporarily unavailable and to retry later; generic 5xx prompts that the share service is temporarily unavailable. Raw numeric codes must be retained, including unknown business codes. Empty 401/429 responses prompt login and retry later respectively, and HTML error pages are also judged by HTTP status. 3211/3212, and 3210 with rule `preparation_state_invalid`, prompt regenerating the link at publishing stage and clear the old attempt to generate a new request ID; import 3211/3212/3214 and unsupported versions provide no as-is retry, prompting respectively to check link or account, have the sharer regenerate, read-only shares cannot import, and update PixCode. 3210 does not assert file loss and uniformly prompts that upload did not complete or share state changed. 3215 keeps existing bounded serial polling, preferring valid Retry-After-Ms.

Server validation-failure data accepts only bounded rule/path/field/row_index/row_kind/artifact_id/actual/limit structural fields, ignoring raw content and other fields; invalid diagnostic fields do not affect error classification. The main prompt keeps one sentence of reason and next step, with technical location in error details.

When artifact upload and confirm are business-rejected by the server, the Host completes location with locally known information before handing it to the UI: `artifact_id` (or the currently uploading artifact when an old server returns none) reverse-looks-up filename, type, and owning round; `row_index` points to rows sent to confirm and reverse-looks-up the owning round. Completed issues carry `productTurnId`, and the UI shows "Deselect this round". Rule-to-issue mapping groups by user-actionable operations, with vocabulary following server rules:

| Server rule                                                                                                                                                     | issue                          | Prompted next step                                                     |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------------- |
| `base64_key`, `nonshare_artifact_uri`, `nonshare_artifact_reference`                                                                                            | `unsafe_url`                   | Deselect that round                                                    |
| `node_repl_images_display`                                                                                                                                      | `inline_tool_image`            | Deselect that round                                                    |
| `unknown_row_key`, `unknown_object_key`, `unknown_row_kind`, `unknown_marker_type`, `unknown_display_kind`, `field_type`                                        | `unsupported_content`          | Update PixCode or deselect that round                                  |
| `row_turn_not_selected`, `turn_header_count_mismatch`, `row_id_not_increasing`, `integrity_mismatch`, `artifact_row_descriptor_mismatch`                        | `stale_conversation`           | Return to selection and retry                                          |
| `field_invalid`, `explicit_null`, `duplicate`, `row_decode_failed`, `integrity_compute_failed`, `non_visible_row`, `invalid_entity_id`, `artifact_ref_mismatch` | `invalid_conversation`         | Deselect problem rounds; if it still fails, copy request-id and report |
| `artifact_type_not_allowed`                                                                                                                                     | `artifact_type_rejected`       | Deselect that round                                                    |
| `image_format_mismatch`                                                                                                                                         | `artifact_format_mismatch`     | Correct the extension or re-export                                     |
| `image_dimensions_exceeded`                                                                                                                                     | `artifact_dimensions_exceeded` | Shrink the image (single side ≤ 8192 pixels)                           |
| `image_corrupted`, `office_structure_invalid`, `pdf_structure_invalid`                                                                                          | `artifact_corrupted`           | Re-export the file                                                     |
| `text_encoding_invalid`                                                                                                                                         | `artifact_encoding_invalid`    | Convert to UTF-8                                                       |
| `artifact_size_limit`, `artifact_count_limit`, `artifact_total_size_limit`, `payload_size_limit`, `rows_limit`, `content_blocks_limit`                          | Same-named issue               | Show actual value and limit; reduce selection                          |
| `artifact_size_mismatch`, `artifact_sha256_mismatch`, `artifact_descriptor_conflict`                                                                            | `artifact_changed`             | File changed; regenerate and retry                                     |
| `preparation_state_invalid`                                                                                                                                     | `preparation_stale`            | Regenerate link (new request ID)                                       |
| `artifact_upload_missing`                                                                                                                                       | `artifact_upload_missing`      | Retry                                                                  |
| `safety_rejected_conversation`                                                                                                                                  | `conversation_safety_rejected` | Reduce or adjust selected rounds                                       |
| `safety_rejected_artifact`                                                                                                                                      | `artifact_safety_rejected`     | Deselect that round or remove that file                                |

When rule is missing or unrecognized locally: if a file can be located, fall back by error code to that file's generic issue (3205/3207 cannot upload, 3208 type unsupported, 3209 single file over limit, 3210 upload incomplete, 3216 failed safety check); if only a row can be located, fall back to `invalid_conversation`; if neither can be located, keep the single-sentence prompt by error code. Transport errors such as network, 5xx, rate limiting, and login are not completed.

Location needed by issue copy determines whether an issue can be generated; it cannot produce "round —'s —":

| Location requirement | issue                                                                                                                                                                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| File + round         | `artifact_type_rejected`, `artifact_format_mismatch`, `artifact_dimensions_exceeded`, `artifact_corrupted`, `artifact_encoding_invalid`, `artifact_upload_rejected`, `artifact_safety_rejected`, `artifact_size_limit`, `artifact_changed` |
| Round                | `unsafe_url`, `inline_tool_image`, `unsupported_content`                                                                                                                                                                                   |
| None                 | Others (such as `stale_conversation`, `invalid_conversation`, aggregate limits, `preparation_stale`, `artifact_upload_missing`)                                                                                                            |

When location is unsatisfied (for example, an old server returns 3216 `safety_rejected_artifact` at confirm stage without `artifact_id`), no issue is generated and the single-sentence prompt by error code is kept. The upload-stage fallback of "take the currently uploading artifact" applies only to file-class issues and missing/unknown rules; non-file rules such as `preparation_state_invalid` and `artifact_count_limit` are not pinned to the current file and do not show "Deselect this round".

When a rate-limit response (3002 or HTTP 429, including non-JSON gateway 429) carries valid Retry-After-Ms / Retry-After, the single-sentence prompt states the wait seconds needed; values over 10 minutes are not shown and keep "please try again later".

Acceptance case SHARE-E2E-04 (desktop E2E): follows SHARE25 in `conversation-session-share-publish-import.test.ts`. The session contains one plain-text round and one PDF preview-card round; the mock share server uses test-only `POST /shares/__e2e/fail-next-upload` to make the next upload return 3208 `pdf_structure_invalid` (mock automatically adds `artifact_id`). Assert error details contain the PDF filename and "damaged or incomplete format", "Retry generating link" is grayed out with a prompt to first deselect problem rounds; after clicking "Deselect this round", the error clears, the button recovers, and republishing succeeds.

Acceptance case SHARE-E2E-05 (desktop E2E): in the same file after SHARE-E2E-04, with a self-built session (one plain-text round, one PDF preview-card round). The mock share server uses test-only `POST /shares/__e2e/capabilities` to temporarily set `max_artifact_count` to 0. With all selected, precheck shows "artifact count is 1, exceeding limit 0" and "Generate link" is unavailable; after deselecting the PDF round in the scope panel, blocking lifts immediately without reissuing precheck and the button becomes available; reselecting the PDF round makes the blocking item reappear by current selection. The case restores default capabilities at the end.

Server request ID preferentially takes x-request-id, or a valid response logid when missing; client request ID must not substitute. Web error pages likewise provide HTTP/code/server request ID details, and import-failure logs retain these fields for location.

```text
HTTP response → shared classification/diagnostic validation → Host or Web client error
                                 ├─ 3215 → original confirm owner bounded serial polling
                                 └─ terminal → original UI error state → reason/action + on-demand diagnostic details
                                      └─ 3211/3212 → UI clears invalidated attempt → manual retry generates new request ID
```

The server `x-request-id` in error details does not display inline in the error dock by default; at the end of error guidance copy there is a click-only error-details button that, when clicked, shows and copies a valid server request-id through an upward Popover. When no HTTP response request-id exists, the entry remains, showing a stable missing prompt in the Popover without a copy action; a client-generated request-header ID must not impersonate a server ID. Multiple issues share one details entry without repeating request-id after each issue. The error button shares the same content column as error copy, uses a 24px click area and semantic destructive color, and must support keyboard triggering, Esc/outside-click close, narrow-screen collision adjustment, and light/dark themes. Cancelling the scope panel discards the pending draft and retains confirmed scope, title, permission, and error draft; clicking the popover scope button again starts a new edit transaction. Body-text positioning does not close the panel.

When the error-detail card has only one actionable copy item, it uses a compact single-line layout: copy, error-details button, and "Close" action are vertically centered with consistent top/bottom padding, using smaller `p-2` and narrowing card-to-action-bar spacing to `mb-2`; only with multiple issues does it restore the extra spacing lists need, avoiding unnecessary blank space at the bottom of single-line error prompts.

The user must explicitly confirm the system will not automatically identify sensitive information. The panel cannot close during publishing. A real `share_url` displays only after confirm succeeds; demo URLs or simulated loading must not be used. Retrying with the same title, permission, selection, and content reuses clientRequestId, and input changes generate a new ID.

Publishing failure must show actionable prompts by stable error kind and cannot uniformly degrade to "please retry". The target Host executing sharing records `operationId`, stage, kind, HTTP status/code, and safe counts; proactive rejections such as Server Remote record explicit reasons. Logs must not include JWT, Signed URL, Rows body text, filenames, or absolute paths. Public-projection and artifact-staging failures also record stable `reasonCode` (such as `input_attachment`, `running_turn`, `artifact_changed`, `unsafe_url`) and safe `rowKind/rowId/artifactType/phase` diagnostic fields; the UI prompts next actions by reasonCode without showing underlying raw error text.

When a successful HTTP response fails to parse, the HTTP client records `responseFormat` (`invalid_json` or `schema_mismatch`), response byte count, API path, request ID, and safe field paths and types for at most 10 validation issues; it does not record raw responses, field values, or validator raw error messages. Unknown dynamic field names are hidden with placeholders. The UI explains PixCode cannot read the share service's return result, guides retrying later, and on persistent failure copying the request ID through error details to contact support; it does not describe HTTP 200 as publishing success.

## Import and Continuing Work

The Web CTA uses `pixcode://share/import?code=<share_code>`, and the deep link may carry only the share code. The main process only parses, caches, and delivers intent; the Renderer does not pre-block by local login state and uniformly calls the Host import service, with the continuation API returning the final access judgment. Share deep-link target-window resolution matches other deep links and must use the caller-injected `resolveApplicationWindow` (excluding auxiliary windows such as the CUA indicator); when the window is not ready, cached pending import must bind to the target window's webContents id, deliver only to the target window, and clean up when the target window closes, without delivering to whichever renderer becomes ready first—import writes to the target window's active workspace `.pixcode-share`, and delivering to the wrong window equals creating a session in the wrong workspace.

Import creates a new conversation task/session under the current local workspace; remote workspaces fall back to the default local conversation workspace. Artifacts fixedly write to `<workspace>/.pixcode-share/<share-id>/shared-artifacts/`, idempotently reused by the same `workspaceKey = workspaceIdentity?.trim() || workspacePath` and share code, with different workspaces each creating a session. After creating the import-owned pending marker:

1. Call continuation and validate schema and the two hashes;
2. Download all artifacts to same-filesystem staging and reverify size/MIME/SHA-256. Downloads must have a single-request timeout (a hung connection fails as network and must not stay indefinitely in the downloading stage) and precheck `Content-Length` before reading the body: when it exceeds the manifest-declared `size_bytes`, abort immediately without reading a known oversized response into memory—integrity validation after unbounded download guarantees only correctness, not client resources; before each artifact lands on disk, recheck type and content signature and generate the filename under "Artifact Disk-Landing Type Boundaries" below;
3. Atomically rename to `shared-artifacts/`;
4. `SharedContextFormatterV1` generates deterministic Markdown in original Rows order and changes artifact refs to relative paths;
5. A single SQLite transaction creates the session, the unique model-only `shared_context` message, and `v4/shared_context_import` provenance, with initial state `pending`;
6. Delete the marker, activate workspace/session, and show Share URL handover.

Integration constraint (Todo103): import does not execute a model and does not depend on current Provider availability. The share-context message follows the current structured `modelSelection` storage contract; retain explicit selection when present, do not fabricate model provenance when unbound, and do not rewrite old `model.providerID/modelID` fields. Atomic import and later normal execution's model validation are two boundaries.

### Artifact Disk-Landing Type Boundaries (SHARE-SEC01)

The continuation manifest comes from the publisher, who can bypass the client and call the publishing API directly. Size and SHA-256 prove only that bytes match the manifest, not that the manifest is trustworthy. The former defect: the disk-landing filename took `display_name` directly while the UI label took `artifact_type`/`mime_type`. An artifact declared TXT with `display_name=proof.terminal` would write as a `.terminal` file while the UI still showed "Text · TXT", and clicking "Open in Terminal" would execute its commands. Full-width suffixes take effect likewise after NFKC normalization, and uppercase suffixes are also system-associated on macOS.

```text
manifest (publisher-controllable)            import service (sole local adjudication point)                    disk
artifact_type / extension / mime ─► local allow-list recheck (type↔extension↔MIME)──failure──► whole import fails
display_name ─────────────────────► take readable base name only ─┐
bytes ────────────────────────────► content signature recheck ─┼─► <base-name>.<declared-extension> ─► write staging
                                                  └─► write download-source marks (macOS quarantine / Windows MOTW)
```

- `display_name` is display-only and does not decide the disk-landing extension. The disk-landing extension takes the declared `extension` (lowercase), which must belong to the declared `artifact_type` in the local import allow-list, and `mime_type` must also belong to the same type; any mismatch fails the whole import with issue `artifact_type_not_allowed`. The local allow-list matches the server V1 default configuration: `pdf`→pdf, `pptx`/`docx`/`xlsx`→same names, `image`→png/jpg/jpeg/webp, `html`→html/htm, `md`→md/markdown, `text`→txt. When the server adds types, the client needs a version update to the allow-list before importing.
- The filename is "readable base name + `.` + declared extension". The base name takes the basename of `display_name` after existing sanitization; when the base name already ends with the same extension, remove that suffix to avoid `a.txt.txt`; other suffixes remain in the base name, for example `proof.terminal` → `proof.terminal.txt`. Duplicate names still append an artifactId fragment for disambiguation.
- Content signatures recheck by declared type: PDF starts with `%PDF-`; PPTX/DOCX/XLSX start with the ZIP local file header `PK\x03\x04`; PNG/JPEG/WebP file headers match the declared extension; HTML/Markdown/TXT must be valid UTF-8. Mismatch fails the whole import with issue `artifact_format_mismatch`. This matches server upload validation criteria, so normal shares are not falsely rejected.
- After writing staging, write download-source marks for each artifact: macOS writes `com.apple.quarantine`, Windows writes `Zone.Identifier` (`ZoneId=3`), and Linux has no general mechanism and writes none. Mark failure records only warn and does not block import.
- The publishing side is unchanged: on all publishing paths `extension` takes the lowercase last suffix of `display_name`, and the server requires the two to match accordingly (see server `conversation-sharing-design.md`), so old-client publishing is unaffected.
- Dangerous-suffix confirmation at local opening is in `docs/file-preview-open-apps.md`; it is the second line of defense for all local files and does not replace this section's disk-landing constraints.

### Selection Initialization on First Import (Todo139)

After the import service returns `reused=false` and before activating the Session, the Renderer prepares that Session's independent Composer draft by the result's actual workspacePath/workspaceIdentity. An initialized Root draft copies only mode/modelSelection (including explicit empty selection), not body text, attachments, or mentions, and does not clear Root. An existing target draft is not overwritten; `reused=true` does not initialize. With no initialized Root, save an `initializeFromNewTask` pending-initialization marker in the same draft; ordinary new tasks and that marker share the initialization function: Recent complete selection and mode take priority, otherwise the public default selection/build. If the Registry is not ready yet, open content first, with the marker preventing an empty Session snapshot from initializing first; after public reads are ready, complete once. If the user modifies model/mode early, default-initialization intent ends and late results must not overwrite; body-text editing does not clear the pending-initialization marker. Existing history is not inferred as first import from an empty model.

```text
import result (reused=false) → seed independent draft → activate returned workspace/session
                                  ├─ initialized Root → copy selection only
                                  └─ pending marker → shared new-task initialization when View ready
reused=true → existing session/draft unchanged
user submission → existing context_refs + full modelSelection/mode → accepted updates Recent
```

No Host/CLI fields or sync mechanism are added; Renderer drafts remain separate from desktop continuous/mobile replayable authoritative message paths. The marker belongs only to existing draft storage, does not write the session database, and does not backfill historical import records.

The V4 projection carries `contextId`, title, canonical Share URL, and `pending/reserved/attached/discarded` state through additive `sharedContextImport` snapshot metadata. Deleting a session does not delete ordinary workspace files; share expiration after import does not affect the local copy.

At import, public rows and artifact metadata land together in `<workspace>/.pixcode-share/<share-id>/shared-conversation.json`; the session top renders a **read-only block + divider** from it (reusing the share page's `ConversationShareReadonlyTimeline`), with clickable and static divider forms uniformly using the Lucide `SquareArrowRightEnter` icon to avoid confusion with Fork's branch icon, keeping existing size, theme color, and multi-end layout. Below the divider is the user's own live conversation. The read-only block does not source back, so it opens offline even if the share expires or is not online; it is not a `timelineMarker` row, does not enter transcript export, and does not participate in resharing.

Artifact cards in the Desktop import block provide open actions only when the local copy has a valid `workspaceRelativePath`: the main button reuses the normal preview card's `OpenSplitButton` to open PreviewPane, and the dropdown reuses the same editor selection and copy absolute/relative path capabilities. That path must still lie within `.pixcode-share/<share-id>/shared-artifacts/`; render-side validation is a shape allow-list (`.pixcode-share/<dir>/shared-artifacts/<file>` exactly four segments, no `..`/`.`/absolute path) without cross-comparing shareId—metadata is self-written and self-consistent by the import service, and copying sanitize rules to the UI instead risks drift; see the `resolveImportedArtifactPath` comment in `ConversationShareReadonlyTimeline.tsx` for the tradeoff; missing, absolute-path, or `..`-containing metadata uniformly falls back to pure read-only display. The public Share landing page still downloads files only through server `artifactUrls`, resource-card buttons uniformly display the localized "Download file" label (consistent on desktop and mobile browsers), and no Host, workspace, file service, or local open menu is injected.

`ConversationShareReadonlyTimeline` is the security-boundary file shared by the public landing page and Desktop, so `OpenSplitButton` and its open-with subtree (platform hooks, tab store, file-tree model, editor preferences) are **not statically imported by that file** but injected by the Desktop consumer (`ConversationShareImportNotice`) through the `artifactOpenAction` component; the timeline file keeps only `import type` for `@/OpenSplitButton.js` (erased at build time). This ensures the anonymous public-page bundle physically excludes that subtree, and future dependency additions to the shared timeline must first consider public-page bundle size and the no-Desktop-host (`window.pixcode`, PlatformProvider) runtime environment. This constraint is mechanically guarded by `packages/ui/test/conversationShareBundleBoundary.test.ts`: the guard uniformly normalizes import specifiers in the boundary file (relative paths resolved against the boundary file's directory and folded back to `@/` alias form) before comparing against the denylist, covering four introduction forms—`import`/`export ... from` with from clauses (allowing only `type` clauses), side-effect `import "..."`, and dynamic `import("...")` (the latter two have no type-erasure variant and fail on hit). The guard extractor carries its own fixture self-tests, preventing future regex or normalization changes from opening blind spots.

The model side still receives content only through the hidden `shared_context` message: once visible it attaches with the first message, so Composer Share URL Chip, centered handover empty state, and auto-opening the sidebar share page after import are no longer provided; the share page instead opens when the user clicks the divider. The `discardSharedContext` command and `discarded` state remain but have no UI entry for now. The session title is fixed at import in prefixed form (localized, e.g. `From Share: …` in English, `titleSource: "custom"`).

The startup cleaner scans only markers with matching import IDs under `.pixcode-share/<share-id>/`. Import directories without provenance are deleted; sessions with transaction records but not yet activated get indexes rebuilt and activate. Failure cleanup may delete only this importRoot/staging and must not recursively delete the user workspace.

## Acceptance Invariants

### Import Status Prompts

One Share Deep Link import operation may occupy only one global Toast. Stages such as download progress, installation, and session creation update in place within the same Toast and cannot append multiple Toasts by stage. On import success, the progress Toast replaces in place with the final result containing the session title; no additional independent "Share import complete" prompt may show. On import failure, the progress Toast replaces in place with the error and retry entry and cannot leave an expired progress prompt. Fast-completing imports may skip intermediate progress display but must retain the final result prompt.

Toast progress updates by id and existing dedupeKey deduplication take effect together; updates stashed before mount also merge into the final item before deduplication, so share integration must not make settings-page prompts stack repeatedly.

Progress prompts use the existing top-centered Toast container, existing `--color-toast`, and `text-ui-*` font hierarchy; in-progress and workspace-fallback states use neutral information semantics, not yellow warning. This display constraint affects only Desktop renderer notification orchestration and does not change `ConversationShareImportProgress` stages, Share API, import transactions, `workspaceIdentity` isolation, or Desktop `desktop-continuous` / mobile `web-remote-replayable` boundaries.

- Private allows only owner preview/import; public_readonly allows anonymous preview but not import; public_importable allows anonymous preview. Desktop uses optional JWT for continuation and treats the server response as the import-permission basis; when the server returns `authentication_required`, it displays as a non-retryable login restriction.
- No mobile publishing entry exists, and mobile attachment direct RPC calls remain rejected.
- Local/SSH/WSL/Docker use the same public projection and API DTO; remote replaces only Rows/File authority.
- `pending/reserved/discarded` shared_context does not inject into the provider; `attached` injects exactly once after hydration/compact and generates no visible history bubble.
- The first Share URL input retains queue/guide semantics: after queue/guide accepted it enters `reserved`, atomically attaches with the user message at actual consumption, and deleting the queued input restores `pending`.
- Merge wiring constraint: share `context_refs` submits simultaneously with the current complete Submission; all three paths—existing Session, prewarmed first send, and create Session then send without prewarm—must not lose modelSelection/mode. Share context does not select another Provider and does not restore pre-send Registry waiting.
- The same session/context opens only one Browser Tab; Web renderer and built-in Browser use different OAuth sessions.
- Publishing or import failure leaves no half share, locally visible half workspace, incomplete artifact directory, or half session.
- "If it can preview, it can share" holds only for file-backed preview candidates allowed by capabilities; localhost URL-only previews do not automatically convert into share artifacts.
- No full workspace file watching is implemented; Python/Bash intermediate files not explicitly referenced by the model and not explicitly registered by tools are neither displayed nor shared.

### Publishing Failure Attribution and Diagnostics

- Local content problems, HTTP API contract anomalies, and network request or response-body read failures must present separately; `invalid_contract` must not map to advice to deselect running rounds or images.
- `checking` means publishing confirmation and cannot assert safety-review rejection solely from its stage. After failure, selection and existing idempotent retry identity are retained.
- Response-body read failure classifies as `network`; HTTP status and server request ID are saved before reading. Client request ID and server request ID are retained separately and passed through existing RPC details to error details; operationId correlates the whole publishing run.
- Diagnostics record only request method, API path, HTTP status, request ID, response media type, response byte count, and whether redirected, not response body, authentication information, or URLs with query parameters.

### Embedded Tool Images and Selection-Stage Consistency

- Completed tools' `node_repl_images` convert in original order into existing image artifacts inserted after the corresponding tool; the public payload carries no base64, and upload reuses the existing manifest, SHA-256, prepare/upload/confirm, and import download paths.
- Precheck and publishing share the same conversion entry; precheck processes only embedded data already read with rows and does not additionally read attachment files. Image types are decided by server capabilities; when unsupported or image data is damaged, tool text is retained with an explicit prompt to skip that image, no longer silently lost.
- Public row counts cache per round and recompute with current selection; after deselecting rounds, old whole-group over-limit errors are not retained; fingerprint includes tool display, and image changes must invalidate old precheck.
- Known single-file, total-size, and count limits for supportable images are checked at precheck; publishing still regenerates the snapshot and rechecks. Running tools still block and do not pass off intermediate images as final artifacts.
- API anomalies and network failures do not require deselecting rounds; publishing failure retains selection and idempotent identity. Audio/video and arbitrary file formats are carried only when existing protocol and server capabilities support them, without fabricating MIME or extensions to bypass limits.

Acceptance: completed rounds containing embedded images pass precheck, upload original images, and produce downloadable/importable artifacts; unsupported or damaged images produce precise warnings; image capacity over-limit is found at selection stage; HTTP 405 HTML and response-body interruption display as API/network errors with correlation IDs retained in details.

### Workflow Share Display Consistency (SHARE-WF03)

The share selection list builds by product turn and includes background-completion rounds without realUser bubbles; ordinary question navigation is unchanged. A CreateWorkflow that failed compilation and created no run retains only tool diagnostics and generates no unavailable run card. Run cards reuse client card headers, stage graphs, and artifact bars; completion rounds show only the completion delivery card and four statistics without repeating the stage graph. Artifact Rows claimed by content blocks no longer additionally show download large cards, while unknown blocks retain original summaries and resources. Workflow content version 2 adds optional preview_text for file/markdown (only text/plain and text/markdown, with UTF-8 bytes and characters each no more than 64 KiB). The publishing end sends it only when server capabilities.workflow>=2; body text comes from the same frozen version bytes and enters block hashing and existing safety review. Download resources remain. Readers preferentially use snapshot body text without depending on OSS CORS; v1 shares remain compatible, and previously omitted completion rounds need republishing.

The share read-only view does not display workflow placeholder blocks with no run state, no artifacts, and marked unavailable, simultaneously removing that block's downgrade summary and snapshot prompt; normal workflows or those with partial data continue displaying. No localhost/127.0.0.1 website cards are additionally generated; original text in message body remains as-is. This rule also applies to old shares.

Share precheck must retain stable classifications for authentication, network, service unavailable, rate limiting, feature not enabled, workspace connection, response contract, and authorization-declaration errors, reusing explicit action prompts. Pure transport/authentication blocking uses the title "Temporarily unable to check share" and is not misjudged as a content problem; only real content problems show the content-blocking title. Unknown reasons do not display empty stage placeholders.

## Tool Presentation Unification (tool-presentation v1)

The public timeline reuses all App tool renderers, grouping summaries, and publicly shareable details. It uses product default settings: Explore/terminal/CUA grouping on, change grouping off, thinking shown, Todo hidden; personal settings do not upload. Share read-only boundaries remain unchanged, with no new child sessions, workspace operations, or plugin interactive apps.

Add content_blocks type=tool-presentation version=1, negotiated through content_block_versions, with top-level schema_version still 1. It binds toolCall fallback_row_id and contains strict-allow-list-filtered display, image resource references, and agent type; it contains no formatted summary, theme, run authorization, or original raw. Workflows continue using existing content blocks. Media reuses artifact upload and resource closure, displayed by tool ownership and original order.

Old shares restore shared display from original tool rows without guessing lost facts; old servers keep V1 publishing and prompt that structured display was not completely retained. Unknown/damaged content blocks fall back to original rows and cannot make the whole share unopenable. New-block launch order: server, share site, App.

```mermaid
flowchart TD
  App[App tool row] --> Facts[Shared tool presentation facts]
  Share[Share rows and public content blocks] --> Facts
  Facts --> Renderer[Shared renderer and grouping]
  Renderer --> Native[App injects host capabilities]
  Renderer --> Readonly[Share injects public resources]
```

### Read-Only Timeline and App Conversation Page Display Consistency (SHARE-PARITY)

The read-only timeline (share landing page and Desktop import block) follows the same rules as the App conversation page for rounds, process containment, dividers, and user bubbles, removing only host capabilities (copy, edit, Fork, feedback, file opening):

- Process entry: when a work segment has `workStatus` and is not running, show "Worked N / Stopped / Processed", regardless of whether collapsible process exists; fallback copy when duration is missing matches App's `chat.history.worked`.
- Process content: when visible work-item projection is empty (such as only hidden Todo), do not mount the containment container or leave blank spacing.
- Dividers: reuse App marker copy and icons (compact states, model switch from → to, goal verification), falling back to provider ID without a model catalog.
- User bubbles: shrink by container width when host width is under 624px, otherwise cap at 36rem.
- Icon stroke width: Lucide icons' default stroke width matches App (1.5), uniformly provided by `DEFAULT_LUCIDE_STROKE_WIDTH` in `packages/ui/src/components/icons/windowIcons.ts`; App injects at `Root`, the standalone share entry (`packages/web-share/src/main.tsx`) injects at the render root, and individual icons may explicitly override.

```text
Same public projection Rows
  ├─ App:   ConversationTurnGroup ──┐
  └─ Share: ReadonlyTurn ───────────┤→ shared: work-segment projection / tool renderer / grouping summaries / marker views
                                    └→ differences limited to host actions (read-only page has no action bar)
```

Browser comparison acceptance: `packages/ui/test/browser/manual-review/pending/share-desktop-parity.test.mjs` (same Rows rendered side by side, light/dark themes × Chinese/English, comparing visible copy in collapsed and expanded states).

### Tool Display Failures and Host Capability Regression

- Embedded images display directly when a resource URL exists; otherwise they load through read capability. Missing capability or empty results show unavailable, read exceptions show load failure and log. After path or capability switches, old images invalidate immediately and late requests cannot overwrite current results.
- When approval dialogs directly reuse tool renderers, they must also inject App presentation capabilities. Approval only previews content pending approval and does not start plugin interactive pages. When App tool rows have valid plugin UI declarations and session bindings, plugin entries are retained; without declarations, dedicated renderers are still used. The public timeline receives no plugin permissions.
- Precheck does not read artifact file bytes, using only existing metadata and stat; workflow files check single-file, total-byte, and count budgets by `version.bytes`. When declared size is missing, precheck does not additionally read files, and publishing reads and validates later. Removed independent artifact rows are not rematerialized.
- Import contract/integrity damage cannot retry as-is; network request failure, response-body read interruption, service unavailable, and unknown can retry while retaining the import request ID. HTTP errors must not classify as contract damage merely because responses are non-JSON.

```text
Image input changes → current read → success / unavailable / failure
             └→ cleanup invalidates old reads → late results discarded
App host → presentation capability Provider → tool rows / approval preview
Import request → HTTP classification → transport faults retryable / contract damage not retryable
```

The share-page header brand uses the documentation site's same combination: a 32px white rounded app icon (black P glyph scaled proportionally with the frame, width 22/36 of the frame), 8px spacing, and a 62×14px SVG wordmark. The wordmark uses foreground color across light/dark themes and keeps the PixCode accessible name; desktop and mobile share it, reusing header width-measurement logic.
