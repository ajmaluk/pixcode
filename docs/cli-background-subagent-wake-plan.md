# pixcode-cli Background Subagent Fix Plan

## Goals

This plan is based only on the current worktree and does not reference other branches. The goal is not to reimplement subagents, but to fix the background subagent completion wake-up problem on top of the existing `Agent` / profile loader / child runtime / `RuntimeTaskRegistry`, and to complete the core mechanism for a foreground subagent timing out and automatically moving to the background.

Expected behavior:

- After `Agent(run_in_background=true)` returns `async_launched`, the main agent can normally finish/idle.
- After a background subagent completes, the parent runtime automatically triggers one model-only turn, injecting `<task-notification>` as `background_task` synthetic user input into the provider request so the main agent continues processing the result.
- If the parent turn is still active when completion occurs, it continues to reuse the active turn's pre-request drain and does not inject repeatedly.
- After configuration enables it, a foreground subagent automatically moves to the background at a 120000ms threshold; by default it remains off and is enabled only by a configuration switch.

## Non-Goals

These capabilities already exist or are outside this fix round and are not placed in P0:

- Reimplementing the `Agent` tool or the Claude Code-compatible `Task` alias.
- Reimplementing the profile loader, user/project `.pixcode/agents` Markdown loading, or plugin agent loading.
- Setting `Explore` as the default agent. Currently, omitting `subagent_type` defaults to `general-purpose`; `Explore` is only a specialized built-in.
- Reimplementing the `general-purpose` / `Explore` built-in profiles, child runtime creation, artifact writing, or `SendMessage`.
- Teammate, swarm, workflow, worktree isolation, or model-facing `TaskCreate` / `TaskList` / `TaskUpdate`.
- Recovering a running background subagent after process restart, or persisting an unconsumed notification outbox; in this round the queued command remains in-process runtime state, not a durable outbox.

Consider in P1:

- `background_tasks` control request / Ctrl+B and other UI or SDK entry points.
- The `TaskStop` / `TaskOutput` compatibility surface.

## Current Implementation Snapshot

### Agent and profile

- In `apps/pixcode-cli/packages/core/src/tool/handlers/agent.ts`, `parsed.subagent_type ?? AgentType.GeneralPurpose` defaults to `general-purpose` when omitted.
- In `apps/pixcode-cli/packages/core/src/subagent/profile.ts`, `DEFAULT_SUBAGENT_TYPE = GENERAL_PURPOSE_AGENT_TYPE`, and `normalizeAgentProfiles()` first registers built-in `general-purpose`, then built-in `Explore`, and finally overrides with user/project/plugin profiles.
- `apps/pixcode-cli/packages/bootstrap/src/subagents.ts` already loads user-level `~/.pixcode/agents`, project-level `.pixcode/agents`, and plugin `agents/*.md`, and retains the `general-purpose` / `Explore` reserved names.
- `apps/pixcode-cli/packages/contracts/src/tools/agent.ts` already has `run_in_background`, and its output includes both `completed` and `async_launched` states.

### Subagent runner

- The name `createExploreSubagentPort` in `apps/pixcode-cli/packages/core/src/subagent/runner.ts` is still somewhat old, but it is actually a profile-backed port.
- `launch()` decides whether to take `start()` or `run()` according to `runInBackground` or profile `background`.
- `start()` can already start directly in the background: it registers a `local_agent` task, returns `async_launched`, and after the child runtime finishes asynchronously calls `finalizeBackgroundCompletion()` / `finalizeBackgroundFailure()`.
- `run()` can already move foreground to background: after registering an `isBackgrounded=false` task, it races `runAgentToCompletion()` against `RuntimeTaskRegistry.waitForBackgroundRequest(agentId)`; if a background request is received, it immediately returns `async_launched`, and the same child completion promise continues completing in the background.
- `RuntimeTaskRegistry.requestBackground(id)` can already mark a non-terminal task as `isBackgrounded=true` and resolve waiters.
- What is currently missing is a timer that automatically triggers `requestBackground()` and lifecycle cleanup.

### Parent runtime notification

- In `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts`, `pendingBackgroundTaskNotifications` is a private in-memory array on `AgentRuntime`.
- In `apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts`, `enqueueParentNotification` merely does `push({ queuedAt, text, traceContext })`.
- The drain in `apps/pixcode-cli/packages/core/src/runtime/methods/background-notifications.ts` writes a notification into `messageHistory.addUser(...)` and persists it as `source: "background_task"`.
- `executeTurn()` and `runRegularTurnLoop()` call drain before an existing turn/request, so the "next explicit user input" or "the active turn's next model request" can see `<task-notification>`.
- If the parent turn has already finished/idled, there is currently no queue subscriber / wake scheduler, so completion stays only in the in-memory array and does not automatically generate the next parent model request.
- `ExecuteTurnOptions` already supports `inputVisibility: "model-only"` and `inputSource: "background_task"`, which can serve as the minimal implementation base for idle wake.

### Test Coverage Status

- `apps/pixcode-cli/packages/core/tests/subagent-explore.test.ts` already covers default `general-purpose`, background launch, and completion being drained in a "subsequent explicit turn".
- Existing background tests manually call `runtime.executeTurn("continue")` after a child task completes, so they do not cover "automatic wake after the parent turn has idled".
- Bash/goal continuation already has model-only turn related tests, whose assertion style can be reused to verify `inputVisibility` / `inputSource`.

## Gaps and Root Causes

P0 gaps:

- **Idle wake missing**: the current queue drains only inside an existing turn/request; after the parent main idles there is no queued command re-entry mechanism.
- **Queue too bare**: `pendingBackgroundTaskNotifications` is an array with no idempotency, claim, batch, or wake scheduled / skipped / drained state and logging.
- **Auto-background timer missing**: internal `requestBackground()` and the foreground race already exist, but there is no configuration-switch-controlled 120000ms timer, nor a boundary for cancelling the timer on completion/failure/cancellation.
- **Tests do not pin the shape**: existing tests verify only that a "subsequent explicit turn" consumes a notification, not that background completion automatically triggers a parent model request.
- **Usage statistics must preserve real values**: the current runner already aggregates `tool_uses` from child events, but test coverage must be added to prevent `tool_uses` in background metadata / notification from returning to 0.

Reference failure shape:

- The parent turn of `sess_bc1e9c8a-80a-4bda-a927-6fde7ec6dc4c` had already finished, the child session later completed normally and wrote output, but the parent session had no new model request and no `background_task` synthetic notice. This matches the root cause of "no one wakes after completion is enqueued".

## Solution

### 1. Runtime-Internal Background Notification Queue

Encapsulate `pendingBackgroundTaskNotifications: PendingBackgroundTaskNotification[]` as a runtime-internal queue API. P0 introduces no SQLite outbox and remains in-process runtime state.

The queue design reserves room from the start for multiple runtime task sources: this round first makes `local_agent` background subagents work end to end; the last phase then connects `local_bash` and `monitor_mcp` to the same queue/wake design. That is, the API and idempotency fields must not hard-code subagent, but implementation and acceptance in the first few phases are not held back by Bash/monitor.

Suggested data shape:

```ts
interface PendingBackgroundTaskNotification {
  id: string;
  taskId?: string;
  toolUseId?: string;
  source: "local_agent" | "local_bash" | "monitor_mcp";
  text: string;
  traceContext: TraceContext;
  queuedAt: Date;
}
```

Suggested API:

```ts
enqueueBackgroundTaskNotification(notification): "queued" | "duplicate";
drainBackgroundTaskNotificationsForActiveTurn(traceContext): PendingBackgroundTaskNotification[];
claimBackgroundTaskNotificationsForIdleWake(): PendingBackgroundTaskNotification[];
hasPendingBackgroundTaskNotifications(): boolean;
scheduleBackgroundTaskNotificationWake(reason): void;
```

Key constraints:

- Use `taskId + toolUseId + terminal status` or the notification `id` for idempotency, avoiding duplicate enqueue from completion/failure paths.
- Active turn drain and idle wake both consume from the same queue; idle wake must claim first, then start the model-only turn, avoiding pre-turn drain injecting again.
- Each time the outer runtime command drain is available, it synchronously forms a queue snapshot; if the next executable command is `task-notification`, it claims all same-priority `task-notification` entries in the snapshot at once and synthesizes one batch input in queuedAt/admission order: each text block of the persisted message is one notification, and this turn's input text (`TurnStarted.input`) is still joined by blank lines.
- A batch does not cross priority and does not absorb notifications enqueued after claim returns; it adds no microtask, debounce, or other wait window. Late results are left for the next **legitimate notification drain**: if the current outer batch produces a tool continuation, it can be merged by the existing active-loop drain into the same turn's next provider request; if the current request is directly terminal, the next outer drain claims it.
- Batching covers only the `task-notification` mode; `prompt`, `target-continuation`, and `subagent-message` retain their own consumption semantics. If a same-priority queue starts with a notification, same-mode items may be collected across other modes; if another mode is selected first, that command executes first.
- A whole batch persists only one `background_task` / `model-only` synthetic user message; each notification ledger input settles independently and jointly points to that message, avoiding cold hydration rebuilding one batch of results into multiple empty turns.
- No batch-specific metadata/schema is added. If every batch member has structured `originMeta`, the ordinary `BackgroundResultOriginMeta` continues to be reused: `backgroundSource/workId` takes the earliest-admission member as the display tracing anchor, and `title` is synthesized in admission order; at most the first three titles are shown, with remaining items appended as `· +N`. The persisted synthetic message and live turn must reuse the same synthesized object. If any member lacks structured metadata, nothing is reverse-parsed from `<task-notification>` text, and the whole batch keeps the no-`originMeta` compatibility path.
- If after claim the runtime is found active again, the batch must be returned to the head of the queue or the claim abandoned and rescheduled; a notification cannot be lost.
- Once a notification command is claimed, it is scheduled at-most-once: after provider/model terminal failure or stop, the command is not automatically re-enqueued, avoiding repeated wake-ups. At the same time, the whole batch's model-only synthetic input must finish persisting before the query; therefore failure/stop ends only this assistant/model turn, notification content remains in the transcript, and later legitimate input continues carrying that context. Bounded attempt retry inside the provider adapter belongs to the same query and is not equivalent to command redelivery.

### 2. Idle Wake Scheduler

Add a lightweight scheduler inside `AgentRuntime` rather than adding an app stdio protocol.

Trigger points:

- After `enqueueBackgroundTaskNotification()` successfully enqueues, call `scheduleBackgroundTaskNotificationWake("enqueue")`.
- After `finishActiveTurn()` clears the active turn, if the queue still has pending entries, call `scheduleBackgroundTaskNotificationWake("turn_finished")` again. This covers the race where "a notification arrives while the parent turn is still active, but the last model request has already ended".

Execution logic:

1. At the instant the scheduler/drain can truly execute, synchronously claim all eligible notifications at that time, without waiting for later results in the same tick and without setting a debounce.
2. If `activeTurn` exists, log debug/info and exit; wait for active drain or `finishActiveTurn()` to schedule again.
3. If there is no pending entry, no-op.
4. Claim the pending batch.
5. Call `executeTurn(batchText, undefined, { inputVisibility: "model-only", inputSource: "background_task", displayInput: "Background task completed", inputId: "background-task:<first-id>", traceContext })`.
6. The provider-visible latest user content of that turn is `<task-notification>`; the UI-facing snapshot should not add a real user bubble.

Notes:

- Do not additionally insert real user text such as "continue" / "please continue".
- Do not go through `recordExternalUserPrompt`, avoiding misrecording background completion as user input.
- The wake turn still uses the existing model request / tool loop / persistence / event path, so the main agent can continue calling tools or replying to the user.

### 3. Completion Enqueue Changes

`finalizeBackgroundCompletion()` / `finalizeBackgroundFailure()` continue to be responsible for:

- Writing `metadata.json` / `output.txt` / `task.output` / transcript artifacts.
- Updating `RuntimeTaskRegistry` terminal state, `notified: true`, and usage.
- Emitting events such as `SubagentStopped` / `BackgroundTaskCompleted`.

But when delivering a notification, switch to calling the queue API:

- `source: "local_agent"`.
- `id` uses the task/agent id plus terminal status to ensure idempotency.
- `taskId` uses `agentId` / backgroundTaskId.
- `toolUseId` uses the parent tool call id.
- `text` continues to be generated by `formatTaskNotification()`, keeping the user-like `<task-notification>`.

### 4. Foreground Subagent Auto-Background Timer

Add a timer on the existing foreground `run()` path, without restarting the child and without changing the `start()` direct-background path.

Configuration suggestion:

- `AgentRuntimeConfig.subagents.autoBackgroundMs?: number`.
- Default `0` or `undefined`, i.e. off.
- Mapped from bootstrap configuration: when the switch is on, set `120000`; later, if there is a product beta flag, connect the same field.
- Tests may pass a short threshold directly.

Lifecycle:

- After foreground `run()` registers a task, if `autoBackgroundMs > 0`, start the timer.
- When the timer expires, it calls only `registry.requestBackground(lifecycle.agentId)`.
- Clean up the timer after completion, failure, abort, and manual backgrounding.
- After the timer triggers, the foreground race takes the existing `waitForBackgroundRequest()` branch, returns `async_launched`, and the child completion promise continues to finalize in the background.

### 5. Logging and Troubleshooting Surface

Logging uses the runtime/core logger:

- `info`: notification queued, idle wake started/completed, auto-background triggered. These are low-frequency lifecycle events.
- `debug`: wake skipped because active/no pending, duplicate ignored, batch size, and other troubleshooting details.
- `warn`: wake turn startup failure, requeue needed after claim, timer triggered but the task does not exist or is already terminal.

Do not log every streaming chunk / tool delta as info.

## Implementation Steps

1. **Refactor the queue boundary**
   - Extract the id/source/task metadata of `PendingBackgroundTaskNotification`.
   - Converge `pendingBackgroundTaskNotifications.push/splice` into the queue API.
   - First keep active turn drain behavior unchanged, and use tests to prove an explicit subsequent turn can still see the notification.

2. **Add idle wake**
   - Schedule wake after enqueue and `finishActiveTurn()`.
   - Wake enters the existing loop through `executeTurn(..., { inputVisibility: "model-only", inputSource: "background_task" })`.
   - Add race protection: no wake while active, no-op after pending is consumed by active drain, and requeue possible on active conflict after claim.

3. **Add auto-background**
   - Add the `subagents.autoBackgroundMs` configuration field.
   - Register/clean up the timer in foreground `run()`.
   - The timer calls only `RuntimeTaskRegistry.requestBackground()`, reusing the existing foreground-to-background race.

4. **Add usage regression protection**
   - Ensure background completion's `totalToolUseCount`, event payload, metadata, and `<usage><tool_uses>` come from real child runtime event aggregation.
   - Add a unit test for "the child has multiple tool results, and background notification usage is not 0".

5. **Add tests**
   - Idle wake: start `Agent(run_in_background=true)`, release the child after the parent turn finishes, and assert that a 3rd/4th parent model request automatically appears and contains `<task-notification>`.
   - Active drain: completion occurs during an active turn; assert that the same turn's next request consumes the notification and the idle scheduler no-ops.
   - No duplicate: repeatedly enqueueing the same completion injects it only once.
   - Model-only persistence: the persisted message has `source === "background_task"` and `visibility === "model-only"`, and the UI shows no real user bubble.
   - Auto-background: a fake timer / short threshold triggers a foreground Agent to return `async_launched`, and after child completion the notification wakes.
   - Default off: when `autoBackgroundMs` is not configured, a foreground Agent does not automatically background.

6. **Last phase: unify other background runtime tasks**
   - The goal is, after the subagent background path is stable, to bring `local_bash` / `monitor_mcp` into the same queue/wake mechanism.
   - `local_bash` already has a `BackgroundTaskTracker` completion enqueue base; this phase first lets it reuse the new claim / idle wake / idempotent queue and does not rush to change the provider-visible XML shape.
   - `monitor_mcp` first needs confirmation of the current runtime task source and completion entry point; only after the entry point is clear is it connected to the same source metadata.
   - This phase's design constraint is: the queue API, source metadata, dedupe key, and wake scheduler can carry `local_agent` / `local_bash` / `monitor_mcp` from the start, but implementation order still puts `local_agent` first.
   - Full convergence of the Bash / monitor provider-visible XML shape is evaluated as a later subsection within this phase and does not block the preceding subagent background acceptance.

## Acceptance Criteria

- The parent turn of `Agent(run_in_background=true)` can first finish successfully; after the child task completes, the parent runtime automatically initiates a model-only continuation request without further user input.
- The auto-wake provider-visible request contains a user-role `<task-notification>`, with no `<system-reminder>` wrapper and no additional real user text.
- The session store shows a synthetic notice with `source: "background_task"`; the UI-facing projection does not render it as a user-sent message.
- A foreground subagent moves to the background on timeout only when configuration enables it; default behavior is unchanged.
- The tool result returned after auto-background is still `async_launched`, and after completion it follows the same completion notification/wake path.
- `general-purpose` remains the default agent, and `Explore` does not become the default.
- `pnpm lint` and `pnpm typecheck` pass; if there are pre-existing environment failures, the specific failing files and reasons must be stated in the submission notes.

## Risks

- **Reentrancy risk**: a wake turn cannot start while an active turn has not ended, otherwise it breaks the turn state machine. It must be controlled by both `activeTurn` and `finishActiveTurn()` guards.
- **Duplicate injection risk**: after active drain and idle wake share a queue, claim/drain must have atomic semantics.
- **User input pollution risk**: background wake cannot take the ordinary user prompt persistence path and cannot generate a real user bubble.
- **Retry/loss boundary risk**: only bounded provider attempt retries inside the same query are allowed; terminal failure/stop does not re-enqueue an already-claimed command, but the batch input persisted before the query must be retained, and later requests must be verified to neither lose content nor inject repeatedly.
- **Mobile/remote risk**: this round touches only pixcode-cli runtime internals; if app/service idle wake is later connected to a remote-control chain, a separate spec must explain the desktop continuous and web-remote replayable boundaries.
