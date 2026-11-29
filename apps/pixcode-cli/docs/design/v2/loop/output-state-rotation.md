# Output State Rotation Architecture

## Document positioning

This article summarizes the status rotation of PixCode during an output process, focusing on answering two questions:

1. Why does the output seen by the user switch between thinking, streaming, tool running, permission, and done.
2. What are the states of tool scheduling? Which ones are scheduling plans, which ones are execution states, and which ones are just UI projections.

This article is a supplementary document to the v2 loop spec. It does not add new runtime code, but first unifies the existing implementation and the next contract into an architecture diagram.

## in conclusion

The output process is not a single-layer state machine, but five layers of states are advanced in parallel:

| Hierarchy | Primary Status | Source of Truth | Consumer |
| --- | --- | --- | --- |
| Session projection | `idle`, `running`, `waiting`, `paused`, `completed`, `error` | `EventReducer` rebuilt from `SessionEvent` | TUI, PixCode app-server, debug panel, session list |
| Turn phase | `processing_input`, `awaiting_model_response`, `streaming`, `scheduling_tools`, `executing_tools`, `awaiting_permission`, `aggregating_results`, `completing`, `error` | `TurnMachine` memory status | runtime control flow, error attribution |
| Model stream part | `start`, `text_delta`, `reasoning_delta`, `tool_input_delta`, `tool_call`, `finish`, `error` | `model_streaming` event | TUI live assistant text, debug timeline |
| Tool call | `scheduled`, `waiting_permission`, `running`, `completed`, `failed`, `permission_denied` | `ToolExecutor` events and `TurnMachine` | tool progress, message history, artifact |
| Background task | `running`, `completed`, `failed`, `timed_out`, `cancelled`, `spawn_error`, `lost` | `background_task_*` events | TUI long-running task view, debug |

Design should avoid flattening these states into an enumeration. The recommended approach is: `SessionEvent` As a matter of fact, `TurnMachine` takes care of the transfer legality, and the UI only does projection.

## General architecture diagram

```mermaid
flowchart TB
  User["User input"] --> Runtime["AgentRuntime.executeTurn"]
  Runtime --> TurnMachine["TurnMachine\nturn phase"]
  Runtime --> History["MessageHistory\nprovider-visible messages"]
  Runtime --> EventStore["SessionEventStore\nappend-only facts"]

  History --> ModelStep["Model step\nrequest + stream + complete"]
  ModelStep --> ModelAdapter["ModelAdapter\nAI SDK boundary"]
  ModelAdapter --> StreamEvents["model_streaming events\ntext/reasoning/tool input/tool call"]
  ModelAdapter --> ModelComplete["model_complete"]

  StreamEvents --> EventStore
  ModelComplete --> EventStore
  EventStore --> Reducer["EventReducer"]
  Reducer --> Projection["SessionProjection\nsession status + active tools + permissions"]
  EventStore --> LiveSink["Live sinks\nTUI / PixCode app-server / debug"]

  ModelComplete --> Decision{"Tool calls?"}
  Decision -- "no" --> Complete["turn_complete"]
  Complete --> EventStore

  Decision -- "yes" --> PersistPending["Persist assistant tool parts\nstate: pending"]
  PersistPending --> Scheduler["ToolScheduler\nmetadata + dependencies"]
  Scheduler --> Schedule["ToolSchedule\nparallel groups + execution order"]
  Schedule --> Executor["ToolExecutor.executeSchedule"]

  Executor --> Permission["PermissionService + Broker"]
  Permission -- "allow / modify" --> Handler["Tool handler"]
  Permission -- "deny / timeout / cancel" --> ToolError["tool_call_error or denied result"]
  Handler --> Adapters["I/O adapters\nfs / exec / http / skill / subagent"]
  Adapters --> Artifact["Artifact / storage\nlarge output"]
  Artifact --> ToolResult["tool_call_result"]
  Handler --> ToolResult
  ToolError --> EventStore
  ToolResult --> EventStore

  ToolResult --> Inject["Inject tool results\nrole: tool"]
  Inject --> History
  Inject --> Aggregate["aggregating_results"]
  Aggregate --> ModelStep
```

## Turn Phase state machine

`TurnPhase` is the control flow state of the runtime and should not be directly equated to UI copy.

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> processing_input: start()
  processing_input --> awaiting_model_response: startModelRequest()
  processing_input --> completing: command handled without model

  awaiting_model_response --> streaming: model response starts or completes
  awaiting_model_response --> completing: model returns final response
  awaiting_model_response --> error: model error

  streaming --> scheduling_tools: completed tool calls exist
  streaming --> aggregating_results: partial tool stream needs aggregation
  streaming --> completing: final text and no tools
  streaming --> error: stream error

  scheduling_tools --> executing_tools: no pending approval
  scheduling_tools --> awaiting_permission: approval needed
  scheduling_tools --> error: invalid schedule

  executing_tools --> aggregating_results: all current tools settled
  executing_tools --> awaiting_permission: late approval needed
  executing_tools --> error: executor failure

  awaiting_permission --> executing_tools: allow or modify
  awaiting_permission --> error: deny, timeout, cancel, broker failure

  aggregating_results --> awaiting_model_response: inject results and continue
  aggregating_results --> scheduling_tools: follow-up tool calls already known
  aggregating_results --> completing: unrecoverable tool result or final aggregation
  aggregating_results --> error: aggregation failure

  completing --> idle: next turn
  error --> idle: next turn after surfaced error
```

## Tool scheduling is not Tool status

`ToolScheduler` produces an execution plan, not a tool life cycle. The plan consists of three parts:

| Field | Meaning |
| --- | --- |
| `items` | Scheduling items for each tool call, including dependencies, whether it can be parallelized, read-only/destructive/side effects information |
| `parallelGroups` | List of tool call ids executed in batches, concurrent within a group and serial between groups |
| `executionOrder` | Model interpretable order after `parallelGroups.flat()` |

The `dependsOn` currently passed to the scheduler by the runtime is still an empty array. The dependency capability already exists in the scheduler, but it has not yet been exposed as a dependency protocol that can be declared by the model. The actual grouping is mainly determined by the tool contract:

- `readOnly && sideEffectScope === "none"` is usually parallelizable.
- `concurrentSafe: true` can be parallelized.
- `concurrentSafe: false`, `destructive: true` or workspace/system/git/network side effects are usually serialized.
- `maxConcurrency` will split too large parallel groups into multiple batches.

```mermaid
flowchart LR
  Calls["Model tool calls"] --> Registry["ToolRegistry metadata\nreadOnly / destructive / concurrentSafe / sideEffectScope"]
  Registry --> Dependencies["ToolDependency[]\ndependsOn + safety metadata"]
  Dependencies --> Topo["Topological sort\ncycle detection"]
  Topo --> Grouping["Group by dependency level\nand parallel safety"]
  Grouping --> Limit["Apply maxConcurrency"]
  Limit --> Plan["ToolSchedule\nitems + parallelGroups + executionOrder"]

  Plan --> Batch0["batch 0\nparallel"]
  Plan --> Batch1["batch 1\nexclusive or parallel"]
  Plan --> BatchN["batch n"]

  Batch0 --> Complete0["tool_batch_complete"]
  Complete0 --> Batch1
  Batch1 --> Complete1["tool_batch_complete"]
  Complete1 --> BatchN
```

## Tool Call life cycle

The ideal life cycle of a single tool call is as follows:

```mermaid
stateDiagram-v2
  [*] --> scheduled: tool_call_scheduled
  scheduled --> waiting_permission: permission_requested
  scheduled --> running: tool_call_started
  waiting_permission --> running: permission_resolved allow / modify
  waiting_permission --> permission_denied: permission_resolved deny / permission_denied
  running --> completed: tool_call_result success
  running --> failed: tool_call_result failure / tool_call_error
  completed --> [*]
  failed --> [*]
  permission_denied --> [*]
```

Note: There are currently multiple sets of names for the same thing in the code.

| Semantics | TurnMachine | Session projection | persisted message part | SessionEvent |
| --- | --- | --- | --- | --- |
| Queued | `scheduled` | `pending` | `pending` | `tool_call_scheduled` |
| Waiting for approval | `waiting_permission` | `pendingPermissions[]` | Can still be displayed as `pending` | `permission_requested` |
| Executing | `running` | `running` | `running` | `tool_call_started` |
| Success | `completed` | Usually removed by batch after `completed` | `completed` | `tool_call_result` |
| Execution failed | `failed` | `failed` is usually removed by batch | `error` | `tool_call_error` or failed result |
| Permission denied | `permission_denied` | `denied` | `error` or denial result | `permission_denied` / `permission_resolved` |

This table is the translation layer that the UI and debug views should use. Do not require all underlying enumerations to have the same name immediately, but new events and new UI copy should try to follow the set of user-visible words "pending / waiting permission / running / completed / failed / denied".

## Output process event sequence

The following is a typical sequence of "model output tool call, and after tool execution, the model continues to output the final answer":

| Sequence | Event | Turn phase | User visible status |
| --- | --- | --- | --- |
| 1 | `turn_started` | `processing_input` | Received input and started processing |
| 2 | `model_request` | `awaiting_model_response` | Calling model |
| 3 | `model_streaming(start/text_delta/reasoning_delta)` | `streaming` | Assistant is outputting |
| 4 | `model_streaming(tool_input_delta/tool_call)` | `streaming` | The model is generating tool call |
| 5 | `model_complete` | `streaming` | This model step is completed |
| 6 | `tool_call_scheduled` | `scheduling_tools` | Tool pending |
| 7 | `permission_requested` Optional | `awaiting_permission` | Waiting for user approval |
| 8 | `permission_resolved` optional | `executing_tools` | User approved or modified |
| 9 | `tool_call_started` | `executing_tools` | Tool running |
| 10 | `tool_call_result` / `tool_call_error` | `executing_tools` | Tool completed / failed |
| 11 | `tool_batch_complete` | `aggregating_results` | End of current batch |
| 12 | tool result injection `MessageHistory` | `aggregating_results` | Prepare for the next model request |
| 13 | Back to `model_request` | `awaiting_model_response` | Calling model |
| 14 | `model_streaming(text_delta)` | `streaming` | Assistant continues to output the final answer |
| 15 | `model_complete` | `streaming` | Model completion |
| 16 | `turn_complete` | `completing` | This round is completed |

## State boundary suggestions

### Session status

`SessionStatus` only expresses coarse-grained session status and does not carry details:

| Status | Suggestion Semantics |
| --- | --- |
| `idle` | No turn or background interaction in progress |
| `running` | At least one turn is progressing |
| `waiting` | turn is waiting for the user or external system, does not consume model/tool ​​execution |
| `paused` | The user actively pauses and can be resumed |
| `completed` | The completed state before the session is explicitly ended or archived |
| `error` | The last turn ended with an error |

The current reducer has implemented the mainline semantics of `idle`, `running`, and `error`. `tool_batch_complete` only indicates the end of the current parallel tool group, and will remove the corresponding `activeToolCalls` from the projection, but will not switch the session from `running` back to `idle`; only `turn_complete` will end this round and return to `idle`. `waiting`, `paused`, and `completed` are still in a reserved state and will be activated later when interacting with permission, pause/resume, and archive.

### Turn phase

`TurnPhase` should only be advanced by runtime control flow. The UI can read it for debug display, but the normal user state copy should come from the event projection, rather than displaying the enumeration name directly.

### Tool status

Tool status should be maintained independently by `toolCallId`. The completion of the batch does not mean that the turn is completed, it only means that the current parallel group has been settled. There may be multiple rounds in one turn:

```
model -> tools batch A -> tools batch B -> model -> tools batch C -> model -> final
```

### Model stream part

`ModelStreamingKind` is the output fragment type, not the turn state. `text_delta` and `reasoning_delta` can appear frequently, and TUI requires frame rate merging; `tool_call` only enters the scheduler when the complete tool call is already executable.

### Background task

The background task is derived from the tool result and may continue to change after the turn completes. It must belong to the same `traceId`, `sessionId`, `turnId`, `toolCallId`, but it cannot block the current turn completion.

## Known semantic gaps

1. `TurnMachine` has `requestPermission()` and `resolvePermission()`, but currently the main permission flow is driven by `ToolExecutor` events. If you want the turn phase to strictly reflect `awaiting_permission` in the future, the runtime needs to advance the machine synchronously in the executor permission callback or event callback.
2. Tool state names are not completely consistent between `TurnMachine`, projection, persisted part and events. New features should first define a translation table to avoid hard-coding the UI based on some internal enumeration.
3. Scheduler supports dependency and loop detection, but the runtime currently does not obtain the true `dependsOn` from the model or tool contract. Complex tool orchestration requires the completion of "model declarable dependencies" or "runtime derived dependencies" contracts.
4. The current production streaming v1 is "execute the tool after the model step is completed". Starting the streaming execution of the tool while generating the tool input is a subsequent optimization and cannot be mixed into the current state diagram.

## Test coverage recommendations

When implementing or modifying status rotation in the future, at least the following tests must be added:

- `TurnMachine`: Override `awaiting_permission -> executing_tools` and deny paths.
- `EventReducer`: After `tool_batch_complete` has been overridden the session remains `running` until `turn_complete`.
- `AgentRuntime`: The event sequence of streaming tool call, permission ask, tool result injection, and next round of model request is stable.
- `ToolScheduler`: read-only parallel, write serial, `maxConcurrency` splitting, dependency sorting, ring detection.
- TUI projection: Translate the underlying status into pending, waiting permission, running, completed, failed, denied, and do not misjudge batch completion as turn completion.

## Code source

- `packages/core/src/agent/turn-state.ts`
- `packages/core/src/agent/turn-machine.ts`
- `packages/core/src/runtime.ts`
- `packages/core/src/tool/scheduler.ts`
- `packages/core/src/tool/executor.ts`
- `packages/contracts/src/events/session.events.ts`
- `packages/contracts/src/events/event-reducer.ts`
- `packages/contracts/src/interfaces/session.port.ts`
