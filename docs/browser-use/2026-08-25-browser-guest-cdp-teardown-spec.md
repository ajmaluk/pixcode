# Browser Use Guest CDP Teardown and Destruction Order Specification

> Status: implementing
> Scope: Browser / Browser Use `<webview>` guests in Desktop `desktop-continuous`.
> Not applicable: the phone `web-remote-replayable` independent recovery semantics, or session/stream business state in relay/main.

## 1. Background and Root Cause

In the `v3.9.1` build of ticket `ZCT-2092076135526567936`, a PixCode main-process native access violation occurred during continuous Playwright/CDP automation. Logs before the crash showed both:

```text
detachGuest cdp message cleanup failed ... Object has been destroyed
detachGuest cdp still attached on destroyed guest ...
```

This shows the guest WebContents had already been destroyed, but the native DevTools session had not been actively detached; in-flight CDP notifications then accessed the destructed `client_`, triggering an Electron/Chromium-side UAF. Calling `debugger.detach()` after the `destroyed` event arrives is already too late and cannot serve as a safety fallback.

## 2. Goals and Non-Goals

### 2.1 Goals

- Every guest destruction, replacement, and generation-change path must first pass through main's CDP teardown handshake.
- After teardown begins, reject new CDP dispatch and prevent old guest commands from being sent to a replacement guest.
- The renderer may unmount or replace the `<webview>` only after main confirms CDP is disconnected.
- On teardown failure, fail closed: retain the old guest or enter an explicit error state, and do not keep opening a known native UAF window.
- Record `tabId`, `guestId`, `guestGeneration`, teardown reason, pending CDP count, and outcome, for correlation with minidumps.

### 2.2 Non-Goals

- Do not introduce the phone `web-remote-replayable` snapshot/queue recovery semantics into the desktop continuous main path.
- Do not mask native lifecycle problems by lowering Playwright frequency, adding timeouts, or trimming model return values.
- Do not attempt to "remedy" native detach after `destroyed`; that event is only for closure and anomaly logging.

## 3. Lifecycle State Machine

```text
attached(generation=N)
        |
        | acquire CDP lease / pendingCommands++
        v
  command dispatch
        |
        +-----------------------------+
        |                             |
        v                             v
 beginGuestTeardown(reason)      command settled
        |
        ├─ state = detaching
        ├─ reject new command dispatch
        ├─ abort tab-scoped running requests
        ├─ wait pending commands to settle (bounded)
        ├─ debugger.detach() and confirm detached
        └─ resolve detached ACK
                        |
                        v
             renderer replaces/unmounts <webview>
                        |
                        v
                 destroyed → cleanup only
```

Teardown for the same tab must be single-flight; the old guest's generation and the new guest's generation must not be reused.

## 4. Implementation Contract

### 4.1 Main-side guest teardown

`BrowserGuestManager` adds teardown state, generation, teardown promise, and pending CDP counts to each `ManagedTab`. All of the following entry points uniformly call `beginGuestTeardown`:

- `render-process-gone`
- The explicit ACK before the renderer replaces the `<webview>`
- close tab / close window / close session
- residency eviction / suspend
- scope mismatch / guest rebind
- guest recovery

`detachGuest` is responsible only for state cleanup; if it observes `destroyed + cdpAttached`, it must retain a severe anomaly record and must not treat it as a successful native detach.

### 4.2 CDP command lease

`toControlledView().cdp.send()` must not directly call `guest.debugger.sendCommand()`. It must:

1. Validate the current guest, generation, and lifecycle state;
2. Increment the pending CDP count and register finally closure;
3. Reject new commands after teardown;
4. Old commands may act only on the original guest and cannot be sent across generations.

### 4.3 Renderer handshake

Any `UnifiedBrowserView` state change that could make the `<webview>` disappear must wait for:

```text
renderer request replacement
        → main beginGuestTeardown
        → main confirms debugger.detach
        → detached=true ACK
        → setWebviewGeneration / unmount
```

On ACK failure, `webviewGeneration` must not be incremented and the old node must not be unmounted directly.

### 4.4 Scope/rebind

Follow `2026-08-23-browser-guest-scope-recovery-spec.md`: the tab freezes owner scope, attach returns a typed result, and scope mismatch uses single-flight, bounded rebind; rejected incoming guests must be cleaned up to avoid orphan WebContents participating in later CDP lifecycles.

## 5. Acceptance Criteria

### 5.1 Unit tests

- After teardown begins, new commands return `stale_guest` or `backend_unavailable` and do not call the debugger.
- Concurrent teardown executes `debugger.detach()` only once.
- During pending CDP commands, teardown can cancel or wait with bounds and finally close the counts.
- After guest A is replaced by guest B, old commands do not dispatch to B.
- `destroyed + cdpAttached` is marked as an anomaly and is not recorded as a normal detach.

### 5.2 Electron Windows regression

- All three paths — forcefully crash / replacement / direct webview unmount — detach before destroyed.
- 1000 consecutive Playwright locator, DOM snapshot, and tab-switch operations produce no new native dumps.
- Logs no longer show `cdp still attached on destroyed guest`.
- On teardown failure, the UI fails closed and the main process does not crash.
- The desktop continuous path does not change the phone replayable path's recovery boundary.

## 6. Implementation Order

1. First add `BrowserGuestManager` lifecycle/lease/teardown unit tests.
2. Implement main-side single-flight teardown and the CDP send wrapper.
3. Connect renderer replacement and other destruction entry points to the ACK.
4. Add Electron Windows real guest replacement regression.
5. Enter release verification only after affected tests, `pnpm typecheck`, and `pnpm lint` pass.
