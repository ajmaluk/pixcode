# PiP Session Coordinator v2: Related-Window Composite Capture

## Goal

v2 continues v1's session/turn authority and fixes only the problem of macOS native windows and PiP presentation identities being conflated. One keyboard or element action can open an attached sheet/dialog; it has an independent CGWindowID but still belongs to the same PiP presentation as the original top-level window.

```text
actual window 2310 (root) ───────────────┐
                                          ├─ presentationWindowId=2310 ── one PiP
actual window 2324 (attached sheet) ─────┘                            composite

actual window 2400 (independent root) ───── presentationWindowId=2400 ── second PiP
```

CUA tool state/frame continues to bind to the actual window; only PiP presentation uses the logical root window. Relatedness must not be inferred from shortcut names, tool names, or `include_screenshot`.

## Capture binding

`PipCaptureTarget` adds an optional `presentationWindowId`:

```ts
type PipCaptureTarget = {
  windowId: number; // The surface actually focused/operated this time
  presentationWindowId?: number; // Provable same-process logical root; equals windowId when missing
  pid: number;
  bundleId: string;
};
```

macOS capture walks up at most 8 layers from the selected AX window along `AXParent`. Only same-PID ancestors with non-zero CGWindowID are accepted; the outermost valid ancestor is taken as the presentation root. Cycles, timeouts, cross-process cases, missing IDs, or read failures all fall back to the actual window ID. Linux/Windows keep `presentationWindowId === windowId`.

macOS 14.0/14.1 has no ScreenCaptureKit `includeChildWindows`, so it likewise keeps the v1 independent-surface presentation with `presentationWindowId === windowId`; identity and pixels merge only on macOS 14.2+.

`window.window_id`, screenshot frame provenance, input targets, and post-action state all continue to report the actual window; `presentationWindowId` does not enter the model-visible window DTO.

## Strict native ABI

The public protocol upgrades to version `2` with runtime id `pixcode-cua-pip-session-v2`. The Helper handshake is ready only when native provides `pipStartVerifiedCompositeAsync`; when that ABI is missing, Auto-PiP is disabled and falling back to v1 `pipStartVerifiedAsync` is prohibited.

Composite start parameters are fixed as:

```text
(presentationWindowId, windowId, pid, bundleId, width, height, group)
```

The native panel registry, dismissal, and capacity key by `(group, pid, presentationWindowId)`; the controller separately stores the latest actual window ID for double-click activation and diagnostics.

## Native presentation state

- New presentation: resolve the presentation root's `SCWindow` and create a ScreenCaptureKit filter with `includeChildWindows=YES`.
- Same presentation, same actual window: refresh the filter and promote; do not create a panel.
- Same presentation, actual window changed: advance the capture generation and refresh the root filter and actual activation target; keep the old last frame until the new first frame.
- Different presentation root: create a new panel per the existing multi-panel rules.
- After a sheet closes, the next root capture still hits the same presentation and refreshes to a root-only picture.

When root and actual differ and the composite filter cannot be established, an existing panel keeps its last frame; with no panel, Auto-PiP is abandoned. The actual child must not be started as a second panel. PiP failure does not change CUA tool results.

## Presentation admission ordering

PiP session mode owns one producer-side presentation scheduler. The coordinator still synchronously validates focus revision, turn sequence, and capture binding, but native presentation starts must be serialized through the scheduler; different presentations arriving in parallel within the same turn cannot directly contend for native single-worker admission.

```text
new turn ── synchronous cancellation barrier (pipBeginTurn)
                         │
                         ├── invalidate the previous native start generation
                         ├── remove queued captures/terminal for the previous turn
                         └── release the mailbox wait for the superseded capture
                                              │
                                              ▼
coordinator ── capture(root) ── capture(sheet/root) ── terminal
                         │                  │
                         └── same key coalesce latest actual window
                                          │
                                          ▼
                             one native start at a time
```

- The capture key is `(sessionId, turnId, pid, presentationWindowId)`; queued entries with the same key keep only the latest actual window.
- A completed terminal queues after previously accepted captures; failed and closed execute their native terminal effects only after the in-flight start settles, prohibiting late panel resurrection.
- A new turn is the exceptional same-session cancellation barrier: `pipBeginTurn` must execute synchronously before the lifecycle ACK, invalidating old starts with the native generation and cancelling the old turn's queued captures/terminals. Begin-turn must not queue behind a capture Promise that may never settle; otherwise the protocol returns `applied=true` while the native window stays on the previous round's green check.
- If `pipBeginTurn` throws, the barrier is not established: the old active capture must be interrupted, the new turn's coordinator state must not be committed, and `applied=true` must not be returned. After returning `native-reset-failed`, the same lifecycle event can be retried; during the failure, the new turn's capture bindings are rejected under the old turn state, avoiding ACK/native lifecycle divergence.
- Native busy/false does only bounded retries; it must not call the global `pipStop` and must not advance another in-flight worker's generation.
- Focus group switching stays immediate and is not blocked by the presentation admission queue.
- The scheduler keeps at most 64 unique captures; over the limit, the oldest background captures are dropped first, and lifecycle control is never dropped. This degradation affects only Auto-PiP and does not change CUA tool results.

Native start admission must first obtain the single worker slot, then advance the request generation; the worker releases the slot before its Promise settles. Only explicit lifecycle cancellations such as `pipStop`, `pipBeginTurn`, and global disable can invalidate an admitted worker's generation.

## Explicit attached-surface resolution

An explicit `window_id` must not search only `kAXWindows`. macOS checks top-level windows and the focused/main window in order, and searches for the requested CGWindowID in a bounded surface-container graph with the same PID, 8 layers, and 64 nodes; after a hit, it computes the presentation root along `AXParent`. NSOpenPanel, sheets, dialogs, and popovers must be attributed to the parent presentation even when not listed in `kAXWindows`, as long as the AX relationship is provable. Unrelated CG-only/custom windows continue to present independently by actual ID; parent-child relationships must not be guessed from geometry, titles, or bundles.

## Pointer promotion ordering

An accepted pointer-down first updates only the lead order protected by `g_pip_stack_mutex` inside the event-tap thread, then asynchronously executes `orderFrontRegardless` on the AppKit main thread. Asynchronous submission rechecks membership, running state, group visibility, and visibility epoch, without depending on the interaction generation that advances with drag/up. Internal arbitration order and WindowServer visual order must ultimately agree.

## Acceptance

- The `2310 -> 2324` trajectory in `Cmd+Shift+G` produces only one presentation.
- The attached sheet and parent window appear together in the composite PiP; after the sheet closes, the same panel restores the parent window.
- Two independent top-level windows with the same PID still produce two panels.
- Double-click activates the latest actual window; closing writes presentation-root dismissal.
- Repeated post-action settles, out-of-order late frames, and rapid sheet open/close add no panels and flash back no old pictures.
- Two independent presentations captured in parallel in the same turn finally produce exactly two panels; busy admission does not drop a whole group.
- When the old turn's native start does not settle, the completion badge is already cleared before the new turn ACK, the new capture is not blocked by the old Promise, and the old terminal must not late-add the green check again.
- When native reset throws, the new turn returns `native-reset-failed` and the old capture mailbox is released; the coordinator does not consume that event's sequence/eventId, and retrying the same event can commit after reset succeeds.
- Explicitly capturing the root, an attached panel not listed in `kAXWindows`, and an independent top-level window yields 2 presentations.
- After clicking any visible panel, it becomes both the native lead and the WindowServer front panel.
