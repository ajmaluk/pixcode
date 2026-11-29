# Windows Input Dispatch Optimization Overview (14-tool internals, model surface unchanged)

> Status: 2026-10-18 minimalist architecture (v3) — dispatch converges to "three-level ladder + window-type routing + physical action queueing";
> only physical actions (activation/SendInput/restore/scroll/drag/global keyboard) queue in-process, background UIA/PostMessage bypass gates.
> S3 concrete plan: [Windows Input Dispatch S3 Implementation Plan](./2026-10-16-windows-input-s3-dispatch-plan.md) (superseded, history retained).
> Third-party license attribution: trycua/cua `libs/cua-driver/rust/crates/platform-windows` (MIT)

## 0. Current scope and results

This overview defines Windows 14-tool internals contracts. Click paths are implemented with dedicated validation complete; text, drag,
scroll, and keyboard later contracts still require §6 acceptance and cannot be substituted by click-specific results.

- Current click-specific **53/53 passed**: 47 cells effective, 6 cells explicitly refused, no click focus violations.
- Historical accounting (after 7d81a5cc08 reorganization, at fe1967313f): 117 actions = 72 delivered, 27 noop
  (19 diagnostics + 8 S4 anchors), 9 refused; v3 acceptance round (62ad36b73d, under D1 assertion accounting):
  26 noop = 19 diagnostics + 8 S4 anchors + 0 unexpected, noopRate=0.257, background share 56/105,
  refused 9→3 (D1 escalation effective; WinUI3 escalation cells delivered with path/escalated assertions passing).
- Two Windows GTK3 element paths explicitly uncovered; architecture and baseline-freshness gates still block.
- Current results, commands, raw evidence, and unverified items unify in S3 plan §7, no longer paralleling old commits' stage data.

Changes touch only producer/native/broker with 14 tool signatures unchanged. Dispatch paths, attempts, effect, and escalation
states enter broker delivery metadata; model-visible receipts output no path JSON. Reading COM success does not equal
business effect; fixture oracles and real foreground events adjudicate independently.

## 1. Goals and retained constraints

Background-first dispatch uses UIA → PostMessage → foreground SendInput. Only branches proven unsent with escalation allowed
may switch paths; busy, identity/permission refusals, and post-invocation failures or timeouts stop without replay.
Confirmed-unsupported background gestures refuse explicitly, with callers explicitly choosing foreground paths.

Foreground clicks retain single-batch zero dwell; PostMessage validates dwell, hover, and double-click per path. One path's
rhythm evidence must never claim another passes. Windows, screenshots, frame projection, and live probes must use same-source coordinates.

Later work keeps focusing on text readback and focus, keyboard targets, drag/scroll rhythm, and extreme recovery boundaries; see §4, §6.

## 2. Current implementation (Windows)

### 2.1 Entries and actual paths

| Target/capability                         | Current implementation                                                                                                                                                    | Main locations                                 |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Ordinary element left single-click        | Invoke → Toggle → Select → Expand → Legacy; advance only on absent                                                                                                        | pointer.ts, axReadOnly.ts, ax_win.cc           |
| WinUI3 element left double-click          | Two Invokes, 40ms interval, one real job; explicit refusal without Invoke                                                                                                 | pointer.ts, PatternCallJob                     |
| Coordinate ordinary clicks                | Applicable UIA hit-test; PostMessage attempts by host classification, foreground escalation when allowed                                                                  | windowsInputDispatch.ts                        |
| Chromium ordinary left single-click       | Direct and nested hosts both try validated PostMessage first (2026-10-25 alignment: direct hosts no longer escalate foreground by matrix)                                 | windowsInputDispatch.ts, win_input_dispatch.cc |
| Confirmed-unsupported background gestures | WinUI3 coordinate double-click/right/middle and WPF-embedded WebView2 right-click explicitly unsent-refused                                                               | windowsInputDispatch.ts                        |
| Foreground clicks                         | Exact HWND/PID/geometry validation, synchronous cursor positioning, per-click single-batch move/down/up; partial sends only complete releases                             | ax_win.cc / SendClickAt, SendClickBatch        |
| Ownership and lifecycle                   | Broker dispatch leases; actual UIA jobs hold strong references, single-flight, and shields; timeouts never release latches early, but shields settle via waiters per §3.5 | electronNativeBackend.ts, ax_win.cc            |
| Coordinate metadata                       | capture/window/probe share ReadWindowFrameBounds, refusing and re-observing on source changes                                                                             | win_window_geometry.cc, frame/probe validation |
| Text, keyboard, drag, and scroll          | Existing entries connect dispatch admission gates; full-path effect and focus not yet acceptance-complete                                                                 | §4.2–4.4, S3 plan §7                           |

### 2.2 Project boundaries

UIA pattern ladders, shields, single-flight, and strong references all belong to actual jobs.
Retain Legacy compatibility final levels and controlled foreground escalation on confirmed-unsent; introduce no synthetic pen/touch for now.
Background focus events accept independently; after-the-fact restore success must never mask focus stealing.
Element type keeps existing replace/insert contracts.

### 2.3 Click state chains

```mermaid
flowchart TD
  A[Request obtains dispatch lease] --> B[Validate target and policy]
  B --> C[Applicable UIA or host special case]
  C --> D{Result}
  D -->|sent or possibly_sent| E[Stop, return real receipt]
  D -->|busy, identity, permission, or explicitly unsupported| F[Refuse, no replay]
  D -->|escalation allowed and confirmed not_sent| G[PostMessage or foreground level]
  G --> E
  E --> H[Release references, guards, and latches after real jobs complete]
  F --> H
```

Outer timeouts may return first; real jobs still hold resources. Ordinary single-click pattern ladders advance only on capability absent;
invoked failures must never replay through later patterns, synchronous entries, or foreground input.

## 3. Target architecture: background-first escalation chains

### 3.1 Automatic escalation and model parameter boundaries

This project keeps 14 tool signatures, retaining existing
strategy=event explicit foreground selection. auto switches paths automatically only on confirmed-unsent with escalation allowed; confirmed-
unsupported background gestures return background_unavailable without automatic foreground retry.

Our contract (v3 minimalist refactor, 2026-10-18; replacing old lease models):

```
Tool call (signature unchanged)
  ├─ 0. strategy=event or modifier keys → directly into physical lane (level 4)
  ├─ 1. Precheck: identity + UIPI integrity (failures refuse directly)
  ├─ 2. UIA level (left/middle single-click without modifiers only)
  │     Element targets: Invoke → Toggle → SelectionItem.Select → ExpandCollapse.Expand
  │     (existing Legacy compatibility level only when all four patterns explicitly absent)
  │     Coordinate targets: window-domain enumeration (ElementFromHandle subtree + bounds contain point + allowlist +
  │     minimum area; single-level window-domain enumeration used,
  │     full-screen ElementFromPoint main level and ancestor HWND resolution deleted)
  │     Only Miss / patterns truly unsupported and unsent → 3; busy/timeout/unavailable structured-refuse without replay
  ├─ 3. PostMessage level: deepest-child HWND resolution + WM_* delivery (rhythm dwell §4.1-6)
  │     Chromium left single-click special-case direct delivery; drop-matrix certain drops (including WinUI3 coordinate double/right/middle and other
  │     measured-unreachable gestures) → skip this level directly into 4 (automatic escalation, no pre-registered refusals)
  ├─ 4. Physical lane (foreground SendInput): in-process queued await — later arrivals wait for previous physical actions
  │     to complete without queue-occupancy refusals (
  │     input_dispatch_busy / uia_job_in_flight model-visible errors abolished with it)
  │     Exact HWND gate (same-PID sibling windows never count as hits) → activate → pre-send recheck →
  │     rhythmic SendInput → conditional restore (never steal back after user switches away)
  └─ delivery metadata (retained on success/failure, never entering model text, §3.4):
      { path: "ax" | "post_message" | "foreground_send_input",
        effect: confirmed | unverifiable | suspected_noop | refused,
        attempts: [...], escalated: bool }
```

Key points:

- **Escalation is driver-side autonomous decision-making**, invisible to models; automatic escalation applies only to paths allowing escalation, confirmed unsent, with target identity and permissions still valid.
- **Background UIA and PostMessage pass no in-process gates** (Goal_2 multi-session parallel zones); gated items are only
  the full physical lane (activation/SendInput/restore/scroll/drag/global keyboard) and paste's in-process bounded serialization.
  Clipboard cross-process conflicts rely on existing takeover detection (`pasteboard_changed_during_paste`) structured failures.
- Focus-steal disclosure semantics: tool descriptions already declare focus stealing; receipt text aligns with old implementations — **success paths never disclose
  escalation** (`method` fields project to neutral values), with attribution entirely through delivery metadata.
- Explicit strategy=event and modifier-key clicks go directly through physical lanes, still using exact window gates, rhythm, and conditional restore.

```text
Current-level result
├─ escalation allowed + confirmed unsent + identity and permissions valid → may try next level
├─ sent / possibly sent → return actual effect; re-observe when uncertain, automatic replay prohibited
└─ identity/permissions invalid or confirmed background-unsupported → refused; no activation, no injection
```

### 3.2 Dispatch classification and drop matrices

New native classification interface (input-dispatch dedicated, see §5 file layout):
`classify_delivery(hwnd, event_kind) -> droppable | deliverable | unknown`.

Matrices classify by window class and event kind; later additions/removals follow this project's fixture evidence.
`✕` = PostMessage judged certainly silently dropped; `·` = unmarked (attempt as deliverable):

| Window class                                                                                | Judgment                     | Click      | Move       | Wheel      | Single key | Combo keys | Text       |
| ------------------------------------------------------------------------------------------- | ---------------------------- | ---------- | ---------- | ---------- | ---------- | ---------- | ---------- |
| Chromium top-level (`Chrome_WidgetWin_` / `CefBrowser` prefixes, covering Electron / NW.js) | `GetClassNameW` prefix       | ✕          | ✕          | ✕          | ✕          | ✕          | ✕          |
| Embedded Chromium (WebView2 / Tauri hosts)                                                  | `EnumChildWindows` scan      | ·          | ✕          | ✕          | ·          | ✕          | ·          |
| WPF (`HwndWrapper…`)                                                                        | Class-name prefix            | ✕          | ✕          | · (note 1) | ✕ (note 2) | ✕ (note 2) | ✕ (note 6) |
| Tk (`TkTopLevel`)                                                                           | Class-name prefix            | ·          | ·          | ·          | ✕          | ✕          | ✕          |
| GTK (`gdkWindow` / `gdkSurfaceToplevel`)                                                    | Class-name prefix            | ✕ (note 3) | ·          | ·          | ·          | ·          | ·          |
| VCL (`SAL*`, LibreOffice family)                                                            | Class-name prefix            | ·          | ✕ (note 8) | ·          | ✕          | ✕          | · (note 4) |
| WinUI3                                                                                      | Deliberately exempt (note 5) | ·          | ·          | ·          | ·          | ·          | ·          |

Classification notes and project validation boundaries:

1. **WPF wheel unmarked**: scroll tools deliver scrollbar messages (WM_VSCROLL/WM_HSCROLL) directly to top-level
   HWNDs, consumable by WPF hosts without foreground; WPF pointer drops' real mechanism is "posted pointer messages process only when real system cursors
   hover over windows".
2. **WPF keyboard foreground dependency**: keyboard drops mark only when targets are **non-foreground** (foreground root-window comparison, `target_is_foreground`);
   foreground PostMessage keyboards are deliverable.
3. **GTK broad single-click marking**: GTK whole windows use single HWNDs, unable to distinguish buttons (dropped) from
   drawing-areas (receivable) at HWND level, conservatively broadly marked; canvas drags work in practice.
4. **VCL text usable**: accelerators read `GetKeyState` through `TranslateAccelerator`, with PostMessage
   never updating that state, dropping single/combo keys; but WM_CHAR plain text validates end-to-end through document controls.
5. **WinUI3 exemption**: ordinary single-clicks use background UIA Invoke. Cached Invoke elements can execute semantic double Invoke;
   background coordinate double-click, right-click, and drag explicitly refuse without automatic foreground retry. Semantic double Invoke promises no native double-click events.
6. **WPF text column remarked certain-drop (S4.2 matrix measurements, 2026-10-19)**: WPF controls lack independent HWNDs
   (single-HWND rendering), WM_CHAR can target only root windows, and InputManager keyboard-focus gating leaves
   background windows not consuming it (four-host matrix mirrors constantly unchanged). VCL text-usable conclusions cannot apply to WPF.
   type(strategy=event)+element targets on WPF escalate foreground automatically per D1.
7. **Chromium single-click special-case routing**: the table marks Chromium as a whole class; ordinary single-clicks per
   §4.1-3/4 bypass UIA with direct PostMessage delivery, project probes validating reachability. Structural distrust of Chromium UIA "success"
   (S_OK under occlusion without DOM events) is routing design; type AX-echo readback downgrading is §4.2's duty,
   distinct from this matrix (PostMessage drop classification).
8. **VCL move column remarked certain-drop (bench measurements, 2026-10-27)**: VCL (SAL\*, including Delphi VCL lines) hosts
   silently drop whole PostMessage drag sequences (MOVE warmup → DOWN → interpolated MOVE → UP) — messages enqueue
   successfully with delivery-primitive receipts ok, actually no-ops. Previous move-column "·" lacked drag evidence and cannot count as deliverable proof. This repository's native matrix is immutable (precompiled binaries); drag dispatch
   layers (`dispatchWindowsBackgroundDrag`) intercept host=vcl escalating foreground, same shape as winui3_exempt;
   receipt reason=droppable_vcl. Unit tests in
   `test/windows-scroll-drag-background-dispatch.test.ts` vcl cases.
9. **WinForms TrackBar is control-level dropping (real-device+probe forensics, 2026-10-27)**: TrackBar
   (`msctls_trackbar32`) thumbs enter modal drag loops on press without consuming posted
   WM_LBUTTONDOWN/MOUSEMOVE sequences — middle-level receipts say sent but values stay 0 (probe: full sequences to deepest
   child HWNDs leave values unmoved). **WinForms ordinary controls work under identical parameter shapes**:
   custom-drawn drag_canvas's 12 moves all hit (drag_move_count green). WinForms is therefore a
   deliverable host (no host-level interception), with TrackBar its internal control-level exception. Current
   classify interfaces return only host strings, not window class names; control-level interception needs new native
   interfaces (judging drops by `msctls_trackbar32` class name), registered as host-knowledge-gap todos; matrices pin current state with
   `slider_drag_trackbar_noop` noop contract cells (post_message sent + values constant 0),
   reddening on either middle-level routing or TrackBar behavior changes.

Rules:

- **Unknown classification results attempt as deliverable**, with readback validation and delivery metadata as fallback judgment, never refusing directly for unknown classes.
  **Custom-drawn windows (wps / godot etc.) are exactly this default's subjects, not classification puzzles**: matrices classify by input-processing architecture
  (marking only message-queue deviators), and custom-drawn apps run Win32 message pumps directly, posted messages indistinguishable from their real input
  — PostMessage is their optimal path. Empty UIA trees → hit-test Miss → absent from matrices →
  PostMessage; effectiveness judges by oracle/post-observation.
- **Qt6 (`Qt…QWindow` class-name family) initially unmarked for drops**: Qt main loops build on native message pumps, PostMessage
  usually reachable; its bench bad case (AXPress delivered without effect) occurs on a11y paths, not PostMessage paths.
  Table entry decides by Qt6 fixture evidence (see companion matrix spec §4.1).
- Matrices are constant tables + class-name matching, **never** process-name/heuristic big-data judgments; new classes require fixture
  evidence (matrix test specs) before table entry.
- UIPI prechecks (§3.3) precede matrices: unreachable integrity levels refuse directly without foreground escalation entry.

### 3.3 UIPI prechecks

When target-window integrity levels exceed ordinary helpers, PostMessage and SendInput both face UIPI limits.
Prechecks compare both integrity levels; unreachable returns `refused`, `action_sent:false` directly, recording
`uipi_blocked` in attempts, never activating targets before SendInput attempts. This batch adds no elevation or UIAccess channels.
UIPI-blocked PostMessage returns failure with `GetLastError` 5 (access denied), never silent success;
SendInput failure returns alone cannot identify UIPI causes, requiring prechecks.
Sources: [PostMessageW](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-postmessagew),
[SendInput](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-sendinput).

### 3.4 Receipt contracts: audience-split channels

Model surfaces are node_repl SDK → broker JSON; programmatic details ride broker response metadata:

1. **Model-visible text (SDK receipts)**: current shapes retained.
   - Confirmed unsent = truthful refusal reasons; sent or possibly sent = `possibly_sent` semantics retained,
     stating effects unconfirmed requiring re-observation, never describing as "ineffective" or suggesting direct retry.
     Escalation-allowed cases are driver-handled automatically without model retry parameters.
   - **No JSON lines appended to model text; success paths never disclose escalation**: note `method` fields project to
     neutral values (e.g. `click`), with `foreground_send_input`/`ax`/`post_message` and other internal path names
     entering only delivery metadata (U6 audit N14 ruling).
   - Error text contains no internal primitive/host terminology (`PostMessage`, `double Invoke`, `winui3_exempt`
     etc., U6 audit N3/N4/N12 rulings); busy refusals abolish wholesale with v3 physical lanes (queueing semantics).
2. **Broker response metadata (programmatic channels)**: method response bodies gain optional `delivery` fields
   (`{ path, effect, attempts[], escalated }`); broker protocols **never bump versions**
   (new optional fields, old fields untouched). Matrix harnesses and evaluation take numbers here (matrix spec §2
   `delivery` / `observedBehavior` dimensions).
3. **Runtime forensics**: service logger `debug`-level disk writes (same magnitude as action streams, debug mandatory).

`effect` Windows dispatch takes four values:
`confirmed` / `unverifiable` / `suspected_noop` / `refused`. `suspected_noop`
(readback readable but not yet at expectations) indicates suspicion only, **never equaling confirmed-unsent nor granting replay permission**.
Each attempt also records `dispatch_status: not_sent | sent | possibly_sent`: only `not_sent` may escalate;
that field serves broker policy and tests without changing existing model receipt fields. `effect` and dispatch status record separately,
avoiding misjudging observation lag as safe retry conditions.

TS type unions still contain `partial` literals, but Windows dispatch never produces that value.

### 3.5 Focus self-steal defense and timeout boundaries

XAML/UWP/WinUI3 ordinary element single-clicks keep background UIA.
make_guard enables EnableWindow shields for hosts hit by is_xaml_host_hwnd or is_chromium_target_window:
normalized to GA_ROOT, original enabled states saved, pattern actions executed after disabling,
original states restored in RAII destructors on the same actual calling threads. Originally disabled windows must never enable unconditionally.

Chromium ordinary left single-clicks take PostMessage through §4.1-4's independent early branches without UIA calls;
that special case must never imply XAML should skip UIA too. Other applicable clicks try UIA first, with matrices deciding PostMessage skips only after
Miss/inapplicable. XAML elements without bounds may still call bound tokens directly,
without forced coordinate conversion or new foreground UIA routes/stage enums.

Guards, COM references, and job states are held by threads actually executing UIA, never split begin/end across FFI,
never restored or released early by outer waiters. Cancelled checks precede actions. Single-flight stays occupied after timeouts until actual calls end; latches must never clear for replay.

Boundaries to record, never mask: 4s is wait budgets, not provider cancellation or window-restore deadlines.
If started calls block permanently, detached-thread RAII destructor timing depends entirely on target apps —
shields (WS_EX_NOACTIVATE / EnableWindow(FALSE)) buckled onto users' real windows,
original designs leaving user windows held indefinitely by disconnected threads without recovery paths (2026-10-21 review CR-06).
Revision (user-approved): timeout branches force-settle via waiters calling AdoptAbandonedShields on pre-spawn-snapshotted shield roots — per-root count-table entries recording
construction-time pids; takeover only at depth==1 with window ownership unchanged (skipping same-root concurrent shields without stealing others'
counts,
never worse than original state). Table entries solely own shield state: new entries allocate unique generations,
overlapping guards capturing those entries' generations, never global counts other windows may advance. Destructors decrement counts only on
generation matches; taken-over old guards' late destructors must not modify same-root new entries.
Final release or takeover marks entries restoring inside locks, rechecks PIDs and restores windows outside locks,
erasing tables and notifying waiters inside locks only after restore completes. Same-root new guards wait for restore completion before reading original state,
other roots continuing execution; new shields must never insert between table erasure and actual restore. Waiting occurs only on native
worker threads via condition-variable notification, never timed retries. Shield construction rechecks cancelled inside locks after waiting ends
(closing TOCTOU between run cancelled checks and construction on timeouts; cancelled never builds);
shield roots read only independent pre-spawn-frozen snapshot fields (shield_snapshot), never nested
threads' lazily resolved concurrently written host_root (data races). Threads themselves never die
(TerminateThread corrupts COM apartments and loader locks), unwinding naturally as target apps close;
single-flight semantics unchanged: occupied after timeouts until actual calls end, never replayable.
Wiring contracts check via windows-uia-shield-timeout-adopt.test.ts; native behavior regression covers same-root takeover, cross-root overlap, original-state restore,
cancellation, and restore-phase new-guard admission in win-shield-lifecycle-cua.test.ts, directly asserting
IsWindowEnabled / WS_EX_NOACTIVATE.
Real provider cases release UI threads controllably after exceeding wait budgets, then validate late returns and later normal
operations. Boundary: SetWindowLongPtr / EnableWindow synchronous notifications may wait on target UI threads;
4s never guarantees windows restored, with permanently hung UI threads' recovery still unproven.
Validate original-state restore after late returns, no duplicate actions, and reference lifecycles with controllable providers first;
permanent blocking and post-Helper-abnormal-exit recovery retain runtime evidence, written as unverified when unproven.
That risk must not directly become new "all XAML foreground-first" policies. S4 reuses identical protection mechanisms,
this batch adding no UIAccess or independent UIA processes.

PostMessage NoActivateGuard and root-window DisabledHwndGuard cover complete burst/settle,
ending jobs after original enabled-state restore; never used for activated foreground SendInput. NoActivateGuard alone
cannot stop frameworks' explicit self-activation. Endings conditionally restore only when foreground remains targets with original window
identities valid; never steal back after users switch to third windows. Broker leases cover whole dispatch and restore
processes, with existing key/type/paste/drag/hold uniformly connected (§5.2).

**Foreground-execution conditional restore (2026-10-20 implementation completed; E5/E7 real-device regression observations)**:
this section and §5.2 long specified physical-lane-final "conditional restore" without implementation landing — gate-recorded
`previousForegroundWindowId` had zero repository-wide consumers (and `listWindows({pid})` filters by pid,
cross-app original foregrounds never in lists, that field covering only same-pid sibling windows), with foreground paths
(typeText/keyboard `dispatchWindowsForegroundKeyed`, click escalation callbacks, scroll/drag
leases) never restoring original foregrounds after target activation (real-device E5/E7: terminal states stuck on target windows). Completion shape:
two native thin primitives — `getForegroundRootWindowId` (pre-activation snapshots of arbitrary foreground root windows,
GetForegroundWindow + GA_ROOT) and `restoreForegroundWindow(prev, expectOccupied)`
(built-in three conditions: prev valid, prev ≠ target root window, current foreground still == target root window — never steal back after users switch to
third windows; two consecutive SetForegroundWindow deliveries + 12ms intervals + AttachThreadInput borrowing
foreground thread queues, same shape as ExecutePostMessageClick endings; best-effort bool returns,
failures never throwing or affecting main receipts). Three mount points sit inside physical lanes: pre-activation snapshots, post-dispatch-settle
restore (including dispatch throws — activation happened, finally semantics). Single-point judgment (no polling): Win32
targets suffice; Chromium-class late asynchronous self-activation may miss restore (same family as 8fb2686aa8 press/hover
residuals, known boundary). Skip when old addons lack primitives or pid-only targets lack exact root windows.

**Pre-restore keyboard drain settle (2026-10-21 completion; root-cause fix for H3/H8/H9/J2 total failures + E7 losing 12 characters)**:
the restore above introduced new races — SendInput returns upon injecting events into system input
queues, `dispatch()` returning immediately triggering `restore()` switching back original foregrounds before target app threads
pump those keys, keyboard focus already changed owners, events rerouted/dropped with receipts still accepted (false success).
Control groups lock this: foreground chords all pass (prev==target, restore no-ops, no foreground switching), mouse/
wheel escalation paths unaffected (coordinate-bearing events never reroute with keyboard focus), PostMessage background
typing never touches foreground; only "keyboard SendInput + immediate restore" escalation chains totally fail (real-device regression
H3/H8/H9/J2 four scenarios zero-effect + E7 typeText landing only first characters — event streams truncated exactly at restore moments).
Previous matrix E2E missed it because minimal WPF fixtures pump fast, consuming within race windows;
real apps (just activated, heavier input pipelines) cannot pump through. Fix: finally blocks wait 120ms drain before restore
(TS-side async waits, values same-source as native `kInputPacing::
ForegroundSettleMs` — complete event drain values after modifier release). Dispatch throws likewise drain before
restore (injected events may still consume). Unit tests lock "settle before restore" order.

**Two restore-chain gap corrections (2026-10-21 review CR-03/CR-04)**: (1) native
`ExecutePostMessageClick` conditional-correction blocks had wrong snapshot timing since introduction (8fb2686aa8) —
"original foreground" sampled only after settle, back-to-back with "current foreground==target" three-condition judgments via two
`GetForegroundWindow` calls, making restore blocks dead code (steals before settle snapshot targets
themselves, condition one constantly false; after function returns condition two constantly false). Correction: snapshots move to
after guard placement, before first delivery (restore baselines = user foregrounds before delivery); three-condition judgments and two-delivery restore bodies unchanged. Previous matrix "ordinary element cells
terminal restore→exempt pass" actually stemmed from DisabledHwndGuard preventing in-function steals from residing,
not that block working. (2) win32 drag foreground chains (activate exact windows → recheck → modifiers →
drag) missed `foregroundRestoreScope` mounts — same-batch click/scroll/keyboard and even non-win32
drag branches all snapshot/restore, only win32 drag escalation never returning stolen original foregrounds. Correction: wrap in
scroll-isomorphic shapes (pre-activation snapshots → post-activation-recheck second snapshots → drag finally
restore). Post-correction real-device matrix (2026-10-21): electron press_gated/hover_gated both
turned green (previously 12 rounds all red — that residual's real root cause was dead snapshots, not "consumption later than settle":
gated controls' ≥15ms timers complete consumption and steals within dwell/settle windows, covered by pre-delivery snapshots);
uncovered remains only later self-activation after settle detection (single-point judgment boundary,
no-polling decision retained, see 2026-10-20 probe report §4).

**Fixed-drain length scaling + per-character rhythm (2026-10-21 verify V3 completion)**: after 120ms
fixes chords/short text all green (V1/V2 five scenarios), but V3 foreground typeText 16-character CJK
still landed only first 7 characters (9 trailing consecutive losses) — measured pump rates ≈17ms/character (120ms pumping 7
characters), fixed drains structurally insufficient for long text.
Two companion fixes, both values sourced: (1) native `SendTypeText` changes from whole-batch single injections
to **per-character-pair injections** (each character one down/up pair in separate SendInputs) + inter-key
`Sleep(4)` (same-source as background WM_CHAR layer `TextInterCharMs`; post-Enter `4+20`
same as `TextEnterExtraSettleMs`), injection rates below pump rates leaving queues nearly residue-free at restore;
partial-failure semantics: true once at least one pair injects (false would read as not_sent upstream
triggering replay → duplicate input); (2) TS-side `dispatchWindowsForegroundKeyed` gains
`drainHintMs` parameters, **text-insertion escalation chains** passing `text.length × 20`ms
(max(120, n×20), slope 20ms/character = measured pump rate 17ms/character conservatively rounded up), chords/
hold/foreground-direct (no activation no restore, no race windows) retaining 120 unchanged. Costs: 16-character
foreground typing injection +60ms, drain +200ms. Later iteration direction (not this batch): pre-restore
readback convergence (foreground chains mostly pid-only, lacking reliable readback targets without element refs yet).

**Targetless-text async boundary (CR-03)**: Windows `type_text` and app-foreground text chains
both prefer `typeTextGlobalAsync`, per-character rhythm executing only in native workers with Helper
main threads continuing IPC, heartbeat, and timers. Targetless text, global press_key / hold_key,
and app-foreground input share physical lanes held until workers return; async conversion must never let other
physical keys or foreground actions insert execution mid-input and change landing points.
Async receipts with `sent=0` failures are unsent, `sent>0` truncations possibly sent, automatic
replay prohibited; only complete injections return normally. Old addons lacking async primitives retain synchronous compatibility paths.
CR-03 changes only async boundaries; current foreground-text ending policies are in the next paragraph.

**Long text stays foreground (CR-02)**: when Windows text genuinely takes foreground SendInput, count by requested
UTF-16 units (consistent with existing text.length and 1024-unit caps): above 50 with input already
sent, skip original-foreground restore after original drain waits complete; at or below 50 retain original conditional restore.
50 is an experience threshold, not proof of target consumption completion. Existing min(3000, max(120, n×20))ms
waits, physical lanes, and window identity/activation rechecks remain, never releasing next steps early for skipped restore.
Partial sends count as sent, restore deciding by request length while still returning text_truncated,
action_sent=true with replay prohibited; async receipts sent=0 or pre-send failures retain original restore without draining.
Old synchronous ABI successes use identical thresholds, failures retaining existing receipt semantics.

Policies pass explicitly from text call sites, defaulting to restore. Shortcut, hold-key, and mouse restore primitives, snapshot
timing, and three conditions are unchanged; UIA/PostMessage background paths and non-Windows unchanged. No new global
switches or delayed restore. Long-text-retained target windows become later operations' real foreground baselines.

This round's fixed acceptance set (red lights recorded first, then implementation; old restore cases' original assertions retained):

| Case    | Scenario                                                        | Acceptance evidence                                                                                               |
| ------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| CR2-R01 | 16, 49, 50-unit text                                            | Conditional restore after original waits; 16 units still wait 320ms                                               |
| CR2-R02 | 51, 1000-unit text                                              | No restore calls after original waits; 1000 units still wait 3000ms                                               |
| CR2-R03 | Emoji at 50/52-unit boundaries; old synchronous ABI             | Identical policies by UTF-16 request length                                                                       |
| CR2-R04 | Long/short text partial-send failures                           | Mark sent and wait first; long text no restore, short text restores; receipts prohibit replay                     |
| CR2-R05 | Long text zero-send or missing primitives                       | Post-activation original restore retained, no character-count empty waits                                         |
| CR2-R06 | Shortcuts/hold-keys queued after long text                      | Wait for original lanes; later operations still default-restore without policy leakage                            |
| CR2-R07 | Original restore, third windows, drag regression                | Original cases and assertions retained, isolation validated through affected tests                                |
| CR2-E01 | Two real WinForms windows inputting 50/51-unit CJK respectively | Independent control oracles full-text match; 50 restores original windows, 51 stays on targets; run records saved |

Offline acceptance: windows-foreground-text-restore.test.ts; real-device acceptance:
native/win-foreground-text-restore-cua.test.ts (PIXCODE_CUA_HARNESS_E2E=1,
consuming build:cua artifacts). Real-device cases prove only those targets and loads, promising no arbitrary-target consumption completion.

WPF `UIElement.Focus()` foreground stealing fixed (2026-10-20, §6.1 ledger entries removed with fixes):
write jobs now dual-layer guard (NoActivateGuard covering WPF Focus() chains + EnableWindow covering
XAML/Chromium explicit self-foregrounding), foreground-insertion escalation paths explicitly focusing target
elements after activation gates and before SendInput (order red line: windows activate first, elements focus after, focus failures send no keys).

### 3.6 UWP / XAML host special topic (dual identity/input splits, this batch's hard constraints)

UWP is this batch's **most special identity-topology** input-dispatch target class (`ax_win.cc` 2026-09-14 measured comments +
`docs/cua/producer/windows-app-identity-and-transparent-launch.md` identity documentation recording identity sides;
this section clarifies its **input-dispatch** constraints). Identity processes, window hosts, and UIA element processes must never mix.

**Triple pid splits** (one UWP target involves three distinct pids simultaneously):

| Role                                     | Ownership                                                                                                                                                            | Evidence                                                                                                 |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Identity pid (pid reported by list_apps) | `ApplicationFrameHost.exe`, **multiple UWP apps sharing one pid**                                                                                                    | `ax_win.cc:1324`; area heuristics reporting "Calculator" and "Settings" across two sessions (pid 14556)  |
| Real rendering-process pid               | AUMID-activation-returned processes (e.g. 348), with cloaked windows / no visible frames                                                                             | Identity doc §1.5 table: UWP row "activation-returned pid=real process, that pid has no visible windows" |
| UIA element ProcessId                    | Real process pid; CoreWindow UIA trees **never hang under window nodes** — `ElementFromHandle` returns empty shells, real trees registering as desktop-root siblings | Input layers validate ownership by host HWND without depending on element ProcessId                      |

Hard constraints per §3.1 escalation-chain link (**kept minimal**: UWP identity/launch/observation layers already have dedicated support —
AUMID channels, cloaked wakeup, shared-pid fixes all in identity documentation; input-layer UIA element paths naturally
cover UWP (UIA is XAML's native a11y stack). Below lists only what new input-dispatch code must know,
adding no UWP-specific mechanisms):

1. **Hit-test owner validation baselines use window HWND ownership, never element ProcessId vs app_ref pid comparison**
   (using element ProcessId for §4.1-3 window identity validation misjudges UWP as wrong_owner: hit elements' ProcessId is
   real rendering pid while app_ref reports host pid). HWND ownership vs expected_window_id comparison suffices,
   element ProcessId diagnostic only, never refusal grounds. When hit elements' NativeWindowHandle is 0,
   walk RawViewWalker ancestors to nearest non-zero HWND first, then GA_ROOT compare; traversal capped with
   deadlines and cancellation checks. Never assume all buttons have own HWNDs; missing ownership abandons candidates only.
2. **CoreWindow empty-shell immunity through main-level path selection, no fallbacks**: `ElementFromPoint` queries from
   desktop roots, where CoreWindow real trees register exactly — main levels naturally
   immune to empty-shell problems; secondary window-domain enumeration (`ElementFromHandle` semantics) gets
   empty trees on CoreWindow, **treated as Miss releasing lower layers without desktop-root sibling traversal**.
3. **Keyboard routing one-line rule**: XAML hosts' (UWP/WinUI3) CoreInput consumes only system input queues
   , keyboard middle levels skipping PostMessage for XAML hosts escalating directly —
   implemented as host-judgment tables beside drop matrices (class names + exe names, exe more reliable), identity sides reusing identical tables.
   **Host-judgment unification (2026-10-20 correction, H3 real-device root cause)**: classification matrices' XAML host judgment,
   double-Invoke gates (ax_win.cc), and DisabledHwndGuard shields must share one predicate
   `IsXamlHostHwnd` (covering `WinUIDesktopWin32WindowClass` + UWP
   `ApplicationFrameWindow` / `Windows.UI.Core.CoreWindow`) — classification and double-Invoke
   gates previously recognized only unpackaged WinUI3 class names, judging real UWP (Calculator, AFH-hosted) as
   `unknown+deliverable`: keyboards silently failing via PostMessage (H3: alt+2 receipts accepted
   without mode switching), coordinate double-click/right-click/drag likewise possibly producing sent-false-success.
   Evidence boundary: this repository's basis is H3 keyboard negative samples plus identical CoreInput input-stack mechanism extrapolation;
   mouse behavior still needs direct measurement, keyboard conclusions never counting as mouse validation.
   Post-unification UWP behavior aligns with winui3: keyboard/text via accelerator channels or escalation (H3 fix);
   coordinate double-click/right-click/middle-click/drag not_sent → D1 foreground escalation (no silent delivery); left single-click
   unchanged (already UIA-first).
4. **Cloaked (suspended UWP) adds no input-side wakeup**: existing get_app_state transparent observation paths already do
   AUMID activation wakeup (measured without focus stealing); input layers structured-refuse cloaked targets explaining
   "re-observe first (auto-wakes)", never repeating activation logic on input paths.
5. **Shield lifecycles**: XAML/Chromium hosts hold guards on actual
   calling threads during UIA pattern actions, restoring original enabled states after returns. S3 XAML ordinary single-clicks keep background UIA
   without pre-activating windows; post-timeout restore boundaries and runtime validation requirements in §3.5.
6. **Raw foreground gates' active comparison baselines use unique pid sets, never active entry counts**
   (2026-10-20 real-device regression measured root cause): §4.5 UWP ownership splits (dedup keys pid →
   (pid, aumid)) make each AFH-host-shared UWP its own entry, while `active` computes per-entry ownership
   pid == `GetForegroundWindow()` pid — with AFH foreground and multiple visible UWPs under it
   (measured: Sticky Notes×2 + Calculator = 3 entries), N entries simultaneously active=true, gates
   `active.length === 1` never satisfiable, raw foreground events (all click/scroll/drag/key
   call sites) wholly refusing without self-healing (judgments compute live each time, ≥N forever while windows stay open).
   Fix: merge active sets by unique pid before comparison — gate semantics were always "is the foreground process
   expected_pid", entry counts merely list shapes; merged >1 pid remains real transients (two distinct foreground processes mid-switch),
   retaining fail-closed immediate refusal. `resolveFrontmostIdentity`
   merges identically, but same-pid multi-bundle (AFH hosting multiple UWPs) identities cannot uniquely name,
   still returning null (identity-semantics fail-closed unchanged). Known boundary (not fixed here): UWP
   targets bound by app-process pid get refused when expectedPid ≠ ForegroundPid — pid-level
   gates cannot distinguish "host foreground" from "target-app foreground", root fixes requiring window-level foreground comparison.

Matrix coverage splits two ways: **XAML input stacks** (keyboard routing / UIA owner / shield original-state restore /
background focus / gesture refusals) covered by WinUI3 harnesses; **AFH/UWP topologies** (identity/input consistency under triple pid splits)
covered by real samples across list_apps → get_app_state → element/coordinate clicks.
Unpackaged harnesses never pass ApplicationFrameHost and cannot prove AFH/UWP topology validation.

## 4. Tool-level design

Implementation order is this section's subsection order; each tool = matrix fixture cases first (companion specs), then implementation changes.

### 4.1 left_click (first through full chains)

Why first: clicks are noop heavyweights, and their implementation forces §3's full links to genuinely run through.

1. **Coordinate alignment**: capture, window, and live probes already share win_window_geometry helpers,
   reading DWMWA_EXTENDED_FRAME_BOUNDS, falling back to GetWindowRect within identical resolutions on DWM failure while
   marking geometry_source. Pre/post-capture, screenshot_bounds, window.bounds, and probes must
   share sources; source or geometry changes refuse requiring re-observation. frame-projection.ts stays pure projection without extra
   cropping or insets, Helper restarts invalidating old frame_id. PostMessage ScreenToClient
   independently validates deepest-child ownership, each layer converting from original screen points. Current clicks and GTK3 scaling validated,
   complete multi-screen/DPI, negative coordinates, custom-drawn borders, and DWM failure paths retaining real-device validation gaps; see S3 plan §3.1, §7.

2. **Element-path escalation (existing + reinforcement)**: attempt Invoke → Toggle → SelectionItem.Select →
   ExpandCollapse.Expand; LegacyIAccessible only when all four patterns explicitly pattern_absent.
   Token invalidation and query errors never count as absent. Once actions invoke, failures terminate as possibly_sent;
   S_OK proves only invocation acceptance, never business effect. Chromium single-click early routing and XAML shields'
   distinct duties in §3.5; never merge both into "framework-name hits foreground".
   NAPI main threads AddRef on registry queries before delivering exclusive strong references to MTA jobs; workers never read/write
   lockless registries or receive borrowed pointers; releases only after real calls end, timeouts never cleaning early.

3. **Coordinate-path UIA hit-test**:
   - **Main level: OS native hit-test** (mature macOS precedent: `clickElementAtPoint` uses
     `AXUIElementCopyElementAtPosition` system-resolving deepest elements at pixels without manual enumeration;
     Windows equivalent `IUIAutomation::ElementFromPoint`). Hit elements must belong to validated
     target root HWNDs, never acting on occluders. Hits on other windows abandon only that full-screen candidate,
     moving into target window-domain enumeration; occluder elements or HWNDs must never serve as targets.
     NativeWindowHandle=0 resolves nearest non-zero HWND along RawViewWalker ancestors before GA_ROOT
     normalization; main levels likewise execute allowlists, bounds-contain-point, and Invoke/Expand capability constraints, preferring Expand.
     **Independent window identity validation**: root HWND vs `expected_window_id` comparison, window processes checked against existing
     app_ref identity constraints; vanished/reused targets or expired frame geometry refuse directly.
     **Never compare element ProcessId with app_ref pid** — UWP triple pid splits guarantee misjudgment (§3.6-1).
   - **Secondary: window-domain filtered enumeration**:
     when main levels Miss, hit occluders, or hit non-element-actionables (containers/labels covering buttons),
     target-window-subtree bounding-contain-point + Invoke/ExpandCollapse available + **coordinate-independent control
     type allowlists** (Button/MenuItem/Hyperlink/TabItem/ListItem/CheckBox/RadioButton/
     SplitButton/TreeItem, preventing Invoke-center pixel-precision loss) + deepest (minimum-area) matching;
     dual-pattern cases prefer Expand (Qt menu-item Invoke ineffective). CoreWindow empty-shell trees release lower layers as Miss
     (§3.6-2, no desktop-root fallbacks).
   - **Miss vs identity failure separated**: both query levels find no callable elements while target window identity and coordinates remain valid
     with no actions invoked yet → release PostMessage as `not_sent`; custom-drawn canvases and empty UIA trees take
     this branch too. PostMessage targets only validated targets' child HWNDs. Bare coordinates likewise bind HWNDs through existing
     frame/owner resolution first, refusing when unbindable. Global-input escalation re-passes existing
     exact window activation and foreground gates, never reusing full-screen hit-test occluders as input targets.
   - **Busy/Timeout/Unavailable structured-refuse without replay** (providers may complete activation only after timeouts,
     replay causing duplicate actions); UIA jobs use single-flight + 4s deadlines, wait timeouts
     never meaning COM calls cancelled, latches held until real endings; COM/DPI initialization on actual calling threads,
     outer layers never blocking broker event loops. See §5.2.
4. **Chromium false-success prevention (accounting correction: routing problems, not readback problems)**: Chromium-class windows
   **never enter UIA click paths** — left single unmodified directly PostMessage, element targets taking validated
   element centers; double-click/right-click/modifiers via foreground escalation; structural distrust of Chromium UIA "success": S_OK never proves DOM event consumption. Type-value-write AX-echo downgrading belongs to §4.2.
   **Landing status (2026-10-25 coordinate/element alignment)**: coordinate and element paths share one ruling — direct
   Chromium hosts (host=chromium class-name judgment) left single unmodified **always PostMessage
   direct-delivery**, no longer consulting drop matrices (old "direct hosts foreground-escalate, nested direct-deliver" splits removed).
   Basis: 2026-10-20 probes (report 2026-10-20-electron-postmessage-probe-report.md)
   measuring identical electron direct hosts' element-center PostMessage background/occluded 9/9 consumption; matrices'
   Chromium mouse-row markings were keyboard-conclusion (CoreInput consumes only system input queues) extrapolations, mouse
   never having direct negative samples, falsified by those probes. Old lessons "electron counters PostMessage noop"
   are element-split pre-landing regression records; probe conclusions prevail on conflicts; if later real devices reproduce
   direct-host left-button noop, rollback points are this entry. Nested hosts (embedded_chromium\*) retain UIA/
   special-case routing unchanged; double-click/right-click/modifiers still foreground-escalate.
   Pre-delivery validation (host root window/live bounds resolution) fail-closed refusal copy uses neutral phrasing
   ("could not be verified/resolved before dispatch"), never containing "background
   click" wording — that validation examines only geometry and ownership validity without foreground/background judgment,
   2026-10-20 real-device regression reports having misread old copy as "foreground misjudged as background clicks".
5. **Validation accounting**: no element-state readback after clicks, receipts retaining `verified:false / unverifiable`, noop defense relying on drop classification + structured
   receipts + escalation-chain fallback; matrix oracles (click_counter) assert real effect at test layers.
6. **Click rhythm (new; zero-dwell noop fix items, bench feedback)**: current
   `SendClickAt` move→down→up back-to-back injection is ineffective for press-duration / hover-gated / timing-sensitive
   control families. Escalation-chain execution levels carry rhythm per the table, constants converged (suggested
   `kInputPacing`, co-located with §4.3 drag pacing), initial values defined per the table,
   solidified after matrix fixture tuning:

   | Execution level                | Rhythm (initial values)                                                                                                                                                                                                                                                                                                                                                     |
   | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | PostMessage (level 3)          | `WM_MOUSEMOVE` warmup (hover state positioned first) → DOWN → **35ms dwell** (`CLICK_DELAY_MS`) → UP; multi-click intervals 80ms; ending settle 50ms; double-click second clicks deliver `WM_*BUTTONDBLCLK` (judged by `CS_DBLCLKS`, systems never infer double-clicks for posted messages)                                                                                 |
   | Foreground SendInput (level 4) | SetCursorPos positions cursors first without independent fixed hover sleeps; [move,down,up] single batches retained, down→up zero dwell; multi-click intervals 80ms; 5ms pauses after modifier presses before clicks; post settle 40ms (foreground-activated states 120ms) — retained-mode frameworks build capture/focus on mouse-down, early cursor removal losing clicks |
   | UIA element patterns (level 2) | No pointer-timing concepts, inapplicable (COM invocation semantics are actions)                                                                                                                                                                                                                                                                                             |

   Rhythm design affects only synthetic/posted paths without changing receipt semantics; dwell and intervals count into single-call durations
   (§5.2 assessed, acceptable). Matrix press-duration-sensitive control cases (companion matrix spec §4.1/§4.2)
   validate pre/post-fix differences; parameter tuning follows matrix evidence, evidence-free constant changes prohibited.

### 4.2 type / set_value (readback adjudication)

> **S4.2 landed (2026-10-19)**: this section's readback design and WM_CHAR insertion middle levels implemented,
> see [S4 Implementation Plan](./2026-10-19-windows-input-s4-plan.md) §2/§3. Landing points:
> replacement-path three-stage readback (before → UIA SetValue → after) + equality criteria (idempotent counts as
> confirmed); insertion-path PostMessage WM_CHAR delivery (focused_descendant pure
> Win32 resolution) + changed+contains criteria; verify five tiers
> (confirmed/pending/changed_contains/unchanged/unreadable) landing in delivery
> metadata `readback` fields, orthogonally layered with effect (confirmed/unverifiable/suspected_noop);
> readback failures never report errors; Chromium direct-host UIA echo downgrading hangs on readback layers
> (confirmed effect becomes unverifiable, independent of pre-delivery refusal order).
> `suspected_noop` semantics refined: **verify=pending expresses delayed-publication hypotheses, effect=
> suspected_noop expresses noop suspicion** — two projection layers of one observation (readable unchanged),
> both prohibiting replay with receipts prompting re-observation.

1. **Retain existing tool contracts**: element-target `type(strategy=auto/a11y)` and `set_value` both pass
   `element_set_value` → ValuePattern **replacing whole values**; empty strings clear. `type(strategy=event)`
   or element-less input retains existing cursor/selection insertion semantics, never becoming `CurrentValue + text` tail appends.
   Replacement paths must never impersonate replacement with bare `WM_CHAR` downgrades; missing
   ValuePattern without replacement-semantics-retaining existing paths refuse explicitly, refusal copy indicating exits
   (select inner editable elements — Chromium combo-box containers read-only at UIA layers are normal forms; or
   `strategy=event` insertion semantics; or coordinate clicks then `type_text`), unguided bare refusals
   forcing model blind trials (2026-10-20 real-device regression P-E10-1).
   S4.2 implementation supplement: `type(strategy=event)+element targets` insertion semantics recognized by tool-layer passthrough element
   native tokens (`element_native` parameters, additive), brokers routing PostMessage
   middle levels (matrix kTextInput column classification, certain-drop hosts D1-auto-escalating foreground).
2. **Readback (new)**: pre-write snapshot `before` → write → readback `after` (ValuePattern preferred,
   TextPattern.DocumentRange fallback, focus-independent). Replacement paths require `after == requested` for
   `confirmed`, including idempotent writes where `before` already equals target values; contains or changed alone never judge success.
   Insertion paths (WM_CHAR) criteria are changed + contains (insertion points unknowable, equality inapplicable;
   before==after never counts as delivered even when target text already contained — preventing "already contained" false positives).
   **Newline mapping unified across layers (2026-10-20 fix, real-device P-E3-1)**: `\n`/`\r` newlines rely on
   real Enter keystrokes (background layer WM_KEYDOWN/UP(VK_RETURN), foreground SendTypeText layer
   VK_RETURN down/up with scan codes), `\r\n` collapsing to one, extra settle after Enter
   (rich-text controls create paragraphs on real keystrokes, WM_CHAR(0x0A) never treated as newlines — foreground layers previously
   sending only Unicode characters causing WPS inline continuation, porting asymmetry now aligned with background layers).
   Accepted writes with stale readbacks record `suspected_noop`; unreadable records `unverifiable`. Both
   **prohibit automatic replay**, receipts prompting re-observation. COM returns or single short-delay rereads never prove effect publication:
   reference `DeferredValueTextBox` updating values after 400ms, that delay scenario retained.
3. **Chromium AX-echo downgrading**: Chromium-class windows' UIA readback "success" downgrades to `unverifiable`
   (UIA-layer echo never proves renderer/DOM updates). Calls terminate prompting
   re-observation; never auto coordinate-click and resend text after writes. Later independent operations still obey original replacement/
   insertion semantics; window activation alone never proves renderers hold correct focus.
   S4.2 implementation supplement: downgrading hangs on readback layers (applyAxEchoSurfaceTrust), verify retaining
   confirmed expressing "consistent values read but untrusted", delivery carrying `axEchoDemoted` annotations.
4. PostMessage `WM_CHAR` serves only as insertion-semantics middle levels, enterable only on previous-level confirmed-unsent.
   Unchanged post-delivery readbacks never trigger SendInput replay; fixed waits serve observation only, never proving non-sends.
5. set_value claims target values reached only when confirmed; other results retain sent/possibly-sent facts,
   never writing uncertain receipts as safe-retry advice. Acceptance must cover non-empty field replacement, empty-string clearing, same-value writes,
   mid-cursor/selection insertion, and no duplicate input after delayed-publication values.

### 4.3 left_click_drag (pacing)

Current zero-delay 12 steps directly cause WPF noop / XUL turning into clicks. Design:

1. **Pre-dwell**: dwell after down (**corrected 2026-10-19 drag review + S4.4 landing**: 35ms,
   reusing `kInputPacing::PostMessageDwellMs`; old 50ms text lacking validation basis, voided) before movement starts.
2. **Stepped interpolation**: 12 steps × 25ms (`kInputPacing::DragStepMs`, S4.4 landed values; total duration
   ≈300ms), constants converged in `kInputPacing`, matrix
   drag_status oracle acceptance.
3. **PostMessage background drag** (S4.4 landed): deliver `WM_MOUSEMOVE(wParam=0)` warmup
   → DOWN → 35ms → 12×(MOVE+25ms) → UP to start points' deepest child HWNDs; WPF background drag
   noop root cause = PostMessage never updating `GetKeyState` (unfixable) → drop matrix MouseMove
   rows dropped → automatic foreground escalation; WinUI3 drag combined-input stations unreachable → same escalation; foreground chains
   = lockstep SetCursorPos+SendInput absolute-coordinate injection, 40ms settle after UP
   (`ForegroundDragSettleMs`; retained-mode frameworks build capture on down,
   early real-cursor removal losing up events).
   **TODO (unlanded, 2026-10-21 audit found spec-implementation drift)**: title-bar/border hits
   (`WM_NCHITTEST` non-client areas) refuse background drag directly into foreground levels (window-move-class
   operations requiring real input) — old text wrote completed behavior while implementations contain no
   NCHITTEST/HTCAPTION checks (repository-wide grep empty). Current state: start points on title bars resolve via
   `ResolveDeepestChild` to root windows/caption child windows, PostMessage still delivering
   `WM_LBUTTONDOWN` — native window-move gestures driven by `WM_NCLBUTTONDOWN`, client-area
   messages never treated as window drags, actual effect silently ineffective with receipts recording sent. Landing shape:
   `ExecutePostMessageDrag` pre-delivery `SendMessage(WM_NCHITTEST)` hits on
   HTCAPTION/HT\*/non-client → return not_sent-class errors, entering foreground along existing escalation chains.
4. Delivery metadata (not receipt text, §0 terminology) carries actual paths and attempts (§6 pipelines).
5. **strategy=event exposure and real-device coverage (2026-10-21 completion)**: broker drag
   handlers long consumed `strategy !== "event"` deciding background middle-level retention, but
   `leftClickDragSchema` lacked strategy fields with `.strict()` rejecting unknown parameters —
   explicit foreground drag unreachable at MCP layers, foreground escalation chains (including CR-04 restore mounts) lacking real-device
   coverage entries; matrix drag cells taking background
   middle levels only on deliverable hosts (winforms/qt6), escalation chains zero coverage. Completion: schemas gain strategy (default auto, passthrough
   brokers); matrix qt6 gains `drag_foreground_event_delivery` cells (canvas 20%→80%
   projected endpoints, asserting path=foreground_send_input + drag_moves>0). Same-day fixes for
   winforms drag dead cells (constantly red since own baseline records): fixture drag canvases below scroll-stream
   y≈1381 fold lines, drag-endpoint on-screen validation refusing start points — canvases moved to bottom dock panels
   (windows heightened 115px, scroll-stream controls zero displacement); `DragCanvasPanel` count gates
   `Control.MouseButtons` reading global physical key states, PostMessage background drag constantly counting no
   moves — changed to message-self-contained judgment (down received without up = held). Two companion fixes:
   docked canvases dropping out of AX trees (Name fallback broken) gaining `AccessibleName` synced aids;
   direct foreground-chain receipts changing from `appendResolvedAppRef(null)` to delivery carrying `path=
foreground_send_input` (attempts with reason=
   explicit_event_strategy, escalated=false — no preceding not_sent), isomorphic with click
   foreground-chain acceptance accounting. Real-device matrix revalidation (2026-10-21, e63cd8f244): drag five cells
   all green — winforms drag_move_count constantly-red dead cells revived (drag_moves=34), new
   qt6 drag_foreground_event_delivery (moves=7 + path=foreground_send_input,
   foreground escalation chains including CR-04 restore mounts first gaining real-device acceptance evidence).

### 4.4 scroll / key (background path completion)

- Scroll (**S4.4 probes + landing, 2026-10-20**): background paths = SB code families
  (`WM_VSCROLL`/`WM_HSCROLL` + `SB_LINE*` to root windows, amount=message counts); probe
  forensics ([report](./2026-10-19-scroll-postmessage-probe-report.md)) proving reachable surfaces
  = windows explicitly handling those message families host-side (WPF hook / WinUI3 subclass shapes),
  winforms (AutoScroll non-client scrollbars)/qt6 (custom-drawn scroll)/gtk3 both families wholly ignored.
  Old text's `WM_MOUSEWHEEL`/`WM_HWHEEL` PostMessage middle levels **probes all failed, evidence-
  contracted unlanded**; Chromium (including embedded) wheels are drop classes entering escalation directly. Three-tier routing:
  wpf/winui3 → SB code-family middle levels (`postMessageScrollAsync`); winforms/qt6/gtk3
  → not_sent foreground-wheel escalation; Chromium lines → drop-matrix escalation (existing accounting).
  `element_index` targets retain UIA ScrollPattern (`element_scroll`) preference.
- Key: coordinate/element-target PostMessage `WM_KEYDOWN/UP` middle levels (S4.3 landed),
  reachable boundary = **single-key keystrokes** (winforms pure Win32 pumps / qt6 eventFilter
  multi-round real-device delivery proof); modifier-bearing combos structurally undeliverable (next item).
- **Combo short-circuit (2026-10-20 decision; same-day paste-to-all-chords expansion)**: structural
  root cause: `WM_KEYDOWN` LPARAM has no bits expressing CTRL/SHIFT (only ALT
  context bits / WM_SYSKEYDOWN channels), posted combos never updating
  `GetKeyState` — hosts sensing posted modifiers must track message streams item by item without generic
  mechanisms. Evidence: 2026-10-18 real-device regression group J paste (WPS/Notepad, both matrix
  deliverable-class hosts) reads=0; S4.3 matrix forensics WPF foreground ctrl+shift+h
  `accel_fired=0` (GetKeyState root cause); this repository's 354 baselines zero positive samples.
  Therefore **all multi-token chords**
  (ctrl+v / ctrl+s / ctrl+shift+v / command+v etc.) short-circuit inside
  dispatchWindowsBackgroundKeyed: attempts record
  `post_message not_sent (chord_key_state_unreachable)` then foreground
  SendInput escalation (system input queues, GetKeyState visible; reusing §3.5 conditional foreground
  restore, escalated judgment as usual). Retained: XAML hosts take UIA accelerator
  channels first
  (measured-effective background paths, short-circuits never bypassing); single-key keystrokes deliver as usual. Model surfaces
  zero changes: escalated belongs to delivery forensics surfaces stripped as usual, effects settled by effect fingerprints
  (combos lack field-level readback, receipt semantics unchanged). winforms/qt6
  combos lack direct probe records (same unknown class, supported by Notepad same-class negative samples +
  LPARAM structural argumentation), regressing after matrix chord oracle cells complete.
- **Focusless short-circuit (2026-10-25 user ruling restoring §3.1 escalation contracts)**: keyboard/text
  middle-level target HWND resolution three-state splits by target-tree GUI-thread focus records (`GUITHREADINFO.
hwndFocus`): ① focus=true descendants → deliver to those descendants; ② focus=root windows themselves
  (single-HWND apps: Qt/GTK whole windows one HWND) → deliver to root windows, focus records proving
  non-guessing; ③ focus=0 or pointing at other window trees (E07: background-thread focus records cleared) →
  no legal delivery targets, native returns `focus_missing`, attempts record
  `post_message not_sent (focus_missing)` then foreground SendInput escalation (reusing
  §3.5 conditional foreground restore, escalated judgment as usual), phrasing templated identically to
  chord_key_state_unreachable. ③ never redelivers root windows because: multi-control windows'
  root windows consume no keys, real devices proving sent receipts false-success with keyboards lacking field-level readback surfaces;
  forced focus (AttachThreadInput/SetFocus) violating zero-background-focus-event assertions;
  target-cache recording violating unauthorized-cache contracts. Retained: ①② deliver as usual, element text falls back
  element_host (ax_win.cc PostCharRequest.element_host), XAML hosts
  take UIA accelerator channels first (independent of HWND focus). TS layers must not precheck hard-refuse before middle levels
  on `focused_input_window_id === 0` (4881359c1a once introduced
  input_focus_unavailable hard throws without attempts or escalation, wrongly blocking accelerator channels,
  removed 2026-10-25).
- Four-layer key-name allowlist convergence in §4.5-1.
- Keyboard rhythm (§4.1-6 likewise): `KEY_DELAY_MS=4ms` baselines with inter-character
  extra delays (WM_CHAR paths adding 40ms settle); this batch completes rhythm for key/PostMessage
  WM_KEYDOWN/UP and element-less type SendInput, constants converged with §4.1-6 / §4.3,
  matrix-tuned.

### 4.5 Quick-win batch (independent of §3 foundations, lands first)

1. **Key alias normalization sinks down**: four layers currently maintain separately (SDK `KEY_ALIASES` (`computer-use-client.mjs`)
   → tool-layer `PUBLIC_KEY_TOKENS` (`src/tools/schemas/keyboard.ts`) → broker `KEY_CHORD_KEYS`
   (`electronInputHandlers.ts`) → native `VkForToken` (`ax_win.cc`)) with bare call surfaces
   (node_repl direct `computer.key`) missing normalization. Convergence: **normalization executes uniformly at tool-layer entries
   before `findUnsupportedKeyToken`**, alias tables expanded (return/enter, esc/escape,
   ctrl/control, win/super/meta/cmd and other cross-form normalization), broker and native layers accepting only normalized tokens,
   layer allowlists drift-asserted against tool layers as single fact sources.
   **S2 implementation decision (2026-10-15)**: tool layers gain canonical normalization mappings (including SDK xdotool forms
   control_l / kp_enter / prior / next / period / comma etc.), broker `KEY_CHORD_KEYS` and
   native `VkForToken` allowlists shrinking to canonical tokens only; drift assertions = broker/native
   allowlists ⊆ tool-layer canonical sets; node_repl bare call surface `computer.key` normalizes before broker entry.
   **SDK old-table later decision (2026-10-15)**: client `normalizeKeyChord` (xdotool prefix compatibility,
   opposite canonical direction, platform-dependent) **retained as prefix compatibility, neither deleted nor aligned** to tool-layer logic —
   plugins and producers share workspaces + version lockstep, deletion yielding no compatibility benefit with unenumerable impact surfaces;
   tool layers likewise introduce no platform-dependent canonicals (which would split unified `command` structures). Two-layer composition pins via
   plugin-side contract tests (`sdk-key-chord-contract.node-test.mjs`): I1 SDK normalization outputs ⊆
   tool-layer acceptable domains; I2 SDK prefix normalization never changes final canonicals (equivalence-class internal closure). Accordingly remove
   SDK table `greater: ">"` dead entries (outputs never passing tool-layer allowlists, end-to-end dead paths).
2. **Paste awaitRead**: save clipboards → publish delayed-render data → trigger one paste key →
   wait for delayed-render requests verifying reader windows/processes belong to bound targets → provide data, restoring only after targets release
   clipboards. Delayed-render requests prove only read requests, never control insertion.
   Non-target reads like clipboard managers must not complete awaitRead; unconfirmable readers or expired target reads
   return `possibly_sent` prompting observation, **paste-key resends prohibited**. Pre-restore verification confirms clipboards still held by this
   operation without external updates, otherwise retaining external new content. Unsafe cleanup reports truthfully.
   `GetClipboardSequenceNumber` assists only external content-change detection, **never read confirmation**,
   its values incrementing only on content changes/clears ([API documentation](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getclipboardsequencenumber)).
   Validate target delayed reads, non-target first reads, external copies, and read timeouts with fixtures first; when chosen formats' delayed
   rendering cannot provide target-read evidence, never claim awaitRead success or substitute fixed delays/sequence-number changes for evidence.
   **S2 implementation decision (2026-10-15, finalized after mac implementation alignment)**:
   - Native **adds no files**, appending to `ax_win.cc`. Reference: mac provided paste's four primitives all live in
     platform main file `ax_macos.mm` (`ProvidedPasteSession` + `g_provided_pastes` + exports +
     `ProvidedPasteReadWorker : AsyncWorker`), win sides same shape (`ax_win.cc` already has
     `ClipboardReadWorker` / `ClipboardWriteWorker` / `InstalledApplicationsWorker`
     AsyncWorker precedents), binding.gyp zero changes. §5's `win_input_dispatch.cc` new-file suggestion
     constrains only S3 input dispatch.
   - Export names fully symmetric with mac: `pasteboardBeginProvidedPaste` /
     `pasteboardMarkProvidedPasteDispatched` / `pasteboardAwaitProvidedRead` /
     `pasteboardFinishProvidedPaste` (four exports). TS surfaces `nativeAxSource.ts` optional declarations and
     `nodeAutomationAdapter.ts` capability probing reuse, gates relaxing from `platform === "darwin"` to
     darwin || win32.
   - Reader verification: `WM_RENDERFORMAT` callback instants `GetOpenClipboardWindow` →
     `GetWindowThreadProcessId` → compare bound target pids; unreliable verification returns
     `possibly_sent` per above. Waits via AsyncWorker (§5.2 hard constraint).
   - Matrix 4 scenarios land on **winforms + electron two representative frameworks** (clipboard semantics largely UI-framework-independent,
     deep-testing representatives suffices, decision 2026-10-15).
     **S2 implementation refinement (2026-10-15; 2026-10-16 misjudgment correction finalizing delayed rendering)**:
   - **Misjudgment correction record (2026-10-16)**: previous forensics judging "SetClipboardData(fmt, NULL)
     delayed placeholder publication wholly rejected by build 26200" was **misjudgment**. Root cause: Microsoft documentation gives **no specific account** of
     hMem=NULL successful-call return values — "the return value is the handle
     to the data" (NULL in, NULL out) structurally overlapping failure NULLs, return-value criteria
     unusable in that scenario; official examples (EditCopy) publish placeholders **without checking return values**, driving Paste menus by
     `IsClipboardFormatAvailable` after placeholders. Correct success criteria =
     `IsClipboardFormatAvailable` true (+gle non-zero true failures, measured 1418).
     Reproduction evidence (2026-10-16 two independent probe rounds): cross-process readers triggering `WM_RENDERFORMAT`,
     callback reader PIDs precisely matching, 88-byte precise readback; local delayed rendering fully usable.
   - **Implementation scheme (restoring this section's original design)**: begin snapshot→Empty→per-format
     `SetClipboardData(fmt, NULL)` placeholders (availability validation after each format publication);
     pre-delivery `markDispatched` idempotently enabling rendering; all reads refused before delivery marks, preventing
     listeners from materializing formats early. Windows triggers one successful render per format, later reads via system
     caches, `reads` indicating format materialization counts, pre/post-delivery read-count deltas unable to identify cache reads.
     `WM_RENDERFORMAT` callbacks verify readers
     (`GetOpenClipboardWindow` → `GetWindowThreadProcessId` → compare bound pids)
     — callbacks **must not OpenClipboard** (documentation explicit: requesters hold clipboards, opening necessarily fails);
     verification passing → direct `SetClipboardData` render delivery, `reads++`; pid mismatches
     (refused) or unidentifiable (unverified — including documentation exceptions where requesters open with `OpenClipboard(NULL)` making
     `GetOpenClipboardWindow` return NULL, PowerShell-class readers exactly this shape)
     → **refuse rendering**. Refuse-rendering semantics runtime-endorsed (documentation blank, probe three assertions measured:
     post-refusal readers get NULL, placeholders retained, later reads **retrigger** callbacks — "non-target first reads
     never burn evidence" holds). `expectedReaderPid==0` (global paste) post-delivery-mark any identifiable
     reader completes waits. awaitRead cv waits for verification-passing first materialization → minimum hold 1200ms +
     silence 400ms (observing only other-format materialization, cache reads unobservable) → ending owner recheck;
     finish owner-guard restore;
     `WM_RENDERALLFORMATS` per official paradigms (OpenClipboard → `GetClipboardOwner`
     reverify → materialize all formats, otherwise unmaterialized formats system-removed from availability lists).
   - **Atomic takeover**: snapshot → `EmptyClipboard` → placeholder publication, three steps inside owner threads' single
     OpenClipboard sessions. Payload bytes **never board** before target requests — clipboard
     managers cannot snoop (aligning mac provider semantics).
   - **Full-format byte-level snapshots** (user decision 2026-10-15: preventing "lost after completion" image/file coverage):
     `EnumClipboardFormats` per-format byte copies; CF_BITMAP/CF_PALETTE/CF_METAFILEPICT
     skipped (their HGLOBAL equivalents CF_DIB/CF_DIBV5 always boarded); CF_ENHMETAFILE via
     `GetEnhMetaFileBits` serialization. Total caps 64MB, over-limit begin failing directly (Empty not yet
     executed, user clipboards untouched) — fail-closed.
   - **Wait semantics (mac-isomorphic)**: four exports (markDispatched baseline primitives regressing —
     preventing clipboard listeners' pre-delivery reads causing false consumption, mac real-device sess_00ca0f91 same root cause);
     default timeout 2000ms; three-state failures `pasteboard_write_failed /
pasteboard_read_timed_out / pasteboard_changed_during_paste` same names/semantics as mac. Timeouts return possibly_sent (action_sent=true, paste-key resends prohibited).
   - **Restore preconditions**: restore only when `GetClipboardOwner() == ownerHwnd` (third-party takeover
     necessarily transfers owners — overwriting others' new content is data loss); **post-open recheck**: after successful
     OpenClipboard, before EmptyClipboard verify owners again (others cannot retake during our open holds,
     post-open rechecks authoritative criteria eliminating check-then-act windows — review-noted
     static-risk fixes); restore uses bounded-retry OpenClipboard awaiting target release. begin/finish
     wait owners on workers without blocking Node. finish releases sessions only after all snapshot formats restore successfully or external
     takeover confirms; open/write failures return false retaining snapshots for repeated finish.
     Next begin first restores pending-cleanup sessions, refusing takeover when unrestored, never treating temporary payloads as original content.
     Backends await finish; cleanup failures report `pasteboard_restore_failed` and
     `clipboard_restore_pending=true`, explicitly stating keys possibly sent with resends prohibited.
   - **Owner-thread task lifecycles (review static-risk fixes)**: tasks delivered to owner threads
     state **heap-allocated + reference-counted**, closures holding state by value only. Timeouts cancel unexecuted tasks;
     snapshotting tasks check cancellation before takeover; taken-over tasks roll back via owners. Cancellation vs completion decided by
     atomic states, prohibiting ownerless clipboard sessions after timeout returns.
   - **Format three mappings** (aligning mac full sets): text → CF_UNICODETEXT; md →
     CF_UNICODETEXT (source is plain text, platform differences recorded truthfully); html → "HTML Format"
     (CF_HTML header offset construction) + CF_UNICODETEXT fallback = html source itself (unstripped).
   - **TS surface minimal changes**: backend orchestration (begin→markDispatched→chord→awaitRead→
     finally await finish); begin/finish compatible with mac synchronous returns and Windows Promises;
     `begin` optional third parameter expectedReaderPid (reader verification
     targets from `resolveAppRefIdentity` same-source resolution); awaitRead results carrying
     reads/readsBeforeDispatch/readerPid/refusedReads/unverifiedReads receipts
     (additive). win32 gates additionally require `isInteractiveSession()` (same criteria as
     hasNativeClipboard) and markDispatched export existence, never degrading to
     render-enabling-step-less three-primitive ABIs.
   - **Message-window thread infrastructure**: owner hidden top-level windows + independent thread message pumps (`WM_RENDERFORMAT`
     synchronous responses requiring window-thread message pumping; `WM_DESTROYCLIPBOARD` takeover listening — arrivals outside self-initiated
     Empty signaling third-party takeover). Previous written schemes deleted all UIA insertion-probe
     code; this round leaves no dead code.
   - Real-device evidence: matrix 4 scenarios × winforms + electron two frameworks **full** (user decision
     2026-10-15) + happy paths (text/html) + image clipboard restore cases; "non-target first reads"
     as hard criteria (delayed rendering payloads unboarded, non-target readers must obtain nothing — probes read from outside-target
     processes, simultaneously covering OpenClipboard(NULL) readers' unverified paths).
3. **list_apps mac-alignment decision** (2026-10-15 S2 implemented; **no "installed-app
   merge" introduction**, retaining "running apps only" — 2026-08 mac review decision, win aligning not expanding):
   mac semantic baselines: names from `localizedName` (apps' **self-declared** metadata, never window titles),
   deduplication by app identity, alias surfaces serving launch directions only with ambiguity returning null. Alignment substance is **list output
   names sharing fact sources with `{name}` resolution**.
   - **Naming chains** (TS adaptation layer `win.ts` `displayNameFor`, AppsFolder indexes with existing cache +
     inflight dedup, native synchronous hot paths never entering async enumeration): aumid → AppsFolder display names
     (packaged); exe → ① **unique parameterless records' labels** (parameterless shortcuts = app self-registration,
     labels are display names, e.g. "Lark") → ② **target exe version-resource FileDescription**
     (Task Manager "Apps" column same accounting, exe self-declared, constant per exe) → ③ **packaged
     desktop reverse lookup** (Store-packaged Win32 like new Notepad/Paint: windows unreadable for
     PKEY_AppUserModel_ID, record target_path=null, ①② fully broken — 2026-10-20 real-device
     regression O1 measuring Notepad list_apps showing window titles "notes.txt - Notepad"; reverse-lookup records by
     package family ↔ WindowsApps paths, identical criteria to binding-direction
     `bindLiveInstalledApp`(b) `packagedAppMatchesExe`, ensuring
     list output names share fact sources with `{name}` resolution; multi-record name ambiguity fail-closed)
     → misses retain window titles (truthful degradation, differing from mac null reporting here). list_apps
     output and capture snapshot `app.name` share one resolver, avoiding list vs get_app_state
     self-contradiction.
     Counterexample root causes (2026-10-15 real device): shortcut targets may point at host binaries (SDK shortcut
     target=explorer.exe), target reverse-lookup labels renaming explorer
     "Windows Software Development Kit", cmd.exe randomly named by 10 prompt shortcuts
     — launch-direction alias data sources must never reverse-name observation-direction identities.
   - **Parameter gating**: index records carry `PKEY_Link_Arguments` (parameterized shortcuts are custom launchers,
     labels identifying launchers not apps) and `description` (version resources, enumeration workers reading once).
     Parameterized records skip naming chain ①, their target-derived aliases (exe basenames/FileDescription) ineffective.
   - **Alias/launch rules** (`createInstalledAppIndex.find`): alias sets = labels (always usable,
     Start-menu names are user addressing) + [parameterless records only] exe basenames and FileDescription. Exact
     matching only, no substring/fuzzy (launches have side effects); same-alias multiples → fail-closed candidate lists;
     `isUninstaller` guards always effective. **Parameters pass with launches**: `launchApplicationAsync` third parameters (additive ABI) →
     CreateProcess complete command lines, label launches = replicating Start-menu behavior (SDK records opening SDK
     directories, not bare explorer).
   - **UWP ownership** (native small changes): `ListApplications` dedup keys pid → **(pid, aumid)**,
     shared `ApplicationFrameHost`-hosted multiple UWPs each entry-forming; same-pid AUMID-less auxiliary
     windows never separate entries (preventing Chrome main window+dialog splitting into two); pids without any AUMID windows retain
     pid dedup (classic Win32 paths unchanged). Two passes over identical hwnds vectors without second enumeration.
   - **ABI (all additive, old call behavior unchanged)**: `applicationIconPngAsync` optional
     windowId (post-split same-pid multiple UWP icons taking AUMID by identity-source windows);
     `AxAppPayload.window_id` (presentation items carrying complete identity, model-visible 4-field
     shapes unchanged). Cross-language aliases (mac .lproj) lack Windows platform equivalents (Appx multilingual hidden in
     resources.pri), truthfully recorded as platform differences.
   - **Real-device smoke `smoke:windows:list-apps`** (opt-in
     `PIXCODE_CUA_WINDOWS_LIST_APPS_LIVE=1`, Helper→broker→MCP full chains): Calculator
     (packaged: AFH splitting/AUMID display names/icons by window/implicit launch) + winver.exe (classic
     Win32: no AUMID/degradation chains) + explorer resident entries (name === FileDescription, never
     equaling any explorer.exe-pointing shortcut labels) three anchors, dual built-in apps zero fixture
     dependencies; invariant judgments extracted as independent lib pure functions offline unit-tested.

## 5. Implementation constraints

- New native primitives live in independent files (suggested `src/native/win_input_dispatch.cc/.h`,
  `binding.gyp` adding sources); geometry shares `win_window_geometry.cc/.h` if DWM switching proves necessary.
  `ax_win.cc` appends only exports, registry strong-reference bridges, and necessary call sites; §4.1-1
  capture/window/probe may switch geometry sources together without refactoring other existing observation/input code.
- Broker/tool-layer changes obey existing layering: dispatch decisions in broker handlers, native providing primitives only
  (classification, PostMessage delivery, readback) without policy.
- Comments in Chinese; fixes leave problem-cause comments (repository conventions).
- Each tool change gets matrix fixture cases (red) before implementation (green); see companion test specs.

### 5.1 Multi-monitor and virtual desktops (inherit current state, prevent regression)

Multi-monitor support is **inherited existing capability, neither added nor regressed this batch**:

- Foreground SendInput-level absolute coordinates already virtual-screen normalized (existing `ax_win.cc`
  `MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK` + `SM_XVIRTUALSCREEN` family values;
  current syscall paths retained), escalation chains retaining that path inheriting behavior.
- Escalation-chain paths' coupling with monitor layouts: UIA element levels lack coordinate concepts; PostMessage levels via
  deepest-child HWND + `ScreenToClient` obtain client-area coordinates, naturally independent of screen layouts, secondary-screen negative coordinates, and
  multi-screen DPI mixing (conversions by system APIs); only SendInput levels involve screen absolute coordinates, retaining existing normalization.
- Regression-prevention validation: matrix baselines and regressions running on multi-monitor development machines naturally cover coordinate-conversion paths;
  §4.1 coordinate alignment validates WGC actual boundaries first; DWM switching requires directly comparing consumers to switch together.
  PostMessage ScreenToClient uses identical physical coordinate/DPI contexts; API conversion never substitutes
  real-device validation of secondary-screen negative coordinates, multi-screen DPI mixing, and edge targets.

### 5.2 Broker performance, physical lanes, and thread models (v3 rewrite)

Delivery per action ~200–500B, traffic not the main risk. Main risks are event-loop blocking,
foreground switching inside async windows, and borrowed COM elements' cross-thread lifecycles.

**Physical lane contracts (v3)**:
covering physical actions only, **queueing waits never refusing**, background UIA/PostMessage wholly ungated:

- Physical lanes = in-process promise chains: activation, SendInput, conditional restore, scroll, drag,
  global keyboard injection, and `dispatchWindowsForegroundKeyed` all queue serially, later arrivals awaiting
  predecessors' completion, **no busy refusals**.
- Background UIA, background PostMessage, and observation calls never enter lanes (multi-session parallel zones).
- Paste has separate in-process bounded serialization (preventing two pastes' begin/finish interleaving); its chord
  parts traverse physical lanes as usual. One-way nesting (paste serialization → physical lanes), no deadlock cycles.
- Composite actions enter lanes once at outermost layers only, inner steps passing ownership without recursive queueing.

```text
A: lane idle → execute immediately (gate → activate → send/settle → conditional restore)
B: lane occupied → await queue; execute after A ends (including exceptions); no activation, input, or restore side effects early
User switches foreground: → pre-send recheck fails; stop remaining input without stealing foreground back
```

Native `g_inputSequenceMutex` still protects only input-burst atomicity; `UiaSingleFlight`
**narrows to coordinate hit-test entries** (element pattern calls bypass that gate),
no longer broker-layer input admission conditions (`uia_job_in_flight` abolished).

All new input native primitives use Promise/AsyncWorker; existing synchronous exports retained, new Windows
click calls switching to new async rhythm primitives including explicit strategy=event. UIA uses single-flight with
4s deadlines; nested threads handle actual COM/DPI initialization, private CUIAutomation, cancellation checks, and cleanup.
S_FALSE normal, RPC_E_CHANGED_MODE refused, STA never continued as MTA.

Registries retain V8 main-thread single ownership; NAPI entries query tables and AddRef, jobs holding only own references,
released after real endings. Post-timeout heap state and strong references stay with actual calling threads, never released early by waiters;
threads hold no Napi::Env, access no ended AsyncWorkers, never callback JS after teardown.

Timeouts never clear native single-flight or cancel sent COM. Brokers returning timeout may release
current JS leases, but next inputs check native pending jobs before activation; unfinished means busy.
Job completion cleans only own generations without changing returned receipts. Input waits never block event loops or non-UIA queries;
no promises that stuck providers' UIA observations return, prohibiting further input UIA job accumulation onto them.
EnableWindow shields restore via actual calling-thread destructors per §3.5; wait timeouts never restore early,
never miswriting "bounded returns" as "bounded window restore", nor bypassing XAML background UIA thereby.

Sequential calls in one JS cell reduce only extra model rounds, never proving broker cross-request serialization.
Above admission and timing must pass interleaved pause-point tests and multi-window real-device input validation.

## 6. Current stages and validation

| Stage                                                    | Current status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Acceptance boundaries                                                                                                                                        |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1: harness and evidence chains                          | Eight-host runners, independent oracles, and focus watchers ready                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Current results use identical fixed sets, raw reports never overwritten                                                                                      |
| S2: key aliases, provided paste, list_apps               | Implemented                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Retain corresponding tool contracts and tests                                                                                                                |
| S3: dispatch foundations and clicks                      | **v3 minimalist refactor in progress**: leases→physical lanes, full-screen main level deleted, 6 refusal cells→automatic escalation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Original 53/53 click-specific accounting changes with D1 decisions (6 refusal cells merged into escalation cells), matrix reruns needed rebuilding baselines |
| S4: text, keyboard, scroll, drag, background concurrency | Plan in [S4 Implementation Plan](./2026-10-19-windows-input-s4-plan.md) (2026-10-19): WM_CHAR insertion middle levels, type/set_value readback adjudication, keyboard PostMessage middle levels (focused_descendant), scroll/drag background paths and rhythm, Chromium element-path splitting, PostMessage lock redesign (per-root queues) + E2E parallel experiments                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Insertion anchor 8 cells stay red until PostMessage WM_CHAR middle levels land                                                                               |
| S5: complete matrix acceptance                           | **First full round complete (2026-10-20, baseline-04-53/04-57 two rounds)**: 133 actions (including this round's added xaml_popup + electron type five cells), 100 delivered, 21 noop (15 diagnostics + 5 S4 anchors[qt6×2 registered boundaries + electron×2 same family] + 1-2 round jitter), 3 refused, 9 unresolved (gtk3 structural); click acceptance 63 cells 61-62 green, blockers characterized as round jitter through isolation rounds (gtk3 first-click races, wpf selection round-variability, both with re-green evidence); cleanBackground=61, background share 75/121, path forensics coverage 1.0; electron press/hover gated two cells registered red retained; electron insertion two cells full-round oracle values correct (abXcd/aXd), noop from path-assertion rejudgment + escalation-inherent foreground stealing. Three round-jitter cells (gtk3 first-click races / wpf selection / wpf accel) all have re-green evidence (isolation rounds or next rounds). Residual: winforms paste readTimeout environment existing (clean HEAD reproduced, environment clipboard-observer interference), paste suites requiring serial execution | Click-specific passes never substitute raw full-action full-matrix acceptance                                                                                |

Click-specific 47 cells effective, 6 cells explicitly refused per confirmed support boundaries, clicks without focus violations. 2026-10-18
post-matrix-reorganization raw reports: 72 delivered, 27 noop (19 diagnostics + 8 S4 insertion anchors + 0 unexpected),
9 refused, 9 unresolved, 0 unknown, background share 56/99, path forensics coverage 1.0; 8 original
suites none wholly passing (focus violations concentrated in text paths and WPF Focus() archived defects). Current sole
validation summaries and raw evidence locations in S3 plan §7. Stages independently revertible, never claiming improvement through denominator changes, diagnostic classification,
or historical reports.

### 6.1 Archived known defects (stage-gate exemption ledger)

Matrix tests stay **permanently truthful**: known-defect cases keep status=fail + `focusViolation:true`,
relaxing no assertions (preventing new defects mixing into exemptions). Exemptions affect only **stage-exit criteria**: remaining failures must
all hit this ledger's entries before advancement, otherwise blocking. §6.2 pre-registered diagnostic sets are outside functional must-pass sets,
excluding only pointer-timing-inapplicable oracle failures; their focus, wrong-target, replay, and receipt errors still block.

Ledger entries must simultaneously satisfy: defects localized to mechanism level (with source basis), clear fix directions exist,
fixes beyond this batch's scope. Current entries: none.

(2026-10-20 removed "WPF `UIElement.Focus()` foreground stealing" entries: EnableWindow single layers
cannot cover all focus paths, requiring NoActivateGuard/WS_EX_NOACTIVATE with EnableWindow
joint protection. `RunSetValueReadbackJob` gained NoActivateGuard and connected `getWindowId` /
`elementWindowId`, guards obtaining real host HWNDs; previously constant nullptr spinning empty. Foreground-insertion escalation
paths gaining element-focus prerequisites zeroed matrix 13-cell focus violations; forensics in S4 plan §14.)

New entries require separate MR review (with mechanism basis), prohibiting "exempt first, investigate later" ledgering;
post-fix entries must remove, corresponding cases turning green automatically tightening gate accounting.

### 6.2 S3 must-pass sets, diagnostic sets, and path witnessing

Matrix raw oracle results unchanged. Register sets by mechanism and actual execution paths pre-implementation, never adjusting
sets, changing assertions, or expanding exemptions after seeing regression results; old reports unchanged, same-set comparisons derived through registration lists.

- **Must-pass**: ordinary clicks, coordinate/identity/permission protection, exact HWND, concurrency isolation, and conditional restore;
  applicable hosts' PostMessage press dwell, hover, double-click; foreground click functionality; receipt and path evidence.
- **Diagnostic**: UIA element-path press/hover gating, and zero-dwell single-batch-contract-retaining foreground press
  gating. Missing mouse events or insufficient dwell still record fail/noop; additionally assert effect=unverifiable,
  no replay, truthful paths, never converting oracle failures to passes. Cases actually entering PostMessage
  become that path's must-pass items, no longer exempted by UIA/foreground mechanisms.
- **Archived defects**: §6.1 ledger only. Other functional failures, unknown, and must-pass unresolved
  all block; existing framework target-exposure gaps remain listed as incomplete items without coverage-pass claims.

Explicit strategy=event press/hover coordinate cases prove foreground paths only; WinUI3 element double-click
validates by semantic double Invoke. Independent coordinate + auto cases use UIA-unactivatable mouse controls
validating PostMessage dwell/hover; double-click uses coordinate targets. Must assert delivery.path=post_message,
no prior UIA actions and no escalation, then judge by business oracles. Path errors never pass through eventual control changes.
PostMessage certain-drop or validated-delivery-path-less hosts record mechanisms and alternative validation without claiming eight-framework
delivery-level coverage; that limit never skips XAML's existing background UIA.

Full raw pass/noop and diagnostic counts report separately; fixed must-pass sets' noop rates never rise, pass rates never fall.
Historical background shares (78712b3515 point 64/97; 7d81a5cc08 point 56/99) listed separately, XAML background UIA
witnessing delivery and zero foreground stealing separately; v3 onward current reports govern.
S3 new click paths use broker_metadata; full-matrix forensics coverage maintains 1.0,
S4-unchanged paths still allowing verified legacy_trace. Current results and validation contracts in S3 plan §7-8; click rhythm is its §5 independent task.

## 7. Explicitly not doing (this batch defers, no half-finished work)

- **No observation-feature expansion** (only §4.1-1 coordinate-metadata same-source correction excepted): list_windows
  subrole / text_preview filling, popup-layer independent HWND screenshots, cross-process dialog visibility,
  get_app_state recordModelVisibleTree ledger stale problems.
- **Synthetic injection layers (pen/touch digitizer) defer**: no synthetic digitizers this batch.
  PostMessage certain-drop with UIA-inapplicable branches enter foreground levels only on confirmed-unsent with escalation allowed;
  existing usable UIA paths still execute preferentially. If matrices prove foreground-escalation shares unacceptable, separate projects then,
  validating device lifecycles, tap rhythm, focus impact, and duplicate-input boundaries.
- No new model-visible tools/parameters/option bags.
- No new `launch_app` / `list_apps` installed merge / zoom / get_accessibility_tree
  or other capabilities beyond 14-tool surfaces or conflicting with existing decisions.
- No cross-virtual-desktop-target foreground-escalation dedicated optimization (other-virtual-desktop targets' background-level
  UIA/PostMessage naturally reachable by HWND routing; that edge scenario unhandled dedicatedly this batch,
  `delivery` metadata truthfully recording actual paths).
- CI mandatory gates unchanged by matrix tests (matrices opt-in; see companion specs).
