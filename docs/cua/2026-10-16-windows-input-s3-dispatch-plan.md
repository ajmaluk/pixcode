# Windows Input Dispatch S3: Implementation Contracts and Current Validation

> Status: **SUPERSEDED (2026-10-18 v3 minimalist refactor)**. This plan's lease model (§2),
> full-screen hit-test main level (§3.2), and refusal-style 6 cells (§8.4/§8.5) were abolished by
> [Overview v3](./2026-10-13-windows-input-delivery-spec.md):
> leases→physical lanes (queueing without refusal), hit-test converging to single-level window-domain enumeration,
> 6 pre-registered refusal cells→automatic escalation. §5 rhythm, §4 shield/timeout boundaries, and §3.3 strong-reference bridges remain effective.
> Original text below retained as historical reference, no longer implementation contracts.
>
> Belongs to: [Windows Input Dispatch Overview](./2026-10-13-windows-input-delivery-spec.md) §3, §4.1, §5.2, §6.
> Test contracts: [Windows Harness Matrix Spec](./2026-10-13-windows-harness-fixture-matrix.md).
> Third-party license attribution: trycua/cua, `libs/cua-driver/rust/crates/platform-windows` (MIT).
>
> The Overview is the parent spec; this synchronization revises Overview and matrix together without retaining "this document prevails" exceptions. Body retains implementation contracts, current validation results in §7.

## 0. Scope and decisions

S2 key aliases, provided paste, and list_apps complete; current click implementation and validation status in §7.
S3 implements dispatch foundations and left_click full paths. 14 tool signatures unchanged; S4 text, scroll,
drag, and keyboard routing are not redone this stage, but their existing foreground operations must connect to identical dispatch admission gates.

- Policy and escalation chains in broker windowsInputDispatch.ts; native provides primitives only.
- Brokers hold unique dispatch leases per input request; native g_inputSequenceMutex protects only
  delivery bursts, never substituting mutual exclusion across activation, async waits, and foreground restore.
- Validate WGC bitmaps' actual boundaries and coordinate mapping before deciding DWM switching; screenshots, projection,
  window observation, and live probes must share sources, PrintWindow cropping conclusions never directly applying to WGC.
- Drop matrices decide only PostMessage skips, never UIA applicability.
- XAML/UWP/WinUI3 ordinary single-clicks take background UIA with EnableWindow shields hung inside actual action calling threads;
  host classes never pre-activate windows. Timeouts never equal COM cancellation or shield restore.
- Delivery enters broker metadata only; model text strips that field through receiptText.
- Write tests recording red lights first, then implement; diagnostic cases, must-pass cases, and known defects register separately, oracle accounting unchanged.

### 0.1 Project dispatch contracts

XAML background elements attempt four-pattern ladders retaining Legacy compatibility final levels; shields normalize to GA_ROOT,
saving original enabled states restored by actual action threads. Coordinate-action timeouts never release resources early or replay.
Chromium ordinary left single-clicks prefer PostMessage special cases, other applicable clicks trying UIA first,
drop matrices judging only later PostMessage paths. Unknown attempts as deliverable.

14 tool signatures frozen; foreground SendInput only on confirmed-unsent with escalation allowed. Synthetic pen/touch
injection layers deferred. Thread adaptation, dispatch mutual exclusion, DWM same-source, and strong references serve this project's runtime.

## 1. Dispatch state machines

"UIA level / PostMessage level / foreground level" below correspond to Overview §3.1 levels 2 / 3 / 4,
precheck numbers never mixing into execution-level numbering.

```text
click / element_perform_action(AXPress)
  → synchronously obtain broker dispatch leases; busy refuses without pre-activating windows
  → check native for timed-out unfinished UIA jobs; present means busy without foreground switching
  → bind exact HWND + pid/exe + frame geometry; invalid/cloaked/iconic refuses
  → UIPI precheck; blocked refuses, foreground-switch bypass prohibited
  → route selection
      strategy=event or modifier keys → foreground level
      confirmed-unsupported background gestures → explicit unsent refusal (§8.4, §8.5)
      WinUI3 element left double-click → two Invokes in one job
      Chromium left single unmodified → host special case; certain-drop classification delivers no messages
      other Chromium shapes → route by actual host classification and support boundaries
      left/middle single unmodified (including XAML/UWP/WinUI3) → UIA level
          (only (left||middle) && count==1)
          XAML hosts: EnableWindow shield inside action threads without target activation
          elements: Invoke → Toggle → Select → Expand → Legacy (only when all four patterns absent)
          coordinates: ElementFromPoint + ancestor HWND ownership → window-domain enumeration
          only Miss / patterns truly unsupported and unsent → consult drop matrices
      right-click/multi-click (unmodified) → consult drop matrices without UIA
  → consult drop matrices
      droppable → record PostMessage not_sent → foreground level
      deliverable / unknown → PostMessage level
  → each level sent / possibly_sent: terminate, replay prohibited
     not_sent: next levels only for escalation-allowed branches with identity/permissions still valid
  → conditional restore inside identical broker leases before lease release
```

WPF/GTK PostMessage certain-drops never skip their applicable UIA. Chromium single-clicks are explicit routing
special cases including element-center coordinates; modifier keys must take real-key-state-expressible foreground levels, never handed to modifier-parameter-less PostMessage primitives. Explicit event skips background levels while retaining new rhythm,
exact window gates, leases, and restore, never continuing old rhythm-less ClickAtPoint calls.

Element ladders attempt Legacy only when all four patterns explicitly pattern_absent; query errors, token invalidation, and
permission failures never equal pattern absence. Once action COM calls begin, failures terminate as possibly_sent.
All-four-absent with Legacy absent retains action_unavailable + action_sent=false
connecting tool-layer existing fallthrough. That fallthrough currently forces event and must not count as
background escalation; both broker calls' raw evidence retained.

## 2. Unique dispatch ownership and exact window gates

### 2.1 Broker leases

Leases are held by identical broker input contexts inside Helpers without per-HWND locking, foreground and real
keyboard/mouse state being desktop-level resources. Admission completes synchronously before first awaits, conflicts directly busy without wait queues.

All handlers potentially activating, restoring foreground, or changing real keyboard/mouse state connect to this gate, including click,
element AXPress, existing key/type/paste, drag/hold, and their explicit event branches. Composite actions obtain leases once at
outer layers, inner functions passing operation ownership without recursive application. Click-only strengthening while letting
old keyboard paths activate other windows during hover or modifier waits is prohibited.

```text
A: obtain lease → identity/permission checks → exact HWND gate → worker send/settle → conditional restore → release
B:            request arrives → busy; no activation, input, or restore side effects
User switches foreground:                             → pre-send recheck fails; stop remaining input without stealing foreground back
```

Native UIA single-flight is the fact source for actual job completion. Timeout responses never clear it; brokers
may end current responses releasing JS leases, but next inputs check native pending states first.
Before old jobs genuinely return, new inputs uniformly busy; event loops and non-UIA queries remain usable without promising stuck
providers' UIA observation availability. Late completion cleans only own
job generations without rewriting returned receipts, triggering replay, or restoring other requests' foreground.

### 2.2 Foreground levels

dispatchWindowsForegroundKeyed PID gates must not extract verbatim as window gates:

1. While holding leases passing identity/UIPI, no-focus policy, and active-hold checks, record original foreground
   HWNDs and process identities.
2. Judge whether GetForegroundWindow root HWNDs equal expected_window_id; same-PID
   other windows never count as hits. Otherwise call existing exact window activation primitives.
3. Recheck target HWND, pid/exe, frame geometry, and foreground root HWNDs, submitting input workers only on full matches.
4. After workers obtain g_inputSequenceMutex, before each spaced burst's actual sends, recheck
   identical target identities and foreground HWNDs. Pre-first-send invalidation records not_sent; post-send invalidation records possibly_sent,
   releasing only keys/buttons this job pressed without continuing clicks or escalation replay.
5. finally best-effort restores only when current foreground remains this job's activated target with original window identities valid.
   No restore after users switch to third windows. restoreForegroundAsync accepts only current leases and
   expected current HWNDs without unconditional SetForegroundWindow channels.

S3 wiring modifies only required gates and call sites without redoing S4 tools' concrete input semantics.

XAML element targets per §1 reuse bound tokens and single-rung UIA in background without element bounds requirements;
shield timeout risks never justify pre-activating windows before AX execution. Coordinate targets still obey pixel hits and owner
validation, arbitrary element calls never substituting user-selected coordinate semantics.

## 3. Coordinate and element ownership

### 3.1 Window screenshots and click coordinate alignment

Current capture, window, and live probes share win_window_geometry.cc/.h
ReadWindowFrameBounds, preferentially reading DWMWA_EXTENDED_FRAME_BOUNDS; DWM query failures
fall back to GetWindowRect within identical resolutions truthfully marking geometry_source. Frames and clicks share resolution results,
source inconsistency or geometry changes refusing with re-observation required, 0.5px comparison tolerances never relaxed.

| Consumers                                    | Current constraints                                                            |
| -------------------------------------------- | ------------------------------------------------------------------------------ |
| screen_capture_win.cc / ValidateWindowTarget | expectedBounds, pre/post-capture rectangles, and screenshot_bounds same-source |
| ax_win.cc / BuildWindowFromHwnd              | window.bounds uses shared frame helpers                                        |
| ax_win.cc / ScreenCaptureProbeWindows        | probes use identical rectangles and sources                                    |
| Broker frame validation and frame records    | record geometry_source, refusing source or geometry changes                    |

frame-projection.ts stays pure projection; uncropped WGC adds no insets. GetWindowRect may remain for independent uses like area window selection.
Old frame_id invalidates after Helper restarts. PostMessage ScreenToClient is
independent client-area conversion, each layer converting from original screen points validating deepest-child ownership.

PrintWindow cropping never directly applies to WGC; same-source constraints validate through this project's paths.
Current click matrices and GTK3 mid-scaling regression pass without substituting complete multi-screen/DPI, negative-coordinate, custom-drawn-border,
and DWM-query-failure-path real-device validation. Those coverage boundaries list in §7, old probe samples no longer counting as this submission's acceptance.

Measurement tool windows-frame-geometry-measure.mjs recheck contracts unchanged: actual screen common boundaries
generate cross-screen targets; pre/post-capture checks window/DWM/client-area/DPI/style/topology; real
click events on edge and interior markers validate landing points; unstable samples never admit, raw PNG, protocols, and source/binary digests staying gitignored.

### 3.2 Confirming controls belong to target windows (HWND-less elements)

HWNDs are Windows window handles, owner here meaning "which target window this control belongs to".
UIA controls need not each own HWNDs; buttons drawn inside one window can still have UIA nodes.

This plan retains full-screen ElementFromPoint main levels requiring independent proof hit controls belong to target windows.
Ancestor HWND resolution serves only that main level; secondary enumeration from target ElementFromHandle(hwnd)
already scopes candidate windows.

Main levels must not directly assume ElementFromPoint-returned elements have NativeWindowHandle.
That property may be 0; see [Microsoft property contracts](<https://learn.microsoft.com/en-us/previous-versions/dd319225(v=vs.85)>).

From hit elements walk RawViewWalker ancestors seeking nearest non-zero HWNDs, then GA_ROOT-compare against validated
expected_window_id. Traversal carries node caps, identical job deadlines, and cancelled checks;
full-screen hit occluder HWNDs must never cross-use, element ProcessId vs app_ref pid comparison even less.
Found HWNDs still validate live root-window identities.

Main-level candidates likewise use coordinate-independent control allowlists, bounds-contain-point, and Invoke/Expand capability constraints;
dual-pattern cases prefer Expand. Missing ownership proof or occluder hits abandon candidates only, moving to target window-domain enumeration.
Secondary selects legal candidates by minimum area; CoreWindow empty-shell trees treat as Miss without desktop sibling-tree traversal.
Real UIA query errors refuse as unavailable, never disguised as Miss.
XAML after owner validation still takes background UIA; shields prevent only action-handler self-foreground-stealing,
never admission policies converting hosts foreground.

### 3.3 Keeping async-click-held element references valid

Registries are "element token → native UIA object" registration tables; COM AddRef/Release represent
holding/releasing one object reference. This handles objects never releasing early through re-observation while worker threads use them.

This repository's `ax_win.cc` `g_elementRegistry` is lockless, `LookupElement` returning borrowed
pointers, `RegisterElement` entry updates Releasing old objects; existing code premises main-thread synchronous access.
S3 placing actions into AsyncWorkers requires main-thread table queries retaining strong references, preventing re-observation from releasing
objects workers use. Those are post-async survival contracts, never claiming synchronous-path crashes reproduced.

```text
Action start: main thread queries token → AddRef → worker uses object → Release after genuine completion
Re-observation:                         updates registry, releasing table's old references
Result: workers hold own references; objects never destroy early from registry updates
```

Existing g_elementRegistry accesses only from V8 main threads. New WinAxElementFromToken contracts:
NAPI-entry main threads query tables and AddRef, returning job-exclusive strong references; LookupElement
borrowed pointers must never hand to workers, workers never reading/writing that unordered_map.

Each thread actually calling UIA self-CoInitializeEx(COINIT_MULTITHREADED) using private
CUIAutomation; S_FALSE normal paired cleanup, RPC_E_CHANGED_MODE refusing as unavailable,
never tolerated-then-continued execution. Existing main threads are MTA; retaining element strong references must validate that premise,
never passing bare pointers directly across STA. New observation workers or apartment changes maintain cross-thread contracts separately.

Single-flight nested threads own COM initialization, factories, element strong references, and heap job states,
all releasing after actual calls end. Outer AsyncWorker timeout returns never Release early; nested threads hold no
Napi::Env, access no ended workers, never callback JS after Helper teardown.
Main-thread observation thus retains without converting whole registries into cross-thread shared maps.

## 4. Timeout and foreground-steal-prevention boundaries

UIA jobs use single-flight + deadlines:
pre-call cancelled checks, 4s expiry returning timeout/possibly_sent; latches releasing only after real calls end.
Busy, timeout, unavailable retain separately, none triggering current-call escalation replay.

EnableWindow shield lifecycle contracts:

- make_guard enables only for hosts hit by is_xaml_host_hwnd or is_chromium_target_window;
  GA_ROOT normalization, original enabled states saved, UIA actions after disabling, same-thread destructor restore.
  No unconditional EnableWindow(true), avoiding wrongly enabling originally disabled windows.
- Guards and element strong references held by actual calling threads, never exposing begin/end across FFI or handing to timeout waiters
  for early cleanup. Cancelled checks before each action; pre-call cancellation sends no actions, destructing normally.
- Chromium ordinary left single-clicks take PostMessage special cases without UIA entry; that routing never implies
  XAML should skip UIA too. Other hosts still try applicable UIA first, matrices then deciding PostMessage skips.
- NoActivateGuard serves delivery bursts, never applied to explicitly activated foreground SendInput,
  never claiming prevention of arbitrary explicit SetForegroundWindow; endings conditionally restore by original foreground identities.
- WPF archived Focus() boundaries record truthfully without shield-driven exemption expansion.
  S4 UIA actions reuse identical shield mechanisms without separate framework-pre-foregrounding paths.

Timeout boundaries retain truthfully: once calls enter providers, 4s timeouts end only waits without destructing still-blocked
action threads. Latches stay occupied, original windows possibly staying disabled until calls return restoring;
never promise "timeout means restored" or evade through automatic foreground conversion or replay.
Controllable providers validate timeouts, late returns, original enabled-state restore, and no duplicate actions;
permanent blocking and Helper abnormal-exit recovery retain runtime evidence separately, written unverified when unproven,
never safety-endorsing via "RAII always executes" or solidifying speculation directly as new dispatch policies.
This batch adds no UIAccess or independent UIA processes.

## 5. Click rhythm fixes (independent tasks)

This item fixes "events sent but controls not processing as expected" timing problems, accepting separately from coordinate landing fixes.
Current `ax_win.cc` `SendClickAt` sends down/up consecutively without explicit multi-click intervals;
source proves no waits, actual control noop still per-fixture oracle-governed.

PostMessage and foreground SendInput validate separately, one path's wait constants never directly applying to all clicks.

| Paths                | Rhythm this item implements                                                                                                                                              | Acceptance                                                                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| PostMessage          | `WM_MOUSEMOVE` warmup → DOWN → 35ms dwell → UP; multi-click intervals 80ms; second clicks deliver `WM_*BUTTONDBLCLK` per `CS_DBLCLKS`; ending settle 50ms                | Actual path=post_message; controls receive move-before-down, press_duration_ms≥15; double-clicks never record as two clicks only                  |
| Foreground SendInput | SetCursorPos positions first; 5ms waits after modifier presses; per-click [move,down,up] single batches; multi-click intervals 80ms; 120ms settle after modifier release | Modifiers visible at clicks; multi-click and ordinary clicks effective; endings without this job's residual keys; foreground restore after settle |
| UIA patterns         | No mouse dwell or synthetic hover added; semantic actions produce no corresponding mouse events                                                                          | Effect/paths truthful without post-failure replay; mouse gating belongs to diagnostic sets                                                        |

Foreground paths add no separate fixed hover sleeps; cursor positioning and existing rhythm retained without invented new wait values.
Foreground [move,down,up] single batches remain zero-dwell, never promising 15ms press-gate passage.
PostMessage 35ms are send intervals, never proving control receive intervals; oracle acceptance governs.
Pre-DOWN failures are not_sent; post-DOWN-enqueue failures possibly_sent, best-effort release completion, escalation replay prohibited.

kInputPacing converges in native co-located with later drag pacing; waits sit in AsyncWorkers without blocking
JS event loops. UT checks event order, constants, and release paths, real devices witnessing per §8 independent-path cases.
Post-mouse-action-start failures never resend clicks for rhythm fixes; identity, leases, and foreground rechecks still obey §1-2.
This item records red lights and green-turning evidence separately, never substituting "new dispatch chains connected" for acceptance.

## 6. Native primitives and receipts

Actually potentially blocking click/UIA primitives use Promise/AsyncWorker; COM initialization and DPI contexts sit on
threads genuinely executing calls. Classification, state, and reference bridges are short synchronous operations, never falsely called async exports.

| Actual interfaces/implementations           | Contracts                                                                                                                                               |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| classifyPostMessageDelivery                 | HWND + event kind returning dropped/deliverable with host; unknown hosts attemptable                                                                    |
| UipiBlockedForTarget (native internal)      | Pre-send integrity validation; foreground activation never bypasses refusals                                                                            |
| readWindowsInputDispatchState               | Read-only uiaJobInFlight/completedUiaJobs; unfinished jobs block new input                                                                              |
| winAxElementFromToken / winAxElementRelease | Caller strong-reference bridges; real async jobs hold separate independent references                                                                   |
| hitTestInvokeAtPointAsync                   | Validates identity and coordinates, two-level queries and owner; actual actions wrap shields; 4s waits never release real jobs                          |
| elementPatternCallAsync                     | Single-rung query/invoke; distinguishing absent, unsent refusals, invoked, possibly_sent; invoke_double serving WinUI3 only                             |
| postMessageClickAsync                       | Validates HWND/PID and deepest-child, per-layer conversion, i16 ranges; holds input locks and complete burst/settle shields                             |
| clickAtPointAsync                           | Validates targets, exact foreground, and geometry; synchronous cursor positioning, per-click single-batch sends; failures clean only own pressed states |
| Broker conditional restore                  | Inside identical dispatch leases validates current foreground and restore targets, never stealing back after users switch to third windows              |

Rhythm and constants' sole implementation account in §5. Existing synchronous ClickAtPoint exports unchanged,
new Windows click wiring using async primitives, explicit event executing this item's rhythm likewise.

Delivery structures { path, effect, attempts[], escalated }, effect confirmed /
unverifiable / suspected_noop / refused; types may retain partial, Windows never producing it.
Each attempt records path, dispatch_status, reasons; foreground-event-attributable execution phases also record
same-source monotonic-clock start/end values. Failures retain existing attempts, never success results alone carrying metadata.
Raw errors must not leak delivery through tool-layer stringify.

receiptText strips delivery at model-text entries; post-element-click-rerouting, pointer.ts no longer fixed-appends
"semantic AXPress / no coordinate hit-test" notes, switching to neutral element-click notes; foreground-switched cases
at most one truthful disclosure sentence without path JSON output. Existing action_sent / possibly_sent
semantics retained, effect=unverifiable never treated as action_sent=false. Matrices identify ax,
post_message, foreground_send_input, failures taking attempts from error details; S4-unchanged paths retain verified
legacy_trace. Element fallthrough multiple calls retain complete evidence without impersonating single native transactions.
Matrices attribute by actual ax / post_message / foreground_send_input paths and attempts;
XAML background UIA never records escalated. Explicit event remains foreground SendInput, element
tokens never converting back to UIA.
Runtime per-level forensics use debug logs.

## 7. Current submission validation and residuals (2026-10-18)

This section is current implementations' validation summary. Old submissions' failure snapshots, stage drift, and fix processes no longer current state.
This documentation reorganization changes no products, runners, or fixtures, never reinterpreting raw oracles or rewriting historical reports.

### 7.1 Click-specific

Fixed click sets **53/53 passed**: 47 cells effective, 6 cells explicit unsent refusals, click sets without focus violations,
runner exit codes 0. Refusal cells simultaneously validate reason=background_unavailable, action_sent=false,
all attempts not_sent, independent business states unchanged; support ranges in §8.4, §8.5.

| Hosts        | Passed cells | Explicit refusals among them | Uncovered                                 |
| ------------ | ------------ | ---------------------------- | ----------------------------------------- |
| WPF          | 5/5          | 0                            | None                                      |
| WinForms     | 8/8          | 0                            | None                                      |
| WinUI3       | 12/12        | 4                            | None                                      |
| WebView2     | 7/7          | 2                            | None                                      |
| Electron     | 5/5          | 0                            | None                                      |
| Qt6          | 8/8          | 0                            | None                                      |
| Windows GTK3 | 3/3          | 0                            | Element single-click, element right-click |
| Tauri        | 5/5          | 0                            | None                                      |

WinForms/Qt6 PostMessage dwell, hover, and double-click all have path receipts and control-event evidence.
WinUI3 ordinary single-clicks cover Invoke, Toggle, Select, Expand; semantic double Invoke proves counts precisely +2
without claiming native DoubleTapped production. GTK3 coordinates project from actual layouts without forged AX controls or tokens.

### 7.2 Raw reports and evidence ownership

Current click implementations' eight-host reports and tool raw evidence live in
packages/pixcode-cua/test/fixtures/reports/:

- baseline-2026-10-18T03-04-31-108Z-78712b3515.json (S3 exit point)
- evidence-2026-10-18T03-04-31-108Z-78712b3515.ndjson
- baseline-2026-10-18T10-48-52-244Z-7d81a5cc08.json (after 2026-10-18 matrix reorganization)
- evidence-2026-10-18T10-48-52-244Z-7d81a5cc08.ndjson
- review-2026-10-18/: candidate patches, source-file hashes, new tests, and check logs.

Reports collected pre-code-submission; filenames and commit fields record collection-time parent commits, actually tested products,

runners, and fixtures correspond to current submissions. Those identifiers retain as raw evidence without renaming to post-amend SHAs;
documentation amends never imply E2E re-execution.

**Post-matrix-reorganization (7d81a5cc08 point) raw 117 actions**: 72 delivered, 27 noop, 9 refused,
9 unresolved, 0 unknown; noopRate=0.273, background share 56/99. All 27 noop have registered
ownership: **19 diagnostics** (UIA element press/hover gating 12 + foreground single-batch zero-dwell 7, mechanism pre-registered,
not independent bugs) + **8 S4 insertion anchors** (caret/selection insertion cases changed to strategy=event
requesting insertion semantics, target delivery being Overview §4.2-4 PostMessage WM_CHAR middle levels, truthfully
red pre-landing); **unexpected noop=0**, diagnostic contract violations=0. Text-path focus violations (21 items) are WPF Focus()
archived defects and S4 foreground-insertion channels' existing shapes; see §7.4. 53-cell click-specific and raw full-action
denominators differ; click-specific passes never equal raw full-matrix or complete S3 exit passes.

**S3 exit point (78712b3515) raw 119 actions** (history retained, 8 text noop among them
caused by matrix requests misusing replacement channels — insertion expectations paired with default auto/a11y strategies, test-contract
errors not product defects, corrected 2026-10-18): 71 delivered, 26 noop, 9 refused,
13 unresolved, 0 unknown; noopRate=0.268, background share 64/97. Among 13 unresolved,
2 are GTK3 element-path cells (deleted after probe forensics), the rest GTK3 element location and wpf full-run
snapshot drift.

### 7.3 Code checks and real regression

| Validation                                                       | Current results                                 |
| ---------------------------------------------------------------- | ----------------------------------------------- |
| Affected unit tests                                              | 99 files; 1023 passed, 4 skipped, 0 failed      |
| Real native regression                                           | 4/4 passed                                      |
| Type checking, producer builds, native builds                    | Passed                                          |
| lint                                                             | 0 errors, 222 existing warnings                 |
| Documentation format, relative links, and diff whitespace checks | Passed (this round documentation recheck only)  |
| Architecture checks                                              | 15 CUA module unregistered violations, blocking |
| Baseline freshness                                               | Remote connection failed, incomplete            |

Real native regression covers WPF/WinUI3 post-timeout busy, late returns and reference return, shield
restore after genuine completion, JS responsiveness, same-PID sibling root-window refusal, wrong shield host/PID refusal, no duplicate business actions,
plus WinUI3 four-pattern controls and GTK3 ten-round activation clicks with mid-scaling.

Three real test files in packages/pixcode-cua/test/native/:
win-uia-timeout-lifecycle-cua.test.ts, win-uia-patterns-cua.test.ts, win-gtk-click-cua.test.ts.

Reruns build fixtures, native, and producers per matrix specs first, then execute serially:
PIXCODE_CUA_HARNESS_E2E=1 is real tests' explicit switch:

```powershell
$env:PIXCODE_CUA_HARNESS_E2E = '1'
corepack pnpm --filter @pixcode/pixcode-cua exec vitest run test/native/win-uia-timeout-lifecycle-cua.test.ts test/native/win-uia-patterns-cua.test.ts test/native/win-gtk-click-cua.test.ts --maxWorkers 1
node packages/pixcode-cua/scripts/windows-harness-matrix-baseline.mjs
```

### 7.4 Residual problems and unverified items

- Text paths' 21 focus violations and raw noop need continued investigation; click-specific never converted those failures to successes.
  8 insertion noop among them characterized as S4 anchors (matrix request contracts corrected 2026-10-18 to
  strategy=event + background post_message expectations; see matrix spec §1/§6.2), never independent product defects.
- Windows GTK3 element single-click and element right-click two cells probe-forensically (UIA system TitleBar only, MSAA without child
  objects, WM_GETOBJECT=0, MSYS2 without atk-bridge/gail modules) confirmed structurally unavailable, deleted from
  fixed sets (matrix spec §4.1/§6.2); coordinate single-click, double-click, right-click, and rhythm coordinate cells remain must-pass as usual.
  WPF fixture below-fold and focus-driven scroll drift fixed (2026-10-18), wpf suite double-click/right-click/
  hover coordinate cells green.
- wpf full runs (multi-host serial) text_setup once hit stale native tokens (role Custom refusal),
  single-host reruns not recurring — product-side snapshot/token lifecycle problems registered for S4 text-chain joint review.
- Real high-integrity UIPI, complete multi-screen/DPI boundaries, user foreground switching between multi-clicks, provider permanent blocking,
  and post-Helper-abnormal-exit recovery remain unverified. Controlled late-return and same-PID sibling-window evidence never substitutes those scenarios.
- Architecture registration and baseline-freshness gates still block. Current candidate submissions make no release acceptance; no new exemptions,
  baseline resets, or hook bypasses.

## 8. Testing and stage exits

### 8.1 Offline tests

- Inject controllable pause points making B request foreground switching while A rhythm-waits; assert B busy never activating.
  Same-process two HWNDs must activate correct windows; post-native-lock foreground changes must refuse pre-send.
- Token strong references obtained on main threads; re-observation registry replacement never releases job-held references;
  post-timeout releases only on genuine completion, late completion never modifying returned receipts.
- NativeWindowHandle=0 finds target HWNDs along ancestors; occluders, ancestor-less, and expired identities never Invoke.
- Classification tables cell-by-cell tested; WPF/GTK certain-drops skip only PostMessage, never UIA; unknown never directly refuses.
- XAML ordinary element single-clicks take background UIA without coordinate rerouting even bounds-less; action threads enable shields,
  restoring original enabled states on return or throw, path=ax, escalated=false, windows unactivated.
  Post-timeout latches/guards never waiter-cleaned, restoring only on late returns; originally disabled windows stay disabled.
  Post-wedge-provider new inputs busy, event loops and non-UIA queries usable without escalation replay.
- Attempts order, all sent/possibly_sent termination branches, error metadata, receiptText,
  kInputPacing, honest refusal on old-addon capability absence, frame projection, and complete probe paths.

### 8.2 Real-device path witnessing

Explicit strategy=event press-gated/hover coordinate cases validate foreground paths only, never PostMessage
evidence. WinUI3 element double-click takes semantic double Invoke per §8.4, other hosts attributed by actual receipts.

New independent case IDs: post_message_press_gated_coordinate,
post_message_hover_coordinate, post_message_double_click_coordinate.
Identical product-path coordinate + auto requests enter candidate background paths; UIA-unactivatable
drawing areas serve as dwell/hover controls, oracles counting mouse events only, still scenarios.json-defined.
Double-click uses coordinate targets, never event-forcing element targets.

Cases must assert delivery.path=post_message, attempts without prior UIA actions, no escalation,
oracles confirming dwell≥15ms, move-before-down, double_click. Wrong routing fails,
final control states alone never passing. PostMessage certain-drop or validated-delivery-path-less hosts
register path-inapplicability mechanisms with alternative foreground functional cases; eight-framework delivery-level coverage never claimed.
Real runs finding API delivery rhythm unequal to control receive rhythm follow oracles without threshold relaxation.

Add same-PID multi-window, concurrent foreground input, edge coordinates with live probes, occluding windows, HWND-less controls,
identity invalidation, UIPI refusal without activation, XAML background UIA + shield zero foreground-stealing, and post-foreground-escalation
user foreground switches never stolen back real-device evidence.
Record each execution-phase time distinguishing background self-stealing from legal foreground escalation.

### 8.3 Must-pass and diagnostic sets

- Must-pass sets: ordinary clicks, coordinate/identity/permission protection, applicable hosts' PostMessage rhythm,
  foreground click functionality, concurrency isolation, restore rules, receipt and path evidence.
- Diagnostic sets: UIA element press/hover gating, zero-dwell-contract-retaining foreground press gating.
  Oracle misses remain status=fail + observedBehavior=noop, additional assertions proving
  effect=unverifiable, no replay, truthful paths; business failures never rewritten as passes.
  Cases actually rerouting to PostMessage enter corresponding paths' must-pass sets without exemption.
- Diagnostic sets pre-register by mechanism and actual paths, never temporarily adjusted by regression results. Their focus violations, wrong targets,
  replay, or metadata errors still block; only listed pointer-timing-inapplicable oracle failures do not.
- Archived defects listed separately, Overview §6.1 currently WPF Focus() only. Other failures, unknown, or
  must-pass unresolved block S3; existing framework exposure gaps remain incomplete items without coverage-pass claims.

Overview §6 synchronously adopts those exits. Full raw noop/pass and diagnostic counts report as usual;
fixed must-pass sets' noop rates never rise, pass rates never fall. Old reports unchanged, registration lists alone enabling
traceable same-set comparisons. (History: 78712b3515 point background share 64/97, XAML background delivery and focus violations listed separately;)
regrouping never claims background-share improvement. S3 new click paths require broker_metadata witnessing,
full-matrix forensics coverage maintaining 1.0, S4 paths allowing verified legacy_trace.

### 8.4 WinUI3 support boundaries (confirmed 2026-10-18)

- Background coordinate double-click, right-click, and middle-click deliver no messages without automatic foreground escalation; returning
  `action_unavailable`, `reason=background_unavailable`, `action_sent=false`.
  Explicit `strategy=event` still uses existing foreground paths.
- Cached-element left double-click uses two Invokes for WinUI3 Invoke controls only, 40ms intervals;
  identical real jobs, strong references, single-flight, and window shields covering complete sequences.
  Semantic double Invoke never promises native DoubleTapped production nor applies to text word selection.
- Any Invoke post-start failure or timeout is possibly_sent prohibiting rerouting or replay;
  non-WinUI3 returns absent pre-execution retaining other hosts' existing routing; WinUI3 without Invoke
  capability returns background_unavailable without Toggle conversion or automatic foreground retry.
- Matrices convert WinUI3 original coordinate PostMessage double-click cells to explicit refusal cells; left/right refusal cells must simultaneously
  prove brokers unsent, business states unchanged, no focus events. Two Invokes list semantic assertions separately,
  fixtures merging two Clicks into double_click labels never impersonating native-event evidence.

### 8.5 Other host boundaries (confirmed 2026-10-18)

- Gestures still lacking reliable background input paths after real regression retain explicit unsent refusals without automatic foreground retry.
  WPF-embedded WebView2 background right-click follows this rule; Tauri right-click through complete message shields validates
  deliverable without focus events, retaining background paths.
- Windows GTK3 element location depends on unavailable accessibility bridges, explicitly uncovered this round; excluded from pass counts.
  Coordinate single-click, double-click, and right-click still execute genuinely. Coordinates normalize fixture actual layouts to window frames
  then project to current screenshots; that test location never forges product AX controls or tokens.
- PostMessage primitives disable root windows throughout preventing framework SetFocus self-activation, endings restoring original enabled
  states. UIA shield host gating unchanged. Jobs and dispatch leases release only after restore completes.

### 8.6 Entry and batch regression

- Ordinary AXPress Windows prechecks must allow native pattern ladders self-probing capability; AXToggle-only,
  AXSelect, AXExpand, or Legacy-only controls must not early-block on AXPress names.
  Only pattern absence advances; post-invocation failures or timeouts stop without replay.
- Each foreground click synchronously positions system cursors first, then single SendInput submits move/down/up; multi-click repositions each time,
  preventing inter-batch input mixing or stale user-moved cursor positions. Partial sends complete button releases only,
  never clicks; release failures retain owned-input ledgers.
- GTK test geometry refreshes with configure/size-allocate events; state files and native-window capturability
  are independent readiness conditions. Real regression includes ten activation clicks and mid-scaling without fixed-delay state updates.
