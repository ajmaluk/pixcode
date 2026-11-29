# Runtime Command Queue pre-implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Establish an `AgentRuntime` instance-level command queue and a single drain gate before `executeTurn` / `runRegularTurnLoop`, so that all entries that will start the model loop are first queued and then executed serially, laying the foundation for background subagent, Bash/monitor notification, target continuation and subsequent command queue capabilities.

**Architecture:** `executeTurn(...)` remains public API, but submits `prompt` command instead; existing turn body is dropped to internal `executeTurnCommand(...)`. Added `RuntimeCommandQueue` and `drainRuntimeCommandQueue(...)`, the drain entry is set busy before any await. In the first stage, only `prompt` and `task-notification` are implemented, but the command envelope, priority policy, executor switch and runtime busy helper should leave room for subsequent capabilities.

**Tech Stack:** TypeScript, Vitest, `@pixcode/core`, existing `AgentRuntime`, existing `TurnMachine`, existing session event store.

---

## Global constraints

- Only this plan and the current workspace implementation shall prevail; other branches will not be referenced.
- This plan is the pre-runtime foundation of the background subagent and does not belong to the subagent tool special plan.
- Queue is an `AgentRuntime` instance-level state and cannot be used as a global singleton.
- Main runtime, child runtime, queues and drain gates of different child runtimes are completely isolated.
- In the first stage, `steerTurn(...)` is not merged into the outer queue; active turn internal additional input continues to use `activeTurn.pendingInputs`.
- The first phase does not implement prompt merge, cancel/remove, orphaned permission, deferred tool resume, cron/control or background sweep, only clear extension points are retained.
- Do not add external product name keywords; use runtime/command/task-notification semantics for new naming and do not use competing product names.
- No automatic submission. Each phase only produces diff and verification results.
- This plan must be reviewed before the start of each phase; if the current situation is inconsistent with the plan, update the plan first.
- Each phase must first make up for failed single tests before implementing them; only after passing focused tests can it enter the next phase.

---

## Scheduling policy baseline

Before each start of Phase 1, Phase 2, and Phase 3, re-confirm that the following strategies are still the target behavior; if they are inconsistent with the current situation, update this plan first, and do not continue to write code based on the old judgment.

Confirmed strategy:

- command queue supports `now / next / later` priority.
- Ordinary enqueue defaults to `next`, pending notification defaults to `later`, and task completion has explicit `priority: "next"`.
- The main drain entry sets the busy flag synchronously, which occurs before any await.
- queue subscriber only starts drain when drain is not busy and there is a command in the queue.
- drain finally checks the queue again after clearing busy, and continues draining if there are still pending commands.

---

## Current implementation facts

- `apps/pixcode-cli/packages/core/src/runtime/methods/turn.ts`
  - `executeTurn(...)` is currently both a public submit API and a real turn executor.
  - It calls `reserveTurnStart(...)` before async startup and `beginActiveTurn(...)` after.
- `apps/pixcode-cli/packages/core/src/runtime/methods/background-notifications.ts`
  - Currently background notification has independent pending/wake status and can directly call `executeTurn(...)`.
- `apps/pixcode-cli/packages/core/src/runtime/methods/steering.ts`
  - `steerTurn(...)` is currently active turn internal pending queue.
- `apps/pixcode-cli/packages/core/src/runtime/methods/target.ts`
  - `targetContinuationCandidate(...)` currently only uses `activeTurn` to determine idle.
- `apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts`
  - The child runtime adjusts its own `executeTurn(...)`; after the queue lands, it should enter the child runtime's own queue.
- `apps/pixcode-cli/packages/core/src/tool/executor/background-tasks.ts`
  - Bash background completion currently has a notification producer, and should be connected to the same runtime queue API later.

---

## Target structure

```mermaid
flowchart TD
  A["user prompt"] --> Q["AgentRuntime.runtimeCommandQueue"]
  B["target continuation"] --> Q
  C["background task notification"] --> Q
  D["future cron/control/deferred"] --> Q

  Q --> R["requestRuntimeCommandDrain"]
  R --> G{"runtimeCommandDrainActive?"}
  G -- yes --> X["return; keep queued"]
  G -- no --> S["set drainActive = true synchronously"]
  S --> P["selectNextRuntimeCommand"]
  P --> E["executeRuntimeCommand"]
  E --> T["executeTurnCommand"]
  T --> L["runRegularTurnLoop"]
  L --> F["finally clear drainActive"]
  F --> H{"queue still has command?"}
  H -- yes --> R
  H -- no --> I["idle"]
```

Instance isolation:

```text
main AgentRuntime
  runtimeCommandQueue
  runtimeCommandDrainActive
  activeTurn

child AgentRuntime A
  runtimeCommandQueue
  runtimeCommandDrainActive
  activeTurn

child AgentRuntime B
  runtimeCommandQueue
  runtimeCommandDrainActive
  activeTurn
```

---

## Core interface draft

Create new `apps/pixcode-cli/packages/core/src/runtime/command-queue.ts`:

```ts
import type { TraceContext, TurnState } from "./deps.js";
import type { ExecuteTurnOptions, TurnResult } from "./types.js";

export type RuntimeCommandPriority = "now" | "next" | "later";
export type RuntimeCommandMode = "prompt" | "task-notification";
export type RuntimeCommandId = string & { readonly __runtimeCommandId: unique symbol };

export interface RuntimeCommandBase {
  readonly id: RuntimeCommandId;
  readonly mode: RuntimeCommandMode;
  readonly priority: RuntimeCommandPriority;
  readonly createdAt: Date;
  readonly traceContext: TraceContext;
}

export interface PromptRuntimeCommand extends RuntimeCommandBase {
  readonly mode: "prompt";
  readonly input: string;
  readonly attachments?: TurnState["attachments"];
  readonly options?: ExecuteTurnOptions;
  readonly resolve: (result: TurnResult) => void;
  readonly reject: (error: unknown) => void;
}

export interface TaskNotificationRuntimeCommand extends RuntimeCommandBase {
  readonly mode: "task-notification";
  readonly text: string;
  readonly source: "background_task";
  readonly taskId?: string;
  readonly toolUseId?: string;
}

export type RuntimeCommand =
  | PromptRuntimeCommand
  | TaskNotificationRuntimeCommand;
```

Create new `apps/pixcode-cli/packages/core/src/runtime/methods/runtime-command-queue.ts`:

```ts
import type { RuntimeCommand, TaskNotificationRuntimeCommand } from "../command-queue.js";
import type { AgentRuntimeInternal } from "../internal.js";
import type { TurnResult } from "../types.js";

export function enqueueRuntimeCommand(this: AgentRuntimeInternal, command: RuntimeCommand): void;
export function requestRuntimeCommandDrain(this: AgentRuntimeInternal): void;
export function hasActiveOrQueuedTurnWork(this: AgentRuntimeInternal): boolean;
export async function drainRuntimeCommandQueue(this: AgentRuntimeInternal): Promise<void>;
export async function executeRuntimeCommand(
  this: AgentRuntimeInternal,
  command: RuntimeCommand,
): Promise<TurnResult | void>;
export async function executeTaskNotificationCommand(
  this: AgentRuntimeInternal,
  command: TaskNotificationRuntimeCommand,
): Promise<void>;
```

`executeTurn(...)` remains public signature; old principals are migrated to internal `executeTurnCommand(...)`.

---

## Phase general execution procedures

At the beginning of each phase:

- [ ] Read the current version of this plan: `sed -n '1,260p' apps/pixcode-cli/docs/design/v2/loop/runtime-command-queue-plan.md`
- [ ] View the workspace: `git status --short`
- [ ] Only review existing diffs relevant to this phase.
- [ ] If the file path or interface name has changed, update this plan first.
- [ ] Write failed single test.
- [ ] Run focused test to confirm that the failure reason matches the target behavior.
- [ ] Implement minimal code.
- [ ] Run focused tests again.
- [ ] Run `git diff --check`.
- [ ] Not submitted.

---

## Phase 0: Plan Placement And Guard

**Goal:** Confirm that the runtime queue front-end plan is independent of the subagent special plan.

**document:**

- Create: `apps/pixcode-cli/docs/design/v2/loop/runtime-command-queue-plan.md`
- Do not modify for this phase: `apps/pixcode-cli/docs/design/v2/tool/07-subagent-background-plan.md`

**Checklist:**

- [ ] This plan is located in `design/v2/loop`.
- [ ] subagent plan does not host runtime queue phase.
- [ ] This plan makes it clear that queue is runtime instance scoped.
- [ ] This plan clearly isolates the child runtime queue from the main runtime queue.
- [ ] This plan makes it clear that the first stage of `steerTurn(...)` will not be merged into the outer queue.

**verify:**

```bash
test -f apps/pixcode-cli/docs/design/v2/loop/runtime-command-queue-plan.md
git diff -- apps/pixcode-cli/docs/design/v2/tool/07-subagent-background-plan.md
git diff --check -- apps/pixcode-cli/docs/design/v2/loop/runtime-command-queue-plan.md apps/pixcode-cli/docs/design/v2/tool/07-subagent-background-plan.md
```

**Passing Criteria:**

- New plan file exists.
- subagent plan does not have runtime queue plan diff.
- No output from keyword scan.
- `git diff --check` has no output.

---

## Phase 1: RuntimeCommandQueue Pure Foundation

**Goal:** Only add pure queue type and priority dequeue policy, without changing the runtime behavior.

**document:**

- Create: `apps/pixcode-cli/packages/core/src/runtime/command-queue.ts`
- Create: `apps/pixcode-cli/packages/core/tests/runtime-command-queue.test.ts`

**Interface output:**

- `RuntimeCommandPriority`
- `RuntimeCommandMode`
- `RuntimeCommand`
- `createRuntimeCommandQueue()`
- queue methods: `enqueue`, `dequeue`, `peek`, `hasPending`, `size`, `snapshot`

**Checklist:**

- [ ] Write priority test: `now` before `next`, `next` before `later`.
- [ ] Write the same as priority FIFO test.
- [ ] Write snapshot immutable tests.
- [ ] implements queue.
- [ ] Do not add prompt merge, cancel/remove, orphaned permission handler.

**Focused tests:**

```bash
pnpm --filter @pixcode/core exec vitest run tests/runtime-command-queue.test.ts
```

**Passing Criteria:**

- Pure queue tests pass.
- No change in runtime behavior.
- `git diff --check` passes.

---

## Phase 2: Prompt Command Drain Gate

**Goal:** Make public `executeTurn(...)` submit the `prompt` command; a single drain gate is the only way into the body of the turn.

**document:**

- Modify: `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/internal.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/internal-methods.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/index.ts`
- Create: `apps/pixcode-cli/packages/core/src/runtime/methods/command-drain.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/turn.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/target.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/runtime-tool-loop.test.ts`

**Interface output:**

- `executeTurnCommand(...)`: Old `executeTurn(...)` body.
- `enqueueRuntimeCommand(...)`
- `requestRuntimeCommandDrain(...)`
- `drainRuntimeCommandQueue(...)`
- `hasActiveOrQueuedTurnWork(...)`

**Checklist:**

- [ ] Migrate the current `executeTurn(...)` body to `executeTurnCommand(...)`.
- [ ] Leave public `executeTurn(...)` signature unchanged.
- [ ] Initialize instance-level queue and drain state in `AgentRuntime`.
- [ ] The drain entry sets busy synchronously before any await.
- [ ] `targetContinuationCandidate(...)` uses `hasActiveOrQueuedTurnWork()` instead.
- [ ] Make sure there are no external paths calling `executeTurnCommand(...)` directly.
- [ ] Leave `steerTurn(...)` tests unchanged.

**Required tests:**

- [ ] `executeTurn serializes concurrent prompt commands on the same runtime`
- [ ] `executeTurn queues are isolated per runtime instance`
- [ ] `steerTurn still queues active-turn input`
- [ ] `target continuation does not start while runtime command drain is active`

**Focused tests:**

```bash
pnpm --filter @pixcode/core exec vitest run tests/runtime-command-queue.test.ts tests/runtime-tool-loop.test.ts
```

**Passing Criteria:**

- concurrent prompt serialization of the same runtime.
- Prompts from different runtimes do not block each other.
- steering behavior unchanged.
- target continuation does not bypass drain busy.

---

## Phase 3: Task-Notification Command Mode

**Goal:** Replace background notification's independent wake path with `task-notification` command.

**document:**

- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/background-notifications.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/runtime-command-queue.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/turn.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/turn-loop.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/internal.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/internal-methods.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/subagent-background.test.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/runtime-hooks.test.ts`

**Behavior:**

- `enqueueBackgroundTaskNotification(...)` only enqueues the `task-notification` command.
- The idle runtime will start the model-only turn by the drain gate.
- The busy runtime only joins the queue and continues to drain after the current command is completed.
- `task-notification` command skips `UserPromptSubmit` hook.
- provider-visible content is user-role XML, not generic system wrapper.

**Checklist:**

- [ ] Remove or stop using `backgroundTaskNotificationWakeScheduled`.
- [ ] Remove or stop using the private pending notification array.
- [ ] `task-notification` command uses `inputSource: "background_task"`.
- [ ] `task-notification` command uses `inputVisibility: "model-only"`.
- [ ] `task-notification` command uses `skipInputRecord: true`.
- [ ] `task-notification` command uses `skipUserPromptSubmitHooks: true`.

**Required tests:**

- [ ] `idle task-notification command wakes main agent`
- [ ] `task-notification waits behind active prompt command`
- [ ] `task-notification skips UserPromptSubmit hook`
- [ ] `task-notification command is provider-visible user XML`

**Focused tests:**

```bash
pnpm --filter @pixcode/core exec vitest run tests/subagent-background.test.ts tests/runtime-hooks.test.ts
```

**Passing Criteria:**

- No private wake state.
- notification wakes up through command queue.
- focused tests passed.

---

## Phase 4: Local-Agent Completion Producer access

**Goal:** local_agent completion only accesses runtime queue as `task-notification` producer; fix fake-notified.

**document:**

- Modify: `apps/pixcode-cli/packages/core/src/subagent/runner.ts`
- Create or Modify: `apps/pixcode-cli/packages/core/src/subagent/completion-notification.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime-task/notification.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/subagent-background.test.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/subagent-explore.test.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/subagent-profile.test.ts`

**Behavior:**

- completion/failure/stopped share a local_agent notification helper.
- The task is marked as notified only after the parent enqueue is successful.
- Do not write `notified: true` when enqueue throws an error.
- duplicate finalize does not duplicate enqueue.
- generic lifecycle does not rely on Explore-specific copy.

**Required tests:**

- [ ] `completed background local agent enqueues one task-notification`
- [ ] `failed background local agent enqueues failed task-notification`
- [ ] `stopped background local agent enqueues stopped task-notification`
- [ ] `enqueue failure does not mark task notified`
- [ ] `duplicate finalize does not enqueue duplicate task-notification`
- [ ] `general-purpose and custom background agents use the same lifecycle`

**Focused tests:**

```bash
pnpm --filter @pixcode/core exec vitest run tests/subagent-background.test.ts tests/subagent-explore.test.ts tests/subagent-profile.test.ts
```

**Passing Criteria:**

- fake-notified is not reachable in tests.
- local_agent completion is only delivered through the runtime queue API.
- focused tests passed.

---

## Phase 5: Foreground Local-Agent Auto-Background

**Goal:** foreground local_agent turns to background after configuring timeout and keeps the same task/child runtime running.

**document:**

- Modify: `apps/pixcode-cli/packages/core/src/subagent/runner.ts`
- Create or Modify: `apps/pixcode-cli/packages/core/src/subagent/lifecycle.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime-task/registry.ts`
- Modify: `apps/pixcode-cli/packages/bootstrap/src/app/runtime-config.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/subagent-background.test.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/subagent-explore.test.ts`

**Behavior:**

- explicit `run_in_background: true` directly in the background.
- foreground local_agent defaults to foreground.
- Set normal ref'd timeout when `autoBackgroundMs > 0`.
- The same task marks background after timeout, and tool result returns `async_launched`.
- child runtime continues to run.
- Clear the timer when the child completes first, and return the foreground final result.

**Required tests:**

- [ ] `foreground local agent completes before timeout and returns final result`
- [ ] `foreground local agent becomes background after timeout`
- [ ] `auto-background reuses same task id and output file`
- [ ] `auto-background timer is cleared when child finishes first`
- [ ] `auto-background completion wakes parent through task-notification command`

**Focused tests:**

```bash
pnpm --filter @pixcode/core exec vitest run tests/subagent-background.test.ts tests/subagent-explore.test.ts
```

**Passing Criteria:**

- foreground-to-background is the same task.
- timer does not unref.
- completion reuses Phase 4 producers.

---

## Phase 6: Bash / Monitor Notification Producers

**Goal:** Bash/monitor completion finally connects to the same runtime queue notification producer without changing Bash execution semantics.

**document:**

- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/types.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/background-tasks.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/runtime-tool-loop.test.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/bash-run-conformance.test.ts`

**Behavior:**

- Bash/monitor completion enqueue `task-notification` command, priority `next`.
- notification does not create a user-visible prompt.
- Wait for queue drain when busy.
- Agent async_launched is not double notified by Bash tracker.

**Required tests:**

- [ ] `background Bash completion enqueues task-notification command`
- [ ] `background monitor completion enqueues task-notification command`
- [ ] `Bash notification wakes idle runtime`
- [ ] `Bash notification waits behind active prompt command`
- [ ] `Agent async_launched is not double-notified by Bash tracker`

**Focused tests:**

```bash
pnpm --filter @pixcode/core exec vitest run tests/runtime-tool-loop.test.ts tests/bash-run-conformance.test.ts tests/subagent-background.test.ts
```

**Passing Criteria:**

- Bash/monitor/local_agent share the same notification queue API.
- No double notifications.

---

## Phase 7: Final Regression And Cleanup

**Goal:** Clean up the patch-on-patch artifacts and confirm that the queue foundation is maintainable.

**Checklist:**

- [ ] Search and remove duplicate busy flags.
- [ ] Search and delete private notification wake/timer.
- [ ] Search and remove catch-and-ignore enqueue failure.
- [ ] Confirm queue state only exists in `AgentRuntime` instance.
- [ ] Confirm that future slots only have type/module boundaries and no empty handlers.
- [ ] Confirm that the behavior of `steerTurn(...)` has not been changed by mistake.
- [ ] Confirm that the child runtime queue is isolated from the parent queue.

**verify:**

```bash
git diff --check
pnpm --filter @pixcode/core exec vitest run tests/runtime-command-queue.test.ts tests/subagent-background.test.ts tests/subagent-explore.test.ts tests/subagent-profile.test.ts tests/runtime-hooks.test.ts tests/runtime-tool-loop.test.ts tests/bash-run-conformance.test.ts
pnpm --filter @pixcode/core typecheck
pnpm --filter @pixcode/core lint
pnpm typecheck
pnpm lint
```

**Passing Criteria:**

- queue/drain unified entrance completed.
- background subagent completion can wake up the parent.
- Bash/monitor notification goes to the same producer.
- no fake running / no fake notified.
- typecheck/lint passes.

---

## Future Expansion Slots

These are not current scopes, they only define where future capabilities should be placed.

### Future A: Prompt Merge

Entry: `RuntimeCommandQueue` dequeue policy.

When implementing continuous prompt merge in the future, only the policy and prompt command metadata will be changed, but `executeTurnCommand(...)` will not be changed.

### Future B: Cancel / Remove / Queue Snapshot

Entry: `RuntimeCommandQueue`.

In the future, if there is a real caller, `removeById`, `removeByFilter`, and cancel pending id will be added; currently, no empty API will be added.

### Future C: Orphaned Permission Command

Entry: `RuntimeCommandMode` and `executeRuntimeCommand(...)` switch.

Priority selection will be added in future implementation, and prompt merge cannot be mixed in.

### Future D: Deferred Tool Resume

Entrance: command producer + meta prompt command.

Future implementations will still be driven by drain gate, and no parallel wake will be added.

### Future E: Cron / Control Command

Entrance: command producer.

cron/control only enqueue command, use `hasActiveOrQueuedTurnWork()` for busy judgment.

### Future F: Background Sweep / Waiting Policy

Entry: drain loop post-command policy.

If you need to wait for background tasks or perform sweeps in the future, only add post-command policy and do not put polling into the producer.

---

## Phase Overview

- [ ] Phase 0: Plan placement and guard.
- [ ] Phase 1: RuntimeCommandQueue pure foundation.
- [ ] Phase 2: Prompt command drain gate.
- [ ] Phase 3: Task-notification command mode.
- [ ] Phase 4: Local-agent completion producer access.
- [ ] Phase 5: Foreground local-agent auto-background.
- [ ] Phase 6: Bash / monitor notification producers.
- [ ] Phase 7: Final regression and cleanup.

After each phase focused tests pass, the next phase is entered.
