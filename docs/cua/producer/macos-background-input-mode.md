# macOS Background Input Mode

## Current State (Corrected 2026-09-16)

Several places in this document treat `open_application(activate=true)` as a foregrounding/recovery means (see "re-observe, then dispatch" and the Chrome fixture acceptance steps). **That tool no longer exists on the macOS surface**: `open_application` was contracted away from darwin on 2026-09-11 (src/tools/platform-surface.ts), the model has no activation means at all, and `FOREGROUND_REQUIRED` is therefore unsatisfiable on macOS. A real device on 2026-09-16 (LibreOffice background open panel) confirmed: `Cmd+Shift+G` was ignored to the last keystroke, while the sidebar cell's `AXOpen` was reliable. The model surface's file_panel guidance has been changed to teach `AXOpen` (src/targeting/format.ts). Read the "foreground first, then press keys" steps below with this correction; restoring that lane requires first restoring the automatic promotion capability.

> 2026-08 update: this document's native owner, background delivery, and possibly_sent safety boundaries remain valid. "Forced compact/full state after actions, action_outcome, state_sync_status, delta/no_change unlock barrier" has been superseded by `docs/cua-receipt-observation-contract.md`. The current model-visible action result defaults to `pixcode-cua-action-receipt-v1`; only an explicit `return_state=compact|full` captures one `force_full` state.

## Goal

On macOS, pixcode-cua must by default not change the user's current system foreground app, key window, window hierarchy, or physical mouse position. Actions must bind explicitly to a live logical app, presentation window, and actual surface; with insufficient evidence, fail closed. Only when the logical app is already in the foreground and WindowServer proves the ordinary OS hit-test and the screenshot surface agree exactly may `kCGHIDEventTap` hand the event to AppKit's current responder; that path does not implicitly activate the app.

Linux and Windows keep their current platform semantics. The private SkyLight ABI exists only inside the macOS native Helper and does not enter the cross-platform MCP schema.

## State and Timing

```text
MCP target/state_id + actionable frame
    |
    v
AX relationship graph ---> presentation root + attached surface(s)
    |                                      |
    |                                      +-- WindowServer before/after owner proof
    v
pixel -> exact actual owner PID + CGWindowID + live bounds
    |
    +-- stale/replaced/relationship unclear --------------------> action_sent=false
    |
    +-- logical app frontmost + OS hit-test == actual surface
    |           |
    |           `-- foreground CGEvent -> AppKit focused sheet responder
    `-- otherwise
                |
                `-- synthetic focus + stamped window fields
                    -> SLEventPostToPid(actual owner, actual window)
```

## Behavior Contract

1. `left_click` and its `click_count` 2/3 and `mouse_button` right/middle forms share surface routing. In the background or under unrelated occlusion, use the window-scoped recipe; when the logical app is already in the foreground and the OS hit-test hits the same actual surface exactly, take the foreground CGEvent path, because NSOpenPanel measurably accepts window-scoped SkyLight events without producing AppKit responder side effects. Click states are 1/2/3 in order.
2. `scroll` and `left_click_drag` take the same PID/window-directed event channel; `left_click_drag`'s internal press saves the target window and virtual coordinates, and the release must reuse the same target. The model side has no independent press/move/release entry points.
3. `type` and `key` (including the hold-duration form) remain AX-first. When the logical app is not in the foreground, real keyboard events are by default delivered in a background session to the actual PID/window; when it is already in the foreground, they go to the OS's current focused attached surface. `strategy=event` itself does not activate the app: it sends one global real keyboard event only when the logical PID is already in the foreground and the fresh `app_ref.window_id` is still the currently focused file-panel surface. When foregrounding is needed, the caller must first execute `open_application(activate=true)`, re-observe, and then dispatch. Unmet foreground/focus preconditions return `foreground_required + action_sent=false`; they must not be disguised as TCC `permission_denied` nor silently degraded back to window_event. Chromium renderer Tab/Enter/combo keys belong to the same exception: a background PID/window receipt cannot prove the renderer received the event. Workflows verified in the foreground by fixtures must explicitly use an exact `window_id` and `strategy=event`, with DOM keydown/keyup/submit results as acceptance.
4. `type(target=element)`, `set_value`, `select_text`, and `perform_action` continue to prefer AX tokens. Element `set_value(strategy=event)` is the same as item 3: it must activate and re-verify the exact window, then take the global selection/input path, and must not be intercepted by background mode; the default/AX strategy remains wrapped by native synthetic focus and does not activate the system app.
5. `open_application` opens in the background by default on macOS. The only foregrounding exception is when the caller also passes `activate=true` and `app.window_id` is confirmed by fresh AX/WindowServer evidence as `open_panel`, `save_panel`, or an `attached_dialog` derived from a file panel under the same presentation root. That path activates the logical app, focuses the exact actual surface, re-verifies, and returns; ordinary windows, popovers, missing lineage, and old generations must not borrow this foregrounding. Ordinary launches without a URL and not `new_instance` continue using the native `NSWorkspaceOpenConfiguration`, fixed to `activates=false` and `allowsRunningApplicationSubstitution=true`: the window appears normally on screen (interactive, AX-readable) but does not activate or steal keyboard focus. Note that `hides=true` must not be set: the window would be created in a hidden state, unhide could not bring it back on screen, AX tree traversal would time out, and it would violate item 7 of this section, "the input target must be an on-screen window". The Helper must keep the request alive and wait for `openApplicationAtURL`'s completion to succeed before entering AX window postcondition verification; "the LaunchServices request has been submitted" must not be treated as success and returned early. The `NSRunningApplication` pid returned by completion must be reported to the broker with the result — enumeration sources (NSWorkspace KVO / `CGWindowList(OnScreenOnly)`) lag several seconds for a just-launched app, so identity resolution prefers a direct `applicationInfo(pid)` lookup. When the target process already exists but `AXWindows=0`, it must also be re-dispatched, waiting for a real AX window to appear before returning; otherwise fail explicitly rather than letting later observation degrade to `elements(0)`. The whole process does not activate the target, nor does it mask transient focus-stealing by restoring the foreground app afterwards.
6. On macOS, raw actions without `app_ref`/window evidence are uniformly rejected; when an old Helper lacks the background ABI they are also rejected, never degraded to global input.
7. The target must be a real window currently on-screen and still belonging to the bound PID. Hidden, minimized, other-Space, invalid/negative fallback window ids all return `action_sent=false`.
8. An event already stamped with PID, window id, and in-window coordinates is delivered exactly once through `SLEventPostToPid`. `CGEventPostToPid` must not be called again on the same `CGEventRef`; dual channels would make Chromium receive duplicate `mousedown` / `mouseup` / `contextmenu`, letting "tool success" mask duplicated business side effects.

## Receipt Boundary After AX Actions

Return values of write APIs such as `AXUIElementPerformAction` are not transactional confirmations of app business state. macOS may hand the action to the target app first — the app has already added an entry, opened an editor, or changed a selection — and the AX API may still return `kAXErrorAttributeUnsupported`, `kAXErrorFailure`, or `kAXErrorCannotComplete` afterwards. Therefore, once the native call has been entered, an error can only mean `possibly_sent`; it cannot mean "the action did not happen", nor can it trigger an automatic retry.

```text
model state s-N
    |
    v
pre-native-call validation ----failure/target stale----> not_sent receipt
    |                                      discard only the proven-stale s-N
    v
enter one native call
    | accepted / possibly_sent
    v
accepted/possibly_sent receipt (retry_action=false)
    |
    +-- return_state=none ----------> end, no capture
    |
    `-- return_state=compact/full --> one force_full capture --> new state s-(N+1)
```

Model-visible action results are now uniformly `pixcode-cua-action-receipt-v1`:

- `dispatch_status="accepted" | "possibly_sent" | "not_sent"` describes only dispatch facts;
- `retry_action=false` forbids the host or model from replaying a non-idempotent call as-is;
- the default `return_state="none"` no longer implicitly captures, settles, or waits on a state barrier;
- an explicit `return_state="compact" | "full"` executes exactly one `force_full` observation;
- the receipt comes before the long AX tree, avoiding loss of anti-replay evidence when the host truncates.

An element action discards only the `pre_state_id` referenced by this target; other states of the same app/window are unaffected by a scope-wide write lock. A fresh native token produced by coordinate hit-testing has no `pre_state_id`, so it does not mistakenly discard the most recent state. `possibly_sent` uses the same receipt contract for element, coordinate, drag, mouse down/up, and keyboard, and no longer degrades to `CUA_NOT_READY` leaving the model to guess whether to replay. A mutation scope missing pid/bundle/name must still be rejected before dispatch with `action_sent=false`.

Contextual AX synthetic-focus is only a pre-dispatch precondition. If it explicitly returns `action_sent=false`, bypassing that precondition to execute one AX call directly is allowed; once the wrapper has called the native action or the dispatch fact is unclear, there must be no fallback, no token re-resolution, and no second AXPress.

## Compatibility and Risks

- SkyLight is a private ABI; a system upgrade may make the capability unavailable. Probe symbols one by one at runtime and error explicitly; no global fallback.
- "Background" does not mean operating an unrendered window. A window may be occluded by other windows but must still be in the current Space with WindowServer marking it on-screen.
- The target app may still reject synthetic input. Action success means only that the event was delivered in a directed manner; the final effect is verified by the existing post-action observation.
- Producer and Helper do not support mixed versions. Installing a new producer must overwrite the old installation with the bundled Helper of the same build id; if startup validation fails, fail explicitly rather than accommodating old wire payloads on the action path.

## Begin Failure Diagnostics

A background keyboard session's begin cannot return only a boolean. A boolean would compress session busy, AX unauthorized, missing SkyLight symbols, window not in the current Space, window owner/bounds changes, `GetProcessForPID` failure, and synthetic-focus records rejected by WindowServer into one error, leaving the runtime unable to distinguish "target stale" from "private ABI broken". The Helper's additive detailed ABI must return:

- a stable `reason`;
- `native_status` (only when the underlying SPI returns a status code);
- `pid`, `window_id`, expected bounds;
- live owner, on-screen, and live bounds when readable;
- the list of missing SkyLight symbols.

```text
MCP key/type/hold
    |
    v
beginBackgroundWindowInputDetailed
    |
    +-- parse/AX/SkyLight/live-window/focus-record branches
    |                         |
    |                         v
    |              { ok:false, reason, evidence }
    |                         |
    |                         +--> Helper warn log
    |                         +--> BrokerError.details
    v
verified PID keyboard dispatch (executed only when ok=true)
```

Failure occurs before verified keyboard dispatch, so every begin failure must preserve `action_sent=false`. When an old addon lacks the detailed ABI, continue to fail closed and mark it `legacy_unclassified` as not precisely classifiable; it must not be disguised as one specific native reason.

## End Failure Diagnostics

The same argument applies to teardown: a boolean would compress session mismatch, synthetic-focus release failure, real foreground changes, and physical cursor movement into one error. The detailed end ABI must return a stable `reason`, `native_status`, `pid`/`window_id`, and the frontmost pid and physical cursor measured once before and once after dispatch.

End occurs **after** verified dispatch, so every reason must be interpreted as `action_sent=true` and must never let the caller read it as "the action was not delivered and may be retried".

**The keyboard path does not treat `frontmost_changed` / `cursor_moved` as failures.** The reason is that this path cannot move either quantity: app-scoped keyboard goes through `CGEventPostToPid` (pid-directed delivery), which neither moves the system cursor nor calls `SetFrontProcess`. Observed drift therefore has only two sources —

1. the user moved the mouse themselves (teardown includes 100ms + 40ms waits; a touch of the hand triggers it);
2. the target App's normal reaction to the keypress, e.g. `escape` closing a menu and that App handing back the foreground.

In case 2, the more effective the action, the more the validation fails. Reporting them as failures would make the model think the keypress was not delivered and retry, causing duplicate input. Therefore: record a `warn` log and telemetry; the tool result remains success.

`session_mismatch`, `unfocus_record_failed`, `action_failed`, and the various `*_unclassified` continue to error — they are real state leaks or unclassifiable risks — but they must report the exact reason rather than a generic "invariant changed". The pointer path keeps its original strategy, unchanged by this modification.

## Acceptance

- Broker unit tests prove all five click profiles choose the window-scoped ABI in the background; the foreground ABI is chosen only when the logical app is already in the foreground and the actual surface also passes WindowServer hit-test; with unrelated occlusion present, the global path is not taken.
- scroll/drag/mouse hold unit tests prove app/window scope is always retained with no global fallback.
- Chromium keyboard unit tests prove no more activation or global sending.
- Native source tests lock the private symbols, fields, click recipe, target-only focus, and fail-closed behavior.
- On a real device, using an observation app kept in the foreground as the baseline, perform actions on background Calculator/TextEdit/Chromium, compare frontmost PID, physical cursor, and window bounds/order before and after, and verify the target state change.
- Broker unit tests prove the keyboard end's `frontmost_changed` / `cursor_moved` only log without changing the tool result, while `session_mismatch` / `unfocus_record_failed` still fail closed and report the exact reason.
- **Real-device acceptance must include both tiers: "manually moving the mouse during dispatch" and "pressing escape while the target App's menu is open".** Accepting only in a silent environment where nobody touches the machine makes the frontmost/cursor invariants look permanently true — the 2026-08-13 evidence below passed exactly that way, while in real-device feedback the same path failed 6 of 7 calls.
- The AppKit fixture must use `NSOpenPanel.beginSheetModal(for:)` to genuinely establish a modal response, verifying the `Cmd+Shift+G` sub-surface, the full path, the default confirm button state, and confirm-close, then verify the exact file with an in-app oracle; the target lane uses no more than 15 CUA calls and must not call `osascript`.
- The Chrome fixture must start from a background `open_panel`, complete `Cmd+Shift+G`, path input, Enter, and confirmation after double-confirmed `open_application` foregrounding of the exact surface; page AX/DOM text is the final oracle, and the whole path under test must not use CDP/Playwright to set the file.

## 2026-08-23 File Panel Real-Device Evidence

- The presentation root, NSOpenPanel, and `Cmd+Shift+G` sub-sheet resolve to three real window ids sharing the same presentation root.
- 8 CUA calls completed full path input, target file selection, and confirm-close; the in-app oracle returned `response=ok`, `target_selected=true`, `osascript_calls=0`.
- The confirm click's outcome reported the actual panel owner/window and `surface_kind=open_panel`; after the file panel closed it returned to the same presentation root.

## 2026-08-24 File Panel Differential E2E

- The three independent task packs M14–M16 respectively lock coordinate surface routing, panel-generation keyboard identity, and state-only coordinate permission; all use a real AppKit NSOpenPanel and native MCP calls.
- M14/M15 explicitly execute `activate=true` before the foreground raw keyboard step, directly covering the "input immediately after re-activation" recovery path; `return_state:none` must still return the actual dispatch surface and a non-retryable outcome.
- `main@e0d27a36`: M14/M16 could not deliver an actionable panel raster; M15's Escape returned success text but the panel did not close.
- Fix branch: all blocking checks for M14, M15, M16 passed; `osascript_calls=0`.
- M16 additionally proves an ordinary panel click returns only `accepted/not_proven` and does not falsely report the panel closed because the presentation root was briefly captured during settle.

## 2026-08-13 Real-Device Evidence

- Background Calculator (PID 23325, CGWindowID 168257) showed value `7` after receiving a single click.
- Double-click, triple-click, right-click, and middle-click on the same window all returned success from native; the system frontmost PID stayed 17641 before and after every event, and the physical cursor stayed `(985.21484375, 300.1875)`.
- The synthetic-focus keyboard session's begin, verified key, and end all succeeded; the Calculator display updated to `78,888,891`, with frontmost PID and cursor still unchanged.
