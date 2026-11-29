# Ghost cursor: actively hide at conversation turn end

## Problem

The ghost cursor fades out only after the 20s activity lease (`kPointerActivityLeaseMs`) expires. When the conversation has ended and the user has moved the target app away, the cursor still sits at the last action's position during the lease, looking like a residual ghost and contradicting the fact that "the Agent is no longer operating the computer".

## Decision

Reuse the PiP session lifecycle events the host already sends; no new protocol is added:

- The host (`packages/services/src/cua-permission-broker/cuaPipSessionService.ts`) sends `turn-started` / `turn-ended` at each conversation turn's start/end and `session-closed` when a session closes; the PiP session coordinator inside the Helper (`createPipSessionCoordinator`) updates session state first, then calls the side effects.
- The Helper wraps this side-effect set with `withGhostCursorTurnEndHide`: `turnEnded` / `sessionClosed` are forwarded to the PiP scheduler as usual, and afterwards, if **no session is in running state**, the native `ghostHide()` is called.
- `ghostHide()` is a session-level hide: it clears the target, stops the timer, and `orderOut`s the overlay, but does not turn off the enabled switch; the next CUA action restores display through the normal feedback path, with no extra signal needed.

### Multiple sessions

When several conversations use CUA simultaneously, the cursor hides only when the last still-running turn ends, avoiding conversation A's end hiding the cursor of conversation B, which is still operating. The criterion takes the coordinator snapshot (`status === "running"` in `snapshot().sessions`); the coordinator has already set that session to a terminal state before calling `turnEnded`, so the snapshot reflects the post-end state.

### What is not done

- The 20s activity lease is not shortened: the lease serves the thinking gaps between cells within a turn, and shortening it would make the cursor flicker within the same turn.
- No active display at `turn-started`: showing a cursor with no action is meaningless, and the first action displays it naturally.

## Verification

- Unit tests: `withGhostCursorTurnEndHide` calls `hideGhost` once when the last running turn ends or a session closes; it does not call it while another session is still running; the original side effects are always forwarded and execute before the hide.
- Real device: after a conversation turn finishes operating Maps and ends, the cursor disappears immediately; at the next turn's first action, the cursor reappears.
