# Debug Execution Gantt

The original `timeline` of `debug` is suitable for preserving the order of facts, but cannot express concurrent execution. Operations such as tool call, model request, and permission may overlap, so the debug UI needs to restore the trace into a duration period and display it with a Gantt chart.

## Target

- Added `spans[]` in `GET /api/traces/:traceId` to express sustainable execution segments.
- `timeline[]` Continue to retain original events, logs,SQLite message/part, displayed in reverse order of occurrence, without truncation.
- `spans[]` is for concurrency visualization, describing turn, model, tool, permission, subagent, network, storage, log by `startAt`, `endAt`, lane, status.
- The UI uses the mature open source library `vis-timeline` to render the Gantt chart, supporting horizontal scaling, scrolling, grouping by lane and clicking to view span details.
- Network packet capture records can be converted into `network` lane spans and displayed together with runtime spans under the same `traceId`.

## non-target

- Do not replace the original timeline with a Gantt chart; the original event text is still subject to the timeline and payload details.
- Do not infer true unobserved concurrency relationships. Records without `startAt` cannot generate spans.
- Network spans are not saved long-term. Network span A list of live memory requests from the debug server.

## Span Contract

```ts
type TraceSpanLane =
  | "turn"
  | "model"
  | "tool"
  | "network"
  | "permission"
  | "storage"
  | "subagent"
  | "event"
  | "log";

type TraceSpanStatus = "running" | "ok" | "error" | "cancelled" | "unknown";

interface TraceSpan {
  id: string;
  traceId?: string;
  sessionId?: string;
  turnId?: string;
  spanId?: string;
  parentSpanId?: string;
  toolCallId?: string;
  lane: TraceSpanLane;
  label: string;
  source: "log" | "eventlog" | "sqlite" | "network";
  startAt: string;
  endAt?: string;
  status: TraceSpanStatus;
  summary?: string;
  payload?: unknown;
}
```

The absence of `endAt` indicates that the end event has not been observed yet. The front end can render it into running/unknown state, but cannot write the current time back to the API result.

## Event matching rules

- `turn_started` -> `turn_complete` / `turn_error`, paired by `sessionId + turnId`.
- `model_request` -> `model_complete` / `model_error`, give priority to `modelRequestId/requestId/id` pairing, if missing, return `sessionId + turnId`.
- `tool_call_started` -> `tool_call_result` / `tool_call_error`, priority is given to pairing by `toolCallId`.
- `permission_requested` -> `permission_resolved` / `permission_denied`, priority is given to `permissionId/requestId` pairing, if missing, `toolCallId` will be returned.
- `subagent_spawned` -> `subagent_stopped`, priority is given to pairing by `subagentId/subagentSessionId/childSessionId`.
- Structured logs with `durationMs` can generate `log` or lane-specific spans, `startAt = timestamp - durationMs`, `endAt = timestamp`.

## UI

- Top offers `Trace`,`Gantt chart`,`network request` Three view entrances.
- No hash Enter by default when routing `Gantt chart`, because it is the main view for debugging the execution process.
- The filter bar only retains the items select and Trace select; each option of Trace select displays both `traceId` and the first user message.
- `Gantt chart` Page uses current `traceId`,Will API `spans[]` with the same trace network request span merge.
- `network request` page provides a separate list,trace Filtering, proxy status, and one-click copying of environment variables.
- The visible content of the Gantt chart bar remains compact, with only the operation name, status and time consumption displayed; `traceId`, `turnId`, `toolCallId`, `spanId` and the complete payload are retained in the tooltip and details panel to prevent the bar from turning into a large piece of log text.
- Gantt chart range bar must have UI-only minimum visual width. The millisecond-level tool call still retains the real `startAt`/`endAt`, tooltip and detailed time consumption, but the bar on the canvas at least provides a clickable area to prevent the fast execution section from being pressed into a vertical line.
- The Gantt chart toolbar must provide a full-screen switch within the window. This switch only allows the Gantt chart panel to cover the current browser window and does not call the browser Fullscreen API; Esc and the same button should be able to exit. After switching, the timeline width and height need to be re-adapted. In full-screen mode, the height of the details panel is fixed, and the remaining space is given to the timeline; the timeline item should be placed close to the top of the layout to avoid large spaces above it due to bottom orientation after zooming in.
- Clicking on `traceId` in the network request should switch to the corresponding trace; clicking on the Gantt chart span should display the source, status, duration, trace/session/turn/tool ​​identification and payload.

## Test coverage

- The analyzer can generate two overlapping `tool` spans from overlapping tool calls.
- The analyzer can generate spans in different lanes from model request and turn events.
- When the end event is not paired, the span with `startAt` is still returned, and the status is `unknown`.
- Frontend typecheck overrides `vis-timeline` data mapping, network request span merging and new `TraceDetailResponse.spans` contract.
- The front-end single test covers the minimum bar width style of the range item to ensure that the quickly completed tool span is not a line that is difficult to click.
