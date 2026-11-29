# Goal Elapsed Accounting

V4 `GoalState` projects the current target's `timeUsedSeconds` and `activeRunStartedAtMs`. The CLI target reducer remains the sole authority for accumulated elapsed time; the live delta, cold snapshot, and desktop/web renderers all consume the same fields.

Display formula:

```text
active elapsed = timeUsedSeconds + floor((now - activeRunStartedAtMs) / 1000)
paused/terminal elapsed = timeUsedSeconds
```

- The renderer may update `now` on a 1-second interval, but must not write the tick back into the session, store, relay, or main process.
- `pauseGoal` first has the target reducer settle the current active interval into `timeUsedSeconds`, then enters paused; the UI then freezes the display.
- `resumeGoal` establishes a new `activeRunStartedAtMs`; the historical accumulated value is not reset to zero.
- Terminal states such as verified/failed freeze the accumulated value, which must remain consistent after reopening, cold recovery, and phone replayable recovery.
- When `activeRunStartedAtMs` is missing or later than the current time, only the accumulated base value is shown; it must not produce a negative number or `NaN`.

`pauseGoal` is not equivalent to a generic stop: the former explicitly changes the target product state and can execute when there is no current provider work; the latter only terminates the current run and enters the existing queue hold/disposition flow.
