# Streaming Tool Input Backpressure

## Background

PixCode Protocol has broken down the tool parameters `tool_input_start` / `tool_input_delta` / `tool_input_end` That's the basic ability of the fluent funcing call. Double mission on 2026-06-13, renderer CPU Filled up isn't angent overloaded, it's UI at each. `tool_input_delta` Accumulation of the top `rawInput` Resolve into a full preview, write a question message story and trigger React environment.

Typical case is about 36KB `Write` Entered into 785 deltas. The real network delta is small, but each UI delta scans a growing cumulative string, creating an approximate O(n2) resolution and rendering cost. Backstage missions are also on file, and both tasks are then superseded to the main renderer.

## Objective

- Keeps a flow call: active task to see a preview of toolbars and parameters as soon as possible.
- The nonactive task no longer uses every tool parameter delta materialize to the message tree.
- Large `Write` / `Edit` Enter no longer every delta full-scale resolution, full-size store.
- When you cut back to a running backstage task, you continue to use the accumulated tool input buffer without losing the first half of the parameter.
- Tool status event is no longer due to queued/started/closed/committed Repeats the same input into UI store.
- \_Other Organiser `desktop-continuous` With Mobile `web-remote-replayable` is the syntax boundary of the delivery.

## Design

### Active Live

Active missions continue to consume complete continuous stream, but the preview of the tool parameters requires a budget:

- `tool_input_start` Creates a toolcard immediately.
- First `tool_input_delta` Preview immediately for quick identification `Write` / `Edit` / `Bash` , and so on.
- `Write` / `Edit` Follow-up delta only press `SessionEvent.timestamp` A budget preview of 1000 ms and the consolidation of the period suffix into a single update; Cumulative byte growth cannot bypass this time budget.
- Other tools continue to follow existing time/bytes budgets and do not reduce the speed of feedback on parameters such as commands by lowering the frequency of document tools.
- `tool_input_end` Updates the status of the toolcard only as a light border, and no longer resolves the full raw input; Eventually. `tool_call` carry complete input only materialize once, avoid end/call Repeatedly parsing Big JSON.
- Preview events `raw` Keep Only `streamingRawInputLength`, do not complete `streamingRawInput` Write the message story.

### Background Summary

Backstage for nonactive tasks

- `tool_input_start` Lightweight toolcards can be created to ensure that back-office tasks appear to be moving forward.
- `tool_input_delta` Only tombslayer enters the protection state, does not write message store, does not trigger react environment.
- Tombstone Buffer Record `rawInput`,`deltaCount`, the latest preview location and full input status.
- `tool_input_end` (a) To continue immediately to transfer light status; Eventually. `tool_call` This post is part of our special coverage Syria Protests 2011.
- When cutting back an action, the underlying subscription inherits the underlying protection state, next time delta/end/tool_call A complete accumulation of buffer materialize can be used.

### Tool Input Dedup

The same input in the tool status stream called `tool_call_closed`,`scheduled`,`tool_queued`,`tool_started`,`tool_result_committed` There is a repetition of events. UI protection maintains tool input materialized state:

- Full on first sight input `tool_call` And cache.
- Same input status event as next `tool_call_update`, no more carrying input.
- Remove the full input from duplicate raw payload, only keep `inputOmitted: true` and `inputRef: "tool_call"` Easy to debug.

### Protocol Payload Backpressure

PixCode Protocol also needs to avoid duplication:

- Continuous `model.streaming:tool_input_delta` Merge the protocol serviceer border into a larger diff package; First delta immediately flush, followed by a time-stamped or definitive by-line budget for existing events flush, and any non-delta-controlled event must also be flush before it arrives. `Write` / `Edit` UI Visible ProjectProjection / Compatible projection shrinks to 1000 ms and cannot be bypassed by the protocol byte threshold.
- Continuous `model.streaming:text_delta` / `reasoning_delta` It also merges at the same agreed border. The first delta immediately leaves the feeling that the Model has begun to output, followed by a time-stamping and definitive byte budget, flush, avoiding proviader waking up the renderer 10,000 times when he or she cuts his mind to one-to-five characters, while not allowing the user to feel that the text is no longer flowing.
- `streaming_tool_ledger_updated` is the runtime replay account book, which only restores runback to angent reducer, no more map to app `session.updated`.
- `model.streaming:tool_call` Completed input after delivered, same `toolCallId` It's... `tool.updated:scheduled` Do not carry input again.
- scheduled tombstone `inputOmitted: true`,`inputRef: "model_stream"` and `inputByteLength`, allows logs to confirm omissions.
- If scheduled `tool_call` The original input was retained in the agreement to avoid damage to restoration if it had previously appeared, or if there was no complete proof of delivery input.

## Boundary

- renderer projection/store, services compatible with PixCode Protocol payload is involved in down/drive; Runtime Internal eventStore The complete books of accounts are maintained.
- still subscription to researchtop continious `deliveryKind: "desktop-continuous"`, just certainty protection `Write` / `Edit` . The UI can be used to input an updated downtime.
- maintain diff synonyms and merge adjoining only `tool_input_delta` / `text_delta` / `reasoning_delta` It's... `delta` fields that do not put the cumulative full input back into delta events; The boundary is determined only by the initial package eager, the incident time stamp budget, the byte budget and the sequence of events. The time budget has to be based on `SessionEvent.timestamp` Not live timer, guarantee live with replay `afterSeq` Reconciling the border.
- It's not like we're going to be able to do this. snapshot/gap Recover is unchanged; If the future sinks background summary into the service, it must be visible. `clientMode` / `deliveryKind`.
- Permission requests, user input requests, task completion/failure, sstream Gap snapshot cannot be diverted.

## Receiving and Inspection

- Double-task simultaneous, large Write input CPU The peak is significantly lower than before optimization, not long enough for 100%.
- CDP PROFILE `streaming-tool-input-preview.ts` No longer follow each delta to become the main hotspot.
- Active missions can be seen immediately `Write` / `Edit` (a) Toolcards and start-up parameters; The expensive preview during run-time is up to once per second materialize, and the exact end is immediately shown.
- `+N/-N` Skip atoms at each sample point to the actual statistical value, without using line-by-line `requestAnimationFrame` Catch up.
- Background missions cut back to show the full tool input.
- Final snapshot and message toolcard input/result Unanimously.
- `pnpm lint` and `pnpm typecheck` Pass.
