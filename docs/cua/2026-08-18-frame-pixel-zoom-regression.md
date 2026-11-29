# CUA Screenshot Pixel and Zoom Regression Test Record

Status: producer, standalone MCP, PixCode Agent, and visible Desktop Kimi K3 real-device paths all pass; Skill slimming candidates await MR/CI revalidation; transparent overlay window pixel ownership fixes landed in producer, catalog pin awaits bump

## 0.5.8 Transparent overlay windows silently intercept coordinate clicks

0.5.6 unified capture and dispatch pixel ownership onto WindowServer snapshots, and that part works as expected; this round exposed
gaps in **ownership candidates themselves**. Coordinate click delivery pins `SLEventPostToPid` directionally to resolved owner windows,
with no OS hit judgment behind it, so "the first front_to_back window whose bounds contain the point" is the hit judgment itself. Any on-screen window covering
that point intercepts clicks — regardless of whether it ever drew pixels there, with tools still returning success.

Trajectory `model-io-sess_364a4761` (2026-08-19 19:19–19:53, Helper 3.8.1 / producer 0.5.7) lost three consecutive
clicks, with return-body `resolved_app_ref` truthfully recording delivery targets:

| Request # | Window actually receiving clicks                                               | layer    | bounds              |
| --------- | ------------------------------------------------------------------------------ | -------- | ------------------- |
| 18        | `com.electron.lark.iron` (Lark screen-sharing prompt layer LarkSSPromptWindow) | Non-zero | `[0,0,1512,982]`    |
| 25        | `com.volcengine.corplink.networkextension-wrapper` (Feilian network extension) | 25       | `[0,0,1512,982]`    |
| 31        | `now.typeless.desktop` (Typeless "Status")                                     | 1001     | `[381,482,750,500]` |

All three had `isError=false`. 22 tool calls went to locating and moving these invisible windows. On machines with Feilian installed, **any point** on the main screen
belongs to its wrapper window, making coordinate clicks not occasionally wrong but unusable screen-wide.

Exclusion methods and several obvious alternative criteria all fail (full measurements across 26 on-screen windows on one machine):

- `kCGWindowIsOnscreen` is true for all three, already a snapshot precondition;
- Window-level `kCGWindowAlpha` is 1.0 — content transparency shows only in per-pixel alpha (Feilian's window uniformly 4/255
  across 2.39 million pixels), invisible to existing `alpha<=0` filters;
- Excluding by `layer!=0` would wrongly kill 13 layer-25 `com.apple.controlcenter` menu-bar items and 3 Notification Center
  desktop widgets, while missing Lark's layer-0 ghost window sharing real windows' bounds and ranked **before** them;
- `SLSFindWindowByGeometry` does only geometry/shape queries, returning the same overlay windows for the same points;
- Per-window `CGWindowListCreateImage` alpha capture separates them, but at 75–85ms per candidate it is unusable on delivery paths.

Criteria changed to windows' own event masks declared to WindowServer: `SLSGetWindowEventMask`'s
`kCGEventLeftMouseDown` bit. Overlay windows measure `0x00005c28` / `0x00005c08` (bit 0), all real click
targets measure `0xee5cffde` or `0xee5efffe` (bit 1). This also explains why users never noticed — overlay windows are click-
through, real clicks always passed through, and only window-pinned synthetic delivery forces events into windows that declared they take no clicks.

Delivery mechanisms are unchanged, only candidate filtering before existing `SLEventPostToPid` paths, preserving background operation, no focus stealing, and no system
cursor movement. Fail-closed errors now surface skipped windows' identities, with recovery pointing to
`open_application(activate=true)` raising target windows rather than moving overlay windows in users' environments.

Producer-side contracts and measured data live in upstream `docs/frame-pixel-zoom-regression.md` §v0.5.8. Producer commit
`baa016908`, merged into upstream main with `da7cbaf241cc2c279fdc4cbd30df9a990db559ec`, catalog pin bumped
to that sha. Real-device revalidation case: with Feilian (or any transparent full-screen overlay) present, pure coordinate clicks on its covered areas silently misdelivered to overlay windows returning success before fixes; after fixes they should hit visible layer-0 windows below, with layer-25 menu-bar status items
still hittable by coordinate clicks. Lark's layer-0 ghost window sharing real windows' bounds and ranked before them is the second live
case of the same class; layer-only filtering schemes still produce dead clicks
on it.

## 0.5.7 Skill slimming and Zoom usage boundaries

The official Computer Use Skill is a model decision guide, not a producer development manual. Runtime contracts stay
`AX element -> visual fallback -> verify`: whenever AX trees can locate and express actions, use element
targets, staying background-safe without focus stealing; only when AX cannot locate or express targets do requests fetch final rasters and use
coordinate targets.

Models read integer `(x,y)` only from rasters delivered by current tool results, carrying adjacent `frame_id` verbatim. All
resize, byte-budget, Retina/DPI, crop, window/display origin, and native dispatch projection work happens inside
`@pixcode/pixcode-cua`, never requiring model computation.

Zoom is outside routine flows. Targets clearly identifiable in current rasters must click directly; only when targets are too small or
ambiguous for reliable point selection does Zoom serve as a last resort. C07 model prompts and tool descriptions use identical
boundaries, avoiding presenting `screenshot` and `zoom` as default steps side by side.

Corresponding producer candidate is
`52da434158df32f6d0825db6af1c3d263754c44c` (`v0.5.7`). Visible Dev Apps used Kimi K3
on C07 Canvas fixtures leaking no geometry coordinates, executing
`list_apps -> get_app_state(include_screenshot=true) -> left_click(strategy=event)`; no Zoom calls,
no repeated screenshots, with first clicks proven `trusted=true`, `matched=true` by authenticated DOM oracles.

## 0.5.6 No-AX screenshot click regression

This round's root cause was screenshot owners and click owners using two authorities: capture provenance came from
WindowServer, while pre-dispatch used AX hit-tests. Full-screen Dock layer-20 management windows were therefore misidentified as owners on capture
sides, while AX hit lower-layer Chrome, rejecting even instant clicks as
`frame_live_owner_changed`.

Fixed pixel paths unify onto WindowServer snapshots. Only `com.apple.dock + non-zero layer + covering complete target displays` management surfaces pass through; small Docks, menus,
popups, and other overlays keep blocking. Full images, `get_app_state(include_screenshot=true)` window images, and
Zoom sub-images all compare capture/live owners, window bounds, and display
topology before Helper final dispatch, without AX `elementAtPoint`/`captureApp`. Element targets/AXPress are
unchanged.

C07 keeps canvas-internal targets unlocatable by AX trees, adding direct MCP and PixCode Agent evidence layers.
marker-grid covers window/full/zoom, recording raster hashes/sizes, frame ids, crops, pixels, independent projection points,
capture/live owners, raw dispatch methods, and authenticated DOM hits. These changes enter no conversation
state, snapshot/replay, or phone remote paths, so conversation catalogs/matrices stay unchanged.
macOS Accessibility/Screen Recording are authorized; pixel implementation producer `625b32ad`'s direct C07 and
Calculator AX regressions both scored 100. Standalone marker-grid window frames, full images, Zoom, and stale-frame
gates all pass; visible PixCode Desktop Kimi K3 also completed no-AX canvas clicks using window screenshots' exact
`frame_id`.

Visible Desktop first regressions also exposed an independent development-cache problem: MCP bundles correctly keep native `sharp`
external, but development-state `~/.pixcode/cli/plugins/cache` syncing only JS cannot resolve that dependency, making
screenshots and Zoom report `Cannot find module 'sharp'`. Development caches now reuse product-packaged sharp runtime
staging with real native load smokes; after syncing, the same K3 case passes on new MCP processes. Product packages and
development caches therefore share one native media dependency path, no longer relying on repository-root hoist accidental visibility.

## Background and baselines

2026-08-13 Godot chess trajectories came from old coordinate protocols. In trajectories, models receiving
`756×485` Zoom images still submitted `(295,623)`; old implementations rejected screenshot coordinates yet allowed models to switch to
screen coordinates for execution; another used `state_id/index` as Zoom targets, producing meaningless
`12×14` images. Both old behaviors must now serve as negative replays, not success baselines.

Minimum producer baselines for pixel integrity are
`72a8487d5a1bf1dfa2a31b282aafc4093a997b3e`. Candidate producers must succeed that baseline
while retaining `./frame-contract` exports, immutable `frame_id`, final raster cropping, and Helper
provenance gates. Package/tag version bumps alone never substitute for implementation proof.

This round's final integration candidate is
`52da434158df32f6d0825db6af1c3d263754c44c` (`v0.5.7`). It inherits
`611304ccccc92e10cd97635a8cc886e0e2e3519e`'s complete stable-click baseline, merging
`2fdac16ebef758d7866586d1a9de0fb3ae74e8b4`'s screenshot clicks, Ghost Cursor, and active HTTP
request lifetime fixes, plus `d55c5f3a7713a3499bfd7102fd7d2842b53e71ec`'s producer surface
simplification. The former inherits
`a0d4eaca6342b3cbff41b444309726873d0f5b11`'s final raster and old chess-trajectory negative replays,
completing stable `structuredContent.code` for sub-Agent runtime-scope rejections and unifying WindowServer
screenshot/dispatch owner authority with retained-raster Zoom crops. PixCode catalogs
lock exact commits, unifying wrapper, bundled skill, Helper runtime contract, and producer
final package versions at `0.5.7`.

Standard `pnpm dev:desktop` builds must unconditionally treat CUA plugins as development-state filesystem seeds,
writing `sharp` and current-platform native closures into seed sources before building agents. Callers must not need extra
`PIXCODE_CUA_DEV_MODE=1` settings; otherwise bootstrap atomically replaces caches with same-version seeds lacking `sharp`,
failing `screenshot`, `zoom`, and `get_app_state(include_screenshot=true)` simultaneously in real model turns.

Model-visible `frame_id` uses short opaque tokens (e.g. `frame-a1b2c3d4`), exposing no model-guessable
generations. `get_app_state` returns in `image_ref -> image -> frame hint -> AX tree` order; hints repeat exact tokens beside
images and require acting before next visual observations, preventing long AX trees from squeezing frame
provenance out of bounded transcripts. Those hints issue no authority; sole authority remains structured `image_ref` adjacent to final rasters.
Private session/generation, latest/supersession, TTL, digest, and Helper
native provenance gates stay unchanged.

## Contracts and timing

```text
capture/zoom -> final raster + frame_id -> model {frame_id, x, y}
                                              |
                                              v
                           registry live/bounds check
                              | current       | stale/invalid
                              v               v
                     Helper provenance       reject
                              |               broker calls = 0
                              v
                           actuate once
```

- Coordinate targets accept only `{type:"coordinate", frame_id, x, y}`, with `x/y` as integers.
- `space:"screen"`, `space:"screenshot"`, and `state_id/index` coordinate compatibility formats all reject.
- Zoom crops from rasters models actually received, without re-screenshotting or leaking source screen geometry.
- Stale, out-of-bounds, and window/owner/topology changes must fail closed before native actions.
- Success judges by fixture business-marker changes, never CGEvent/AX call success alone.

## Automated cases

1. **Old-trajectory negative replays**
   - `(295,623)` on `756×485` frames rejects out-of-bounds with zero broker calls.
   - Old `space` and `state_id/index` targets reject at schema stages.
   - Screenshot A -> zoom B then referencing A returns stale/superseded with zero broker calls.
2. **C07 sequential stress**
   - screenshot -> zoom -> click hits unique canvas markers.
   - screenshot -> zoom -> screenshot -> old-frame clicks reject.
   - Retina, odd sizes, negative screen origins, and partial out-of-bounds crops preserve pixel-center projection.
   - Old frames reject after resize/move, owner, or display topology changes.
3. **PixCode last mile**
   - `image_ref` sits adjacent to images with bytes, MIME, and dimensions unchanged.
   - Invalid, duplicate, and cross-session frames reject before action broker RPCs.
   - Producer candidates missing frame-contract exports fail version-consistency gates; minimum-baseline merge relations record separately in
     immutable provenance, never inferred from semver.

## macOS real-device acceptance

- Run deterministic marker-grid/C07 replays first, then direct MCP, PixCode Agent, and visible
  PixCode Desktop real-model paths separately.
- Each run retains raster SHA-256/sizes, frame_ids, model pixels, projection points, window/display provenance,
  pre/post-click business markers, and screenshots; complete image bytes from provider requests are never saved.
- Deterministic window/full/Zoom must all hit correctly; real-model paths must hit correctly or reject safely before native actions,
  never substituting tool-returned success for fixture business results.
- Models selecting wrong regions with correct projection classify as visual/semantic failures; wrong frames, wrong coordinate systems, or wrong physical points classify as
  pixel coordinate regressions.

## Current evidence

| Level                                        | Result                   | Notes                                                                                                                                                                                                                                        |
| -------------------------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Historical `v0.5.3/6d02fc3c`                 | Rejected                 | Forked from `72a8487d`, missing frame-contract; proving identical version numbers insufficient to prove implementations                                                                                                                      |
| Producer frame baseline `v0.5.4/a0d4eaca`    | 2750 passed, 38 skipped  | 225 files passed, 3 files skipped; including frame, Zoom, Retina, stale, native gate                                                                                                                                                         |
| Final producer `v0.5.5/372cbac9`             | 2766 passed, 23 skipped  | 227 files passed, 1 file skipped; completing 30-tool subagent stable error codes and package/plugin version-consistency gates, full socket suite passing under Node 24.14.0                                                                  |
| Pixel-click implementation `v0.5.6/625b32ad` | 2786 passed, 23 skipped  | 228 files passed, 1 file skipped; zge evaluator 472/472, Python 32/32, passing unified WindowServer owner, no-AX window/full/Zoom clicks, localized AX regression, K3 model evidence judgment, and Helper LaunchServices TCC ownership gates |
| Final producer `v0.5.6/c863cff9`             | 2814 passed, 23 skipped  | After merging latest `main` AX authoritative-state barriers, 230 files passed, 1 file skipped; build/typecheck/lint, evaluator 472/472, Python 32/32 passed                                                                                  |
| Final producer `v0.5.6/07a6dca8`             | 2814 passed, 23 skipped  | Frame hints fixed between images and AX trees, traces recording only delivered frame provenance before truncation; 230 files passed, 1 skipped, evaluator 474/474, Python 32/32, Kimi K3 direct/app-server passed                            |
| Producer trajectory/coordinate focus set     | 77/77 passed             | 12 files; old chess trajectories added 3 fail-closed cases                                                                                                                                                                                   |
| PixCode consumer integrity                   | 124/124 passed           | 6 files; final dependencies pinned to `07a6dca8`/`0.5.6`, pre-submit full gates and MR pipelines still need revalidation                                                                                                                     |
| Wrapper version/skill/contract gates         | 13/13 passed             | Missing Windows Helpers or final-raster frame-contracts reject directly                                                                                                                                                                      |
| Wrapper host authority                       | 1/1 passed               | Product-package host permission paths stay consistent                                                                                                                                                                                        |
| CUA eval judgers                             | 474/474 passed           | Node evaluator full set; plus Python 32/32, covering C07, region, K3 model-I/O, and frame-id recovery                                                                                                                                        |
| CUA eval definition                          | 31/31 passed             | definition-only quality 100                                                                                                                                                                                                                  |
| PixCode full unit tests                      | 11476 passed, 12 skipped | 1309 files passed, 1 file skipped; full `test:unit` executed locally on consumer final trees, with affected/pre-push gates revalidating by commit range after submission                                                                     |
| PixCode Node 24.14.0                         | Passed                   | `typecheck`; `lint` 0 errors, 38 existing warnings                                                                                                                                                                                           |
| Producer Node 24.14.0                        | Passed                   | `typecheck`; `lint` 0 errors, 14 existing warnings                                                                                                                                                                                           |
| Plugin product-package validation            | Passed                   | Bundled skill provenance, producer SHA, versions, and contracts consistent                                                                                                                                                                   |
| Standalone `pixcode-cua` MCP                 | Passed                   | Node `24.14.0` started `v0.5.6` via stdio; canvas marker-grid window 5/5, full, strict-interior Zoom, and drag all proven hits by authenticated DOM oracles, all reporting `window_event`; stale frames dispatched zero                      |
| Chrome                                       | Installed                | `151.0.7922.138`; C07 fixtures start and foreground                                                                                                                                                                                          |
| Godot                                        | Installed                | `4.7.1.stable.official.a13da4feb`; app starts                                                                                                                                                                                                |
| CUA Helper dev packaging                     | Build passed             | Node `24.14.0` SEA base with same-ABI `ax_native.node`, provenance `arm64/node_abi=137` passed and installed to `~/.pixcode/computer-use/dev`                                                                                                |
| macOS C07 runtime                            | Passed                   | Latest Dev Helper Accessibility/Screen Recording both granted; final-SHA direct C07 and Calculator M02 AX both scored 100                                                                                                                    |
| Kimi K3 app-server                           | Passed                   | Final-SHA gate direct and `pixcode_agent_core` lanes both passed; product/release score 100, model requests genuinely carrying and recognizing screenshots                                                                                   |
| Kimi K3 visible PixCode Desktop              | Passed                   | Session `sess_be30c6a3-2ce7-4574-aaac-2fe821e311ed`; window raster `1280×900`, `frame-0c9a96ea`, model pixels `(641,496)`, DOM oracle `Marker placed at 450, 280`, canvas without AX child elements                                          |
| Desktop plugin-cache sharp                   | Passed                   | First runs stably reproduced missing sharp; after `sync:cache` reused product staging, sharp `0.34.5`/libvips `8.17.3` native load smokes and fresh MCP/K3 C07 all passed                                                                    |

Final Kimi K3 real-device records bind producer `07a6dca8`: direct C07 scored 100; PixCode
app-server lanes were `vision-pass` with product score 100. Models actually received window image
`frame-8ce8ecf9`, submitted integer pixels `(641,469)`, Helpers dispatched with `window_event`, and DOM
oracles returned `Marker placed at 450, 280`. The same candidate's direct C07 also covered retained-raster
Zoom, with Calculator M02 AX regression also scoring 100.

All formal automated evidence above used Node `24.14.0`; both macOS TCC permissions are effective. Provider keys and
complete provider images were never written into repositories or MRs. External secondary displays are outside this round's real-device environment, with negative origins and topology
changes covered by deterministic tests; future dual-screen environments should add one real-device topology evidence entry without affecting current single-screen
window/full/Zoom acceptance conclusions.
