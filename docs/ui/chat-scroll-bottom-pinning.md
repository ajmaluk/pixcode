# Chat scroll bottom pinning

> **V4 Current facts**`ConversationTimeline` Holds a bottom follow-and-roll memory connection; Memory module is `packages/ui/src/lib/chatSessionScrollMemory.ts`.

V4 timeline maintains a visible bottom-suction:

- `isPinnedToBottom=true` This means that the current visual mouth is adsorbing to the bottom of the message, following the bottom automatically when the current output, the thinking shimmer and the message layout change.
- `isPinnedToBottom=false` Means that the user has left the bottom and the current output should not overwrite the user ' s current reading position.

```text
                         The user returns to the bottom / clicks "Back to the bottom"
                    ┌──────────────────────────────────┐
                    │                                  v
┌─────────────────────────┐ The user scrolls up and off the bottom ┌───────────────────────────┐
│ FOLLOWING                 │ ─────────────────────> │ DETACHED                  │
│ Content growth/shortening will continue to be posted at the bottom │ │ All layout changes will maintain reading rights │
└──────────────────────────┘                        └──────────────────────────┘
          │                                                     │
          │ running -> terminal: live tail virtualization, │ terminal folding, height measurement,
          │ "Working" history automatic folding, dynamic height measurement │ virtualizer compensation
          └─────────────── Keep FOLLOWING ────────────────────────┴─ Keep DETACHED
```

`FOLLOWING / DETACHED` Expression of user 's scrolling intent, not every reading `scrollHeight - clientHeight - scrollTop` Get the instant geometric results. The terminal switch will bring running live tail into virtual history while turning "work" history into "work already done"; The estimates, real altimeters and folding animations of the virtualizer will change in successive layout stages `scrollTop`. These changes are not for the users to roll up. `FOLLOWING` Miscalculation `DETACHED`.

## Behaviour

- Read the scrolling memory first when opening the tab; If the memory record is in a state of bottom before leaving, then the cut is to be carried out at the end of the scroll and the bottom is maintained; Otherwise restores the historical reading position saved. Scroll to the bottom without a rolling memory.
- User scroll after if `distanceToBottom > 48px`, exit the bottom-sucking state immediately.
- The user returns to the bottom or clicks the Scroll Bottom button, returning to the bottom state.
- Running observer moves to virtual history, auto-folding and subsequent dynamic altimeter periods when you switch to a bottom-sucking state.
- The user is out of the bottom, or the user enters priority when the same frame changes in the final layout initiates a rolling up; The final switch must not revert to the bottom, nor must the mouth be pulled back to the latest news.
- The dialogue search, the global search results are high and the fork anchor is a positional scroll, and must exit the bottom-sucking state before it is triggered, avoiding the next current layout update to pull the position back to the bottom.
- The Back to Bottom button is shown only when it is out of the bottom and there is a render unit; Content is not shown when there is no vertical spill.

## Scroll Event Priority

```text
Within the same frame: user scrolling intention > explicit positioning action > content/height/collapse layout changes
```

| Source of Event                                                   | FOLLOWING Time                      | DETACHED Time                               |
| ----------------------------------------------------------------- | ----------------------------------- | ------------------------------------------- |
| wheel/touch/Keyboard/Scrollbar Up Bottom                          | Turn it now. DETACHED               | Hold DETACHED                               |
| User rolls back to the bottom.                                    | Hold FOLLOWING                      | Turn. FOLLOWING                             |
| Click Back to Bottom or submit a new program to start immediately | Hold FOLLOWING And paste            | Turn. FOLLOWING And paste                   |
| Live delta, triminal folding, virtualizer altimeter compensation  | Hold FOLLOWING And paste            | Hold DETACHED, don't take the rolling power |
| Find, wheel navigation, anchor position                           | Turn first. DETACHED Repositioning. | Hold DETACHED                               |

## Achieving borders

- Use the session stream viewer `scrollbar-gutter: stable` Preserve original vertical scrollbar space to avoid horizontal shifts in content when scroll bars appear or disappear; Desktop end is the same rule as cell phone Web reuse.
- Use auto-dip `scrollRef.current.scrollTop = scrollHeight - clientHeight`, avoids continuous smooth scroll-making shaking during stream output.
- User click "back to bottom" or submit a program to locate the latest information, use instant `scrollTop` (a) Writing and immediately entering a suction state; The same processing must synchronize the current session's insulation memory and cannot wait for follow-up `scroll` or scope cleanup, ensure that the session is returned by "sucking" immediately thereafter.
- `scroll` Changes in the siphoning intent are allowed only when the event is associated with a true user scroll input; Basement of the component itself and virtualizer/Resulted from folding/altitude measurement `scrollTop` Change only updates geometric accounts, no change `FOLLOWING / DETACHED`. User scroll-up input sent in browser `scroll` You can register first, so you can remove the following from the frame when you're with the terminological committee.
- Scroll memory only renderer-local (b) Read location and insulation; When cutting to another tab backstage to continue streaming output, the previously insinuated task cut back must re-snap the bottom and avoid the old `scrollTop` Read history as a user.
- The current status is saved by the user scrolling, scope changes and timeline unmounting; Caption Change Use before-mutation snapshot DOM, and undistributed up/down to avoid quick "rolling after" new sessions DOM Overwrite or missink as bottom.
- When sessions resume, rows may arrive later than session scope; The "back to the bottom" button must be visible rows/Re-reconciled when height measurements are in place. Buttons must be provided as long as the intention is to recover is out of bounds and there are scrollable elements; It's not because of the moment of recovery. `rowCount=0` Nor shall there be a state of permanent concealment in which the mouth of the vision is clearly detached but the logic still shows a bottom-sucking state.
- The session scope, case androws must come from the same session: timeline does not consume old program when the target is not matched. (b) Retain the original recovery intent when the tilometre or the uncompleted altimeter is pegged to the temporary boundary; The prepend anchor cannot be upgraded to the final reading anchor during the period of historical re-entry. The true user roll still has the highest priority and immediately cancels the intention to resume.
- Workspace key, pane and session/task (c) scope segregation, with a maximum of 200 items retained; Only lasts until the end of the current renderer, without refreshing, applying restarts or synchronizing.
- This function only affects the internal scrolling position of the renderer, without changing the text syntax of the message from the desktop continuous and webremote replayable.

## Coverage of decision-making

- Accept `following=true` , and `following=false` And the "user rolls up with border" competitive path.
- desktop `desktop-continuous` Use it. controlled-stream E2E (a) represent the true flow and final time series; The final text uses a long enough natural text, and even failure to comply with a visible line break can stabilize the creation of a scrollable height.
- Web and desktop reuse of renderer scrolling machines to support input sources and status priorities by means of Focused test; This fix does not add snapshot, queue, owner, relay or `web-remote-replayable` Status, do not put desktop renderer-local Scroll position sync to cell phone.
- reasoning/tool/subagent Specific content patterns, themes and locale do not change the ownership of rolling rights, do not do Cartesian; E2E Select a set of foldable representatives history as a representative.
