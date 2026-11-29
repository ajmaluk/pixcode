# Browser Use Coordinate Contracts Under Desktop Zoom

Ticket: ZCT-2096856609784438784. Responsive-browser-viewport spec zoom-boundary supplement model visual recognition unrelated.

## Behavior

- Free-size modes viewport, screenshot pixels, model coordinates, DOM coordinates same CSS pixel units.
- Fixed-viewport guest layout compensation renderer only zoom-in/zoom-out same formulas: webview layouts `1 / desktopZoom` scaling `scale(desktopZoom)` composition frames. Guest natural viewport CDP attach target viewport. CDP metrics CSS viewport/screenshot DPR fixed `scale` absent; mouse events CSS coordinates verbatim (2026-10-16 "Page Grows/Shrinks After CDP Idle Detach").
- Fixed viewport setting/replay Main guest page zoom normalized 1 renderer callbacks/Electron zoom propagation order dependence avoidance. Desktop zoom changes renderer current viewport resends Main same serial boundaries guest zoom renormalization.
- CDP idle detach next screenshots viewport queues metrics recovery first. Screenshot critical sections viewport recovery equivalence no; reentry self-queue waits forbidden.
- Fixed-viewport ordinary screenshots preview zoom-out/Desktop zoom-in Main `guest.capturePage()` CSS-size normalization. Renderer `surfaceScale=1` preview layout ratios CDP raster complete viewport coverage proof no; clip / fullPage CDP execution.
- Ordinary screenshot preparation layers host visible windows maximum temporary Fit previews derivation; user 100% / 200% same. Windows high-DPI Chromium guest raster clipping image missing edges normalization missing-edge complete-image stretching misjudgment. Temporary preparation layers user viewport/preview zoom preferences unmodified release original ratios recovery. Recording `unscaled` requests original layouts/100% surface contracts.
- Existing idle detach, guest lifecycles, workspace/session isolation, desktop-continuous / web-remote-replayable routing boundaries. Modifications shared guest execution ends only.

```text
Desktop zoom -> renderer: webview layouts ×1/zoom + scale(zoom)   (natural layouts = viewport)
             -> viewport mutation -> CDP metrics(no scale) + guest zoom=1
                                         |
CSS inputs (x,y,delta) ----------------------v
                                  verbatim dispatch
                                         |
                                         v
                           Chromium -> original CSS coordinate events

CDP idle detach -> next screenshots -> Page / metrics / guest zoom recovery
                                         |
                                         v
                     In-window temporary Fit (user preferences retained)
                                         |
                                         v
                      Fit < 1 or Desktop zoom > 1
                            /                 \
                          Yes                   No
                          |                    |
                  native capturePage       CDP capture
                          |                    |
                          +--- CSS-size normalization ---+
```

## Regression

### Page Grows/Shrinks After CDP Idle Detach (2026-10-16)

Phenomena: application zoom-in one tier built-in browsers free size (Agent `newTab` 1280×720) Browser Use operations pages grow commands idle about 1.5s shrink. Ordinary modes unaffected.

Root causes: zoom-in layout compensation CDP metrics `scale` metrics per-session states. UAF-prevention command-idle detach Chromium clearing idle guests webview natural layouts (renderer zoom-in compensation absent guest zoom=1) innerWidth `viewport × desktopZoom`. Zoom-out tiers renderer `1 / zoom` layout compensation two states consistent.

```text
Pre-fix (zoom=1.1, viewport=1280)
  Command periods  CDP attach -> metrics(1280, scale 1.1) -> innerWidth 1280
  Idle    idle detach -> metrics cleared -> natural layouts -> innerWidth 1408   <- oscillation
Post-fix
  renderer: webview layouts ×1/zoom + scale(zoom) -> natural-layout innerWidth 1280
  Command/idle 1280; metrics CSS viewport/DPR fixed scale absent
```

Independent Electron 41.0.3 experiments (macOS, Retina): layouts `vw / z` + `scale(z)` z=1.1 / 1.21 / 0.9 guest innerWidth vw right/bottom edge color blocks complete blank none; original zoom-in layouts `vw × z`. 2026-07-22 "zoom-in transform webview DOM expansion raster blank" conclusions "layout unshrunk transform only" schemes applicability no.

Unchanged: idle detach, CDP recovery barriers, guest zoom normalization, screenshot prepare/release, `natural | emulated` distinctions. Desktop zoom-in ordinary viewport screenshots native capture + CSS normalization (Windows tiling missing-edge protection). `appliedViewportScale`/mouse-input multipliers metrics scale deletion.

Regression: zoom-coordinate E2E rounds idle detach first-command pre guest innerWidth/innerHeight 1280×720; manager unit tests zoom-in metrics `scale` absent input coordinates multipliers none; UI unit tests zoom-in webview layouts `1 / zoom` transforms `zoom`.

### Post-Guest-Generation Multiplier Cleanup (CR-01)

> 2026-10-16 metrics scale absent multiplier states deleted historical retention.

`appliedViewportScale` current guest installed CDP metrics mirrors logical tabs cross-guest-generation retention forbidden. Ordinary background fallback application zoom-in multiplier installation; old guest destruction/replacement new guests natural viewport metrics replay none residual multipliers (300,200) (330,220) misdispatch.

`detachGuest` fallback states applied multipliers clearing. Old async mutation guest-mismatch branches returns new guest valid multipliers clearing none. Ordinary CDP idle reconnections existing metrics replay barriers states/recovery mechanisms none.

```text
Old guests + fallback scale=1.1 -> detachGuest multiplier cleanup -> new guests natural viewport -> input original coordinates
```

Manager regression fallback installation direct replacement, destroyed callbacks, CDP reconnections pre-fix two tests (300,200) (330,220) post-fix passes. Real Electron zoom E2E ordinary-mode guest crash rebuild foreground recovery clicks regression. macOS hidden guests natural sizes installed fallback foreground recovery clearing native E2E real rebuild/click links regression proof old multiplier residual complete reproduction claims none; manager targeted tests proof. Fixed viewport, natural screenshots, Windows fallback regressions retained.

2026-09-08 validation: 129 manager unit tests passed; macOS arm64 / Electron 41.0.3 native E2E four cases passed (run `desktop-e2e-20260908-055435-369`, 8 PNG / 20 trusted clicks). New scenarios guest 2 → 3 viewport 368×573 / DPR≈2.2 clicks (100,200) actual landings (100,200). Products run `zoom-coordinates/guest-recovery.{json,png}`. Typecheck, lint (43 pre-existing warnings), E2E types, fixture checks passed; Windows/Linux, mobile remote control unrerun E2E manual review pending.

### Ordinary Foreground Natural Viewport Screenshots (2026-09-08 macOS Reproduction)

`4b9c4d51a0` real PixCode dev / macOS free-size exit application zoom-out two tiers (zoom≈0.826446) product Node REPL `tab.screenshot()` reproduction: pre-screenshot viewport 508×855 prepare 614×1034 release 508×855. Page media queries button centers (100,200) (200,200); post-screenshot trusted clicks (200,200) misses (100,200) hits.

Root causes: natural viewport CDP metrics logical-size fixing absent emulated viewport `1 / desktopZoom` guest layout expansion reuse. Ready layout-scale division apparent matches pages actual reflow.

Main screenshot critical sections actual viewport states explicit `viewportMode: natural | emulated`. Ordinary foreground natural viewport requested-size temporary Fit guests expansion/reverse transforms none; free-size/background fallback emulated layout compensation. Old payloads field missing emulated behavior recording unscaled contracts unchanged. Different viewport modes preparation leases unshared ready matching modes return.

```text
Main viewport states -> prepare(request.viewport, viewportMode)
  natural  -> temporary Fit frames -> guest original layouts -> capture -> release
  emulated -> temporary Fit frames -> guest scaling compensation + CDP metrics -> capture -> release
```

Regression real Browser Use links pre-screenshot, resize events, post-release viewport / DPR / media query target positions PNG target actual positions subsequent trusted clicks. Natural modes original guests, zoom, user preferences. Existing free-size five-round zoom, ordinary background fallback, recording unscaled regressions execution. Changes Main/renderer transient layout metadata Agent protocols, Host routing, mobile remote-control attachment, continuous/replayable boundaries unchanged.

macOS arm64 / Electron 41.0.3 validation passed (run `desktop-e2e-20260908-042444-192`): new natural-mode scenarios viewport 531×815 screenshot resize none buttons (100,200) PNG color blocks/trusted clicks consistent; existing free-size five rounds/ordinary background fallback passed three cases, seven screenshots, 19 trusted clicks. 244 related unit tests, typecheck, E2E type checks, lint (43 pre-existing warnings), fixture checks passed. Evidence/platform boundaries [macOS Validation Records](../testing/browser-natural-viewport-macos-regression-2026-09-08.json). Windows/Linux, mobile remote control, native recording unrerun; E2E pending retention.

### Ordinary-Mode Background Fallback Screenshots (2026-09-08 P2)

Background ordinary modes current-window-exceeding fallback viewport retention. Preparation-layer size limits/Fit responsive layouts enablement insufficient; webviews containers shrink ready requested-size matching impossible. All screenshot prepare temporary responsive layouts `request.viewport`: ordinary screenshots Fit recording 100%. Release original modes, logical sizes, preview preferences same webview / guest user settings writes none.

```text
Ordinary background tabs + cached viewport -> small-window prepare
  -> temporary responsive(request.viewport) -> Fit -> ready -> capture
  -> release -> original ordinary modes / original preferences / same guests
```

Regression width-limited/height-limited component layout probes real Electron background ordinary-tab window-shrink screenshots/release; existing free-size zoom E2E/recording unscaled unit tests execution.

Temporary responsive layouts user free-size mode entry equivalence no: ordinary background fallback guest zoom main metrics lifecycles release desktop zoom restoration forbidden. Component regression non-100% application zoom prepare/release guest zoom modifications none; native regression 110% application zoom CDP attach release metrics reinstall none viewport, guest zoom, three consecutive trusted clicks.

Native reproduction ordinary fallback application zoom-in compensation absent ready passes PNG color blocks coordinates `1 / desktopZoom` shrink. Fallback metrics guest-owning renderer application zoom free-size CDP scale/input boundary conversion reuse; initial installation, idle reconnections, repeat screenshots consistent. Application zoom-out metrics scale addition none guest zoom 1 foreground fallback clearing natural layouts recovery.

1. Same guests 100% -> 110% -> 100% -> zoom-out -> zoom-in Fit / 100% / 200% / 50% previews; fixed button centers (300,200), (600,400), (1000,600) real trusted clicks hits PNG color-block centers/event coordinates errors maximum 1 CSS px.
2. Rounds CDP idle detach screenshots reconnection first commands: PNG 1280×720 page viewport 1280×720 guest zoom=1; screenshot content/click positions consistent.
3. Unit tests mouse paths, wheel deltas, tab isolation, zoom reset, detached screenshot recovery order; real Electron E2E Chromium actual events/image pixels.
4. `pnpm typecheck`, `pnpm lint`, affected unit tests; platform validation versions, DPI, actual execution scopes historical validation current patches validated claims none.
5. Windows native regression PNG content/trusted clicks image sizes/DOM hits pass judgment insufficient; rounds pre-assertion PNG, page coordinates, color samples, Electron/system/display scale information failed rounds evidence retention.
6. Screenshot completion `preparing` layers disappearance actual `responsiveScale` user-selected 1 / 2 / 0.5 recovery; dropdown text release-link completion proof insufficient. Recording unscaled layouts/preference recovery unit tests constraints.

## Windows Supplementary Regression

2026-09-07 Windows 11 x64 / Electron 41.0.3 system display scaling 125% reproduction: 100% passes 110% PNG sizes/click assertions pass CDP smaller native raster periodic tiling third button centers white. Fixes existing native capture + CSS normalization paths Desktop zoom-in selection conditions screenshot retries/pixel assertion relaxation none.

Red-light evidence: `packages/desktop/.e2e-artifacts/desktop-e2e-20260907150411437-p10372-00512ee1039753cb/zoom-coordinates/round-1.png`; new `surfaceScale=1` unit tests pre-fix CDP PNG post-fix native PNG. Round evidence run artifact `zoom-coordinates/` PNG, page viewport/DPR/trusted events, native colors, platforms, Electron/Chromium, display scale metadata.

200% DPI + Desktop 110% native PNG 2747×1584 (complete sizes 2816×1584) normalization button x=1000 about 1025. Chromium host viewport inverse transforms 30% expansion guest compositing rects out-of-range content raster entry none. Independent Electron experiments window widths 960 DIP 1000 DIP PNG widths 2721 2816 heights unchanged visible-range clipping confirmation. Preparation-layer width/height `100vw` / `100vh` caps Fit visible-window canvases; user window sizes, delayed retries, non-proportional stretching coordinate compensation none.

Impact boundaries: Main ordinary viewport screenshot selection/renderer temporary screenshot preparation layers; protocols, hosts, runtimes, persistent states none. Mobile Web native prepare requests absent original previews; remote-control requests existing attachment same Desktop guests continuous / replayable semantics unchanged. Mobile remote control/native recording E2E supplementary none; recording `unscaled` original branches unit-test protection.

## Windows P2 Fix Validation (2026-09-08)

`28f297339ad2126fdd92e0e69277e432be9ae95a` increments: ordinary-mode background screenshot temporary layouts, guest zoom release boundaries, fallback metrics zoom-in compensation. Old-build native red-light run `desktop-e2e-20260908-024203-610`: requests 1280×720 960×600 windows actual webview 960×552 inactive modes 3000ms prepare timeouts.

| Windows display scaling | Final build results | Artifact run ID                   |
| ----------------------- | ------------------- | --------------------------------- |
| System-native 125%      | Two cases passed    | `desktop-e2e-20260908-025710-354` |
| forced 200%             | Two cases passed    | `desktop-e2e-20260908-031302-774` |

Each tier existing five-round application/preview zoom screenshots/clicks one ordinary background 960×600 windows application 110% prepare/capture/release 12 screenshots, 36 trusted clicks. New scenarios ready 1280×720 screenshot three target color blocks correct; release same guests ordinary modes guest zoom=1 1280×720 viewport three consecutive clicks maximum errors 1px.

New native scenarios production prepare/ready/release IPC fallback metrics injection real native capture/CDP input; DOM sizes/ready simulation none manager fallback cache full-link E2E representation no. Manager unit tests initial fallback, hot zoom-in, idle reconnections, reset/zoom-out, native path selection, input compensation. Machine-readable evidence [Validation Records](../testing/browser-normal-fallback-windows-regression-2026-09-08.json).

340 related unit tests, `pnpm typecheck`, `pnpm lint` (43 pre-existing warnings, 0 errors), E2E types, fixture checks passed. 100%/150% display scaling previous-commit records only; macOS/Linux, mobile remote control, native recording unrerun. Web native prepare absent layouts unchanged; remote control same Desktop guests continuous/replayable boundaries unchanged. Recording unscaled behavior existing unit tests. Cases manual-review/pending merge/release coverage limitations retention.

## Windows Validation Matrix (2026-09-07, Previous Commit)

Windows 11 x64 (10.0.26200) / Electron 41.0.3 / Chromium 146.0.7680.80. Final patches/strengthened same cases; each tier five rounds, 15 trusted clicks, five PNG 20 rounds / 60 clicks. PNG/guest viewport 1280×720 page DPR=1 guest zoom=1 same guests; image color-block center maximum errors 0 px real-click maximum errors 1 px screenshot release/preview recovery passed.

| Windows display scaling | Execution methods                       | Results | Artifact run ID                   |
| ----------------------- | --------------------------------------- | ------- | --------------------------------- |
| 125%                    | System-native display scaling           | PASS    | `desktop-e2e-20260907-153516-455` |
| 100%                    | Chromium forced device scale factor 1   | PASS    | `desktop-e2e-20260907-153630-178` |
| 150%                    | Chromium forced device scale factor 1.5 | PASS    | `desktop-e2e-20260907-153744-604` |
| 200%                    | Chromium forced device scale factor 2   | PASS    | `desktop-e2e-20260907-153901-372` |

Round platform information, viewport, DPR, coordinate errors, PNG SHA-256 [Machine-Readable Validation Records](../testing/browser-zoom-windows-regression-2026-09-07.json). Original PNG / JSON `packages/desktop/.e2e-artifacts/<run ID>/zoom-coordinates/`.

Patch validation: 336 related unit tests, full `pnpm typecheck`, `pnpm lint` (43 pre-existing warnings, 0 errors), E2E type checks, case-local fixture checks passed. Type checks temporary isolation pre-existing unrelated workspace changes; changes submission unrelated.

Coverage limitations merge/release checks: SG-01 Windows gaps resolution Linux task-scope unexecuted; macOS historical baseline results current patches three-platform passes marking none. E2E `manual-review/pending` automatic CI gates unintegrated; merge/release records platform limitations retention macOS/Linux validation claims platform reruns. Single-machine forced DPI multi-display cross-screen real-device tests equivalence no.

## Historical Baseline Validation (2026-09-07)

Original branch `8a669c3b9279bf3bf55d2ae7adbe5239c7644b94` macOS arm64 / Electron 41.0.3 records: case-local model replay real Node REPL -> Host/Main -> Chromium single guests five rounds 0/+1/0/-2/+2 Fit/50% 15 trusted clicks hits maximum errors 1 px; PNG 1280×720 button pixel coordinates consistent guest zoom=1. 206 related unit tests, typecheck, lint (43 pre-existing warnings), E2E type checks, fixture checks passed. Windows patches macOS unrerun.

## Windows Execution Methods

Repository-root PowerShell case-local replay; model decisions replay Electron / guest / compositor / CDP / trusted input real execution:

```powershell
$env:PIXCODE_E2E_MANUAL_REVIEW = '1'
$env:E2E_PROVIDER_HTTP_MODE = 'replay'
$fixtures = Join-Path (Get-Location).Path 'packages/desktop/test/e2e/fixtures/deepseek'
$env:E2E_PROVIDER_REPLAY_FIXTURE_PATH = "$fixtures/common.json,$fixtures/conversation-session/conversation-session-browser-zoom-coordinates.json"
pnpm --filter @pixcode/desktop test:e2e -- --spec './test/e2e/conversation-session/browser-use/conversation-session-browser-zoom-coordinates.test.ts'
```

DPI extended runs same Windows native Electron `--force-device-scale-factor=1/1.5/2` three physical-DPI machines representation no. `packages/desktop/.e2e-artifacts/browser-zoom-dpi.wdio.ts` temporary configurations `pnpm --filter @pixcode/desktop exec wdio run ./.e2e-artifacts/browser-zoom-dpi.wdio.ts --spec <above spec>`:

```typescript
import { config } from "../wdio.conf.js";
const scale = Number(process.env.PIXCODE_ZOOM_TEST_DPR);
if (![1, 1.25, 1.5, 2].includes(scale)) throw new Error("Expected DPI scale 1/1.25/1.5/2");
for (const capability of config.capabilities as Array<Record<string, any>>) {
  capability["wdio:electronServiceOptions"].appArgs.push(`--force-device-scale-factor=${scale}`);
}
export { config };
```

Existing branch builds `PIXCODE_E2E_SKIP_BUILD=1`, `PIXCODE_E2E_SKIP_AGENT_BUILD=1`; renderers `VITE_PIXCODE_E2E_STORE_BRIDGE=1` builds. `pnpm typecheck` host outputs/tsup bundles `out/host` native E2E serial; post-typecheck E2E tsup rebuilds tsc-overwritten host bundles reuse none.
