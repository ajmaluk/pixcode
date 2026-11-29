# Public Content Dialog and Hero Resources

Updated: 2026-09-10. Scope: client public components and Hero resources; for formal delivery integration and Banner semantics, see [marketing-touch-client.md](marketing-touch-client.md), excluding the operations backend.

## Current Implementation

Banner presentation supports the host visual message `{channel:"pixcode-cloud-hero-v1",type:"hover",instanceId,hovered:boolean}`, sent only after ready and false when reduced motion is in effect. It is not a business action; the iframe remains unfocusable, receives no native pointer input, and ignores in-package actions. The dialog Hero does not receive that bridge and still uses native interaction. See Marketing Touch's Banner hover bridge specification.

The close button uses media-overlay coloring unrelated to Hero/App themes: a black 50% opacity background, white X, and no border; hover deepens the background to black 65%. It retains its circular shape, original size, and focus/close/reporting paths, adds no server field, and modifies no Banner or global Dialog.

- `CloudContentDialog` is a public display shell consuming title, description, hero, buttons, and actions. It is shared by Marketing Touch's independent Popup and success-result dialog.
- The App no longer provides a temporary Mock entry or delivery RPC; a test server independently provides legitimate payloads and ZIP fixtures.
- Desktop local host downloads, validates, safely extracts, and caches, providing resources through a random-lease loopback URL, with the iframe retaining `sandbox="allow-scripts"`.
- Image/video/lottie/interactive_bundle are all implemented. Lottie uses fixed 5.13.0 light canvas, loaded on demand.
- The App's bottom left has switched to Marketing Touch, the success dialog takes the delivered `success_popup`, and the Hero ZIP comes from a server-granted URL/hash. The old Weekend Banner/result-dialog adapter has been deleted, and Hero construction fixtures remain only in test/helpers and do not enter the App.
- `mocks/weekendPlanResultDialog.zh-CN.json` is a **content template** without bundle metadata; it becomes a legitimate HTTP response only after the mock server injects real ZIP fields.

## Usage and Verification

The App uses Marketing Touch GET delivery, no longer has a "Content Mock" button, and does not read `CLOUD_CONTENT_MOCK_ORIGIN`. CloudContentService is responsible only for authorized resources' readPublishedMedia / prepare / release and no longer exposes status / load / clear debug RPCs.

Hero ZIP and HTML source resources are now maintained by an independent production workspace, and the App repository's old resource directory has been archived and removed; for location and verification commands, see [Resource production migration](weekend-banner-resource-bundle.md#2026-09-12-production-workspace-migration). The automated test server `packages/desktop/scripts/cloud-content-mock.mjs` and its fixtures are retained, invoked only by tests or run separately, and do not connect to the App startup chain.

Interface fixture test: `node --test packages/desktop/scripts/cloud-content-mock.test.mjs`. App verification uses `marketing-touch-delivery.test.ts`, simultaneously asserting that the old entry does not exist and the authorized ZIP/reporting flow is normal. Old preview-panel-specific UI unit tests and E2E have been retired, and historical code can be recovered from Git.

## v1 Field Contract

The authoritative definition is the Zod schema in `packages/shared/src/cloudContent.ts`; UI types derive from it, with no second wire type maintained.

| Field                     | Consumer and constraints                                                                                              |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| schemaVersion             | Must be 1                                                                                                             |
| id / revision             | Non-empty content ID (at most 128 characters) / positive-integer version; isolates Dialog instance asynchronous state |
| kind / locale             | campaign, feature, notice / zh-CN, en-US; kind does not inject campaign business                                      |
| dialog.title              | Plain text, 1–500 characters                                                                                          |
| dialog.description        | format, text; text at most 20,000 characters                                                                          |
| dialog.hero               | Four-type union, see table below                                                                                      |
| dialog.buttons            | At most 4, IDs unique; label at most 200 characters; variant is primary/secondary/link                                |
| button.actionId / actions | References must exist; actions at most 16 items; only registered host handlers can execute                            |

| Hero type          | Fields                                                                                         |
| ------------------ | ---------------------------------------------------------------------------------------------- |
| image              | src, darkSrc?, alt, fit?                                                                       |
| video              | src, darkSrc?, poster, autoplay?, loop?, muted:true, fit?                                      |
| lottie             | src, darkSrc?, autoplay?, loop?, speed? (0.1–4), fallback?                                     |
| interactive_bundle | runtime:pixcode-hero-sandbox-v1, bundle, viewport:{aspectRatio:"4:3"}, data, events, fallback? |

A bundle must contain `format:"zip"`, `url`, `entry`, and `sha256` (64 lowercase hexadecimal characters); `sizeBytes` is optional, and when provided must be a positive integer matching the actual size. Server Marketing Touch has no size field, and actual byte limits for download and expansion are still enforced. The HTTP mock uses actually computed metadata and cannot pass validation with a placeholder hash.

`resolvedUrl` is **not a cloud field**, and the shared schema strips it; only successful host prepare or an App-bundled trusted resource adapter sets it. An interactive Hero without resolvedUrl displays only fallback/placeholder and never directly loads bundle.url.

Data is a credential-free JSON object serialized to at most 64,000 characters; events is a display-event mapping of at most 16 items. URLs allow only absolute HTTP(S) without username/password; development sources allow loopback HTTP, and production resources must match a host-validated delivery-granted URL/hash.

### Description

- `plain_text`: displayed as plain text.
- `html`: simple HTML; supports p/br/b/strong/i/em/u/s/ul/ol/li/code/a/span/time, plus h1–h6/blockquote/pre/hr/del/table/thead/tbody/tr/th/td.
- `markdown`: supports paragraphs, headings, emphasis, lists, quotes, code, links, and tables, typeset through the shared safe renderer; embedded HTML displays as text.
- Marketing-adapted `formattedTitle` / `formattedLabel` (UI-only fields) retain format/text and support the same three formats as description. Titles/buttons convert block nodes to spans, links generate no interaction, and old title/label string calls remain compatible.
- Class is retained and merged with default Tailwind classes, with only compiled classes taking effect; style is filtered by cloudDescriptionStyle property/value rules. id, event attributes, images, script, iframe, forms, and SVG are rejected. Unsupported elements and their subtrees are discarded.
- After inert template parsing, React allowlist nodes are rebuilt; remote DOM is not inserted directly into the visible page. Depth is at most 32, with plain-text fallback beyond the limit.
- Links retain only HTTP(S) href/title and open through the host open_external handler; without that capability they degrade to text.
- Default typesetting uses the client theme; allowed class/style can override it. Weekend dynamic entitlements and times are escaped before composing HTML.

### Actions

Close closes the current instance; dismiss_content is handed to an injected handler and closes after success, with formal account/revision frequency control not implemented. Navigate accepts only model_settings/plugin_store/settings; copy_text, open_external, and claim_plan all require host-injected capabilities, and public components do not directly access platform or business services.

Buttons display in payload order; missing handlers are disabled; a single instance is single-flight; failures give feedback and can be retried, while close is always available. Successful copying displays the host-localized label without modifying the payload. After close/reopen, an old Promise must not affect a new instance. A controlled dialog's close restores focus to the opening source still on the page.

## Architecture and Timing

```text
App -> Marketing Touch GET -> DTO/schema -> authorized URL/hash
  -> prepare(bundle) -> download -> SHA-256 -> safe extraction -> host cache
  -> lease scoped URL -> public Dialog -> sandbox iframe -> init -> ready
                              | title / HTML / buttons          | display interaction
                              v                           v
                         inject host handler             iframe internal DOM

Close -> invalidate this instance's requests -> destroy/remove iframe -> release lease
Late old request -> release its lease, do not reopen dialog
Host exit -> cancel download -> close resource HTTP -> release lease -> delete own cache directory
```

Main does not undertake resource download/extraction business. Services are injected through ServiceCollection/RPC, and UI accesses them through hooks. Resources are unrelated to workspace/task, do not land in project directories, are not passed to remote workspaces, and create no separate Agent.

### Cache and Resource URLs

Desktop's actual directory:

```text
<PixCode data base>/.pixcode/v2/cache/content-bundles/<host-instance-uuid>/
  staging/<unique-attempt>/
  <sha256>/index.html
  <sha256>/.bundle.json
```

The normal user data base is the user directory; E2E uses the runner's isolated directory. Each host exclusively owns its root, and the same host reuses it on reopen; different hosts share no in-memory lease. **The cache does not promise reuse across App restarts**. Normal exit deletes its own directory, and crash residue is not arbitrarily cleaned by other active hosts.

- ZIP at most 8 MiB, expansion at most 32 MiB, single file at most 8 MiB, 128 entries, cache budget 128 MiB.
- Downloads take at most 30 seconds with at most 3 redirects and per-hop source validation; actual byte count must match the declaration.
- Absolute paths, path traversal, backslashes, Windows reserved names, symlinks, duplicate paths/case conflicts, and in-package cache manifests are rejected.
- Independent staging is atomically promoted after complete validation; cache hits recheck the manifest and file digests.
- Acquire/read/release/clear are serially coordinated inside the service; cleanup skips active leases; after release, cleanup follows budget/LRU.
- HTTP listens only on a random 127.0.0.1 port, paths start with an unpredictable lease, and only files inside the manifest are read-only. After release, the original URL returns 404.
- CSP prohibits connect/frame/object/form, and scripts can run only inside a sandbox without same-origin; responses carry correct MIME and nosniff/no-referrer/no-store.
- yauzl is retained as a Desktop external runtime dependency, avoiding ESM inlining its CommonJS require("fs") and causing startup failure; packaging validation includes that module.

### Hero Lifecycle and Isolation

A fixed 4:3 Hero area, 480px dialog cap, narrow-screen adaptation, and vertical scrolling. Video is muted/playsInline and pauses when hidden/under reduced-motion/on close; Lottie is destroyed on close, with JSON at most 2 MiB, 50,000 nodes, and 40 layers, prohibiting external images, fonts, and expressions.

Interactive resources retain starfield, ticket, entry, idle pressure feel, pointer tilt, click flip, and Replay. After load, init is sent (instanceId/theme/locale/reducedMotion/data); with no ready within 5 seconds it falls back. Messages accept only the current contentWindow + instanceId + channel; unknown display events are discarded. Iframe display events do not connect to the business action dispatcher.

Entitlement icons use the user-provided Lucide Gift SVG (three paths and one rect) and no longer use the character ◇. SVG is inlined into the resource template and cloned by entitlement row; 12×12px, stroke=currentColor, reusing the ticket-accent theme color, aria-hidden=true; copy continues using textContent, without executing remote strings as SVG/HTML.

Historical Gift-version artifact: `marketing-touch-weekend-v3/weekend-plan-hero-v3.zip` in the archive, 7041 bytes, SHA-256 `6cfaae6807b181c3c38eb1be1f3f8a348a2eb67e940495f864b35e3ccf8067c0`. The delivery example and old v1/v2 in the same directory are retained together in the resource production workspace archive and still need the server URL/hash or asset_id replaced after upload; they are not current build output.

Gift verification: a new SVG path assertion failed before the change, and after the change 10 related unit tests and 5 macOS App E2E cases passed. Visibility assertions wait for entry completion, avoiding misjudging a front temporarily hidden during flipping as a missing icon; dual-theme flipping, replay, and reporting regressions are retained. Type/E2E type/architecture passed, lint has 0 errors/46 pre-existing warnings, and other platforms were not accepted on real devices.

Weekend Hero motion fix: in-package JS is the sole animation-state owner. When entry ends or is interrupted by a click, is-entering is cleaned up, and the native Y-axis backing is hidden only during entry and must not permanently be visibility:hidden; front, native back, and entry backing reuse the same-color background and ticket-notch mask. Replay first cancels the previous animation round and pressure feel, then starts a new entry; rapid repeated replay does not stack animations. When hidden/under reduced motion, idle RAF is not scheduled, resuming when visible again; destroy cancels animation, and resource messages accept only parent.

```text
init/replay -> cancel old animation -> entering -> animationend -> idle
entering/idle -> click -> clean entry state -> rotateY (same-color backing) -> idle
visibility=false/reducedMotion -> stop RAF; destroy -> stop all animation
```

This round does not redesign the starfield or change marketing interfaces. It continues compatibility with the existing init/data/theme protocol, and the App's plan display data mapping is temporarily retained; no claim of pixel-level identity with the original React Hero is made. A new-directory ZIP and matching metadata are output while retaining the old package; after the server uploads the new package it must synchronize the new URL/hash. Verification includes left/right 180-degree intermediate frames after entry, dual-theme backing, replay, and the App success-dialog/reporting chain.

Verification (2026-09-10): 4 old-resource lifecycle unit tests failed, and App tests reproduced entry state not ending; after the fix, 9 related unit tests, 2 HTTP fixture tests, and 5 macOS App E2E cases passed. Light/dark themes and left/right 180-degree intermediate frames all show visible same-color backing, with front/back masks consistent. Type, E2E type, and architecture passed, and lint has 0 errors/46 pre-existing warnings. No Windows/Linux/mobile real-device or manual pixel-level acceptance was performed, and E2E remains pending.

Historical artifact: `marketing-touch-weekend-v2/weekend-plan-hero-v2.zip` in the archive, 6707 bytes, SHA-256 `db3acb08ba1aae3f74e8735774217a5c8c295ecb34b9268b53f9a48b25ca2712`. The readable index.html, metadata and delivery example, and old `marketing-touch-weekend` package in the same directory are all retained in the resource production workspace archive; source inside the ZIP matches the source at that time and no longer represents the latest source. Example CDN URL, plan_id, and asset_id still need filling after upload and do not indicate deployment.

Delivery JSON acquisition/validation failure follows Marketing Touch's failure policy; resource preparation failure still displays validated title/description/buttons. Runtime errors degrade the Hero without blocking close.

## Multi-Client and Launch Boundaries

Public UI and App-bundled HTML can be reused by Desktop/Web/mobile; mobile narrow screens use the same components. The App's temporary development preview entry has been removed. Web/mobile **must not use a Desktop loopback URL**; an unresolved remote bundle uses fallback/placeholder and does not execute ZIP.

Web/mobile real ZIP resource hosting is not integrated, and the Desktop delivery client has connected to Marketing Touch but the real backend still awaits integration, so passing Desktop E2E cannot be described as full-client cloud launch. Desktop continuous / web remote replayable, owner/lease, workspaceIdentity, and Agent protocol are unchanged; the resource lease here is not a task owner lease.

The production stage separately accepts: trusted HTTPS/CDN release authentication, signatures, account isolation, delivery frequency control, canary/rollback, and Web resource hosting. SHA-256 proves only byte consistency, not publisher trustworthiness.

For the complete stage plan and acceptance record, see [cloud-content-dialog-plan.md](./cloud-content-dialog-plan.md).
