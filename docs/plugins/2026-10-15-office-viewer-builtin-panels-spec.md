# Built-in Document Plugin Viewer Panels Spec: documents / pdf / presentations / spreadsheets 0.2.0

> Date: 2026-10-15
> Status: Implemented; real desktop device verification pending
> Related: The plugin repo test marketplace published 0.2.0 plugins with viewer panels; this spec integrates those panels into the app-bundled built-in plugins.

## 1. Background & Decisions

The four document plugins ship as built-in plugins (`pixcode-plugins-official`) with IDs `<name>@pixcode-plugins-official`. Because built-in copies load first at runtime and ignore duplicate marketplace installs (and built-ins do not participate in marketplace updates), viewer panels cannot be shipped separately via the marketplace and must upgrade with the built-in plugins.

Decisions:

- Bump all four plugins to 0.2.0 (later 0.2.1 / pdf 0.2.2), adding a viewer skill (`docx-viewer`, `pdf-viewer`, `pptx-viewer`, `xlsx-viewer`), a stdio MCP server, and an `availability: "session"` UI surface alongside existing production skills.
- Panel implementation lives in shared package `@pixcode/office-runtime` (`apps/pixcode-cli/packages/office-runtime`). Each plugin declares `office.title` and `office.kinds` in `package.json`, and `build` invokes `../office-runtime/scripts/build.mjs` to bundle only that format's parser and viewer.
- `read_document` and `search_document` serve panel discussions: returned locations are panel anchors usable directly in `show_in_viewer`; PDF text and panel text layers share the same normalization (§6.3) for `quote` highlighting. Excel exception: uncached formula values are absent from server text but evaluated/shown in the panel (see `xlsx-viewer` skill). Tool descriptions require calling `open_document` first and direct non-panel extraction/processing to production skills (`docx` / `xlsx` / `pptx` / `pdf`). The server does not require a file to be open in the panel so headless environments continue working.
- Production skills, visual review agents, and Apache-2.0 licenses remain unchanged; panel and server code carry `@pixcode/office-runtime`'s MIT license in `dist/LICENSE`.

## 2. Build & Artifacts

```text
apps/pixcode-cli/packages/<name>-plugin/package.json  ── office.title / office.kinds
                │ pnpm --filter @pixcode/<name>-plugin build
                ▼
office-runtime/scripts/build.mjs (plugin name read from .pixcode-plugin/plugin.json)
                ▼
<name>-plugin/dist/
  server.mjs                 MCP server, fully bundled by esbuild; reads no node_modules at runtime
  ui/panel.html, assets.json Panel entry & chunked script manifest
  ui/bundle-*.txt …          Panel scripts, pdf.js / xlsx assets
  LICENSE, THIRD_PARTY_NOTICES.txt
```

- Plugin name must come from the manifest: it defines the MCP service name, `surfaceId`, and `ui://<name>/` prefix, whereas built-in directories end in `-plugin`.
- `dist/` is gitignored (`apps/pixcode-cli/.gitignore`). Turbo's plugin `build` depends on `office-runtime` `build` (typecheck only) so `office-runtime` source edits invalidate the four plugin build caches.
- Viewer dependencies (`pdfjs-dist`, `docx-preview`, `pptx-renderer`, `react-xlsx`, `exceljs`, etc.) are `devDependencies` of `office-runtime`: bundled at build time only, with licenses emitted to `dist/THIRD_PARTY_NOTICES.txt`. `exceljs` streaming deps (`archiver`, `unzipper`, `tmp`, `fast-csv`) are stubbed out at build time.

## 3. Required Assets & Version Sources of Truth

`OFFICE_RUNTIME_OUTPUTS` in `office-runtime/src/contract.ts` defines the outputs (`dist/server.mjs`, `dist/ui/assets.json`, `dist/ui/panel.html`). Sync points:

| Location                                                  | Contents                                                                                                  |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `bootstrap/src/app/official-plugin-definitions.ts`        | Version 0.2.1 (pdf 0.2.2); `requiredSeedPaths` adds viewer skill & `OFFICIAL_OFFICE_VIEWER_RUNTIME_PATHS` |
| `cli/scripts/sea-official-plugin-assets.mjs`              | Version 0.2.1 (pdf 0.2.2); `requiresRuntime: true`, `requiredRuntimePaths` = panel outputs                |
| `desktop/scripts/prepare-agent-node-bundle.mjs`           | `requiresRuntime: true`, `runtimeBuildScript` points to `office-runtime` build script                     |
| `scripts/build-desktop-agent-cli.mjs`                     | Dev pipeline builds all four plugins & verifies `dist/server.mjs`                                         |
| `server/src/remote/pixcodeAgentOfficialPluginAssets.ts`   | Remote required assets add viewer skill & panel outputs                                                   |
| `docker/plugin-eval/Dockerfile`                           | Eval image builds all four plugins before staging                                                         |
| Per-plugin `package.json` / `.pixcode-plugin/plugin.json` | Version 0.2.1 (pdf 0.2.2); MCP server declares `"isolation": "workspace"` (§8)                            |

Missing `requiredSeedPaths` rejects only that plugin and falls back to valid prior cache without breaking other plugins. Desktop bootstrap runs `tsc` only when a plugin root contains `tsconfig.json`.

## 4. Verification

- `office-runtime`: `typecheck`, `lint`, unit tests (parsers, anchors, text, i18n, alignment, contract).
- Four plugins: post-build `smoke` (real stdio MCP: open, read, search, reveal, out-of-bounds path rejection) and `test:e2e` (Chrome with MCP Apps sandbox CSP: selection reference, agent reveal, find, drawer, screenshots, dark Chinese inline card).
- Version & asset coherence: bootstrap `plugins.test.ts`, `build-sea.test.mjs`, desktop `runtime-asset-scripts.test.ts`, server `remoteDeploy.test.ts`.
- Pending: opening all four panels in real PixCode Desktop (including remote workspaces), as E2E does not exercise the Electron sandbox itself.

## 5. Local Files & Window Restoration (2026-10-16)

- Empty state shows title, description, Open File button, and supported formats. Button invokes the native file picker (supporting files outside workspace); cancel leaves the page unchanged.
- Files import in 4 MiB chunks into `.pixcode/document-imports/<uuid>/<filename>` with a 100 MiB cap. Preview & Agent reference the copy without modifying originals or exposing arbitrary path reads; duplicate filenames are stored independently.
- Manually created document windows generate an `instanceId` persisted with the tab. Standard plugins and tool-driven surfaces keep existing routing.
- SHA-256 of full `workspace/session/plugin/server/resource/surface instance` forms an opaque `stateKey`; panel `localStorage` stores only that window's last successfully loaded path (never restoring a global server-wide last document).

```mermaid
flowchart LR
  A[New tab] --> B[New instanceId / empty state]
  B --> C[Pick file & load]
  C --> D[Save path by stateKey]
  E[Return to original session] --> F[Restore original tab instanceId]
  F --> D
  D --> G[Load window's last file]
```

Official plugin entries rebuild from raw built-in manifests, preserving real entrypoints and args while repairing corrupt caches; HTTP/SSE skips stdio checks.

### Scenario & Coverage Matrix

| Scenario                                                                       | Coverage Location                                     | Boundary                                               |
| ------------------------------------------------------------------------------ | ----------------------------------------------------- | ------------------------------------------------------ |
| Cache entry repair, arg preservation, HTTP config                              | `bootstrap/tests/official-plugin-runtime.test.ts`     | Unit tests                                             |
| Chunk ordering, incomplete rejection, duplicate-name isolation, cancel cleanup | `office-runtime/src/adapters/files.test.ts`           | Unit tests                                             |
| New-window isolation, stable serialized scope, session isolation               | `packages/ui/src/plugin-ui/contract.test.ts`          | Unit tests                                             |
| Local import, reload restore, new-window empty state                           | `office-runtime/scripts/e2e.mjs` (`documents` branch) | Browser AppBridge + real MCP, not Electron E2E         |
| PDF/PPT native file picker, dual PDF windows in one session                    | macOS dev manual verification                         | Verified; cross-session, remote, Windows/Linux pending |
| Compact overlay & confirmation dialog                                          | Existing interaction regressions & manual check       | Dual-theme & mobile remote visual checks pending       |

## 6. PDF CJK Text

Conventions for CJK text in the PDF panel (`office-runtime/ui/viewers/PdfView.tsx`, `pdf.js` 5.4.296), shipped with `pdf` 0.2.1 so upgraded users move to a fresh cache directory. Embedded fonts load directly via `pdf.js`; this section covers **unembedded fonts** and **text extraction**.

### 6.1 Font Chain for Unembedded Fonts

`pdf.js` looks up unembedded fonts by exact system font name and falls back to generic `serif` / `sans-serif` (causing Songti to render as Heiti, and skipping multibyte names like GBK `/#CB#CE#CC#E5`). The panel intercepts `pdf.js` canvas `setFont`:

```text
PDF font (unembedded) ── name (with GBK / Big5 / Shift-JIS / EUC-KR decode) + pdf.js Serif flag
        │ classify via ui/cjkFonts.ts
        ▼
script sc | tc | jp | kr (default sc) × style serif | sans | kai | fang (Serif flag if unrecognized)
        ▼
canvas font = <pdf.js original chain (minus trailing generic)>, "pixcode-cjk-<script>-<style>",
              ["pixcode-cjk-<script>-serif" (if kai / fang)], ["pixcode-cjk-fallback"], <generic>
```

- `pixcode-cjk-*` are `FontFace`s registered with `local()` lists of common OS fonts (macOS Songti SC / PingFang / Kaiti SC…, Windows SimSun / Microsoft YaHei / KaiTi…, Linux Noto / Source Han / WenQuanYi…) with `unicode-range` restricted to CJK & full-width punctuation so Latin fallback is untouched.
- Loaded via `local()` before opening documents (no network downloads); `pdf.js`'s original font chain remains first so matching system fonts still win.
- Applies only to fonts marked `missingFile` by `pdf.js`; Type 3 and embedded fonts are unchanged. Implemented at build time via an esbuild plugin patching `setFont` (failing the build if the target line is missing) to call `pdfTypeface` in `ui/cjkFonts.ts`.

### 6.2 Bundled Fallback Font

When no system CJK fonts exist (all `pixcode-cjk-*` fail, common on minimal Linux), the panel preloads bundled Noto Sans SC 400 (Fontsource 5.3.1, OFL-1.1, split into 97 `unicode-range` slices, ~2.4 MiB, 99.5% GB2312 coverage) as `pixcode-cjk-fallback` before the generic family. Preloaded before first canvas draw once per panel lifecycle (skipped if any system CJK font loads) via `ui://pdf/assets/fonts/*.woff2` and `ui://pdf/assets/cjk-fallback.json` (built for `pdf` plugin only).

### 6.3 Text Extraction Normalization

Chrome/Skia PDFs often encode CJK characters in ToUnicode using Kangxi/CJK radical compatibility codepoints (`arts→⽂ U+2F42`, `yellow→⻩ U+2EE9`). Server parsing (`read_document`, `search_document`), panel text layers, and search normalize via `normalizeCjkCompat` in `src/domain/cjk.ts`: Kangxi Radicals (`U+2F00–2FD5`) via NFKC, CJK Radicals Supplement (`U+2E80–2EF3`) via Unicode 16.0 `EquivalentUnifiedIdeograph.txt` (100 BMP mappings only; 14 extension-plane mappings excluded). Full-string NFKC is avoided to preserve full-width punctuation. Every replacement is 1 UTF-16 code unit → 1 UTF-16 code unit.

### 6.4 pdf.js Assets

Resource allowlist permits `pdfjs/wasm/*.wasm` (`openjpeg` for JPEG 2000 images, `qcms` for ICC color profiles).

### 6.5 Verification

- Unit tests: font classification & chains (`ui/cjkFonts.test.ts`), radical normalization (`src/domain/cjk.test.ts`), `fixtures/cjk.pdf` extraction & search (`parse.test.ts`), asset allowlist (`src/adapters/assets.test.ts`).
- `pdf` `test:e2e`: opens `docs/cjk.pdf`, asserts `pixcode-cjk-*` loaded pre-draw, quote reveal & search match; forces all `local()` lookups to fail in a second page and asserts only `pixcode-cjk-fallback` is registered; `smoke` reads wasm and fallback font resources.
- Pending: manual verification on Windows / Linux devices and fontless environments.

## 7. Review Closure: Privacy, Views & Import Lifecycle

- Host sends only scoped SHA-256 restore keys, never paths or `sessionId`. Window restore and recent files share a window-level cache capped at 128 most recently used windows.
- `report_view` carries `viewId`, stored per window by `DocumentOwner`. `get_view` accepts `viewId`; when multiple windows exist without `viewId`, returns the window list and an ambiguity prompt rather than guessing the latest reporter.
- Imports are serialized server-side; incomplete imports idle > 10 minutes are cleaned up before admitting new imports, and startup sweeps stale `.partial` files while keeping finished/active ones. Concurrent `begin` obeys the 4-slot per-session cap (§8.2).

## 8. Workspace-Shared Server

Each document plugin runs a single MCP server process per workspace shared across all sessions in that workspace (4 processes per workspace instead of 1 per session). Panels, tools, and interactions are unchanged.

### 8.1 Host

- Manifest stdio/http MCP servers may declare `"isolation": "workspace"`. `adapters/src/plugins/mcp.ts` passes this through only for `pixcode-plugins-official`; other plugins stay session-isolated (`docs/mcp-platform-boundary.md`).
- Connection pool (`adapters/src/mcp/pool.ts`) keys by `serverName + workspaceKey + resolvedConfig`, holding one lease per session and closing after the existing grace period when the last lease releases. Sessions with different `${PIXCODE_PROJECT_DIR}` get separate processes.
- `official-plugin-runtime.ts` preserves `isolation`; all four plugins bumped (`0.2.1`, `pdf 0.2.2`) so un-isolated legacy `dist/server.mjs` binaries are never shared under new manifests.

### 8.2 Session-Scoped Server State

The Host injects `_meta.session_id` on every `tools/call` (`adapters/src/mcp/index.ts` `mcpRequestMeta`), plus `_meta.root_session_id` for subagent and workflow subagent calls (`rootSessionId` from trace context). The server scopes state by `root_session_id ?? session_id` so subagents share viewer state with the parent session's panel. Only the Host sets `_meta`.

```text
session 1 Agent ─ open_document(a) ──┐  _meta.session_id = s1
session 1 panel ─ load / report_view ─┤
                                     ├──► shared server ── DocumentOwner
session 2 Agent ─ open_document(b) ──┤                    ├─ parse cache (shared, by path + size/mtime)
session 2 panel ─ load / report_view ─┘  session_id = s2   ├─ s1: current, views, revealSeq, file handles
                                                          └─ s2: current, views, revealSeq, file handles
File chunks (resources/read) carry no session: looked up by unguessable token from load_document
```

| State                                                   | Ownership                                                                                              |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Parse cache                                             | Server-wide shared, capped at 6 documents                                                              |
| `current` (`get_viewer`), `revealSeq`                   | Per session                                                                                            |
| View reporting (`report_view` / `get_view` / `release`) | Per session; `get_view` lists only that session's windows                                              |
| File handles                                            | Max 4 per session (oldest evicted); released as soon as panel reads final chunk; globally unique token |
| Imports                                                 | 4 slots per session (same 10-min idle cleanup from §7)                                                 |

- Missing `session_id` (legacy hosts, direct stdio `smoke`/`e2e`) falls back to one default session.
- Session state uses LRU capped at 32 sessions (no timeout eviction); evicted sessions start clean on next call and panels reload via §5 restoration.
- If a session is evicted mid-`load_document`, no handle is registered and `invalid_token` is returned.

### 8.3 Behavior Changes

- A server crash affects the same panel across sessions in that workspace; the pool reconnects on next call and the panel shows its existing error/reload UI.
- Process lifetime extends as long as any session in the workspace holds a lease.

### 8.4 Coverage

| Scenario                                                                           | Coverage Location                                                                                                                |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Official plugins pass through `isolation`; non-official ignored                    | `adapters/tests/plugin-mcp-isolation.test.ts`                                                                                    |
| Cross-session isolation of `current` / views / handles, shared cache, LRU eviction | `office-runtime/src/app/sessions.test.ts`                                                                                        |
| Tools read session from `_meta.session_id`                                         | `office-runtime/src/adapters/server.test.ts`                                                                                     |
| Two sessions sharing real stdio server                                             | `office-runtime/scripts/smoke.mjs`                                                                                               |
| Subagent calls carry `root_session_id` and server scopes by it                     | `adapters/tests/mcp.test.ts`; `office-runtime/src/adapters/server.test.ts`                                                       |
| Handle released on final chunk; evicted loads skip registration                    | `office-runtime/src/app/sessions.test.ts`                                                                                        |
| Per-session import slots                                                           | `office-runtime/src/adapters/files.test.ts`                                                                                      |
| Multi-session real Desktop                                                         | Verified manually on macOS dev (`mcp.pool.lease.acquired` sharing `mcpTransportPid`); Desktop E2E, Windows/Linux, remote pending |

## 9. File Tree & File Link Entry (Host-Driven Document Open)

When Desktop opens `.xlsx` from the file tree or a file link, the UI opens the `spreadsheets` panel directly and tells it to load the file without going through the model. Product boundaries (`.xlsm`/`.xls` staying on Preview Pane, fallback rules) live in `docs/ui/office-file-preview.md`.

- Routing table is a UI constant (extension → `pluginId` + `surfaceId`); promotes to manifest declaration only if a second consumer appears.
- Reuses `openPluginUiSidePane` with one tab per file (`instanceId = file:<relativePath>`), deduplicating by tab ID and showing filename as tab title. Server tracks per-view position/selection by `viewId` (§8.2); session "current document" stays driven by the latest `open_document`.
- Host-driven loading reuses existing panel mechanisms with zero `office-runtime` changes:

```text
UI open entry (.xlsx, capability gate passed)
  │ openPluginUiSidePane(surface tab) + record pending path
  ▼
Subscribe to pluginUiPageRegistry until surface phase=running (timeout fallback)
  ▼
Page.callPanelTool("open_document", { path })          ← via mcp/uiCallTool as panel instance
  │ success: structuredContent = ViewerSnapshot
  ▼
controller.notifyToolResult(result)                     ← existing panel toolresult channel
  ▼
Panel office:toolresult → applySnapshot → load(path) → chunked read & render (§8.2)
```

- `Page.callPanelTool` is a general `plugin-ui` host capability that invokes a server tool as that sandboxed panel instance (`workspace + session + plugin + server + instance`) and delivers the result through the panel's notification channel.
- `open_document` receives a workspace-relative POSIX path; server-side `resolvePath` (`unsupported_type` / `path_outside_workspace` / `not_found`) remains authoritative.
- Failure semantics: on readiness timeout or `open_document` error, host falls back to Preview Pane `code-viewer` tab and logs `logger.warn` without force-closing an already-open panel tab; `isError` results are never delivered to the panel.
- Verification: real Desktop opening (file tree click, file link, multi-file, duplicate-file dedup, remote/web fallback); engineering regressions cover routing table, capability gate, and timeout fallback pure functions.
