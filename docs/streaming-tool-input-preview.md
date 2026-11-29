# Streaming Tool Input Preview

## Background

Some models output tool parameters as streaming function calls before thinking or body text ends. For example, `Write` first produces `tool_input_start`, then continuously outputs `tool_input_delta`, and only finally yields the complete `tool_call`. If the app/agent protocol only exposes body text and reasoning deltas, the UI stays on "thinking" until the model turn ends, when the file tool call suddenly appears.

## Goals

- When a model parameter stream appears, the agent exposes a tool-call placeholder to the app as early as possible.
- During the parameter stream, the UI shows a pending tool card and uses the existing file-change card to show the file path and per-second sampled line counts.
- Side-effecting tools still execute only in the tool execution stage after the model turn ends; the parameter preview cannot trigger file writes.
- The desktop `desktop-continuous` main path stays real-time; web remote `web-remote-replayable` continues to use the replayable snapshot/event seq as the recovery boundary.

## Protocol

`@pixcode/protocol` adds the `model.streaming` session event. Currently only the following model streaming kinds are exposed to the app:

- `text_delta`
- `reasoning_delta`
- `tool_input_start`
- `tool_input_delta`
- `tool_input_end`
- `tool_call`

`tool_input_delta` is merged into larger text chunks at the agent runtime layer before entering the protocol, avoiding hundreds of small stdio packets per second from large-file `Write` parameters. The final tool execution result is still governed by tool execution stage events.

v4 sessions no longer expose this event group directly to the renderer; instead, they are projected in the CLI `ProductProjection` as `ToolCallRow`:

```text
model tool_input_*
  -> core ModelStreaming
  -> v4 ProductProjection
       row.appended(toolCall, inputStreaming)
       row.delta(inputText)           [Write/Edit at most once per second, except first packet and finalization]
       row.upserted(input,inputText)  [recoverable in both continuous/replayable]
  -> UI v4 adapter
       buildPixCodeStreamingToolInputPreview(inputText)
  -> ToolCallBlocks
       Write/Edit path, content, and line counts refresh at the same sampling point
```

Delivery profile boundaries:

- `desktop-continuous` retains `row.delta(inputText)` for real-time tool parameter preview in active desktop sessions.
- `web-remote-replayable` filters `row.delta(inputText)` and recovers the complete `input` / `inputText` only through the final `row.upserted` or a snapshot.
- Because replayable filters input-stream deltas, any tool-input finalization event must carry the complete `inputText` in the unfilterable `row.upserted`; otherwise mobile remote recovery would lack the tool input final state.

### Write/Edit One-Second Sampling

Accumulated `Write` / `Edit` parameters trigger partial-JSON recovery, diff computation, and React updates. When model output is fast, materializing per delta has no readability benefit, so the desktop continuous file-tool preview uses deterministic one-second sampling; other tools keep the original incremental cadence.

```text
tool_input_start --------------> create the pending tool card immediately
first tool_input_delta --------> publish immediately, show path/tool form as early as possible
later delta (< 1000ms since last) -> only append to the projection buffer
first delta reaching 1000ms ---> merge the pending suffix, publish one row.delta
end / call / scheduled / cancel -> flush immediately or finalize with the complete input
```

- The time budget uses `SessionEvent.timestamp`, not a renderer timer; the same event ledger yields the same projection in live and replay.
- The sampling unit is the whole file-tool preview: path, content, inline diff, and `+N/-N` update at the same sampling point and do not chase separately.
- The first delta does not wait one second. Normal finalization, scheduling, cancellation, and other termination boundaries also do not wait one second, and must not lose an unpublished suffix.
- Sampling only reduces the number of preview projections; it does not change the tool parameter ledger, permission checks, or tool execution timing.
- The `+N` in the `Write` streaming preview is the logical line count of the currently recovered `content`; for `Edit` it is the line-level LCS result of `old_string` and the current partial `new_string`, so increases and decreases are allowed during streaming, and the final completed file diff is the actual change fact.

## UI Projection

The legacy service adapter projects tool parameter events in `model.streaming` into the existing `tool_call` / `tool_call_update`:

- `tool_input_start` creates a pending tool card.
- `tool_input_delta` accumulates JSON parameter fragments and best-effort parses common fields such as `file_path` and `content`.
- `tool_input_end` retains the last parameter preview.
- `tool_call` overwrites the preview input with the complete input but stays pending until the real `tool.updated` execution event arrives.

If a later `tool.updated` scheduled event uses the same `toolCallId` as the preview tool, the UI must update the existing tool card rather than append a duplicate card.

The v4 renderer side continues to reuse the same tool cards. `ToolCallRow.input` is the final structured input; when it is absent and `inputText` is still partial JSON, the adapter uses `buildPixCodeStreamingToolInputPreview` to best-effort extract fields such as `file_path`, `content`, `new_string`, `old_string`, and `command`. An empty preview is not shown as Parameters; raw metadata retains only the input length and whether it is complete, without copying the complete streaming raw input.

## Execution Boundary

Streaming parameter preview does not change tool scheduling rules. Read-only, concurrency-safe tools such as `Read` may still use the existing streaming tool coordinator; side-effecting or approval-requiring tools such as `Write`, `Edit`, and `Bash` do not execute during the parameter stream. File persistence, permission requests, and failure/success states continue to come from `tool.updated` events in the tool execution stage.
