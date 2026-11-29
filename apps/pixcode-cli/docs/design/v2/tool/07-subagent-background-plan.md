# Background Subagent Version 1 Implementation Plan (History)

> **Document Status (2026-07-10)**: This article retains the implementation boundaries and evolution background of the first version of the background subagent.
> No longer serves as the current full behavioral contract. The current implementation takes [Subagent Tool](./07-subagent.md) as an overview; main and child
> The two-way message contract ends with
> [Subagent RespondToCoordinator](../../../../../../docs/subagent-respond-to-coordinator.md) shall prevail.
> Statements such as "the first version does not support `SendMessage`" in this article only describe the original stage and should not cover subsequent implemented capabilities.

## Target

Based on the existing synchronized one-shot `Agent(Explore)`, add the first version of background subagent:

- The model can start background `Explore` through `Agent({ run_in_background: true, ... })`.
- `Agent` tool returns the background task reference immediately without blocking the parent turn.
- The child agent continues to run in the same process, and the status, progress, and final results are written to the session event store.
- Upon completion, failure, or cancellation, re-enter the parent session with a task notification visible to the model.
- The first version only does background, not user-visible `SendMessage`/resume; but the task/transcript contract must be
  Leave a message after resume. The current implementation has added `SendMessage` and child to this contract
  `RespondToCoordinator` reply channel.

Non-target:

- Do not introduce worktree, fork, remote, teammate/team, MCP, hooks, and agent skills.
- Writing sub-tools are not allowed; the background `Explore` still only allows `Read`, `Glob`, and `Grep`.
- Do not let the background sub-agent directly ask the user, nor let it call `Agent` recursively.

## Design points

Background lifecycle and notifications:

- `run_in_background` or agent definition `background: true` will take the async path.
- Async path first registers the background task, and then fire-and-forget consumes the child message stream.
- The tool result returns `async_launched`, including `agentId`, `description`, `prompt`, `outputFile`.
- The background lifecycle continues to maintain progress. The final state first updates the task state, and then performs slower final cleanup.
- After completion, inject the parent session through `<task-notification>` instead of synchronously stuffing the results back into the original tool call.
- Foreground agent to background (first close the current iterator, then run it again in the background with the same task id), worktree, handoff review and the first version of `SendMessage` are not implemented yet.
- resume relies on persistent child history + metadata instead of memory task map.

Independent child session:

- Each subagent creates an independent child session; the task id can restore the same child session and continue execution.
- Child agent permissions are derived from the parent ruleset, and disallowed recursion and writing tools are explicitly disabled.
- The running/completed/error status of the tool part falls in the session message parts.
- Adopt the "subagent is an independent session" model, but do not use synchronous blocking.

Control surface:

- The shared control plane is responsible for spawn, send input, resume, wait, and close.
- Each subagent inherits the runtime config, cwd, approval, sandbox, and environment selection of the parent turn.
- spawn returns the id immediately; wait waits for the final state through status subscription.
- Registry maintains agent tree, name, spawn limit and last task message.
- The first version of PixCode adds a background task API outside of `SubagentPort.run()` instead of letting the tool executor poll the internal Promise itself.

## First Edition Contract

### Agent input

In `AgentInputSchema` add:

```ts
run_in_background?: boolean
```

rule:

- Only `true` triggers background; omit or `false` keeps synchronized one-shot.
- First version only allows `subagent_type: "Explore"`.
- background tool call still requires `description` and `prompt`.
- The background task is not bound to the parent `AbortSignal`; parent turn cancellation should not kill the already backgrounded child. Explicit stop/kill API will be added later.

### Agent output

`AgentOutput` expands to union:

```ts
type AgentOutput = AgentCompletedOutput | AgentBackgroundedOutput;

interface AgentBackgroundedOutput {
  status: "backgrounded";
  agentId: string;
  agentType: "Explore";
  description: string;
  prompt: string;
  childSessionId: SessionId;
  backgroundTaskId: string;
}
```

Model visible copy:

- Started successfully: `Agent <agentId> is running in the background. You will receive a task notification when it completes.`
- Do not expose internal event content other than the complete prompt.

### SubagentPort

Don't shoehorn background into existing `run()` Promise semantics. Extended to explicit control plane:

```ts
interface SubagentPort {
  run(request: SubagentRunRequest, options?: SubagentRunOptions): Promise<AgentOutput>;
  start?(
    request: SubagentStartRequest,
    options?: SubagentStartOptions,
  ): Promise<AgentBackgroundedOutput>;
  getTask?(agentId: string): Promise<SubagentTaskSnapshot | undefined>;
}
```

The first version of runtime implements `start()` and memory state `getTask()`; `ToolExecutor` projects `Agent` background tasks into general `background_task_*` events through `getTask()`, and the CLI/TUI panel and subsequent `wait`/`resume` continue to reuse this interface.

### event

Reuse and extend existing session events instead of adding a new parallel state library:

- `subagent_spawned`: Added `background: true`, `childSessionId`, `allowedTools`, `status: "running"`.
- `SessionEventType.SubagentMessage` (event type is `subagent_message`): optional, the first version is only recorded
  progress summary, do not pour the full transcript of the child back to the parent session. It is lifecycle/progress event,
  It is not the synthetic user message source used by subsequent `RespondToCoordinator`.
- `subagent_stopped`: record `status: "completed" | "failed" | "cancelled"`, duration, tool count, token usage, error.
- `background_task_started/updated/completed`: can continue to be used as a general task event for UI projection, payload `toolName: "Agent"`, `description`, `taskId: agentId`.
- `user_message` or dedicated notification event: After the background is completed, a task notification visible to the parent model will be generated and injected before the next model request.
- Subsequent `RespondToCoordinator` replies do not reuse the above progress event. It passes `mode: "subagent-message"`
  Deliver the runtime command and write parent model history and parent with user-like synthetic message
  session store; source is also `subagent_message`, but visibility is `model-only`, and is completely saved through XML
  Escaped `summary` and `message`.

in principle:

- The tool/model/turn event of the child runtime is written to the child session.
- The subagent lifecycle projection of the parent session only stores the summary of spawn/progress/stop/notification, not in batches
  Copy child transcript.
- `RespondToCoordinator` is an explicit follow-up exception: after the response command is drained by the parent, the parent session
  Save the complete coordinator response carrier for current delivery, hydrate/resume and subsequent parent model context continuity.
  It does not go into the top-level user message list, session title or the read results of `ReadSession`, but reads the original session store
  The export, diagnostic, and storage budgets of must be treated as if they contain the complete content; compact may also absorb its semantics into the abstract.
- All events inherit the same `traceId`, and record parent `sessionId`, `turnId`, `toolCallId`, child `sessionId`, `agentId`.

## Implementation in stages

### M0: Spec and test skeleton

- Updated `docs/design/v2/tool/07-subagent.md` and this plan.
- Update `packages/contracts/src/tools/agent.ts`: input/output schema plus background union.
- Update `packages/contracts/src/interfaces/subagent.port.ts`: Add `start` and task snapshot types.
- Added contract tests to prove that JSON schema, registry projection and output schema cover background.

### M1: Background task control surface

- Add `SubagentTaskService` or implement `startExploreSubagentTask()` under `core/src/subagent`.
- start process:
  1. Create stable `agentId` and `childSessionId`.
  2. Write parent `subagent_spawned`, and let tool executor write `background_task_started` through `getTask()`.
  3. fire-and-forget runs child `AgentRuntime`.
  4. Maintain minimum progress during operation: tool call count, last tool, token usage.
  5. Write `subagent_stopped` in the final state, and let the tool executor poll and write `background_task_completed`.
  6. enqueue parent session task notification.
- The `AbortController` of the background task is independent of the parent turn; best-effort cancel when the process shuts down.

### M2: Agent tool access

- `agentHandler` detects `run_in_background === true`.
- If `context.subagentPort.start` does not exist, return a structured configuration error.
- `outputSchema` of `Agent` entry allows completed/backgrounded union.
- background path returns `status: "backgrounded"` immediately, without waiting for the child runtime.
- The executor's result serialization for `backgrounded` should not wait for artifacts.

### M3: Notification injection

- Add session pending notification queue to `AgentRuntime`, or reuse the existing turn steering/notification mechanism.
- Generate a structured parent message after background completion, for example:

```xml
<task-notification>
  <task-id>agent_xxx</task-id>
  <tool-use-id>tool_xxx</tool-use-id>
  <status>completed</status>
  <summary>Agent "..." completed</summary>
  <result>...</result>
</task-notification>
```

- Drain notification before the next parent model request; cannot be inserted between the assistant tool call and the corresponding tool result.
- Failures/cancellations are also notified, and failure results include an actionable error summary.

### M4: Persistence and resume preparation

The first version does not allow the model to call resume, but these states must be placed:

- Child session events are now playable via child `sessionId`.
- parent event records `agentId -> childSessionId`.
- task snapshot records `agentType`, `description`, `prompt`, `status`, `createdAt`, `completedAt`, `resultSummary`, `error`.
- After process restart, the running background task is marked as `lost` or `interrupted`, do not pretend to continue running.

Subsequent resume is implemented again:

- `resumeAgent(agentId)` finds child session from parent event.
- Filter unpaired tool calls.
- Rerun the child runtime after appending a new user prompt.

### M5: UI / CLI projection

- TUI does not read task service directly; it only consumes session projection.
- projection aggregates `background_task_*` and `subagent_*` into a task list.
- CLI headless mode only outputs `Agent ... running in background`, and the final notification is handled by subsequent turns.

## Test plan

Minimum test:

- `Agent` contract exposes `run_in_background` and background output union.
- background Agent call returns immediately without waiting for child runtime.
- parent cancel after background start does not cancel child task.
- child completion emits `subagent_stopped` and `background_task_completed`.
- child failure emits failed status and a notification.
- child runtime only receives `Read`, `Glob`, `Grep`; no `Agent`, `Bash`, `Write`, `Edit`, `AskUserQuestion`.
- notification is injected before the next model request and not between assistant tool call/result pairs.
- trace propagation includes parent and child ids.
- resume/restart with running task marks it `lost` or `interrupted`.

## Risks and trade-offs

- The Node in-process fire-and-forget task cannot continue running after the process exits; the first version must be honestly marked `lost`.
- Actively "waking up" the parent turn after the background task is completed will change the current runtime loop. The first version only queues the notification and drains it from the next turn.
- Not doing `SendMessage` in the first version will limit the interactivity of the background agent, but it can significantly reduce the risk of consistency; this trade-off has been
  Subsequent `SendMessage` / `RespondToCoordinator` contract replacement.
- Still do not inject the full child transcript into the parent session to avoid context explosion. The parent session receives the lifecycle/completion summary,
  and a complete single reply sent by the child explicitly addressed via `RespondToCoordinator`; the latter is not a transcript mirror.
