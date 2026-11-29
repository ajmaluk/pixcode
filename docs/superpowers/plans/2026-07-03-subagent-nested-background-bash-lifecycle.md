# Subagent Nested Background Bash Lifecycle Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers: executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Detachment BG06: Background interior launch background Bash, which belongs to child runtime clairup lifecycle, non-restored child model loop, and does not replace parents Agent result.

**Architecture:** Not Global `agentId -> task` owner routing. PixCode It's passed. main/child `AgentRuntime` Segregation solves the problem of runtime strings; This plan only increases in child runtime terminal/sealed background notification policy, subagent-scope Bash maximum run time and cancel cleanup. parent/main background Agent, parent Bash, goal defer/wake The main link remains as it is.

**Tech Stack:** TypeScript, `AgentRuntime`, `ToolExecutor`, `RuntimeTaskRegistry`, `ExecutionPort`, Vitest, desktop conversation E2E replay.

## Global Constraints

- Update the spec / matrix first, then achieve the code; BG06 Semantics must begin with. `deferred` Replaced with a new accypted baseary.
- No environmental variables, identifiers, notes or provider-visible The case.
- Do not realize global gramp, do not add to Bashir for routing parent/main Visible owner fields; Runtime isolation is routing the border.
- Do not write finished parent(s) Agent output.
- No, no, no, no, no. Agent notification.
- No change. parent-level background Agent / Bash / Workflow's notification made.
- Bash Single `output-file` provider surface; stdout/stderr Repression is the need for independence.
- Don't change your phone. `web-remote-replayable` Semantics; This plan covers only the issuetop continuous/core runtime.
- (a) Not automatically submitted; Only when the user explicitly requests submission `git commit`.

---

## Current Facts

- Child runtime is independent `AgentRuntime`Yes. `apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts` .
- Bash background tracking by `apps/pixcode-cli/packages/core/src/tool/executor/background-tasks.ts` Responsible; Teminal will try after `<task-notification>`.
- ♪ Runtimecommand queue ♪ `apps/pixcode-cli/packages/core/src/runtime/methods/runtime-command-queue.ts` Medium consumption `task-notification`, the current round will be implemented directly `executeTurnCommand(...)`.
- `RuntimeTaskRegistry` Recordable `local_bash` / `local_agent` / `local_workflow` But no own lifecycle status.
- Current BG06 Document still `deferred`, and left the old misunderstanding in the text: "child consumption Bash nonification before finalization Agent result". This plan first amends the semantics of the document.

## Target Semantics

### Expected

- After the first round, Agent You can finish and send the only one to main Agent `<task-notification>`.
- Child runtime continues to be tracked by Child runtime/ export adapter if there is a background Bash running inside.
- After child runtime was secured, the only thing that we could do was:
  - Update Child `RuntimeTaskRegistry` (a) Terminal status;
  - Write output artifact;
  - Let's go. child/parent If there is support for the current event,
  - Clear tracker / timer / process state.
- After child runtime was secured, Ned Bash did not:
  - No, enquee. provider-visible child `<task-notification>` model turn;
  - No drive Child `executeTurnCommand(...)`;
  - Do not re-send Agent result;
  - Don't let me go in there waiting for you.
- subagent-scope (b) Maximum running time in background Bash; Default `3_600_000ms` Overtime. kill/cancel And drop technical cleanup.
- If subagent owner is explicitly cancelled/kill, the background Bash still running inside of Child Runtime should be cancelled.

### Non-goals

- Do not allow subagent to wait until finished Bash before returning to Main.
- Not allow the presence of a new Bash result in a parent Agent Output.
- Does not extend the scope of unsuppleted technical resource / human background controls.
- Do not include WorkFlow BG06; Workflow has access to the background registry, but output independently.

---

## File Map

### Documentation

- Modify: `docs/conversation-session-case-catalog.md`
  - Update BG06 From `deferred` To new accepted/pruned wording.
- Modify: `docs/testing/conversation-session-background-e2e-coverage-matrix.md`
  - Updated base base base and BG06 accepted case.
- Modify: `docs/testing/conversation-session-e2e-coverage-matrix.md`
  - Update BG06 Covers the state.
- Create later: `packages/desktop/test/e2e/conversation-session/manual-review/pending/conversation-session-background-nested-bash.test.ts`
  - Writing only in Case 5; Pre-core behavior does not change until it stabilizes.

### Runtime / Tool Executor

- Modify: `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts`
  - Increase runtime-local sealed state.
  - Here. `createToolExecutor(...)` Importing non-compliance and subagent Bash timeout config.
- Modify: `apps/pixcode-cli/packages/core/src/runtime/internal.ts`
  - Extension `AgentRuntimeInternal` Field/method type.
- Modify: `apps/pixcode-cli/packages/core/src/runtime/types.ts`
  - Add internal runtime config: `subagents.backgroundBashMaxMs?: number`.
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/background-notifications.ts`
  - Increase `sealBackgroundTaskNotifications(...)` And policy judgment is for helper.
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts`
  - child `executeTurn(...)` After the end of the sealchild runtime.
  - # Child turn by # abort/cancel , cancel running background Bash.
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/index.ts`
  - Installs a new runtime method.
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/types.ts`
  - Increase `shouldEnqueueBackgroundTaskNotification` and `subagentBackgroundBashMaxMs` deps.
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/impl.ts`
  - Sends new deps.
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/background-tasks.ts`
  - Pre-inspect non-action policy; Sealed Child Bash only metallerical cleanup, mark notified.
  - Yes. subagent-scope Bash background task installs maximum running timer.
  - clear timer in `stopTracking()`.

### Tests

- Modify: `apps/pixcode-cli/packages/core/tests/runtime-tool-loop.test.ts`
  - core runtime policy tests.
- Modify: `apps/pixcode-cli/packages/core/tests/subagent-background.test.ts`
  - If you want to use the word "sudden" or "silent" or "silent" or "silent" or "silent."
- Modify or add: `packages/desktop/test/e2e/conversation-session/background/conversation-session-background.test.ts`
  - Only after the adoption of the Manual Report will it be incorporated into the official spec or the existing BG spec.

---

## Phase 0: Spec and Matrix First

**Files:**

- Modify: `docs/conversation-session-case-catalog.md`
- Modify: `docs/testing/conversation-session-background-e2e-coverage-matrix.md`
- Modify: `docs/testing/conversation-session-e2e-coverage-matrix.md`

**Interfaces:**

- Consumes: Current BG06 deferred document.
- Produces: New BG06 Acceded security condition for subsequent testes and realization.

- [x] **Step 1: Update BG06 catalog wording**

Replace BG06 expectation with:

```markdown
| BG06 | background sub-agent starts internally background Bash | sub-Bash is completed after child runtime sealed | subagentRuntimeBackgroundTaskCleanup | background subagent can complete and notify parent after the first round of child turn; child internal background Bash completion only updates child runtime task/artifact/event cleanup, no longer drives child model turn, does not write back parent Agent output, and does not reissue parent notification | accepted |
```

- [x] **Step 2: Update background coverage matrix boundary**

Change `Nested background` decision to:

```markdown
| Nested background | accepted as cleanup-only child lifecycle | child runtime inner background Bash terminal cleanup, timeout, cancel cleanup | nested Bash result write back parent Agent output; main/goal wait nested Bash | runtime-local queue design + owner-scoped lifecycle semantics |
```

- [x] **Step 3: Update BG06 accepted case**

Use this BG06 row:

```markdown
| BG06 | Start background Bash within background subagent; subagent's first child turn has been completed | Child Bash completed or timed out | parent only received one Agent completion notification; child Bash terminal no longer triggers child provider request; child registry/event/artifact terminal cleanup completed; UI does not appear parent fake-running | core runtime tests + manual/replay E2E parent surface | planned |
```

- [x] **Step 4: Run docs sanity check**

Run:

```bash
rg -n "BG06|Nested background|subagentRuntimeBackgroundTaskCleanup|deferred" docs/conversation-session-case-catalog.md docs/testing/conversation-session-background-e2e-coverage-matrix.md docs/testing/conversation-session-e2e-coverage-matrix.md
```

Expected:

- BG06 Do not describe "wait Child Bash" and write back to the end Agent result".
- BG06 It could still be. `planned` But it can't continue to be old `deferred` Semantics.

**Phase 0 exit criteria:**

- BG06 The semantics of the product are clearly expressed as cleanup-only child lifecycle.
- No code change.

---

## Phase 1: Runtime-local Sealed Notification Policy

**Files:**

- Modify: `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/internal.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/background-notifications.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/index.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/types.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/impl.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/background-tasks.ts`
- Test: `apps/pixcode-cli/packages/core/tests/runtime-tool-loop.test.ts`

**Interfaces:**

- Produces:
  - `AgentRuntime.sealBackgroundTaskNotifications(input: { reason: "subagent_terminal" | "subagent_cancelled"; traceContext?: TraceContext }): void`
  - `ToolExecutorOptions.shouldEnqueueBackgroundTaskNotification?: (input: BackgroundTaskNotificationPolicyInput) => boolean`
  - `BackgroundTaskNotificationPolicyInput = { taskId: string; toolName: string; status: string; runtimeScope: ToolRuntimeScope; traceContext: TraceContext }`
- Consumes:
  - Existing `RuntimeTaskRegistry` terminal update.
  - Existing `enqueueBackgroundTaskNotification` sync command enqueue.

- [x] **Step 1: Write failing test for sealed subagent runtime**

Add a focused test in `runtime-tool-loop.test.ts`:

```ts
it("does not wake a sealed subagent runtime for background Bash completion", async () => {
  const sessionId = createSessionId("sealed-subagent-background-bash");
  const eventStore = createTestSessionEventStore();
  const sessionStore = new RecordingSessionStore();
  const startedAt = new Date(0);
  const completedAt = new Date(1);
  let modelCallCount = 0;
  let backgroundCompleted = false;

  const executionPort: ExecutionPort = {
    async run() {
      throw new Error("run should not be called for explicit background Bash");
    },
    async start() {
      return {
        taskId: "child_bash_bg",
        status: "running",
        startedAt,
        outputPath: "/tmp/child-bash.log",
      };
    },
    async getBackgroundTask(taskId) {
      if (!backgroundCompleted) {
        return { taskId, status: "running", startedAt, outputPath: "/tmp/child-bash.log" };
      }
      return {
        taskId,
        status: "completed",
        startedAt,
        completedAt,
        outputPath: "/tmp/child-bash.log",
        result: {
          status: "completed",
          exitCode: 0,
          stdout: { text: "done", bytes: 4, truncated: false },
          stderr: { text: "", bytes: 0, truncated: false },
          durationMs: 1,
          timedOut: false,
          cancelled: false,
          startedAt,
          completedAt,
        },
      };
    },
  };

  const runtime = new AgentRuntime(
    sessionId,
    {
      mode: "yolo",
      taskType: "subagent_child",
      workingDirectory: "/tmp/pixcode-sealed-subagent-bg-bash",
    },
    {
      ...mcsCapableModelConnectionDeps(),
      eventStore,
      executionPort,
      modelAdapter: {
        async generateText(request: any) {
          modelCallCount += 1;
          if (modelCallCount === 1) {
            return {
              finishReason: "tool-calls",
              model: request.model,
              providerMetadata: undefined,
              text: "",
              toolCalls: [
                {
                  id: "bash-bg",
                  name: "Bash",
                  input: {
                    command: "node long-running.js",
                    description: "child long task",
                    run_in_background: true,
                  },
                },
              ],
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            };
          }
          return {
            finishReason: "stop",
            model: request.model,
            providerMetadata: undefined,
            text: "child launched background bash",
            usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          };
        },
      } as never,
      sessionStore,
    },
  );

  await runtime.executeTurn("start child background bash");
  runtime.sealBackgroundTaskNotifications({ reason: "subagent_terminal" });

  backgroundCompleted = true;
  await waitForCondition(async () => {
    const projection = await runtime.getProjection();
    return projection.backgroundTasks.some(
      (task) => task.taskId === "child_bash_bg" && task.status === "completed",
    );
  });

  expect(modelCallCount).toBe(2);
  const persisted = await sessionStore.messages({ sessionID: sessionId });
  expect(JSON.stringify(persisted)).not.toContain("<task-notification>");
});
```

Expected before implementation: fails because sealed method does not exist and/or notification still wakes model.

- [x] **Step 2: Add runtime sealed state**

Add private state to `AgentRuntime`:

```ts
private backgroundTaskNotificationsSealed = false;
private backgroundTaskNotificationSealReason?: "subagent_terminal" | "subagent_cancelled";
```

Add corresponding fields to `AgentRuntimeInternal`.

- [x] **Step 3: Add seal method in background-notifications**

In `runtime/methods/background-notifications.ts`, add:

```ts
export function sealBackgroundTaskNotifications(
  this: AgentRuntimeInternal,
  input: {
    reason: "subagent_terminal" | "subagent_cancelled";
    traceContext?: TraceContext;
  },
): void {
  if (this.config.taskType !== "subagent_child") return;
  this.backgroundTaskNotificationsSealed = true;
  this.backgroundTaskNotificationSealReason = input.reason;
  this.logger?.info?.("Subagent runtime background task notifications sealed", {
    ...traceContextToLogContext(input.traceContext ?? this.rootTraceContext),
    event: "runtime.background_task_notifications.sealed",
    module: "core.runtime",
    reason: input.reason,
  });
}
```

- [x] **Step 4: Add notification policy input**

In `tool/executor/types.ts`, add:

```ts
export interface BackgroundTaskNotificationPolicyInput {
  runtimeScope: ToolRuntimeScope;
  status: string;
  taskId: string;
  toolName: string;
  traceContext: TraceContext;
}

export type ShouldEnqueueBackgroundTaskNotification = (
  input: BackgroundTaskNotificationPolicyInput,
) => boolean;
```

Add `shouldEnqueueBackgroundTaskNotification?: ShouldEnqueueBackgroundTaskNotification` to options and deps.

- [x] **Step 5: Wire runtime policy into ToolExecutor**

In `agent-runtime.ts`, pass:

```ts
shouldEnqueueBackgroundTaskNotification: (input) => {
  if (this.config.taskType !== "subagent_child") return true;
  if (!this.backgroundTaskNotificationsSealed) return true;
  if (input.toolName !== "Bash") return true;
  this.logger?.info?.("Suppressed sealed subagent background Bash notification", {
    ...traceContextToLogContext(input.traceContext),
    event: "runtime.background_task_notification.suppressed",
    module: "core.runtime",
    reason: this.backgroundTaskNotificationSealReason,
    taskId: input.taskId,
    taskStatus: input.status,
    toolName: input.toolName,
  });
  return false;
},
```

- [x] **Step 6: Check policy before enqueue**

In `BackgroundTaskTracker.maybeEnqueueBackgroundTaskNotification(...)`, before formatting/enqueue:

```ts
if (
  this.deps.shouldEnqueueBackgroundTaskNotification?.({
    runtimeScope: this.deps.runtimeScope,
    status,
    taskId,
    toolName: toolCall.name,
    traceContext,
  }) === false
) {
  this.deps.logger?.info?.("Background task notification suppressed by runtime policy", {
    ...traceContextToLogContext(traceContext),
    event: "background_task.notification.suppressed",
    module: "core.tool.executor",
    taskId,
    taskStatus: status,
    toolName: toolCall.name,
  });
  return;
}
```

Do not call `markRuntimeBackgroundTaskNotified(...)` when policy suppresses notification.

- [x] **Step 7: Install method**

In `runtime/methods/index.ts`, install:

```ts
proto.sealBackgroundTaskNotifications = sealBackgroundTaskNotifications;
```

Add the method to the public `AgentRuntime` interface if TypeScript requires `childRuntime.sealBackgroundTaskNotifications(...)` later.

- [x] **Step 8: Run focused test**

Run:

```bash
../../node_modules/.bin/vitest run packages/core/tests/runtime-tool-loop.test.ts -t "sealed subagent runtime|background Bash"
```

Expected:

- New sealed test passes.
- Existing parent background Bash wake tests still pass.

**Phase 1 exit criteria:**

- Sealed subagent runtime suppresses nested Bash provider/model notification.
- Parent/main runtime still wakes for normal background Bash.
- Terminal registry/event cleanup still happens for nested Bash.

---

## Phase 2: Seal Child Runtime When Subagent Turn Ends

**Files:**

- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts`
- Test: `apps/pixcode-cli/packages/core/tests/subagent-background.test.ts`
- Test: `apps/pixcode-cli/packages/core/tests/runtime-tool-loop.test.ts`

**Interfaces:**

- Consumes: `AgentRuntime.sealBackgroundTaskNotifications(...)` from Phase 1.
- Produces: child runtime is sealed after the initial subagent turn returns or throws.

- [x] **Step 1: Write failing subagent integration test**

Add a test that uses a real `createDefaultSubagentPort` path when practical:

```ts
it("seals child runtime after subagent turn completion", async () => {
  // Arrange a parent runtime whose Agent tool starts a child runtime.
  // Child model: first request starts Bash(run_in_background=true), then stops.
  // Background Bash completion occurs after child stop.
  // Assert parent receives only the Agent completion notification and child does not issue a later model request.
});
```

If existing harness cannot easily expose child model call counts, keep this as a `runtime-tool-loop.test.ts` child-runtime unit and add the direct wiring test in Phase 5 E2E.

- [x] **Step 2: Wrap child executeTurn with finally**

In `createDefaultSubagentPort(...).runExploreAgent`, replace direct return:

```ts
return childRuntime.executeTurn(request.prompt, undefined, {
  abortSignal: options?.signal,
  traceContext: request.traceContext,
});
```

with:

```ts
try {
  return await childRuntime.executeTurn(request.prompt, undefined, {
    abortSignal: options?.signal,
    traceContext: request.traceContext,
  });
} finally {
  childRuntime.sealBackgroundTaskNotifications({
    reason: options?.signal?.aborted ? "subagent_cancelled" : "subagent_terminal",
    traceContext: request.traceContext,
  });
}
```

- [x] **Step 3: Keep parent notification unchanged**

Verify no change to:

- `finalizeBackgroundCompletion(...)`
- `finalizeBackgroundFailure(...)`
- `enqueueParentTaskNotification(...)`

Parent Agent completion remains the only parent-level notification.

- [x] **Step 4: Run focused tests**

Run:

```bash
../../node_modules/.bin/vitest run packages/core/tests/subagent-background.test.ts packages/core/tests/runtime-tool-loop.test.ts -t "background|sealed|subagent"
```

Expected:

- Existing background subagent tests pass.
- Existing parent notification tests pass.
- New sealed child behavior passes.

**Phase 2 exit criteria:**

- A completed child runtime cannot be reawakened into a model turn by later nested Bash completion.
- Parent/main Agent output and notification behavior are unchanged.

---

## Phase 3: Subagent-scope Background Bash Max Runtime

**Files:**

- Modify: `apps/pixcode-cli/packages/core/src/runtime/types.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/types.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/impl.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/background-tasks.ts`
- Test: `apps/pixcode-cli/packages/core/tests/runtime-tool-loop.test.ts`

**Interfaces:**

- Produces:
  - `AgentRuntimeConfig.subagents?.backgroundBashMaxMs?: number`
  - `ToolExecutorDeps.subagentBackgroundBashMaxMs?: number`
- Consumes:
  - `ExecutionPort.cancelBackgroundTask(taskId)`.

- [x] **Step 1: Write failing timeout test**

Add:

```ts
it("cancels subagent background Bash after the subagent max runtime", async () => {
  vi.useFakeTimers();
  try {
    const sessionId = createSessionId("subagent-background-bash-timeout");
    const eventStore = createTestSessionEventStore();
    const sessionStore = new RecordingSessionStore();
    const startedAt = new Date(0);
    const cancelled: string[] = [];

    const executionPort: ExecutionPort = {
      async run() {
        throw new Error("run should not be called");
      },
      async start() {
        return { taskId: "child_bash_timeout", status: "running", startedAt };
      },
      async getBackgroundTask(taskId) {
        return { taskId, status: "running", startedAt };
      },
      async cancelBackgroundTask(taskId) {
        cancelled.push(taskId);
        return {
          taskId,
          status: "cancelled",
          startedAt,
          completedAt: new Date(10),
        };
      },
    };

    const runtime = new AgentRuntime(
      sessionId,
      {
        mode: "yolo",
        taskType: "subagent_child",
        subagents: { backgroundBashMaxMs: 10 },
        workingDirectory: "/tmp/pixcode-subagent-bash-timeout",
      },
      {
        ...mcsCapableModelConnectionDeps(),
        eventStore,
        executionPort,
        modelAdapter: {
          async generateText(request: any) {
            modelCallCount += 1;
            if (modelCallCount === 1) {
              return {
                finishReason: "tool-calls",
                model: request.model,
                providerMetadata: undefined,
                text: "",
                toolCalls: [
                  {
                    id: "bash-bg",
                    name: "Bash",
                    input: {
                      command: "node long-running.js",
                      description: "child long task",
                      run_in_background: true,
                    },
                  },
                ],
                usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
              };
            }
            return {
              finishReason: "stop",
              model: request.model,
              providerMetadata: undefined,
              text: "child launched background bash",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            };
          },
        } as never,
        sessionStore,
      },
    );

    await runtime.executeTurn("launch child bash");
    await vi.advanceTimersByTimeAsync(10);

    expect(cancelled).toEqual(["child_bash_timeout"]);
  } finally {
    vi.useRealTimers();
  }
});
```

- [x] **Step 2: Add config**

In `AgentRuntimeConfig.subagents`, add:

```ts
backgroundBashMaxMs?: number;
```

Do not expose CLI/user config in this phase unless existing runtime config plumbing requires it for tests.

- [x] **Step 3: Pass config into child runtime**

In `subagent.ts`, when constructing child runtime:

```ts
subagents: {
  enabled: false,
  backgroundBashMaxMs: this.config.subagents?.backgroundBashMaxMs,
},
```

If undefined, child runtime uses default.

- [x] **Step 4: Pass timeout into ToolExecutor deps**

In `agent-runtime.ts`:

```ts
subagentBackgroundBashMaxMs:
  this.config.taskType === "subagent_child"
    ? normalizeSubagentBackgroundBashMaxMs(this.config.subagents?.backgroundBashMaxMs)
    : undefined,
```

Add helper:

```ts
const DEFAULT_SUBAGENT_BACKGROUND_BASH_MAX_MS = 3_600_000;

function normalizeSubagentBackgroundBashMaxMs(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return DEFAULT_SUBAGENT_BACKGROUND_BASH_MAX_MS;
  }
  return Math.trunc(value);
}
```

- [x] **Step 5: Start timeout in BackgroundTaskTracker**

In `trackBackgroundTask(...)`, after background task registration and before poll/wait:

```ts
let maxRuntimeTimer: ReturnType<typeof setTimeout> | undefined;

if (
  toolCall.name === "Bash" &&
  this.deps.runtimeScope === "subagent" &&
  this.deps.subagentBackgroundBashMaxMs !== undefined
) {
  maxRuntimeTimer = setTimeout(() => {
    this.deps.logger?.warn("Subagent background Bash exceeded max runtime; cancelling", {
      ...traceContextToLogContext(traceContext),
      event: "background_task.subagent_bash.max_runtime_exceeded",
      module: "core.tool.executor",
      taskId,
      toolName: toolCall.name,
    });
    void this.deps.executionPort?.cancelBackgroundTask?.(taskId);
  }, this.deps.subagentBackgroundBashMaxMs);
  maxRuntimeTimer.unref?.();
}
```

In `stopTracking()`:

```ts
if (maxRuntimeTimer) clearTimeout(maxRuntimeTimer);
maxRuntimeTimer = undefined;
```

- [x] **Step 6: Run focused timeout tests**

Run:

```bash
../../node_modules/.bin/vitest run packages/core/tests/runtime-tool-loop.test.ts -t "subagent background Bash|max runtime|background Bash"
```

Expected:

- Timeout test passes.
- Existing background Bash tests still pass.

**Phase 3 exit criteria:**

- subagent-scope background Bash cannot run forever by default.
- Main runtime background Bash does not get the subagent max-runtime timer.
- No external-product keyword introduced.

---

## Phase 4: Cancel Running Child Background Bash on Subagent Cancellation

**Files:**

- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/background.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/index.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/internal.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts`
- Test: `apps/pixcode-cli/packages/core/tests/runtime-tool-loop.test.ts`

**Interfaces:**

- Produces:
  - `AgentRuntime.cancelRunningRuntimeBackgroundTasks(input: { reason: "subagent_cancelled"; traceContext?: TraceContext }): Promise<void>`
- Consumes:
  - `runtimeTaskRegistry.all()`
  - `executionPort.cancelBackgroundTask(taskId)`

- [x] **Step 1: Write failing cancellation test**

Add:

```ts
it("cancels running subagent background Bash tasks when the subagent turn is cancelled", async () => {
  const runtimeTaskRegistry = new InMemoryRuntimeTaskRegistry();
  const cancelled: string[] = [];
  const runtime = new AgentRuntime(
    createSessionId("subagent-background-bash-cancel-cleanup"),
    { mode: "yolo", taskType: "subagent_child", workingDirectory: "/tmp/pixcode-child-cancel" },
    {
      ...mcsCapableModelConnectionDeps(),
      eventStore: createTestSessionEventStore(),
      executionPort: {
        async run() {
          throw new Error("not used");
        },
        async cancelBackgroundTask(taskId) {
          cancelled.push(taskId);
          return { taskId, status: "cancelled", startedAt: new Date(0), completedAt: new Date(1) };
        },
      },
      modelAdapter: {
        async generateText(request: any) {
          return {
            finishReason: "stop",
            model: request.model,
            providerMetadata: undefined,
            text: "done",
            usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          };
        },
      } as never,
      runtimeTaskRegistry,
      sessionStore: new RecordingSessionStore(),
    },
  );

  runtimeTaskRegistry.register({
    agentId: "child_bash_cancel",
    agentType: "local_bash",
    description: "child bash",
    isBackgrounded: true,
    startedAt: new Date(0),
    status: "running",
    taskId: "child_bash_cancel",
    taskType: "local_bash",
    type: "local_bash",
  });

  await runtime.cancelRunningRuntimeBackgroundTasks({
    reason: "subagent_cancelled",
  });

  expect(cancelled).toEqual(["child_bash_cancel"]);
});
```

- [x] **Step 2: Implement runtime cancellation helper**

In `runtime/methods/background.ts`, add:

```ts
export async function cancelRunningRuntimeBackgroundTasks(
  this: AgentRuntimeInternal,
  input: { reason: "subagent_cancelled"; traceContext?: TraceContext },
): Promise<void> {
  if (this.config.taskType !== "subagent_child") return;
  const traceContext = input.traceContext ?? this.rootTraceContext;
  const tasks = Object.values(this.runtimeTaskRegistry.all()).filter(
    (task) =>
      task.type === "local_bash" && task.isBackgrounded === true && task.status === "running",
  );

  for (const task of tasks) {
    this.logger?.info?.("Cancelling subagent background task during runtime cleanup", {
      ...traceContextToLogContext(traceContext),
      event: "runtime.background_task.cleanup_cancel",
      module: "core.runtime",
      reason: input.reason,
      taskId: task.taskId,
    });
    await this.cancelBackgroundTask(task.taskId, { traceContext });
  }
}
```

- [x] **Step 3: Wire cancellation on aborted child turn**

In `subagent.ts`, extend the `finally` from Phase 2:

```ts
const cancelled = options?.signal?.aborted === true;
try {
  return await childRuntime.executeTurn(...);
} finally {
  childRuntime.sealBackgroundTaskNotifications({
    reason: cancelled ? "subagent_cancelled" : "subagent_terminal",
    traceContext: request.traceContext,
  });
  if (cancelled) {
    await childRuntime.cancelRunningRuntimeBackgroundTasks({
      reason: "subagent_cancelled",
      traceContext: request.traceContext,
    });
  }
}
```

- [x] **Step 4: Run focused cancellation tests**

Run:

```bash
../../node_modules/.bin/vitest run packages/core/tests/runtime-tool-loop.test.ts packages/core/tests/subagent-background.test.ts -t "cancel|background Bash|subagent"
```

Expected:

- Cancellation helper cancels running child background Bash.
- Normal completed child runtime does not cancel nested Bash; it relies on terminal cleanup/timeout.

**Phase 4 exit criteria:**

- Explicit subagent cancellation does not leave detached child Bash orphaned.
- Completed subagent still allows child Bash to finish cleanup-only.

---

## Phase 5: BG06 E2E Manual Review and Promotion

**Files:**

- Modify: `packages/desktop/test/e2e/conversation-session/background/conversation-session-background.test.ts`
- Modify: `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-background.json`
- Modify: `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-background.json`
- Modify after promotion: `docs/testing/conversation-session-background-e2e-coverage-matrix.md`
- Modify after promotion: `docs/testing/conversation-session-e2e-coverage-matrix.md`

**Interfaces:**

- Consumes: core runtime behavior from Phases 1-4.
- Produces: replayable BG06 parent-surface proof.

- [x] **Step 1: Write replay E2E spec**

Spec should drive:

```text
E2E_BACKGROUND_NESTED_BASH:
1. main launches Agent(run_in_background=true)
2. child Agent starts Bash(run_in_background=true)
3. child Agent ends its first turn
4. parent receives exactly one Agent completion notification
5. child Bash later completes
  6. parent does not receive a second Agent notification and does not show fake-running
```

Assertions:

- parent model request contains Agent launch result.
- parent later model request contains exactly one Agent `<task-notification>`.
- no later parent request contains nested Bash `<task-notification>`.
- UI visible user messages do not include `<task-notification>`.
- session returns idle after parent Agent notification.
- child model-io does not contain nested Bash `<task-notification>` after child runtime is sealed.

- [x] **Step 2: Run fixture validation**

Run:

```bash
python -m json.tool packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-background.json >/dev/null
python -m json.tool packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-background.json >/dev/null
pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/background/conversation-session-background.test.ts
```

Expected:

- Fixture JSON is valid.
- Fixture contract includes the new BG06 requests.

- [x] **Step 3: Reuse existing background suite instead of promotion**

BG06 is part of the same accepted background surface as BG01-BG03/BG07, so it was added directly to the existing formal background replay suite instead of creating and promoting a separate manual-review spec.

- [x] **Step 4: Fill fixture contract**

Classify requests:

```text
main: Agent launch request
main: parent Agent completion notification request
ignore: title generation
ignore or synthetic: child-internal provider requests if the spec only asserts parent surface
```

Case-specific responses were added only to the existing background case-local fixture.

- [x] **Step 5: Verify fixture and replay**

Run:

```bash
pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/background/conversation-session-background.test.ts

E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json,packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-background.json \
  pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/background/conversation-session-background.test.ts'

pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/background/conversation-session-background.test.ts'
```

Expected:

- Fixture check passes.
- Replay passes with only common + case-local fixture.
- Default replay passes.

**Phase 5 exit criteria:**

- BG06 is covered by replayable E2E or remains documented as manual-reviewed pending with explicit reason.
- Coverage matrix reflects actual status.

---

## Phase 6: Regression Verification

**Files:**

- No new implementation files.
- Update docs only if verification uncovers an intentional scope note.

- [x] **Step 1: Run core focused tests**

Run:

```bash
../../node_modules/.bin/vitest run packages/core/tests/runtime-tool-loop.test.ts packages/core/tests/subagent-background.test.ts packages/core/tests/bash-handler.test.ts
```

Expected:

- All focused core tests pass.

- [x] **Step 2: Run existing background E2E fixture checks**

Run:

```bash
pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/background/conversation-session-background.test.ts
```

Expected:

- Existing BG01-BG05/BG07 fixture check remains green.

- [x] **Step 3: Run typecheck/lint**

Run:

```bash
pnpm --filter @pixcode/desktop typecheck:e2e
pnpm typecheck
pnpm lint
```

Expected:

- Typecheck passes; lint exits successfully with existing warnings only.
- If unrelated existing failures appear, record exact failing command and first relevant error.

- [x] **Step 4: Provider-visible keyword scan**

Run:

```bash
python - <<'PY'
from pathlib import Path
import subprocess
import sys

paths = subprocess.check_output(
    [
        "git",
        "diff",
        "--name-only",
        "--",
        "apps/pixcode-cli/packages/core/src",
        "apps/pixcode-cli/packages/adapters/src",
        "packages/desktop/test/e2e",
        "docs/conversation-session-case-catalog.md",
        "docs/testing/conversation-session-background-e2e-coverage-matrix.md",
        "docs/testing/conversation-session-e2e-coverage-matrix.md",
    ],
    text=True,
).splitlines()

# Use char code to construct prohibited words to prevent the plan file itself from containing prohibited literals.
terms = [
    "".join(map(chr, [67, 76, 65, 85, 68, 69])),
    "".join(map(chr, [67, 108, 97, 117, 100, 101])),
    "".join(map(chr, [99, 108, 97, 117, 100, 101])),
]

matches = []
for item in paths:
    path = Path(item)
    if not path.is_file():
        continue
    text = path.read_text(errors="ignore")
    for line_number, line in enumerate(text.splitlines(), 1):
        if any(term in line for term in terms):
            matches.append(f"{item}:{line_number}:{line}")

if matches:
    print("\n".join(matches))
    sys.exit(1)
PY
```

Expected:

- No new provider/runtime identifiers or docs text introduced by this work that anchors behavior to external product names.
- Existing vendor docs are not part of this scan.

**Phase 6 exit criteria:**

- Core tests green.
- Existing background behavior not regressed.
- BG06 new semantics verified or explicitly left as manual-reviewed pending.
- No unintended provider-visible surface change.

---

## Review Checklist

- [x] BG06 wording no longer says nested Bash should update parent Agent output.
- [x] Runtime isolation remains the routing boundary.
- [x] Sealed child runtime suppresses only child Bash model notification, not parent Bash or parent Agent notifications.
- [x] Suppressed notification does not mark task `notified: true`.
- [x] BackgroundTaskCompleted / registry terminal state still happens for nested Bash.
- [x] Subagent background Bash max runtime applies only to `runtimeScope === "subagent"` and Bash.
- [x] Explicit child cancellation cancels running child background Bash.
- [x] No external-product keyword added.
- [x] No mobile replayable behavior changed.
- [x] No commit made without explicit user request.

## Implementation Notes

- Prefer small runtime-local helpers over a global owner graph.
- If a test needs to observe child runtime requests, prefer a core unit test over an E2E timing assertion.
- If E2E cannot reliably capture child-internal provider traffic, assert parent-visible invariants and leave child behavior to core tests.
- Do not broaden this into Workflow output artifact or Bash single output-file work.
