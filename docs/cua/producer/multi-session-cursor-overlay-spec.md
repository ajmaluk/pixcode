# Multi-Session Cursor Overlay and Visual Upgrade Spec

Status: Implemented (2026-10-24; landing facts and deviations in §12 Implementation Record; Windows real-device acceptance pending)
Scope: `packages/pixcode-cua` (macOS + Windows dual-platform ghost cursor multi-instancing + motion curves + orientation + multi-color)
Related branch: `feat/cua-multi-color-cursor`

## 1. Background and Goals

The current ghost cursor is a **macOS process-level singleton**: one global arrow (`g_dot/g_bloom` in `ghost_cursor.mm`), teleporting (`CATransaction setDisableActions:YES`), fixed blue (`GhostBlueColor`). When multiple agent sessions use CUA concurrently, only one cursor jumps around on screen and the user cannot tell "which session is moving". The Windows side has no cursor at all — the only user-visible feedback is the desktop Electron indicator strip (`windowsCuaOperationIndicator.ts`, a single text card with no per-session distinction and no position visualization).

Goals:

1. **Multiple sessions, multiple agents**: each CUA session gets an independent cursor instance, composited in one shared overlay window; show/hide/position/color do not interfere with each other.
2. **Multiple colors**: cursor color is stably derived from the session id (11-color palette, the product color card), so concurrent sessions are distinguishable at a glance.
3. **Curved motion**: point-to-point glides follow a cubic Bezier + velocity envelope + arrival spring rebound, replacing teleporting.
4. **Direction change**: during a glide, the arrow's orientation rotates with the path tangent, returning to the base angle on arrival.
5. **Windows lands in sync**: the Windows native overlay arrives in one step (multi-instance + color + curves), reusing the pure C++ kinematics core shared with macOS.
6. **Text tip (badge)**: a pill beside the cursor shows the node_repl code block's `title` (one per cell, contract-required when the model calls CUA through the SDK, flowing in-process, §4.8), **sharing the cursor's group lifecycle** (group present, text present; group hidden, text disappears), on both platforms.
7. **Multi-display correctness**: multiple cursors can sit on multiple screens visible simultaneously (macOS one window per screen, §4.10), with explicit plans for negative-coordinate secondary screens, mixed DPI, and hot-plugging.
8. **Gate on by default**: a kill-switch-style switch (§4.9), reserving a user settings interface (not exposed this round).

Non-goals (see §9): multi-controller concurrent input, a complete theme ecosystem, Linux overlay, an MCP cursor tool surface.

## 2. Implementation Boundary

Product behavior, state ownership, and platform contracts are specified below; this spec does not retain external implementations' directories, algorithm comparison tables, or version research material.

## 3. This Repo's Current State and Gaps

| Capability                          | Current state                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Gap                                                                                                                                                                                                                          |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Multi-session events                | Already present and **platform-independent**: host `cuaOperationTurnTracker` (`packages/services/src/pixcode-agent/`) → `pip_session_event` (protocol v2, `turn-started/turn-ended/session-closed/focus-changed`, carrying `sessionId/turnId`, idempotent dedup, sequence arbitration) → Helper `pip-session/coordinator.ts` multi-session state machine. End-to-end usable on Windows (the coordinator does not gate on platform; only the native PiP consumer is mac-only)                                                                                                                                                                                                                             | The event channel can be reused directly; but turn lifecycle gives the cursor only one boolean, `anyTurnRunning()` (`broker/server/ghostCursorTurnLifecycle.ts`, a no-op on Windows because the native methods do not exist) |
| macOS cursor                        | `src/native/ghost_cursor.mm` (1347 lines): process-level global singleton `g_window/g_dot/g_bloom`; the NAPI surface `ghostInit/Show/Move/ClickRipple/Hide/State/...` takes no session parameters at all                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Needs multi-instancing + session routing                                                                                                                                                                                     |
| Windows cursor                      | **None**. The native side has no visible-window capability at all (the only `CreateWindowExW` in `ax_win.cc` is the clipboard hidden message window); the 13 ghost\* NAPI exports and the pip\* series are all missing; user feedback is only the desktop Electron indicator strip (`packages/desktop/src/main/windowsCuaOperationIndicator.ts`, multi-turn aggregate counts but no per-session cursor)                                                                                                                                                                                                                                                                                                  | Needs a new `ghost_cursor_win.cc` in full                                                                                                                                                                                    |
| Visuals                             | Arrow + hotspot ring + click ripple + keyPulse + focus-rect + 180ms idle fade-out + 20s activity lease; `MoveGhostTo` teleports; `GhostBlueColor` hard-coded                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Add curves/orientation/multi-color                                                                                                                                                                                           |
| Occlusion suppression (macOS)       | Already present: the overlay sits at `NSScreenSaverWindowLevel` with `orderFrontRegardless` when visible (always above user windows) + **cursor-point owner-walk probing** as backstop (every 100ms while the lease is active and a target exists): deterministic occlusion (owner ≠ target) → immediate alpha=0 + drop pending ripples; uncertain state (probe no result/race) → 3 consecutive misses (300ms grace) before lowering alpha, without swallowing ripples; confirmed visible → restore + replay ripples (`ghost_cursor.mm` unified visibility model: `alpha = idle_alpha × occlusion_alpha`)                                                                                                | Per-group it + sink whole-window opacity to group opacity (§4.4)                                                                                                                                                             |
| Hide at session end                 | Already present (`docs/cua/producer/ghost-cursor-turn-end-hide.md`): `turn-ended/session-closed` → `withGhostCursorTurnEndHide` (`ghostHide` only when no other session is running) → **immediate** hide (clear target, stop probing, orderOut), not a fade-out; `turn-started` deliberately does not proactively show (showing a cursor with no action is meaningless); the 20s lease + 180ms fade-out are only in-turn backstops and are not shortened                                                                                                                                                                                                                                                 | After per-session, the `anyTurnRunning` guard dissolves naturally (§4.7)                                                                                                                                                     |
| Tool-call title (badge data source) | **The production chain is the SDK, not MCP tools** (`docs/cua/2026-08-24-cua-node-repl-sdk-migration-spec.md`): the model calls only node_repl's `js`; inside the cell, the bootstrapped CUA SDK enters `ComputerUseRuntime.execute` through the bridge `{method, input, context}`. The `js` contract **requires `title`** (a short title in the user's language, `apps/pixcode-cli/packages/contracts/src/tools/node-repl.ts:24`); the host already puts it into `callMeta` (`node-repl-host/src/server.ts:217`) → `executeJs({requestMeta})` → the bridge context is constructed from requestMeta (`cua-bridge.ts:66`) — **the title already flows on the in-process chain, one title per code block** | Pass context through to `ComputerUseRuntimeContext` → broker messages (§4.8); zero protocol additions                                                                                                                        |
| Multi-display (macOS)               | Two root causes already fixed (`docs/cua/producer/ghost-cursor-multi-display-spaces.md`): ① a union window under default Spaces lands only on "the largest screen" → changed to **a single window following the feedback point's screen**; ② the CG→NS coordinate flip baseline misused `mainScreen` (the key window's screen) → uniformly `PrimaryScreenFrame()`. Known cost: cross-screen glide boundary jumps                                                                                                                                                                                                                                                                                         | **Single-window following fails under multiple cursors** (with two sessions on two screens the window can follow only one) → macOS changes to one window per screen (§4.10)                                                  |
| Gate/switch                         | The ghost overlay goes through argv `--ghost-cursor-overlay` (hard-coded true at two points in the product chain, no settings item); kill-switch precedent `--disable-cps-activation` (on by default, argv=off) + env translation function `cpsActivationDisableRequested`; the sole argv construction point is `buildHelperOpenArgs` + `HelperLaunchSpec` (comment from five missed-pass lessons); old Helpers parse by allowlist and safely ignore unknown argv                                                                                                                                                                                                                                        | The new gate follows the kill-switch pattern (§4.9), on by default                                                                                                                                                           |
| Session identity to the fire point  | **Far better than early understanding (verified)**: the SDK main chain's product sessionId (bare `sess_*`) flows into the Helper per request — `trace.sessionId → request-context.session_id → context.sessionId` (cua-bridge required validation); `capture_app` already carries `pip_session_context.session_id`; ordinary actions carry a composite `session_key` (the input-hold domain). Missing only: the ghost fire points (`ax_macos.mm:71-76`) and the Windows fire point (`ax_win.cc` via `windowsInputDispatch.ts`) have no session parameter, and the native API is a singleton                                                                                                              | Fire points/seams consume the existing `context.sessionId` (the P0 last mile); the cursor key uniformly uses the bare sessionId (§4.1)                                                                                       |
| Windows input parallelism           | S4 parallel experiment P6, "two MCP sessions in one Helper clicking elements in parallel", has passed (`2026-10-19-windows-input-s4-parallel-baseline.md`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Multi-agent input parallelism has empirical support; cursor visualization can keep up with the semantics                                                                                                                     |
| Single-writer constraint            | `ControllerLease` is a globally unique controller (file lock; the Windows branch is ready: `controllerLease.ts:122`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Unchanged: multiple cursors are display-layer only; input remains single-writer                                                                                                                                              |
| Test infrastructure                 | `test/matrix/` three-layer gating (platform mismatch skip → `PIXCODE_CUA_HARNESS_E2E=1` opt-in → fixture-missing fail-fast); `scripts/windows-harness-parallel-experiments.mjs` dual-MCP-session runner                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Reuse directly as the Windows multi-cursor real-device acceptance                                                                                                                                                            |

Other Windows facts (note during implementation):

- **There are two binding.gyp files**: the root `packages/pixcode-cua/binding.gyp` is authoritative (Windows compiles 4 source files); `src/native/binding.gyp` is an old copy (missing 2 sources) — add new Windows sources only to the root one.
- Helper transport on Windows uses a named pipe (`src/broker/socketPath.ts`, `\\.\pipe\pixcode-cua-helper-` prefix); the protocol is isomorphic with the unix socket.
- The Helper peer identity gate has a transitional state on Windows (`helperMain.ts:1054-1070`, `WINDOWS_PEER_IDENTITY_GATE_TEMPORARILY_OPEN`) — the overlay is a user-visible feedback surface, and its security semantics close out together with that gate; this spec does not introduce a new gate of its own.
- argv `--ghost-cursor-overlay/--ghost-cursor-capture` were originally spliced only in the macOS launcher (`helperLauncher.ts:362`). **2026-10-26 the Windows chain was aligned (always-on semantics)**: both Windows launch chains (lazy start `ensureWindowsHelperForked` in `computer-use-runtime.ts`, and the product chain's `startGeneration` in `windowsCuaDevHelperHost.ts`) append `--ghost-cursor-overlay` to argv; `parseWindowsDevHelperConfig` was relaxed to "an allowlist set that must contain `--socket/--parent-pid`", with unknown argv safely ignored (consistent with the old Helper caliber); `runWindowsDevHelper` calls `ghostSetEnabled(true)` + `ghostSetMultiCursorEnabled(!disableMultiCursorOverlay)` after native injection — the Windows dev helper composition root does not pass through `helperMain.main()`, so the enable wiring must live in the composition root.
- The indicator strip's lesson: on Windows, hiding a `BrowserWindow` clears `WS_EX_TOPMOST`, so every show must re-set topmost (`windowsCuaOperationIndicator.ts:190-196`) — the native overlay's z-order strategy must carry periodic re-pinning, not a one-time set.

## 4. Overall Design

### 4.1 Identity Model: the Product sessionId Is the Cursor Key (Platform-Independent)

The sole source of truth = the host turn tracker's **product sessionId** (`sess_` + UUID, the single truth source `createSessionId()`). Cursor key, color derivation, and display lifecycle all use it, naturally sharing a source with turn events; no second identity system is introduced.

**Key research conclusion (verified, correcting early understanding)**: the SDK main chain's (the production chain, node_repl) product sessionId **already flows per-request to the Helper today**; there is no "missing whole routing chain" — `trace.sessionId → MCP request-context (com.pixcode/request-context.session_id; cua-bridge throws when constructing the context if it is missing) → runtime.execute({context})`; `capture_app` already carries `pip_session_context.session_id` (likewise the bare product sessionId). Truly missing is only the last mile: **the ghost fire points and the native API do not consume it**.

```text
SDK main chain (production chain; ★ = this round's new last mile):
CLI trace.sessionId (sess_*)
  → MCP _meta request-context.session_id (per tools/call)
  → node_repl host cua-bridge: context.sessionId (required)
  → runtime.execute({context}) → callBroker injects pip_session_context for all actions ★
  → Helper brokerServer: build a request-level ALS scope before dispatch ★
  → nativeAxSource addon Proxy: set the ghost request scope within the pointer-call window ★
    (keyboard async worker: copy sid at enqueue, pass explicitly in OnOK)
  → ghost_cursor.mm / ghost_cursor_win.cc: per-session cursor instance
```

Key value rules (fixed in P0):

- **Cursor key = the bare product sessionId (`sess_*`)** — the same key as `pip_session_event`'s sessionId and `pip_session_context.session_id` (so turn-end hiding lines up with the group). **Not** `sessionKeyFor`'s composite key (`workspace\0remote\0session`, which is the input-hold domain's key), and **not** `ToolDeps.sessionKey` (the SDK chain does not pass through `buildServer`; that field belongs to the standalone MCP server entry point).
- The Helper is a cross-session singleton (the node_repl runtime is one process with many sessions; the Helper broker is a cross-process singleton), so **identity can only be passed per-request** (as `pip_session_context` / `session_key` already are) — no construction-time injection.
- Standalone stdio/HTTP entry points (standalone, not required this round): consumers of `BuildServerOptions.sessionKey` — stdio is one process one session, so construction-time injection is safe (`index.ts main()`); streamable-http takes `session_id` from the initialize `_meta` when creating a session, falling back to `randomUUID()` when missing (the current state at `http-server.ts:295`).
- Not injected (standalone / demo / old host): degrade to the current state (macOS single cursor in default blue; Windows no overlay), fully backward-compatible behavior.
- Badge text source in §4.8 (node_repl cell title, SDK chain); direct MCP calls have no badge (decided; no displayName fallback).

### 4.2 macOS Rendering Architecture: One Window per Screen, Per-Session Layer Groups

The macOS overlay changes from "a single window following the feedback point's screen" to **one window per screen** (a hard requirement for multiple cursors on multiple screens; see §4.10), and each window's interior changes from a single global layer group to a map:

```text
one ghost overlay window per screen (click-through, skipping mirrored screens, §4.10)
└─ contentLayer (contentsScale = that screen's backingScaleFactor)
   ├─ session layer group "session-a"     ← lazy creation: born at that session's first action
   │    ├─ arrowLayer   (tint=session color, transform.rotation = heading)
   │    ├─ bloomLayer   (hotspot ring, same color)
   │    ├─ rippleLayer  (click ripple, same color)
   │    ├─ badgeLayer   (text tip, §4.8)
   │    └─ focusRectLayer
   ├─ session layer group "session-b"
   │    └─ ...
   └─ (insertion order = z order; the last_active group is on top; cursor groups not on this screen do not participate in drawing)
```

Each session's render state follows:

- **Lazy creation**: the group is built only on the first move/ripple command; a new group's first action glides in from the target's upper-left at `SEED_OFFSET` (140pt, clamped into the screen, flipping to the lower-right at corners).
- **Tombstone**: `session-closed` → remove the group and record a tombstone; late commands are discarded, not revived.
- **Default guard**: when the key is empty or `"default"`, take the current global single-cursor path.
- **Global state broadcast**: `ghostSetEnabled / ghostSetCapture / ghostSetControllerStatus` act on all groups (the enable switch, capture exclusion, and controller status are inherently process-level semantics).
- **Per-session state**: position, visibility (20s lease + 180ms idle fade-out), target binding (pid/windowId projection ownership probing), occlusion debounce, and focus-rect are all isolated per group (occlusion model in §4.4, lifecycle in §4.7) — this is an item-by-item split of the existing singleton semantics; regression surface in §10.

### 4.3 Windows Rendering Architecture: Layered Window + Software Raster

New `src/native/ghost_cursor_win.cc`, sharing session routing and the kinematics core with macOS; the rendering pipeline:

- **Window**: `RegisterClassExW` + `CreateWindowExW`, styles `WS_POPUP | WS_EX_TRANSPARENT | WS_EX_LAYERED | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW`, covering the virtual screen (the `GetSystemMetrics(SM_X/CXVIRTUALSCREEN)` family, the same coordinate-system language as the SendInput input chain); `ShowWindow(SW_SHOWNOACTIVATE)`. `WS_EX_TRANSPARENT` guarantees click-through (the window never receives mouse messages at all).
- **Rendering**: software raster to a 32bpp top-down **premultiplied BGRA** DIB section (arrow polygons + multi-layer wide-stroke glow/ripple rings are simple raster primitives; self-drawing suffices, no D2D dependency) → `UpdateLayeredWindowIndirect(ULW_ALPHA, AC_SRC_OVER + AC_SRC_ALPHA, prcDirty)`. **Persistent surface + dirty rectangles**: take the union of each cursor's envelope rectangle (including future badge width margin) and clear/redraw/upload only the dirty region, avoiding rebuilding a full-screen surface every frame.
- **Bounds and clearing (2026-10-26 regression constraint)**: drawing envelopes may extend past the virtual-screen edge, but before clearing and uploading they must be intersected with the actual DIB surface; `prcDirty` must not carry negative coordinates or exceed the surface. Measured on Windows: negative left/top makes `UpdateLayeredWindowIndirect` return error 87. The previous frame's envelope records only the pixel range of a **successful upload**, maintained solely by the window thread; title width, DPI, or position changes do not separately recompute the old badge's position. Each frame clears and uploads "last successful envelope ∪ current envelope". When the current group becomes transparent due to occlusion, the last envelope must be cleared even if motion continues. Regression coverage: four edges/corners, crossing bounds mid-motion, negative virtual-screen origin, title replacement, multi-session hide/remove, next-frame recovery after upload failure; use a hidden HWND calling the real Windows upload API, comparing actually uploaded pixels against a full draw from a transparent surface.
- **Thread and cadence**: the window thread runs a standard message loop (the window must be created on the same thread); `WM_TIMER` in three cadences — ACTIVE 8ms (holding `timeBeginPeriod(1)` during animation, with paired enter/exit scoping to prevent global resolution leakage) / HOVER 80ms / IDLE 250ms (releasing the surface and the 1ms resolution; DWM keeps its own layered copy unchanged); cross-thread commands are delivered via mpsc, IDLE wake-up uses a cross-thread `SetTimer(hwnd, 8ms)`; `dt = clamp(real_dt, 0, 50ms)` prevents half-speed under the default 15ms resolution. NAPI calls come from the Node main thread; commands only deliver, never render, and do not block the event loop.
- **z-order**: no per-target pin (occlusion is guaranteed by §4.4's point-probing model, not by z slots); adopt a "front of the normal band" strategy with periodic re-pinning (80ms scale): `HWND_NOTOPMOST` normalization → lock-free drop-to-top (TOPMOST→NOTOPMOST two non-activating steps, avoiding the foreground lock). The indicator strip's "topmost lost after hide" pitfall is naturally covered by periodic re-pinning.
- **Capture exclusion**: aligns with the macOS ghost's capture switch semantics; during the screenshot window, `SetWindowDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE)` + two `DwmFlush()` + RAII restore (Win10 2004+; older systems report `not_excluded` and keep running). This repo's Windows screenshots go through WGC (`screen_capture_win.cc`), and WGC honors display affinity.
- **DPI**: the process is Per-Monitor-V2 with all coordinates in physical pixels (the existing convention aligning 1:1 with `ReadWindowFrameBounds`/WGC bitmaps); cursor/badge drawing uses **the scale of the screen under the cursor hotspot** (provided by display_geometry) — a union single window solves mixed DPI in one step (§4.10.6: the surface is physical pixels, self-drawn per pixel, no DWM scaling).
- **Multi-display changes**: surface geometry is allocated by virtual-screen metrics and rebuilt automatically when `(virt_x, virt_y, w, h)` mismatches; metrics are re-read after WM_DISPLAYCHANGE.

### 4.4 Occlusion and Visibility Model (Both Platforms): the Cursor Does Not Appear on the Window the User Is Operating

Existing occlusion rules:

- **This repo's current state (macOS single cursor)**: the overlay is always on top at the ScreenSaver level (`orderFrontRegardless` when visible, without stealing focus) + **cursor-point owner-walk occlusion probing** as backstop (`ghost_cursor.mm` unified visibility model). Probing rules:
  - Every 100ms while the lease is active and a target exists, probe interactive-window ownership at the cursor coordinates (excluding the overlay itself); in Auto mode the first probe adopts the owner as the target.
  - **Deterministic occlusion** (the owner clearly hits an external interactive window and ≠ target): immediately alpha=0, and drop pending ripples (playing a ripple for a cursor the user cannot see amounts to announcing the agent is operating on someone else's window).
  - **Uncertain state** (probe no result/window-animation race): lower alpha only after 3 consecutive misses (300ms grace), without swallowing pending ripples — the old behavior "hide on a single miss" treated transient races as occlusion and was a fixed bug.
  - **Confirmed visible**: restore alpha=1 + replay pending ripples.

**Decision: keep this repo's probing model, per-session**:

1. Point probing judges by cursor coordinates: multiple cursors each probe their own occlusion, independent of the overlay window's z slot; in the scenario "a user window sits between two driven windows", each cursor still hides correctly.
2. The existing single-cursor behavior has already been polished to these semantics (immediate hide/300ms debounce/ripple dropping are all fixed bugs); keeping them avoids re-treading; the z-order strategy likewise stays simple (macOS keeps the ScreenSaver level + orderFrontRegardless; Windows front-of-normal-band periodic re-pinning, §4.3).

Per-session split points:

- The three-component alpha model is copied per group: `group_alpha = idle_alpha × occlusion_alpha`, visible criterion >0.004 (as today).
- **Occlusion probing is independent per group**: each group's target (Auto first-probe adoption / Pid binding), probe generation, and uncertain count are independent; one group occluded does not affect others.
- **Shared snapshot**: each probe tick takes only **one** window-list snapshot (macOS CGWindowList / Windows window enumeration) for all groups to judge against — avoiding N groups × N enumerations.
- **Refactor point**: the current `ApplyFeedbackAlpha` writes alpha to the whole window's `g_content.layer.opacity` — with multiple groups it must sink to per-group layer opacity, or one group's fade-out/occlusion would drag all groups with it.
- Ripple-dropping semantics are retained (drop only on deterministic occlusion; keep pending under uncertainty).
- **Windows (P3)**: `WindowFromPoint` (excluding its own HWND, normalized via `GetAncestor(GA_ROOT)`) performs the equivalent owner-walk with the same "deterministic immediate / uncertain 300ms debounce" model; probing hangs in the window thread's HOVER cadence (80ms) with no separate beat.

### 4.5 Multiple Colors: Stable Session Derivation, 11-Color Product Card (Same Implementation on Both Platforms)

Colors use this product's color card (12 colors minus Coconut Milk — a near-off-white fill is indistinguishable on light backgrounds); **the derivation logic is written as a pure C++ shared function** (the same source compiled for mac/win):

```text
SESSION_FILLS (11-color palette = product color card; insertion order is the index; order is the card left-to-right, top-to-bottom):
   0 Pineapple Soda    #FFE485       6 Blue Lagoon       #AFDFEE
   1 Berry Pop         #F698DB       7 Peach Smoothie    #FFBDB4
   2 Palm Leaf         #E1EEAF       8 Raspberry Sorbet  #F72967
   3 Cherry Blossom    #FFD3E4       9 Splish Splash     #46C6D7
   4 Pool Day          #92D1FF      10 Fresh Lavender    #BCACDD
   5 Lemonade Stand    #FFD058
Default ("default"/empty key): #1F8CFF (the current GhostBlueColor 0.12/0.55/1.0,
                        keeping the single-session look identical to today)

index(sessionId):
  trailing digits n (split on - _ . and take the last all-digit segment) → (n-1) mod 11
  single letter                → alphabetical order mod 11
  other                        → FNV-1a-style hash mod 11
```

- Arrow fill, ripples, and focus-rect share the color; badge text is white. **Stroke strategy (updated 2026-10-25 with the re-skin): the arrow body's stroke is always white**, keeping the boundary distinguishable on light/dark and same-color backgrounds; **a one-step-deepened same-hue color per color** (derived by a fixed HSL lightness reduction on the fill color, L×0.55) is retained for badge stroke, ripples, and focus-rect — one rule adapts to all light and dark fills without introducing foreign colors; the pure function lives in the same file as the palette, with color-derivation unit tests covering all 11 colors + the default blue.
- Art vertices (the arrow path) live in a shared header; each platform rasterizes its own, guaranteeing a consistent look.

**Arrow art (2026-10-25 re-skin, replacing the old 22×28 triangle)**: uses the vector asset maintained with the producer, a 128-unit canvas scaled to a **42pt display footprint**, hotspot (55,30) being the tip:

- Path: an 8-vertex closed curve (each vertex carrying in/out tangent control points, cubic Bezier segments), a modern arrow outline (not an isosceles triangle);
- Layering: 8 same-color glow strokes (width decreasing 44→7 canvas units, opacity increasing 2%→9.5%, session color) + a 5-unit white stroke + session-color fill; the default group gets the same treatment (fill #1F8CFF), with only the color derived from the key;
- Data lives in `motion_math.h` (`kCursorArtPath` / `kCursorGlowStrokes` / `FlattenCursorArtPt`): macOS builds CGPath multi-layer `CAShapeLayer` directly; Windows flattens the polyline for software raster;
- The old hotspot ring (14pt bloom ring) is deleted — the glow is built in, and stacking conflicts;
- Rendering anchoring semantics are unchanged: tip = anchorPoint, orientation rotation around the tip.
- **No color parameters are exposed** (argv/env/broker/MCP pass no color): color can only be derived from the sessionId, avoiding configuration-surface and theme-system bloat.

### 4.6 Curved Motion and Orientation: Pure C++ Shared Core

The kinematics core (Bezier, velocity envelope, spring, orientation) is written as **platform-independent pure C++** (`motion_math.h/.cc`, no ObjC/Win32 dependencies; each platform's rendering layer consumes only its per-frame `(x, y, heading)` output), with parameters:

| Parameter                      | Default          | clamp     | Notes                                                                                                           |
| ------------------------------ | ---------------- | --------- | --------------------------------------------------------------------------------------------------------------- |
| `start_handle / end_handle`    | 0.3 / 0.3        | [0,1]     | Bezier control-point distribution ratio along the connecting line                                               |
| `arc_size`                     | 0.25             | [0,1]     | Arc offset magnitude (ratio of the connecting-line length)                                                      |
| `arc_flow`                     | 0.0              | [-1,1]    | Arc apex bias (positive → toward the endpoint)                                                                  |
| `spring`                       | 0.72             | [0.3,1.0] | Arrival rebound damping (1=critical)                                                                            |
| `peak/min_start/min_end_speed` | 900/300/200 pt/s | —         | Velocity envelope `16u²(1-u)²`                                                                                  |
| `max_glide_s`                  | 0.8s             | —         | Single-segment glide duration cap (excluding spring rebound); beyond it the whole path speeds up proportionally |
| `dwell_after_click`            | 80ms             | —         | Post-click dwell (keeping the existing ripple cadence)                                                          |
| `SEED_OFFSET`                  | 140pt            | —         | New-cursor entry offset                                                                                         |

Behavior rules:

- **Landing point = click point (2026-10-25 root-cause fix)**: early on, `CLICK_OFFSET=16pt` was retained, but this repo's rendering is **tip-anchored** (the hotspot is the anchor), so retaining that offset put the tip ~11.3pt upper-left of the click point, misaligned by 16pt from the ripple center (the real click point). Under tip anchoring the offset is always 0: the tip presses exactly on the click point, concentric with the ripple.

- **Glide duration cap 0.8s (2026-10-27)**: the time to traverse a path under the original velocity envelope is `natural = arc length × ∫₀¹ du / v(u)` (about 0.00204 s/pt under default parameters, ≈ 390pt of arc length for 0.8s). At `MoveTo`, compute `time_scale = max(1, natural / max_glide_s)`; `Tick` advances `v(u) × time_scale × dt`. Short distances (natural ≤ 0.8s) behave completely unchanged; long distances keep the envelope shape and speed up overall, finishing in exactly 0.8s. The spring's initial velocity uses the **unscaled** end velocity, avoiding rebound overshoot on long-distance arrivals. Motivation: under the original envelope, duration is proportional to distance; dual-screen cross-screen
  (~2500pt) takes about 5s and 4000pt about 8.7s, with the cursor visibly lagging the actual input.
- **New commands supersede**: an in-progress glide is interrupted directly by a new move, replanning the Bezier from the current position. Under a continuous action stream (settler cadence) this appears as continuous smooth pursuit, with no queueing.
- **Input does not wait for animation**: animation is purely presentational; input delivery timing is completely unchanged (settler, InputHold, and KillSwitch semantics untouched; Windows sent/possibly_sent termination semantics and physical-lane serialization untouched).
- **Orientation**: each tick during a glide, `heading = path tangent` (direct assignment); on arrival it is set to the base angle (the current arrow art's upper-left orientation, i.e. 45°); rendering rotates around the hotspot by `rotate(heading - base angle)`.
- **Spring settle**: when the path completes, switch to a spring (`k=spring*400, c=spring*20`, semi-implicit Euler, 4 substeps), pinning when displacement <0.3pt and velocity <2pt/s.
- **Reduced motion**: macOS follows `NSWorkspace.accessibilityDisplayShouldReduceMotion`; Windows follows `SystemParametersInfo(SPI_GETCLIENTAREAANIMATION)` (P4); when enabled, skip the curve and land directly with no rebound.
- The macOS animation driver reuses the ghost's existing tick channel extended into a per-group state machine; the Windows side is driven by §4.3's `WM_TIMER` ACTIVE cadence. Both sides disable implicit interpolation (macOS keeps `CATransaction setDisableActions:YES`; Windows is explicit raster to begin with).

### 4.7 Display Lifecycle (Per-Session, Aligned with the Current Turn-End Hide Semantics)

The current mechanism (`docs/cua/producer/ghost-cursor-turn-end-hide.md`, all semantics retained): hide **immediately** at turn end (not a fade-out), `turn-started` does not proactively show (showing a cursor with no action is meaningless), and the 20s lease + 180ms fade-out are only in-turn backstops, not shortened. After per-session, the `anyTurnRunning()` boolean guard dissolves naturally — each group is hidden only by its own turn events; there is no "A ending hides B":

```text
turn-started(sessionId)   → mark pending only (do not show, aligning with the current decision)
move/ripple/…(sessionId)  → that group shows (lazy group creation + SEED entry) + refresh the 20s activity
                            lease; occlusion probing starts with the group (§4.4)
turn-ended(sessionId)     → that group hides immediately (aligning with the current ghostHide semantics: clear that group's
                            target, stop that group's probing, alpha=0, no fade-out); the group is retained,
                            and the next turn's first action restores it through the normal feedback path
session-closed(sessionId) → remove the group + tombstone
20s lease expiry          → 180ms idle fade-out (backstop for missing events; semantics unchanged)
all groups hidden         → overlay window orderOut + stop pump (aligning with the current sole
                            orderOut path; controller release is likewise process-level:
                            hide all groups + orderOut)
```

### 4.8 Badge (Text Tip): Shows the Current Tool-Call Title

The badge text takes **the node_repl code block's `title`** — on the production chain the model calls CUA through the SDK (one title per cell; the `js` contract requires it and the model already writes it), and the title flows in-process end to end with zero protocol additions:

```text
model calls node_repl js({title: "Click the search button", code: "…agent.computerUse…"})
  ▼ js contract requires title (existing contract, not added by this spec)
node_repl host: callMeta = {…requestMeta, title} (server.ts:217)
  ▼ executeJs({requestMeta}) → SDK call inside the Worker
cua-bridge: context constructed from requestMeta (cua-bridge.ts:66 injection point,
  ensuring title enters context — the current requestContext may not retain it; verify)
  ▼ bridge {method, input, context}
ComputerUseRuntime.execute: requestMeta passes title back (snake: title) →
  callBroker injects pip_session_context.action_title (§5, same message)
Helper native: the addon Proxy pushes at pointer-call boundaries
  ghostBeginActionWithTitle → ghost_cursor_update_badge(sid, title)
  ▼
rendering: per-group badge layer (pill: title text + session-color background), hung on the group container
  sharing group opacity (group hidden, text disappears; no independent state machine)
```

The semantics are naturally "**one title per code block**": all CUA actions in a cell share the same title, and the text changes only when the cell changes; consecutive actions in one cell do not re-flash, and changing cells naturally changes the text. Non-node_repl callers (standalone MCP / direct calls on the 14-tool surface) have no title → no badge, naturally satisfying the "do not touch tool parameters" constraint. The protocol stream's `state.title` (tool name) is not adopted. Internationalization is solved with the js contract: the model writes titles in the user's language.

Design points:

- **Title channel (in-process, zero protocol additions)**: the title comes from the `js` contract's required field (existing, not added by this spec), flowing through `callMeta` → bridge context → `ComputerUseRuntimeContext` gains an `actionTitle` field dispatched with execute. Verification point: `requestContext()` (`cua-bridge.ts`) retains title when constructing the context. The MCP 14-tool surface parameters are untouched; direct tool-surface calls (standalone/tests) have no title and no badge.

- **Timing = group lifecycle; the badge does not time itself**: the badge shares the group visibility of §4.4/§4.7 — group shown, text shown; group fades out (the idle 180ms fade-out goes with the cursor), group occluded, turn-end immediate hide, session-closed removal — the badge follows all of it, **never producing "cursor gone but text remains" or vice versa**. During cell activity the text stays visible, so a user checking midway can still identify the current action. Text updates simply change the text (same title for consecutive actions in one cell, no flicker problem; no "reset only on text change" state machine needed). **Hardware-pointer hover recovery** is retained — it applies only to brief look-backs at already-faded groups (badge rect hit), with hover sampling riding §4.4's occlusion probing (the probe tick already fetches the hardware pointer position, macOS HIDSystemState / Windows GetCursorPos, zero new polling).
- **Position**: the badge center aligns with the cursor x, located `kBadgeOffsetY=45pt` below the tip (2026-10-25: the 42pt new art's body lowest point is ~30pt below the tip including glow; the old value 25pt would cover the arrow's lower half; 45 = 30 + pill half-height ~12 + margin), following movement + screen-edge clamp; **it does not rotate with cursor orientation** (text must stay upright).
- **Sanitization and truncation** (two levels): native-side `sanitize` (strip control characters, collapse whitespace) + a 28-character budget, **appending `…` at the end when truncating over budget** (result = 27 characters + `…`, total length still ≤28); the rendering side truncates with an ellipsis by **pixel width** (badge max width 188pt; overlong titles such as "Open Maps and search for a café" converge by pixels to `…`).
- **Color scheme**: pill background = session-color blended gradient, text white.

**Fonts**: the product language includes Chinese, so tool titles must support CJK/emoji glyphs and system font fallback. Approach:

- macOS: badge text uses Core Text (`CTLineDraw` to a bitmap) — the system font stack automatically covers CJK/emoji and avoids embedded font assets and licensing burdens.
- Windows: `DirectWrite` (or `DrawTextW` + system fonts) likewise; the product-chain Helper already depends on the D3D/WGC family, so DirectWrite adds no new runtime burden.
- Both platforms' font raster draws into their own overlay surface (macOS: that group layer's bitmap content / Windows: the DIB); text rendering branches per platform while **layout/truncation/timing logic stays shared** (pure functions at the same level as `motion_math`: badge layout width, ellipsis budget; no independent reveal state machine — the badge follows group visibility).
- The font family aligns with the product UI font (DESIGN.md convention), not Inter.

**No modifier chips**: this repo's tool-surface delivery/target semantics are not external (an internal delivery ladder) and have no corresponding display value; the badge shows only title text, leaving chips as a future option.

### 4.9 Gate: On by Default, Reserving a User Switch Interface

Requirement: on by default; in the future the user may choose (e.g. a superior requires a settings-page switch), with low integration cost. The design copies two ready-made patterns in the repo (user decision: default on first, no settings item exposed):

**Switch semantics = kill-switch (on by default, explicitly off)**, fully aligned with the `--disable-cps-activation` precedent (`helperConstants.ts:71-88`, whose motivation comment applies directly: it changes a native visible path, and on anomaly it must be turn-off-able without rolling back the build):

```text
L0 contract   helperConstants.ts: HELPER_DISABLE_MULTI_CURSOR_OVERLAY_ARG
          = "--disable-multi-cursor-overlay" (absent = on)
          + env translation PIXCODE_CUA_DISABLE_MULTI_CURSOR_OVERLAY →
          multiCursorOverlayDisableRequested(env) (recognizes only explicit 1/true/on/yes,
          the sole judgment point, modeled on cpsActivationDisableRequested)
L1 construction   helperLauncher.ts: HelperLaunchSpec.disableMultiCursorOverlay?:
          boolean (three-valued semantics) → buildHelperOpenArgs push
L2 injection   both launch chains pass it (sixth missed-pass warning; five precedents):
          product chain cuaHelperHost.createProductCuaHelperHost options +
          lazy-start chain computer-use-runtime.launchHelperApp
L3 Helper helperMain.ts argv.includes parsing → native:
          when off, sessionId routing is bypassed (all actions land on the "default" single cursor),
          behavior exactly equal to the current state — the old code path is naturally retained as the off state
L4 user surface (not done in this spec; interface reserved) AppSettings gains
          computerUseMultiCursorOverlayHidden?: boolean (hidden semantics,
          undefined = default on, no data migration, modeled on computerUseComposerEntryHidden);
          desktop main reads settings → issues via the desktopHostProcess env injection area → host translates
          into createProductCuaHelperHost; construction-time snapshot + Helper restart takes effect
          (same caliber as ghostCursorOverlay/backgroundMode; no hot switching)
```

Compatibility: old Helpers parse by allowlist and safely ignore unknown argv — "new desktop + old Helper" degrades to the current single cursor (feature absent), and an "off" instruction sent to an old Helper likewise has no side effects. No broker method / no IPC version bump.

### 4.10 Multi-Display and Coordinate Systems: Multiple Cursors on Multiple Screens Is a Hard Requirement

Multi-display requirements (existing root causes in the §3 table):

1. **Single-window following of the feedback screen (this repo's current state) fails under multiple cursors**: with two sessions on two screens, the window can follow only one and the other screen's cursor is invisible — exactly the mine this repo already fixed, recurring under multiple cursors. **Decision: macOS changes to one window per screen**, each window with `contentsScale = that screen's backingScaleFactor`, **skipping mirrored screens** (a mirrored display shares the source screen's coordinates). The known cost of cross-screen glide boundary jumps disappears with it (every screen has a window).
2. **This repo's two multi-display invariants are retained**: the CG→NS flip baseline is uniformly `PrimaryScreenFrame()` (never `mainScreen` — that is the key window's screen); when a point falls on no screen, fall back to the nearest screen, then the primary screen.
3. **Negative sentinels are forbidden** (when a secondary screen is left of/above the primary, global coordinates are negative, and a `pos < threshold`-shaped "unplaced" judgment inevitably misfires): this repo's ghost uses real CGPoints and has no such problem, but new motion/badge state **must use an explicit `placed: bool`** (or object encapsulation); any negative coordinate is a legal position.
4. **Coordinate-system layering and "display position = delivery position"**:
   - Cursor state always stores **global logical coordinates** (CG upper-left origin / Win32 virtual-screen physical pixels); at draw time subtract the **screen/window origin** and multiply by **that screen's scale**, both parameters passed explicitly.
   - **Display position = delivery position (same-source construction)**: the coordinates the overlay consumes are the same global coordinates as the input fire point (mac `move_to_target`'s x,y / win SendClickAt landing point); **there is no second coordinate-mapping chain** — structurally eliminating the "cursor display offset from the actual operation position" bug class; point→screen routing (deciding draw scale and occlusion-probe ownership) is a draw-time table lookup and does not change coordinate values.
   - The input side's virtual-screen normalization (SendInput fence-post: the denominator is `vw-1`, not `vw`) belongs to the input layer's existing duties; the overlay does not reimplement it.
   - New pure geometry module (no OS dependencies, unit-testable): screen enumeration, point→screen routing (**half-open interval** `>= x && < x+w`, so a seam point belongs to exactly one screen), seed clamp into **the target's screen** frame (not the primary screen), per-screen scale as a first-class DisplayGeometry field.
5. **Screen-configuration hot-plugging**: register a reconfiguration callback + **generation counter**; mismatched in-flight frames are discarded, and the whole window set is atomically replaced (no incremental add/remove).
6. **Windows: keep the union single window; mixed DPI is solved once by per-cursor scale on the drawing side** (no window splitting). The virtual-screen union single window (`SM_*VIRTUALSCREEN`; negative origins are legal and origin subtraction is correct) is untouched; the `UpdateLayeredWindow` surface is **physical pixels**, self-drawn per pixel, with no DWM secondary scaling — at paint time, draw the cursor and badge at the scale of "the screen under the cursor hotspot" (provided by display_geometry); different regions of one window at different scales are ordinary pixel operations. **Why not split**: macOS splitting was forced by the platform (NSWindow's single backingScaleFactor + Spaces cross-screen windows landing only on the largest-area screen, both mines this repo has stepped on); Win32 has neither constraint, so splitting brings no extra pixel correctness, only N copies of z-order re-pinning / N copies of capture exclusion / window-set consistency bookkeeping. The coordinate layer (global coordinates − screen origin × screen scale) is designed ready, so a future split needs no rework. Known inherent behavior: the cursor size steps when crossing a mixed-DPI seam (42px on a 100% screen → 84px on a 200% screen), taking the scale of the hotspot's screen — so under both window strategies, and likewise on macOS.
7. **Coupled changes for one-window-per-screen** (this repo's current single-window assumptions, split item by item):
   - Occlusion-probe self-exclusion: `g_window_server_id` single value → the set of all window ids;
   - Capture switch (`ghostSetCapture`/display-affinity class): takes effect on all windows;
   - `ghostState().windowFrame` invariant: changes to "the frame of the screen the cursor is on", reported per group;
   - z-order (ScreenSaver level + orderFrontRegardless): executed independently per window;
   - Idle orderOut: windows orderOut only when **all groups are hidden** (§4.7 alignment).

**Test strategy**:
Layout/routing/mapping are all extracted as OS-independent pure functions, table-driven over negative coordinates (secondary screens left of/above the primary), mixed scales (2.0/1.0/1.5), mirrored screens, seam points, and hot-plug generation; macOS live cases follow this repo's multi-display spec precedent (move to each active display's center point, asserting `windowFrame`/visibility), and Windows real-device verification goes in the P3 matrix.

## 5. Contract Change List

| Layer                                                                               | Change                                                                                                                                                                                                                                                                                                                                           | Compatibility                                                                                                                     |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| Broker request messages                                                             | **(Landed, in a form better than the original plan)** No new top-level field: `callBroker` injects the existing `pip_session_context` into all tool action messages (previously only `capture_app`), containing `session_id` (bare product sessionId) and a new optional `action_title` (cell title, §4.8)                                       | Old Helpers ignore the unknown sub-object = current single cursor; a new Helper receiving no field = `"default"` group / no badge |
| `ComputerUseRuntimeContext` (`src/tools/computer-use-runtime.ts`) + `cua-bridge.ts` | **(Landed)** context gains optional `actionTitle?: string`; `requestContext()` retains title from requestMeta; `requestMetaFor` passes snake `title` back                                                                                                                                                                                        | Pure TS internal field; no protocol/contract change                                                                               |
| `HelperNativeAddon` seam (`nativeAxSource.ts`)                                      | **(Landed, better than the original plan)** No per-method parameters: the seam gains optional `ghostSetRequestSession / ghostSetMultiCursorEnabled / ghostSessionTurnEnd / ghostRemoveSession / ghostBeginActionWithTitle`; the addon Proxy (`withGhostRequestSessionScope`) synchronously sets the request scope within the pointer-call window | Optional methods; TS side backward-compatible; when an old addon lacks the methods, the Proxy passes through                      |
| macOS `ghost_cursor.mm` NAPI/C ABI                                                  | The existing 13 exports gain optional sessionId variants (NAPI optional properties; the C interface adds a `ghost_cursor_move_to_session(...)` series, with old signatures retained as default forwarding)                                                                                                                                       | Binary surface only grows, never changes                                                                                          |
| Windows `ghost_cursor_win.cc` (new)                                                 | Exports a ghost\* NAPI surface aligned with macOS (with sessionId; mac-only focusRect/RenderPng may be deferred); `ax_win.cc` fire points (SendClickAt / postMessage\* / hitTest deterministic-delivery points) trigger with session                                                                                                             | New exports; no compatibility burden                                                                                              |
| Root `binding.gyp`                                                                  | Windows branch sources add `ghost_cursor_win.cc`, `motion_math.cc`, plus `gdi32/user32/dwmapi` linking; macOS branch adds `motion_math.cc`                                                                                                                                                                                                       | Only sources and libraries added; **do not change `src/native/binding.gyp` (old copy)**                                           |
| argv (`helperConstants.ts` / `helperLauncher.ts` / Windows launcher path)           | Existing `--ghost-cursor-overlay/--ghost-cursor-capture` untouched; new kill-switch `--disable-multi-cursor-overlay` (on by default) + env translation `PIXCODE_CUA_DISABLE_MULTI_CURSOR_OVERLAY`; `HelperLaunchSpec` gains `disableMultiCursorOverlay?: boolean`, **passed by both the product chain and the lazy-start chain** (§4.9)          | Old Helpers safely ignore unknown argv = current single cursor; no IPC version bump                                               |

## 6. Timing and State Diagrams

### 6.1 Multi-Session Concurrent Turns (Target Behavior)

```text
session-a (yellow)                 session-b (pink)
    │ turn-started(a)                  │
    │ (pending only, not shown)        │
    │ move(a,x1) → group a shows+glides│
    │                                  │ turn-started(b) (pending only)
    │                                  │ move(b,y1) → group b shows (SEED entry)
    │ move(a,x2) supersedes old anim   │
    │ click(a) ripple (yellow)         │
    │ turn-ended(a)                    │ move(b,y2) (unaffected by a ending)
    │ group a hides immediately (group retained) │
    │                                  │ turn-ended(b)
    │                                  │ group b hides immediately; all empty → window orderOut
Occlusion (any time, per-group probing):
  a user window covers a's action point → group a alpha=0 + drop pending ripples; group b unaffected
Current state: macOS has only one cursor overwriting positions throughout; turn-ended hides
everything as soon as anyTurnRunning=false (boolean guard). Windows has no cursor throughout.
```

### 6.2 Dual Chains of One Action (Input and Visuals Decoupled, Isomorphic on Both Platforms)

```text
agent ── node_repl js(code) ──▶ host: context.sessionId=sid (request-context)
                                            │ broker request {…, sessionId: sid}
                                            ▼
                                       Helper broker server
                          ┌── input chain (timing unchanged)────────┐
                          │ mac: AX press (after deterministic delivery)   │──▶ ghost_fire(sid, x, y)
                          │ win: SendClickAt / PostMessage│         │
                          │     (after deterministic delivery; physical lane   │         ▼
                          │      semantics and termination judgment untouched)     │  ghost group sid: Bezier glide
                          └───────────────────────────────┘  + orientation rotation
                                                (does not wait for arrival, does not block tool return;
                                                 the next command supersedes and replans)
```

### 6.3 Session Close Cleanup

```text
session-closed(sid) ──▶ coordinator ──▶ ghost_remove_session(sid)
                                         ├─ group removed (mac: layer tree; win: RenderMap+surface)
                                         ├─ tombstone[sid] = YES
                                         └─ late move(sid)/ripple(sid) → discarded
```

## 7. Phased Implementation and Acceptance

Each phase is independently deliverable and independently rollback-able (the feature has no new argv; rollback = revert the native seam calls). The order is deliberate: routing and the kinematics core go platform-independent first; the Windows phase carries the full capability in one step.

### P0: End-to-End Session Routing + Per-Session Turn Lifecycle + Gate (Platform-Independent)

1. Broker action messages pass `sessionId` through (source = `context.sessionId`, already flowing in, §4.1 — zero upstream changes on the SDK main chain); the `HelperNativeAddon` seam gains optional parameters; mac fire points carry session (landing on the `"default"` singleton first, behavior unchanged).
2. (The original "desktop/services sessionKey injection" item is deleted — research confirmed the SDK chain's context.sessionId already arrives per-request, so no injection is needed; alignment of the standalone stdio/HTTP entry points belongs to the standalone scenario, not this round.)
3. `ghostCursorTurnLifecycle.ts` goes per-session, deleting the `anyTurnRunning` boolean (aligned with §4.7: turn-ended hides that group immediately; turn-started does not show).
4. Gate (§4.9): kill-switch argv + env translation + both launch chains + helperMain parsing (off = sessionId routing bypass). No adoption/usage statistics.
5. Pure geometry module skeleton (§4.10.4): screen enumeration/point→screen routing/seed clamp, per-display scale as a first-class field (serving the single-window path first).

Acceptance: dual-platform unit tests (routing pass-through/default fallback/lifecycle isolation/gate default-on and env-kill/old Helper ignores) pass; behavior on all platforms is indistinguishable from the current state (cursor still a singleton).

### P1: macOS Multi-Instance + Multi-Color + One Window per Screen

1. The macOS overlay changes to **one window per screen** (§4.10: skip mirrored screens, per-screen contentsScale, hot-plug generation, single-window assumptions split item by item — occlusion-probe self-exclusion becomes an id set, capture takes effect on all windows, ghostState reports per group, idle orderOut only when all groups are hidden); the `PrimaryScreenFrame` flip baseline and fallback chain are retained.
2. `ghost_cursor.mm`: the global singleton refactors into per-window `NSMutableDictionary<key, group>` + tombstone; default-path behavior unchanged; new state uses an explicit `placed` flag (negative sentinels forbidden).
3. Color derivation in pure C++ (§4.5, including the shared art-vertex header) + macOS tint integration.
4. Occlusion probing goes per-group + whole-window opacity sinks to group opacity (§4.4 refactor point).

Acceptance: two agent sessions operating concurrently show two different-colored cursors on screen without overwriting each other; **with two sessions on two screens, each screen shows its cursor** (macOS live: move-to-center assertions per active display, following the live pattern of `ghost-cursor-multi-display-spaces.md`); single-session scenarios are indistinguishable from the current state; no residual layers after `session-closed`; a user window covering a's action point → only group a hides (immediately, ripples dropped), group b unaffected.

### P2: Kinematics Core + macOS Curves/Orientation

1. `motion_math.h/.cc` in pure C++ (§4.6), written as independent pure functions (no platform dependencies).
2. NAPI gains `ghostMotionSelftest`: deterministic scenario inputs return position/orientation sequences for vitest numeric assertions (the test-first landing point).
3. The macOS per-group state machine joins the tick; SEED entry; new commands supersede.

Acceptance: a single move visibly arcs + the arrow turns + a slight rebound; consecutive moves pursue smoothly with no jumps; no teleport regression appears.

### P3: Windows Overlay (Reusing P0 Routing + P2 Kinematics, in One Step)

1. `ghost_cursor_win.cc`: the full §4.3 suite (window/software raster/dirty rectangles/three cadences/z-order re-pinning/capture exclusion) + multi-instance RenderMap + color + curves + occlusion probing
   (§4.4: WindowFromPoint owner-walk, deterministic immediate / uncertain 300ms debounce). Virtual-screen union single window (negative origins legal, §4.10.6); **per-cursor paint scale integrated** (cursor/badge drawn at their screen's DPI; mixed DPI in one step, not left to P4).
2. Root `binding.gyp` Windows branch wiring; `windowsInputDispatch.ts` fire points carry session; launcher argv splicing.
3. Windows-side turn lifecycle wiring (P0's per-session takes effect on this platform).

Acceptance: on a Windows real device with two concurrent sessions, two different-colored cursors glide in curves without overwriting each other; `GetCursorPos` before/after confirms the real pointer does not move (no input leakage); a user window covering one group's action point → only that group hides; the screenshot-exclusion switch takes effect; idle CPU usage is negligible (the IDLE cadence releases the surface); on mixed-DPI screens the cursor draws at its screen's native scale (real-device verification when mixed-DPI hardware is available; otherwise pure-geometry unit tests cover point→screen→scale routing).

### P4: Badge + Polish (Both Platforms)

1. Badge (the full §4.8 suite): bridge context gains `actionTitle` (cell title into `ComputerUseRuntimeContext`) + broker same-path `actionTitle` + native badge layer + system-font text rendering (macOS Core Text / Windows DirectWrite; CJK must have glyphs); badge visibility binds directly to group alpha (no independent state machine; write pure-function tests first).
2. Reduced motion follows the system (each platform's own API).
3. Verify entry/exit animation details (fade-in, corner flipping).
4. (Windows per-monitor DPI already merged into P3 — union single window + per-cursor paint scale, §4.10.6; P4 retains only real-device mixed-DPI look calibration, if hardware exists.)

Acceptance: when an SDK-chain (node_repl cell) action occurs, a title pill appears beside the cursor (text is that cell's `title`, Chinese renders normally); **during cell activity the text stays visible, and when the cursor fades out/hides/is occluded the text disappears with it** (shared group lifecycle, no independent residue); consecutive actions in one cell do not flicker the text; pointer hover briefly looks back at a faded group's text; overlong titles truncate by pixels to `…`; direct MCP tool-surface calls (no title) have no badge throughout, with cursor/animation/occlusion/lifecycle unaffected.

## 8. Test Plan (Tests Before Code)

| Layer                  | Case                                                                                                                                                                                                                                                                                      | Location                                                                                        |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| TS unit                | Color derivation stability: same id always same color; `agent-3`→palette 3; single letter; FNV branch                                                                                                                                                                                     | `test/` (vitest, pure-function mirror implementation + cross-check against the native selftest) |
| TS unit                | Turn lifecycle per-session: turn-ended hides that group **immediately** (no longer waiting for anyTurnRunning); turn-started does not show; after closed, the tombstone discards late events                                                                                              | Rewrite/extend `ghost-cursor-turn-lifecycle.test.ts`                                            |
| native/live            | Occlusion per-session: deterministic occlusion hides **only that group** immediately + drops ripples; uncertain state 300ms debounce does not swallow ripples; one group's fade-out does not drag others (group opacity refactor)                                                         | Extend native contracts + macOS live cases                                                      |
| TS/native              | Badge: **advances and retreats with the group lifecycle** (group hidden, text disappears; no independent residue), hover look-back, pixel truncation; Chinese titles have glyphs (CJK rendering regression); bridge context passes the cell title through; direct MCP calls have no badge | P4, vitest pure functions + live visual verification                                            |
| TS unit                | Broker messages carry sessionId pass-through / default fallback                                                                                                                                                                                                                           | `test/` broker protocol                                                                         |
| TS/native              | Gate: on by default; env-kill three-valued semantics (only explicit truthy values recognized); both launch chains splice argv (guarding against a sixth missed pass); when off, sessionId bypasses to default; unknown argv ignored by old Helpers                                        | `test/` + helperLauncher contract                                                               |
| Pure geometry unit     | Multi-display: negative coordinates (secondary screens left of/above the primary) are legal, point→screen routing half-open seams, seed clamp into the target screen, mixed scales (2.0/1.0/1.5), mirrored screens skipped, hot-plug generation mismatch discarded                        | Table-driven, no OS dependencies                                                                |
| Native contract        | NAPI surface extension (mac per-session variants, the full win ghost\* suite exists, default-parameter compatibility)                                                                                                                                                                     | Extend `test/native/ghost-cursor.test.ts` + new win contract                                    |
| Kinematics numeric     | `ghostMotionSelftest`: endpoint continuity, tangent orientation, spring convergence, supersede replanning                                                                                                                                                                                 | P2, vitest numeric assertions (same assertions on both platforms)                               |
| macOS real-device live | Two concurrent sessions move without interfering, color distinction, close cleanup; **two sessions on two screens each see their cursor** (per-screen center-point assertions, following the multi-display live pattern)                                                                  | Modeled on the `test/native/ghost-cursor-feedback-live` pattern                                 |
| Windows real device    | Two concurrent sessions (reusing the `windows-harness-parallel-experiments.mjs` dual-MCP-session form, P6 already verified); real pointer does not move; z-order/screenshot exclusion                                                                                                     | New `test/matrix/` cases, `platforms:['win32']` + three-layer gating, `*.cua.test.ts` naming    |

## 9. Explicitly Not Doing

1. **No MCP cursor tools**: sessions in this repo are host-driven; the agent should not control its own cursor style; the configuration surface keeps only the existing argv switches.
2. **No `.cua-theme` theme ecosystem** (dotLottie compilation/installation/CLI): ghost art remains built-in vector drawing + tint; a heavyweight theme system does not match the product form.
3. **No change to the single-writer model**: `ControllerLease`'s globally unique controller is untouched; multiple cursors are only display-layer concurrency, and input delivery still goes through the existing arbitration.
4. **Linux is out of this spec's scope**: no overlay; cross-platform porting gets its own spec.
5. **No arrival waiter**: tool returns do not wait for the cursor glide to complete.
6. **No replacement of the Windows indicator strip**: the indicator strip (global "PixCode is operating" state) and the cursor (per-session position visualization) are semantically complementary and coexist; if the product later wants to merge them, that is a separate discussion.
7. **No relative z-slot pin** (`orderWindow:relativeTo:` / SetWindowPos relative insertion): keep this repo's "always on top + point occlusion probing" model — probing is naturally per-cursor and avoids the multi-cursor occlusion contradiction of a single z slot (§4.4).
8. **No hot switching for the gate**: construction-time snapshot + Helper restart takes effect, consistent with the existing ghostCursorOverlay/backgroundMode caliber; no broker method or IPC version bump for this (§4.9).

## 10. Risks and Questions to Confirm

Risks:

1. **Regression surface of splitting singleton semantics** (macOS): target-binding probing (pid/windowId pixel ownership), occlusion debounce, multi-display following, keyPulse/focus-rect all need item-by-item per-session; P1 must regress against the timing-coupling checklist in `ghost-cursor-revival-and-polish.md` item by item.
2. **libuv main-thread constraint** (both platforms): the mac tick and Napi share a thread; with multiple groups animating + high-frequency commands, mind tick frame-merging (one frame drives all groups); the Windows command channel only delivers and never renders, with rendering entirely on the window thread — neither side allows per-group independent timers.
3. **Version negotiation for broker-message extension**: new fields must be harmless to old Helpers (unknown fields ignored); confirm the broker protocol parser's tolerance of unknown fields before fixing the field form.
4. **Animation vs `CATransaction` conflict** (macOS): after positions switch to manual sampling, `setDisableActions:YES` must be kept, or implicit interpolation stacked on sampling causes jitter.
5. **Windows z-order/timer pitfalls**: lingering in the topmost band needs explicit NOTOPMOST normalization; `SetWindowPos` insert-after semantics are "one slot below the target"; the default 15ms timer resolution halves animation speed (dt clamp + 1ms resolution in the ACTIVE cadence); cross-thread `SetTimer` wakes IDLE.
6. **Windows real-device verification dependency**: matrix cases run only on Windows real devices + opt-in; CI cannot guard them — the floor must be filled by contract/numeric tests runnable on mac.
7. **Occlusion-probing cost and shared snapshot**: if multiple groups each enumerate the window list, cost multiplies by N; there must be one snapshot per probe tick shared by all groups (§4.4), and probing runs only while active groups exist.
8. **Group opacity refactor regression surface**: after whole-window opacity sinks to group opacity, all three paths — idle fade-out, occlusion suppression, turn-end immediate hide — go through group alpha; P1 must regress path by path (the timing-coupling checklist in `ghost-cursor-revival-and-polish.md` applies equally).
9. **One-window-per-screen refactor regression surface** (macOS): the current single-window assumptions must be split item by item (occlusion-probe self-exclusion, capture switch, `ghostState().windowFrame` invariant, z-order, orderOut timing, §4.10.7); pure-geometry unit tests first + dual-screen live acceptance are hard gates; no incremental window add/remove (whole-set atomic replacement + generation).

To confirm manually (before implementation):

1. **sessionKey injection point (confirmed, subagent research)**: the SDK main chain needs no injection at all — `trace.sessionId → request-context.session_id → context.sessionId` already flows per-request into the Helper (cua-bridge required validation), and `pip_session_context.session_id` is likewise the bare product sessionId, the same key as turn events. The cursor key is fixed as the bare sessionId (§4.1); neither `sessionKeyFor`'s composite key nor `ToolDeps.sessionKey` is mixed in. If the standalone stdio/HTTP entry points need alignment (standalone scenario), the injection points are `index.ts main()` and session creation in `http-server.ts`, not this round.
2. **No displayName** (decided): the badge shows the cell title only on the SDK chain; direct MCP calls/standalone have no title and no badge. `turn-started` gains no `displayName` field (the protocol stays at zero additions), and the corresponding §5 contract-table row is deleted.
3. **Reduced motion follows the system** (decided): no user settings item; P4 implements per-platform system APIs.
4. **The Windows indicator strip and cursor coexist** (decided): semantically complementary (global state vs per-session position); this spec designs for coexistence; whether to merge is left to later product evaluation.
5. **Stroke strategy decided** (same-hue deepening, see §4.5): if individual light colors still miss the bar at P1 visual verification, tune the deepening ratio (without touching the color card).

## 11. Key Landing Files

- Shared: `packages/pixcode-cua/src/native/motion_math.h/.cc` (kinematics + color derivation + art vertices, pure C++ compiled on both platforms), `display_geometry.h/.cc` (screen enumeration/point→screen routing/seed clamp/per-display scale, pure geometry), root `binding.gyp` (both platforms' sources)
- Gate: `src/broker/helperConstants.ts` (argv constant + env translation), `src/broker/server/helperLauncher.ts` (HelperLaunchSpec), `src/broker/server/cuaHelperHost.ts` + `src/tools/computer-use-runtime.ts` (both launch chains), `src/broker/server/helperMain.ts` (argv parsing → native)
- macOS: `src/native/ghost_cursor.mm` (multi-instance + curve rendering), `ax_macos.mm` (fire points carry session)
- Windows: `src/native/ghost_cursor_win.cc` (new, the full §4.3 suite), `ax_win.cc` (fire points carry session), `src/broker/server/windowsInputDispatch.ts` (trigger wiring)
- Seam/routing: `src/broker/server/nativeAxSource.ts` (`HelperNativeAddon` optional parameters), `src/backend/broker-client.ts` (action messages carry sessionId, sourced from context.sessionId)
- Lifecycle: `src/broker/server/ghostCursorTurnLifecycle.ts` (per-session), `src/pip-session/coordinator.ts` (closed→remove), `helperMain.ts`
- Host: `packages/services/src/pixcode-agent/cuaOperationTurnTracker.ts` (turn-event sessionId same-source reference; no changes needed)
- Tests: `test/native/ghost-cursor.test.ts`, `test/ghost-cursor-turn-lifecycle.test.ts`, `test/multi-cursor-overlay-gate.test.ts`, `test/multi-cursor-routing.test.ts`

## 12. Implementation Record (2026-10-24)

Status: P0–P4 implemented (fully usable on macOS); P3 Windows code is ready, with real-device compilation and acceptance pending (the mac development machine cannot compile the win branch). Semantics follow §1–§11; this chapter records only landing facts, deviations from the original plan, and verification conclusions.

### 12.1 Landing Scope (Corresponding to §7 Phases)

- **P0 routing**: `callBroker` injects `pip_session_context` (including `action_title`) into all tool action messages; the Helper `brokerServer` builds a request-level ALS scope before dispatch; `nativeAxSource`'s addon Proxy synchronously sets the native request scope within the pointer-call window (`ghostSetRequestSession`); the keyboard async worker (`InputWorker`) **copies the sid at enqueue** and closes explicitly in OnOK with `ghost_cursor_end_action_session(sid)`.
- **P0 lifecycle**: `ghostCursorTurnLifecycle.ts` rewritten as `withGhostCursorSessionLifecycle`; the `anyTurnRunning` boolean guard deleted.
- **P0 gate**: kill-switch argv + env translation + both launch chains + helperMain parsing (off = ResolveKey always "default", behavior = current state).
- **P1 macOS multi-instance**: `ghost_cursor.mm` rewritten — one window per screen (CGGetActiveDisplayList as the truth source, mirrored screens skipped, per-screen contentsScale, whole-set atomic replacement + generation), per-session layer groups, group-container opacity (idle×occlusion sunk to the group), per-group occlusion probing (one shared window-list snapshot per tick), idle lease via a single global timer sweeping the min-deadline (per-group independent timers not allowed).
- **P2 kinematics**: `motion_math.h/.cc` pure C++; the macOS 16ms pump timer drives all groups in one frame.
- **P4 badge**: the full cell-title chain (§4.8 chain diagram); the badge layer hangs on the group container; macOS CATextLayer system font (CJK has glyphs); two-level truncation (28-codepoint sanitization + 188pt pixel width).
- **P3 Windows**: `ghost_cursor_win.cc` in full (§4.3) + `ax_win.cc` fires after SendClickAt success. **Real-device compilation passed (2026-10-25: added the `dwmapi.h` include + moved C ABI declarations out of the anonymous namespace); enable-chain/fire-point completion and real-device acceptance finished 2026-10-26**: move fire added after `SendAbsoluteMove` success (following the `PublishGhostMoveForTarget` pattern in `ax_macos.mm`; pid=0 takes `ghost_cursor_move_to`), PostMessage click/drag fire `ghost_cursor_move_to_target` after burst success (pid/root from the request, the same semantics as the macOS PostMessage path's `move_to_current_target` — in background mode the real cursor does not move, so the ghost must take a targeted move to drive the cursor to the click position); the badge goes through the existing addon Proxy (`withGhostRequestSessionScope`)'s `ghostBeginActionWithTitle`, and native fire points need no session parameter (the established caliber of the §5 item 1 implementation deviation). **2026-10-26 second-round real-device fixes (Windows clicks always showed the default blue cursor + foreground clicks moved the user's mouse away)**:
  (a) `GHOST_SESSION_SCOPED_METHODS` list gained Windows' `postMessage*Async` series (previously only the macOS `*ToWindow` series; the list spun empty);
  (b) Windows AsyncWorkers (PostMessage click/drag/foreground ClickAtPointAsync) fire after the Proxy has cleared the request scope — aligned with the macOS `_session` variant pattern, `ghost_cursor_win.cc` gained explicit-sid variants `ghost_cursor_{move_to_target,click_ripple_target}_session`, with the NAPI enqueue side copying into `request.ghost_session` via `CaptureGhostSessionFromScope()` within the scope window;
  (c) the foreground SendInput path gained real-cursor snap-back (`SendClickAt`/foreground `Drag` record a `GetCursorPos` snapshot and `SetCursorPos` restores it after settle; the user pointer only "flashes", and the only continuously visible cursor on screen is the ghost session-colored one; pure move/scroll keep hover-positioning semantics without snap-back, and the separated mouseDown/mouseUp path is explicit user control and also does not snap back).
  **2026-10-26 third-round real-device fixes (surface pixels complete but invisible on screen)**: a self-built helper reproduction chain (real argv starting `dist/windows-helper.js` → broker pipe sending `click`) + surface-memory BMP dumps proved the rendering pipeline fully correct (groups/dirty regions/ULW present normal, pointer + ripple pixels complete in the DIB), with the break in DWM composition. Two root causes:
  (a) **z-order sinking** — `RepinZOrder` sent `HWND_NOTOPMOST` only once, guaranteeing no in-band position, and later windows pressed the window to the bottom of the z-order, fully invisible; fixed with targetless placement: an `HWND_TOPMOST → HWND_NOTOPMOST` instantaneous double-hop landing at the front of the non-topmost band (the user's foreground window still above it).
  (b) **alpha premultiplication** — `BlendPixel` previously wrote straight (non-premultiplied) BGRA, while ULW's `AC_SRC_ALPHA` requires premultiplied; pixels with alpha<255 (glow/stroke/ripple edges) were overexposed or invisible; fixed by blending in straight space and multiplying by `out_a` before writing to convert to premultiplied. Also: CreateWindowExW failure gained stderr logging (previously commands were silently discarded, at extremely high troubleshooting cost). Verification: screenshot + vision model confirmed the blue pointer (#1F8CFF, white stroke) + ripple presented precisely at the click point.

### 12.2 Implementation Deviations from the Original Plan

1. **Session injection point** (§5's original plan was "broker messages gain a sessionId field + optional HelperNativeAddon seam parameters"): the landing instead reuses the existing `pip_session_context` extended to all action messages + a Helper-side ALS scope + the addon Proxy. **Zero new broker-message fields and zero native fire-point C ABI signature changes** — old Helpers ignore the unknown sub-object = current behavior, with compatibility better than the original plan.
2. **Keyboard async worker**: begin on the enqueue-side main thread (AppKit thread constraints as before), with the sid copied along with the worker; end passes the sid explicitly in OnOK.
3. **Palette hash distribution measured**: 200 UUIDs cover all 11 colors (9–27 times per color), with collisions matching the uniform expectation; two sessions on one screen sharing a color is an acceptable stable-hash coincidence (§4.5).

### 12.3 New NAPI Surface (Aligned on Both Platforms)

`ghostSetRequestSession` / `ghostSetMultiCursorEnabled` / `ghostSessionTurnEnd` / `ghostRemoveSession` / `ghostBeginActionWithTitle` / `ghostBeginAction` (+ optional sid/title trailing parameters) / pure-function selftests: `ghostPaletteSelftest` / `ghostMotionSelftest` / `ghostGeometrySelftest`.

`ghostState()` extensions: `multiCursorEnabled` / `sessionCount` / `displayGeneration` / `windowFrames[]` (per screen) / `groups{}` (per-group alpha/position/color/animation/badge details); top-level fields map to the default group (old-assertion compatibility).

### 12.4 Verification

- Unit tests: `test/ghost-cursor-turn-lifecycle.test.ts` (per-session rewrite), `test/multi-cursor-overlay-gate.test.ts` (env three-valued/argv splicing), `test/multi-cursor-routing.test.ts` (ALS/injection/compatibility/truncation), `test/native/ghost-cursor.test.ts` (new exports + three selftest numeric assertions). All 916 affected cases passed; typecheck/lint/architecture gates have no new issues.
- macOS live self-verification (this machine): two sessions each display/glide/orient/badge; turn-end hides only that group; remove+tombstone discards late commands; gate-off bypasses back to a single cursor; after all groups hide, the window orderOuts.
- Unverified items: Windows real device (compilation/two sessions/mixed DPI/screenshot exclusion — code ready, awaiting `test/matrix` real-device runs); macOS dual-screen split live (single-screen development machine; logic covered by display_geometry table-driven unit tests).

### 12.5 Follow-Up Items

- Windows real-device acceptance (the §7 P3 acceptance checklist).
- Windows badge text rendering switches to DirectWrite (currently GDI luminance-approximated alpha); macOS CATextLayer already covers CJK, Windows uses Microsoft YaHei UI, neither with embedded fonts.
- User settings-page switch (if a superior requires it): integrate per the §4.9 L4 plan (AppSettings hidden boolean → env injection → the ready-made `multiCursorOverlayDisableRequested` translation point); a small desktop-side change, not touching the CUA chain.

### 12.6 Visual Corrections (2026-10-25)

- **Shape re-skin**: the old 22×28 triangle arrow → the producer's built-in 8-vertex arrow outline (128 canvas → 42pt footprint, 8 glow layers + white stroke + session fill, §4.5). Vertex/layering tables go into the shared `motion_math.h`; macOS uses multi-layer `CAShapeLayer` (transform scaling 42/128 + rotation around the tip), Windows uses `FlattenCursorArtPt` polylines + `FillPoly`/`StrokePolyline` software raster; the old hotspot ring (bloom layer / Windows FillRing hotspot ring) is deleted on both platforms.
- **Landing-point root-cause fix**: `CursorMotion::MoveTo`'s `kClickOffset=16pt` removed. Under this repo's tip-anchored rendering, that offset put the tip 11.3pt upper-left of the click point, misaligning the ripple center from the tip. Now the landing point = the click point, with ripple and tip concentric (§4.6).
- **Badge position**: `kBadgeOffsetY` 25 → 45pt, avoiding the 42pt new art's body/glow (§4.8); the two hard-coded 25.0 values in Windows' `PaintBadge`/`PaintBadgeText` switch to the shared constant as well.
- **Truncation gains an ellipsis**: character-level 28-codepoint truncation appends `…` at the end (27+…); rendering-level pixel-width truncation behavior is unchanged.
- **keyPulse inflation fix (2026-10-25 real-device regression)**: after the re-skin, the dot's model transform contains the canvas→pt scale (42/128); hanging a `transform.scale` keyframe animation directly on the dot makes rendering replace the scale with ~1.0 (Core Animation's composition semantics for "model already scaled + scale animation" cannot be relied on — model/presentation readings are correct but the bitmap inflates 128/42≈3×). Fix: add an identity wrapper layer `pulse` outside the dot and hang the animation (pure multipliers 1/0.92/1.03) on the wrapper — on an identity base, replacement semantics = pure multiplication, unambiguous. Windows software raster has no such problem.

### 12.7 Background-Delivery Dual-Cursor Fix (2026-10-25 Real Device)

Phenomenon: clicking a target that is occluded (in the background) shows a **second default-colored cursor** on screen; foreground clicks are normal. Two root-cause layers, both necessary:

1. **TS list omission**: `GHOST_SESSION_SCOPED_METHODS` (`nativeAxSource.ts`) did not list the `*ToWindow(Async)` background-delivery methods — the addon Proxy passed through, and the request scope was never set when `QueueBackgroundInput` enqueued.
2. **Native async landing lacks an explicit sid**: `BackgroundInputWorker` runs on a libuv worker; when the visual fire (`PublishGhostMove/Click`) lands on the main queue via `dispatch_async`, the scope has been cleared, and non-session variants (`ghost_cursor_move_to_target` etc.) fall back to the `"default"` group.

Fix (aligned with the keyboard InputWorker's existing pattern):

- Native: `ghost_cursor.mm` gains explicit-sid variants `ghost_cursor_move_to_target_session` / `ghost_cursor_click_ripple_target_session` (`GroupForExplicitSession`: empty/default → request scope, otherwise lazy group creation by sid + tombstone interception); `BackgroundInputRequest` gains a `ghostSession` field, copied within the scope window at enqueue, with the 6 Actions (click/move/scroll/drag/mouseDown/mouseUp) passing through to `PublishGhost*`.
- TS: the list gains 12 background method names (begin/end have no visual fire points and are not listed); a new unit test locks "background fire-carrying methods must enter the scope list".

Architectural implication: **every new visual-fire-carrying path must wire all three layers together** — the scope list (TS) + enqueue copy (if there is an async boundary) + an explicit session variant (native fire point). The keyboard InputWorker, element actions, and background delivery are now isomorphic in all three places.

- The badge timing contract is unchanged (group lifecycle, no autonomous fade-out — the user decision maintains the §4.8 original plan).
- Verification: `ghostMotionSelftest` landing assertions changed to the exact target point (400/300); `ghost-cursor.test.ts` sanitize assertions gained the `…` ending; macOS `ghostRenderPng` off-screen rendering visually checked the new shape and badge spacing.
