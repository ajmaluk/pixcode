# Windows Input Dispatch S4: Text / Keyboard / Scroll / Drag / Background Concurrency Implementation Plan

> Status: Plan (2026-10-19). Prerequisite: S3 v3 minimalist architecture landed (see
> [Overview](./2026-10-13-windows-input-delivery-spec.md) v3 contracts and commit
> "Windows click dispatch — AX ladder, host routing, physical lane").
> Third-party license attribution: trycua/cua `libs/cua-driver/rust/crates/platform-windows` (commit 83f142c42, MIT).

## 0. Project design decisions

1. Provide PostMessage keyboard middle levels for deliverable hosts, determining targets through Win32 focus child-window resolution;
   XAML accelerators use UIA channels, foreground SendInput executing only when explicitly specified or escalation allowed.
2. Background scroll runs real-host probes first. SB code families and wheel messages validate separately, connecting only proven-consumed paths.
3. Drag dwell, stepping, release, and settle validate per path, values following project constants and matrix evidence.
4. type/set_value uses pre-write snapshots, writes, and readback adjudication; replacement and insertion use distinct criteria,
   Chromium UIA echo never proving renderer effect. Sent or possibly-sent actions prohibit replay.

## 1. Scope

S4 delivers six items (dependency order):

| #   | Item                                                             | Deliverables                                                                                                                   | Unlocks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | WM_CHAR text insertion middle levels                             | `type(strategy=event)` insertion-semantics background delivery                                                                 | Matrix S4 anchor cells green (2 registered cases; **actually-greenable cells = 4 hosts × 2 = 8 cells** — 2026-10-19 implementation confirmation: fixture `text_input` scenarios exist only on wpf/winui3/winforms/qt6 four hosts, gtk3 element paths deleted with 2026-10-18 probe decisions (constantly unresolved), webview/electron/tauri lacking that scenario and belonging to Chromium text-drop classes (D1 foregrounding), anchor `path=post_message` assertions structurally ungreenable on those hosts; consistent with §9 exit "8 anchor cells" accounting) |
| 2   | type/set_value readback adjudication                             | readback + effect tiering + echo downgrading                                                                                   | set_value silent noop-class bad cases                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 3   | Keyboard PostMessage middle levels                               | press_key/key background paths + focused_descendant                                                                            | Keyboard chains escaping "must activate"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 4   | Chromium element-path splitting                                  | Tool-layer downgrading (element-center coordinates + PostMessage direct delivery)                                              | Element left single-click occlusion false-success surfaces                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 5   | scroll / drag background paths and rhythm                        | Two tools' matrix assertion families (E1 gap completion together; assertions maintained per project fixture contracts, see §5) | Matrix scroll/drag families from zero to present                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 6   | Background concurrency: lock redesign + E2E parallel experiments | per-root queue experiments → decisions → landing                                                                               | Goal_2 experimental validation closure                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

Not doing (this batch boundaries): launch_app/kill_app/set_window_frame/invoke_menu takeover
decisions (S2 mapping ledger listed, separate batch); XUL behavior dedicated handling; UIAccess/elevation channels. Multi-Helper process coordination not projectized: products' sole entry is
desktop main processes, one Helper per Windows machine (stable pipe singletons + reuse launch),
"multi-session" meaning same-process multi-connections (CuaRuntimePool isolation) without cross-process input
interleaving surfaces.

## 2. WM_CHAR text insertion middle levels (unlocking 8 anchor cells)

Current state: `type(strategy=event)` element targets on win32 constantly take
`dispatchWindowsForegroundKeyed` (activation + SendInput), matrix 8 cells
focusViolation red (registered as S4 anchors).

Insertion paths use changed + contains criteria; readback failures retain unverifiable,
never treating unchanged/unreadable as confirmed-unsent. Rhythm initial values: 4ms inter-key, WM_CHAR settle 40ms.

Design:

1. Native adds `focusedDescendantForRoot(root)` and
   `postMessageCharAsync(root, pid, text, pacing)` primitives.
   focused_descendant uses **pure Win32 resolution** (EnumChildWindows collecting root-window
   GUI threads → GetGUIThreadInfo taking per-thread hwndFocus → filtering true root-window descendants,
   multiple hits taking deepest; misses falling back root windows) (**2026-10-19 implementation confirmation: this entry originally miswrote "UIA queries
   CurrentHasKeyboardFocus"; UIA variants lack background-window effectiveness precedent at high cost,
   confirmed changed to Win32 variants unified with §0/§10**).
2. Broker: element-target event insertion requests reroute to PostMessage levels (matrix classification
   kTextInput columns ready); post-delivery changed+contains readback (reusing #2
   readback facilities, insertion criteria). Prerequisite (2026-10-19 implementation confirmation supplement): tool-layer
   `type(strategy=event)+element targets` pass resolved element native tokens as
   additive parameters (`element_native`) with `type_text_to_app` to brokers,
   shared by dispatch and readback; token-less (pure app typing) retains existing
   foreground paths unchanged.
3. Acceptance: anchor cells (**8 cells full accounting** — greenable hosts wpf/winui3/winforms/qt6 ×
   caret/selection two cases, see §1 correction) delivered + path=post_message + zero
   focusViolation;
   caret/selection position oracle assertions (mirror=Xcd / aXd) retain original expectations.

## 3. type / set_value readback adjudication

- Read before pre-write, execute writes, then read after; ValuePattern preferred, TextPattern.DocumentRange fallback.
- Replacement paths require `after == requested`; idempotent writes with original values already at targets may confirm.
- Insertion paths require changed + contains; original values already containing target text without change never count as delivered.
- Verify tiers confirmed/pending/changed_contains/unchanged/unreadable; effect records independently.
  Pending expresses delayed-publication hypotheses, suspected_noop no-effect suspicion, neither granting replay permission.
- Readback failures throw no new write errors; retain sent facts returning unverifiable prompting re-observation.
- Chromium echo downgrading sits on readback layers, type and set_value both connected independent of pre-delivery branch order.

Acceptance covers type_replace, set_value_clear, set_value_same, deferred_single_publish,
including 400ms delayed-publication scenarios; matrices independently check values, focus, paths, and duplicate input.

## 4. Keyboard PostMessage middle levels (press_key / key)

Keyboard middle-level delivery targets are validated root windows' focus child HWNDs; classification-judged drops enter
foreground levels only on confirmed-unsent escalation-allowed branches. Foreground levels execute exact HWND gates and conditional restore.

Design:

1. Native: `postMessageKeyAsync(root, pid, chord, mods)` — focused_descendant
   resolution + WM_KEYDOWN/UP sequences (modifier press → main key → release, 4ms inter-key).
2. Broker `dispatchWindowsForegroundKeyed` gains preceding levels: win32 keyboard requests consult
   keyboard classification columns first — deliverable takes PostMessage levels; dropped (including XAML keyboard rows)
   D1-auto-escalates foreground (retaining existing exact HWND gates / physical lanes; "conditional restore"
   did not exist then — gates recorded unconsumed, completed 2026-10-20 per E5/E7 real-device observations,
   see Overview §3.5 foreground conditional-restore clauses).
3. XAML accelerators: `strategy=auto` hotkey-class requests query UIA AcceleratorKey matches
   → Invoke (narrow matches only trigger).
4. Physical keyboards (strategy=event / global tools) retain current state (physical lanes + SendInput).
5. Acceptance: matrices cover hotkey and accelerator scenarios with real control oracles;
   background-share metrics rise correspondingly; `key_foreground_delivery` explicit
   event cells stay foreground.

## 5. scroll / drag background paths and rhythm (including E1 assertion completion batch 1)

### scroll

Background scroll candidate paths are WM_VSCROLL/WM_HSCROLL + SB_LINE*/SB_PAGE*,
amount indicating message counts; real wheel paths use foreground SendInput. Reachability must prove through host probes:

1. Fixture-deliver both message classes first, recording real scroll_offset and foreground/background posture.
2. SB code families connect only on explicit host consumption; wheel messages without valid evidence remove that candidate.
3. Undeliverable or classification-dropped hosts D1-enter foreground levels; element_index retains UIA ScrollPattern preference.
4. Matrices record must-pass, foreground, unavailable three tiers, horizontal scrolling requiring independent oracles.

### drag

Background paths: MOVE warmup → DOWN → 35ms dwell → 12×(MOVE + 25ms) → UP,
delivered to start points' deepest child HWNDs; foreground lockstep injection then 40ms settle. Paths validate independently.
WPF GetKeyState constraints treat background drag as dropped, escalating only on confirmed-unsent.
Non-client title-bar/border drag plan vs actual landing differences follow Overview §4.3 TODO, never counting as complete.
Acceptance uses slider_value, drag_status state machines, and refusal codes; timing diagnostics never substitute real action effects.

## 6. Background concurrency: PostMessage lock redesign + E2E parallel experiments

### Design decisions (experiments first, landing after)

**Decision A: split `g_inputSequenceMutex`.**

Rationale: v3 freeing background PostMessage from global serialization made that lock the sole global
conflict point (burst-level try_lock → busy refusals). Burst-interleaving actual harm analysis:

- **Two PostMessage bursts on different root windows interleaving**: each delivering own message queues,
  control state machines mutually unaffected is this batch's parallel hypothesis to validate, P1-P8 experiments governing.
- **Two bursts on identical root windows interleaving**: DOWN/DOWN/UP/UP interleaving splitting double-clicks into two
  single-clicks and similar semantic destruction — **mutual exclusion required**.
- **SendInput (global injection streams) vs any burst**: SendInput affects real input streams,
  possibly interleaving with PostMessage to identical foreground windows — SendInput sides already have physical-lane
  in-process serialization, native layers retaining SendInput/PostMessage mutual exclusion conservatively correct.

Scheme:

1. `g_inputSequenceMutex` splits into: `g_sendInputMutex` (SendInput-side global,
   try_lock retained — physical lanes guarantee in-process non-concurrency, lock collisions meaning abnormal paths; current holder
   full list: SendClickAt / ExecutePostMessageClick / Drag / KeyDownGlobal /
   KeyUpGlobal / PressChord / HoldKey, each re-homed during lock splitting; scrollAt holding separate
   g_inputStateMutex unaffected by this split) +
   per-root-HWND queue tables `g_postBurstQueues` (same-root-window PostMessage bursts
   **queue-executed, never refused**; different windows fully parallel). Queue entries carry ownership pid/exe
   rechecks, clearing queues on window destruction.
2. Keyboard/text/scroll PostMessage primitives (§2/§4/§5 additions) connect identical per-root
   queues.

**Decision B: no cross-Helper surfaces — multi-session means same-process multi-connections.**
Goal_2 "multi CUA session parallel" lands wholly inside single Helper processes (CuaRuntimePool isolating state by
workspaceKey + sessionId, broker input paths shared); P1-P8 parallel
experiments cover exactly that shape. CLI standalone forms unpublished without second entries; future
publication (bundled Helper processes) would make that form's input interleaving new product boundaries
requiring re-evaluation outside this plan's assumptions.

### E2E parallel experiment design (matrix adds parallel sections)

Experiments precede lock-split landing, existing busy behavior as control groups:

| Cases                                                   | Shapes                                                                                | Assertions                                                                                                                                                               |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P1 dual-window concurrent background clicks             | Two fixtures, one cell Promise.all two left_click                                     | Both delivered, both path=post_message, no busy errors (post-split; pre-split busy counts recorded as controls)                                                          |
| P2 same-window concurrent double-click ×2               | One fixture, Promise.all two double_click                                             | counter exactly +2 with last_action=double_click×2 (no DOWN/DOWN/UP/UP single-splitting); busy-period queueing without refusal                                           |
| P3 PostMessage + foreground escalation concurrency      | Window A background click + window B foreground escalation concurrent                 | Both delivered; focus watchers see B activation events only in B window segments                                                                                         |
| P4 keyboard background + other-window click concurrency | Window A WM_CHAR typing + window B background click                                   | Text completely written to A (no character loss), clicks delivered                                                                                                       |
| P5 dual paste concurrency (in-process)                  | Same Helper two pastes                                                                | Serial completion without takeover misjudgment (pasteboard_changed_during_paste untriggered)                                                                             |
| P6 same-process dual-session parallel                   | One Helper, two sessions clicking own windows (CuaRuntimePool isolation)              | Both delivered, zero busy (Goal_2 main-path end-to-end witness)                                                                                                          |
| P7 dual-window concurrent UIA element clicks            | Two fixtures, one cell Promise.all two element-target left_click (AX ladder paths)    | Both delivered, both path=ax; pattern-call gateless parallelism witness (v3 single-flight removal regression anchor)                                                     |
| P8 same-window concurrent element+coordinate clicks     | One fixture, element click + coordinate click (coordinate via PostMessage) concurrent | counter exactly +2; AX and PostMessage channels interleaving without lost actions (per-root queues governing PostMessage bursts only, AX queue-free correctness witness) |

Runner sides add `kind=parallel` case types: one case = concurrent dispatch + post-join
unified oracle judgment + per-path forensics (reusing delivery metadata). P1-P8 all enter fixed
sets (recheck confirms runner callTool per-case callback structures support concurrent dispatch then join
assertions). All eight are single-Helper-process scenarios costing ordinary-cell levels.

## 7. Chromium element-path splitting

1. win32 direct Chromium hosts' ordinary left single-clicks (unmodified, auto) skip AX action ladders,
   taking validated element centers via PostMessage direct delivery; embedded hosts retain existing UIA routing.
2. Element centers must come from valid observation bounds. Mismatch or expiry refuses requiring re-observation without expired-coordinate delivery.
3. Delivery records `path=post_message`, attempts carrying `chromium_element_downgrade`;
   right-click, multi-click, modifier behavior retains existing contracts.

Acceptance via electron occlusion-window variants checking counter, actual path, and focus events; evidence in project probe reports.

## 8. Wiring and acceptance boundaries

14 tool parameter contracts unchanged; readback and echo downgrading must validate on actually reachable paths,
never claiming capability connection from schema declarations or unreachable branches alone. Platform and host evidence records separately.

## 9. Stages and acceptance

| Stages | Content                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Exits                                                                                                                           |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| S4.0   | Parallel experiment infrastructure (kind=parallel runner + P1-P8) + pre-split-lock baselines (busy control data)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Experiment reports on disk; P6 as Goal_2 main-path witness (same-process dual session); P7/P8 as AX channel parallelism anchors |
| S4.1   | Lock splitting (sendInput mutex + per-root queues)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | P1-P8 all green, P2 without single-splitting                                                                                    |
| S4.2   | WM_CHAR insertion middle levels + readback adjudication (§2/§3) — **implemented (2026-10-19)**: native three primitives (postMessageCharAsync / elementValueReadAsync / setValueReadbackAsync) + focused_descendant Win32 resolution (including sentinel-forensics-form element host HWND fallback); tool-layer element_native passthrough; broker replacement readback and insertion routing; classifier unit tests 39 green. **Real-device matrix (4 hosts × 2 anchor cells) 8/8 green**: winforms/qt6 background post_message + changed_contains (qt6's then-green relied on setup set_value-stolen focus, turning registered boundary after guard fixes, see §14); wpf/winui3 D1 foreground escalation (WPF text columns and XAML keyboard middle levels measured-remarked undeliverable, see §12). type/set_value four-family oracles all delivered (mirror exact values); then 13-cell WPF Focus() focus violations were S4.2 residuals, fixed 2026-10-20 (§14: dual-layer guards + seam wiring + foreground focus prerequisites, Overview §6.1 ledger entries removed with fixes)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | 8 anchor cells green; type/set_value four families green                                                                        |
| S4.3   | Keyboard PostMessage middle levels + XAML accelerators (§4) — **implemented (2026-10-19, with real-device matrix validation)**: native two primitives (postMessageKeyAsync: modifier press→main KEYDOWN→4ms→KEYUP→reverse release, focused_descendant delivery including alt via WM_SYSKEY\*, lparam with scan codes/extension bits; invokeAcceleratorAsync: UIA AcceleratorKey/Name parenthetical-hint canonical matching→Invoke→Toggle chains, miss=confirmed unexecuted); broker `dispatchWindowsBackgroundKeyed` preceding routing (keyboard classification deliverable delivery, dropped/XAML not_sent foreground escalation=N6, possibly-class termination replay-prohibited; strategy=event skipping middle levels directly into Windows foreground chains); winui3 fixtures self-built xaml_accelerator scenarios (KeyboardAccelerator declarative + AcceleratorKey annotated two cells, scenarios.json SELF-BUILT annotated; AcceleratorKey pure UIA annotation properties verified via Microsoft keyboard-accelerators documentation). Matrix new cells: winforms/qt6 key_background_delivery (must-pass, path=post_message), wpf accel_foreground_escalation (D1 escalation, escalated=true), winui3 xaml_accelerator_declared/annotated (must-pass, path=ax + reason=accelerator:invoked); lib must-pass lists and path forensics assertions synchronized. Routing unit tests 12 + native contracts 16 green. **Real-device matrix (4 hosts) keyboard-family four-class cells all green**: winforms/qt6 background keystrokes path=post_message zero focus violations; winui3 two accelerator cells path=ax + accelerator:invoked; wpf accel cells escalated=true + accel_fired=1; key_foreground_delivery explicit event cells retaining foreground semantics; backgroundRatio 47/75→53/75 (keyboard-chain background share rising). Three companion matrix-green corrections (commit 49acc21604): runner appRef carrying window_id with bind receipts (middle levels anchored on root HWNDs, pid-only targets making layers inapplicable silently falling back foreground); WPF fixture AccelCmd gaining state-file publication (background firing never triggers Activated-driven publication) + lib prefix tables gaining accel_fired=; winui3 declared buttons gaining AcceleratorKey annotations (KeyboardAccelerator declarations never auto-exposing to UIA); wpf accel cells pre-dispatch borrowing focus sentinels pressing targets background (preceding foreground-cell activation residuals making foreground-conditional keyboard columns judge deliverable without escalation-chain triggering, see §13-3). Ending-round 13-cell suite-level focus-violation lists were S4.2 residuals (then mis-ledgered under existing ledger accounting), fixed and rejudged 2026-10-20 with forensics and fixes in §14 | Keyboard-family assertions green; background share rising ✅                                                                    |
| S4.4   | Scroll feasibility probes → evidence-based connection / drag + E1 batch-1 assertions (§5) — **implemented (2026-10-20)**: **probes landed first** ([report](./2026-10-19-scroll-postmessage-probe-report.md), 34 combinations × 5 hosts full background forensics): SB code families reachable only wpf/winui3 (host-side hook consumption; winui3 must deliver root windows, child DesktopChildSiteBridge ignoring); wheel families (WM_MOUSEWHEEL) all failed → N1 evidence-contracted unlanded; winforms (AutoScroll non-client scrollbars)/qt6 (custom-drawn)/gtk3 both families wholly ignored. Probes incidentally forensically found fixture oracle channel gaps (wpf/winui3 lbl-scroll-offset absent from state files, fixed). **Product connection**: native `postMessageScrollAsync` (WM_VSCROLL/HSCROLL+SB_LINE\* to root windows, amount=message counts, 30ms message intervals) and `postMessageDragAsync` (MOVE warmup→DOWN→35ms→12×(MOVE+25ms)→UP, start-point deepest child HWNDs); foreground Drag gaining post-UP 40ms settle (fixing qt6 drag_move_count); broker scroll/drag middle-level preceding routing (classification dropped/structurally undeliverable hosts not_sent D1 foreground escalation; possibly-class termination replay-prohibited; strategy=event skipping; escalation receipts carrying preceding not_sent attempts + escalated=true). **E1 batch-1 assertions** (scroll_offset / slider_value oracles): wpf/winui3 scroll_background_delivery (must-pass, path=post_message), qt6 scroll_foreground_escalation (escalated=true), qt6 slider_drag_background_delivery (must-pass, value advancing + path=post_message zero escalation); lib must-pass lists and path forensics assertions synchronized. Routing unit tests 16 + affected unit tests 530 green. **Real-device matrix (baseline-2026-10-19T22-5x rounds) scroll/drag families all green**: wpf/winui3 background SB code families offset=48 zero escalation zero focus violations; qt6 escalation cells offset=158 escalated=true; qt6 background drag slider_value=0→91 path=post_message; qt6 drag_move_count refused→ok (foreground 40ms settle effective). **Measured contraction registrations (no forced fits)**: scroll_element_a11y three hosts wholly withdrawn (wpf fold-line anchors without screen points / winui3·qt6 SetScrollPercent focus side effects — UIA ScrollPattern background-scroll semantics unproven, see probe report §5); winforms/gtk3 scroll cells and wpf/winforms slider cells constrained by fold-line/tree-less geometry (cells after fixture pre-scroll/rearrangement)                                                                                                                                                                                                                      | Probe reports on disk ✅; scroll families three-tier registered per probes ✅; drag families from zero to present ✅            |
| S4.5   | Chromium element splitting (§7) + documentation synchronization — **implemented (2026-10-20, with full-matrix recheck)**: implementation landed in 8fb2686aa8 (occlusion variant cells `click_counter_element_occluded` multi-round all green, probe report §6); S4.5 exit conditions confirmed through 2026-10-20 full-matrix two-round recheck (delivered + path=post_message + chromium_element_downgrade markings). Same-batch documentation synchronization: matrix spec §10 ledger (vitest placeholder clearing, xaml_popup/electron type cell additions)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Occlusion variant cells delivered with path=post_message ✅                                                                     |

Stages independently submit and revert; matrix fixed sets only grow, diagnostic/anchor ledger accounting
retaining S3 specs. Overview §4.2-4.4 and §3.4 effect tiering synchronously revise with S4.2;
§4.3 drag constant tables and §4.4 scroll routing correct per this document §5.

## 10. Risks and unverified items

- Background scroll overall feasibility doubtful (§5 warnings): this repository has not validated background wheel
  message paths, SB code families also needing measurement; S4.4 probes first, all-fail probes keeping scroll
  purely foreground with truthful registration.
- focused_descendant is pure Win32 resolution (EnumChildWindows thread collection +
  GetGUIThreadInfo hwndFocus, not UIA queries), single costs microsecond-level syscalls;
  wait_for_focused_descendant polling (including timeouts) is the timing-sensitive point — matrix
  keyboard/text cases slowing from focus waits evaluate polling intervals and timeout values without this-batch presets.
- Per-root queue window-destruction races (windows closing during queue waits): entries carry identity rechecks,
  invalidation abandoning (not_sent) without replay.
- P6 depends on runners establishing second session contexts (inside identical Helpers); session
  establishment costs beyond expectations degrade to direct-broker dual-connection forms with validation goals unchanged.

## 11. Project validation checklist

Items accept on independent evidence, failures contracting with truthful registration.

| #   | Items                             | Source sections | Validation means                                                     |
| --- | --------------------------------- | --------------- | -------------------------------------------------------------------- |
| N1  | Background wheel messages         | §5              | Real-host probes, removing candidates without consumption            |
| N2  | SB code-family reachability       | §5              | Distinguish explicit hooks from real app consumption                 |
| N3  | WM_CHAR background insertion      | §2              | 8 anchor cells checking caret/selection and mirror                   |
| N4  | set_value readback                | §3              | Replacement, clearing, same-value, delayed-publication four families |
| N5  | Echo downgrading                  | §3/§8           | Chromium type/set_value actual readback paths                        |
| N6  | Keyboard automatic escalation     | §4              | delivered + escalated; only not_sent escalates                       |
| N7  | Chromium element bounds freshness | §7              | Occlusion variants and expired-frame refusal                         |
| N8  | Physical-action queueing          | §6              | P1-P8, background actions never occupying physical lanes             |
| N9  | Per-root burst queues             | §6              | Same-window single-split prevention and AX/PostMessage interleaving  |
| N10 | Concurrent E2E                    | §6              | Per-stage fixed parallel sets                                        |
| N11 | Same-process multi-session        | §6/§1           | P6                                                                   |
| N12 | Insertion-position fidelity       | §2/E3           | Original caret/selection oracles unchanged                           |

N3/N12 accept per Overview §4.2 insertion contracts; appended-text success never counts as correct insertion positions.
N1/N2 all-fail probes retain foreground paths registering background unavailability.

## 12. S4.2 implementation measured corrections (2026-10-19 landing records)

> S4.3 measured corrections separately in §13 (same-date landing).

Real-device matrix forensics overturned/refined four predictions, all evidence-landed with Overview synchronization:

1. **select_text collapse implementation bug (historical residual, fixed this batch)**: old
   SelectText moved only End endpoints (from document heads), actually selecting [0, start+length)
   rather than collapsing at start — "set cursor to 2" becoming "select ab", later insertions replacing wrong selections
   (winforms/qt6 mirror precisely reproducing predictions: abcd+caret@2+X → "Xcd").
   Fix = Start endpoints moving together ([start,start] collapse). That was anchor cells' "preparation steps"
   root cause; unfixed anchors stay red forever.
2. **WM_CHAR bursts skip DisabledHwndGuard**: disabled-state windows' posted keyboard-message consumption measured unreliable (among WPF background
   mirror-constant first-round suspects). NoActivateGuard retained after removal.
3. **Forensics sentinel AttachThreadInput clears target-thread hwndFocus**:
   FocusedDescendantForRoot falling back root windows = delivering to WM_CHAR-unconsuming windows. Fix:
   postMessageCharAsync gains element ref parameters (4th parameter), focused misses
   resolving element host HWNDs (NativeWindowHandle + IsChild normalization) as fallback. Not
   product-path compromise but semantic correction — type(event)+element-target insertion semantics inherently
   anchor on those elements.
4. **WPF text columns deliverable→dropped** (user decision 2026-10-19): WPF controls
   lack independent HWNDs + InputManager keyboard-focus gating, background WM_CHAR unconsumed (this repository measured); anchor cells on WPF accept via D1 foreground escalation (identical accounting to XAML hosts,
   XAML skipping landing as broker routing branches per Overview §3.6-3).
5. **Effect-evidence keyboard-class splitting and readback wiring** (2026-10-19 bench fixes, user
   decisions ①+②+③ lightweight versions): bench forensics (inkscape-layers 14 runs / godot-input
   15 runs / pbi-kpi 16 runs) showing type tree-fingerprint unchanged wholly noise on custom-drawn/GTK/web
   canvas hosts (typing actually landed), old advice copy unconditionally teaching models
   "dispatch once more" causing duplicate input. Three fixes:
   - type / key / paste connect `effectKind: "keyboard_input"`, unchanged advice
     switching verify-first (stating "trees do not reflect canvas/GTK/web host text", verifying
     landing points first, resending once only after confirmed non-landing) — mirroring coordinate_pointer targeted precedents;
   - Actions carrying `delivery.readback` (type/set_value element paths) skip tree
     fingerprint settlement (field-level readback more precise evidence; coarse unchanged on Chromium
     echo false-changed / Lark-class false-unchanged / 400ms delayed-publication windows is
     systematic noise), next observations likewise never depositing/settling fingerprints;
   - Receipts append one neutral readback fact sentence (five tiers each with copy, echo downgrading and idempotence specially phrased;
     no internal path names, no retry parameters).
     Old Helpers (without readback fields) behavior unchanged (falling back fingerprint settlement).

## 13. S4.3 implementation measured corrections (2026-10-19 landing records)

Real-device matrix four-round iteration (2026-10-19, report baseline-2026-10-19T13-38-40-027Z)
forensically found six items, all evidence-landed (commits ff04df8004 / 49acc21604):

1. **Matrix runner app_ref must carry window_id**: keyboard middle levels anchor on root HWNDs like S4.2 insertion
   middle levels — runner old forms passing only `{pid}`, broker middle levels
   judging "layers inapplicable" silently falling back foreground, keyboard-family four cells all foreground-path first rounds (evidence:
   delivery=null press_key_to_app receipts). Fix: bind observation receipts'
   `structured.window.window_id` carried down with appRef. Not product defects but
   runner anchoring-prerequisite gaps.
2. **KeyboardAccelerator declarations never auto-expose to UIA**: winui3 declared cells first-round
   `accelerator_missed` — declarative accelerators register keyboard handling only, UIA trees without advertisements to
   match (Microsoft documentation accounting: AcceleratorKey is app-side self-declared annotation properties; real
   XAML apps likewise explicitly provide those annotations). Fix: declared buttons simultaneously declare annotations (real apps' recommended practice),
   both variants (declarative/annotation-only) taking main matching branches, scenario descriptions synchronized.
3. **WPF accel escalation cells need reverse sentinel posture**: preceding foreground-cell activation residuals leave WPF
   targets exactly foreground, foreground-conditional keyboard columns (§12-4 same-class conditions) judging deliverable → delivery succeeds but GetKeyState root causes
   make KeyBinding necessarily unconsumed (accel_fired=0, escalated=false). Fix (user
   decision "placeholder windows pressing background"): expectedEscalation cells pre-dispatch borrow focus sentinels pressing targets
   off foreground — escalation chains self-complete activation, preparation guaranteeing requests enter in genuine background posture.
   Escalation cells make no background-focus assertions (activation inherent to escalation, S4.2 existing accounting).
4. **WPF fixture AccelCmd publishes no state files**: accelerator firing changes labels only,
   state-file publication hooks on Activated — background firing never triggers. Oracle channel
   breaks make cells permanently red. Fix: PublishFixtureState directly inside CommandBinding
   (identical to winui3 accelerator counting), lib prefix tables gaining `accel_fired=`.
5. **Native template constraints (compile fixes)**: UiaDeadlineWorker templates uniformly reset
   `job.element` at job endings — AccelInvokeJob needs placeholder empty shared_ptr (accelerator jobs
   scanning from HWNDs without element strong references); WideToUtf8 accepts only `const wchar_t*`.
6. **WinUI3 accelerator miss escalation chains work normally**: declared-cell pre-fix miss
   rounds D1-escalating foreground yielding accel_decl_count=1 (foreground SendInput hitting accelerators),
   proving XAML accelerator miss → not_sent → foreground escalation complete-chain behavior correct.

**Acceptance-accounting residual facts**: WPF windows exactly foreground receiving default-policy combos get
this repository's PostMessage delivery with accelerators ineffective (GetKeyState constraints). That window state records as known boundaries; matrices pin escalation-chain semantics with reverse sentinel
posture without inventing "foreground-state delivery also escalates" behavior surfaces.

**Baseline comparisons**: S4.3 ending-round suite-level focus-violation lists
(type*replace/set_value*\*/deferred_single_publish families) match S4.2 landing-time
morning baseline reports cell-by-cell — not S4.3-introduced, ledgering under §12-4/Overview §6.1 existing accounting.

## 14. set_value focus-violation root-cause fixes (2026-10-20 landing records)

§13-ending "ledger under §6.1 existing accounting" characterization on recheck **fails**, this section evidence-rejudging and fixing.

**Boundary corrections**: Overview §6.1 once registered WPF Focus() foreground stealing as unfixable boundaries.
This repository actually lacked dual-layer guards: NoActivateGuard/WS_EX_NOACTIVATE protecting WPF focus chains,
EnableWindow protecting XAML/Chromium explicit self-foregrounding. Layers' duties complement, requiring separate wiring and acceptance.

**This repository's two implementation gaps** (13 cells = type_replace/set_value_clear/set_value_same ×
wpf/winui3/winforms/qt6 + deferred_single_publish × wpf, reproducing round-by-round since
S4.2 era):

1. `RunSetValueReadbackJob` wrapped only DisabledHwndGuard (non-burst modes effective only
   XAML/Chromium), missing WPF-chain-covering NoActivateGuard;
2. `elementWindowId` seams declared on AxReadOnlySource with Windows sources
   (win.ts) never wired, native lacking `getWindowId` exports — broker
   `?? 0` fallbacks making host_root constantly nullptr, even DisabledHwndGuard's established
   coverage wholly spinning empty.

**Fixes** (completing dual-layer guards):

- Native `GetWindowId(ref)` exports + `ResolveHostRootFromElement` shared helpers
  (ancestor NativeWindowHandle → GA_ROOT; PatternCallJob inline walks synchronously
  deduplicated);
- win.ts / ax-types.ts wiring `elementWindowId` seams;
- `RunSetValueReadbackJob` dual-layer guards (NoActivateGuard + DisabledHwndGuard),
  host_root self-resolving along ancestors as fallback when unpassed;
- Foreground-insertion escalation paths gaining **element focus prerequisites** (windows activate first, elements focus after, focus-confirmation failures send no keys).

**Coupling surfaces (first cut's necessary consequences, not regressions)**: insertion anchor cells previously passed only through setup-stage
set_value-stolen residual focus. Guard effectiveness exposes focus-loss noop: wpf/winui3
caret/selection foreground without element framework focus (4 cells); qt6 two cells background WM_CHAR delivered
without framework focus on target boxes. Disposal splits halves:

- **Foreground escalation paths (fixed)**: after activation gates + foreground rechecks, before SendInput explicitly focus target
  elements (windows activate first, elements focus after, focus-confirmation failures send no keys). First versions placed focusing before
  activation gates — UIA SetFocus landing points unreliable on unactivated windows (wpf selection cells
  measuring X misdelivery, mirror unchanged), post-correction wpf/winui3 four cells all green (isolation rounds and full-sequence
  rounds dual-confirmed; 16:31 full-sequence round selection cells' single failure round-variability, not code defects).
- **Background deliverable paths (qt6 two cells, decision finalized 2026-10-20: retain current state)**:
  root cause = post-set_value focus-theft cessation, Qt single-HWND trees' focusWidget absent from target boxes,
  WM_CHAR delivered without control acceptance (readback=unchanged, truthfully unverifiable).
  Discarded fix commits once compensated "unchanged → pixel-click focusing + redelivery", qt6 measuring
  mirror=abcdX — clicks smashing cursors to ends losing caret/selection insertion points; companion
  solutions adding type insert_range parameters resetting insertion points (reset, type design lacking such
  parameters). User decision: two cells register as "background insertion known boundaries on framework-focus-less hosts",
  red lights retained supervising; background paths never implicitly focus or add behavior surfaces. Model-side unchanged receipts already carry verify-first advice copy without further compensation.

**Matrix validation** (baseline-2026-10-19T16-11-40Z / 16-31-53Z / 16-39-52Z /
16-40-32Z four rounds): focusViolations 13→0; set_value/type_replace/deferred families
four hosts all delivered + background + focus_events=0; insertion anchors wpf/winui3/
winforms six cells all green (mirror precisely abXcd/aXd); qt6 two cells registered known focus-loss
noop boundaries (decision above). Overview §6.1 ledger entries removed with fixes (ledger's own rules:
post-fix entries must remove, gate accounting automatically tightening).
