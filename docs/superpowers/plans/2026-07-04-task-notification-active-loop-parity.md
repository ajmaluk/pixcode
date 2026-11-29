# Runtime Command Active Loop Intake Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Background task completion's `<task-notification>` still enters the runtime command queue, but the active query loop should consume pending runtime commands as early as possible according to command priority before the legal boundary of initiating the next model request; if the runtime is idle, the existing idle wake / next command behavior will be retained.

**Architecture:** Provide priority candidate capabilities in the runtime command queue, allowing `runRegularTurnLoop()` to check pending runtime commands with "priority rank not greater than `next`" before each provider request projection, that is, `now` / `next` commands with a priority of at least `next`. The candidate set must also go through an explicit whitelist before entering the active loop; only `task-notification` is allowed to merge in the active loop at this stage, and ordinary `prompt` / target continuations remain in the outer runtime command queue. The idle path continues to be called by `task-notification` command `executeTurnCommand()`; the nested Bash cleanup-only suppression after subagent child runtime terminal shares the same decision on the active-loop and idle consumer sides.

**Tech Stack:** TypeScript, Vitest, pixcode runtime command queue, `MessageHistoryImpl`, runtime task notification, conversation-session E2E fixtures.

## Execution Status

- [x] Phase 0 baseline / acceptance reviewed.
- [x] Phase 1 queue priority API implemented as `getByMaxPriority("next")` + explicit `removeById()`, with unit coverage.
- [x] Phase 2 active-loop runtime command intake helper implemented; task-notification persists as model-only synthetic input; prompt commands remain queued for the outer runtime command queue.
- [x] Phase 3 wired into `runRegularTurnLoop()` only for post-first-request active-loop roundtrips (`modelStepCount > 0`), preserving idle command fallback.
- [x] Phase 4 idle wake fallback verified by focused tests.
- [x] Phase 5 goal interaction covered by existing and updated focused runtime tests.
- [x] Phase 6 nested subagent/background Bash cleanup and active child runtime boundaries covered by focused runtime tests.
- [x] Phase 7 compact/visibility regression covered by `runtime-compact.test.ts`.
- [x] Phase 8 coverage docs updated and coverage audit passed.
- [x] Phase 9 focused tests, root `pnpm typecheck`, root `pnpm lint`, direct core/adapters/bootstrap `tsc`, and `git diff --check` executed.
- [ ] Phase 9 `apps/pixcode-cli` package-level `pnpm typecheck` / `turbo run typecheck` is blocked by current workspace dependency resolution: `@pixcode/shared@workspace:*` is referenced by `packages/adapters`, but the workspace only contains `@pixcode/shared-types`.
- [x] Phase 9 E2E formalization gates executed with the correct package scripts: `pnpm --filter @pixcode/desktop typecheck:e2e` and `pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/background/conversation-session-background.test.ts`.

## Global Constraints

- Only the current warehouse implementation shall prevail, without reference to other branches.
- Do not rewrite the subagent/background architecture, only modify the confluence strategy of runtime command from outer command queue to active query loop.
- Do not interrupt in-flight provider request, do not insert into the middle of tool execution, and can only be consumed before the next legal model request.
- The active-loop command first selects candidates according to the upper limit of priority rank: `now = 0`, `next = 1`, `later = 2`, and selects `rank <= rank(next)`. The semantics is "the priority is at least next"; then it must go through an explicit whitelist. At this stage, the whitelist only allows `task-notification`, and other command modes are kept in the outer runtime command queue, and will not be swallowed silently or change the promise life cycle.
- provider-visible content keeps using the existing `<task-notification>` copy; the Bash single output-file surface, the Workflow output-file artifact, and manual background controls are all out of scope for this plan.
- The nested Bash completed after the subagent child runtime has been terminal/sealed still only performs terminal record/artifact/event cleanup, does not revive the child model turn, and does not write back the parent Agent output.
- No automatic submission; only the verification results are reported after each phase is completed, and the user explicitly requires it to be submitted again.
- Before starting each phase, you must re-read this plan and the current `git diff` to confirm that the premises have not been changed by subsequent changes.

---

## File Map

- Modify: `apps/pixcode-cli/packages/core/src/runtime/command-queue.ts`
  - Added a controlled drain API at the queue level, which is used to remove commands whose priority rank is not greater than `"next"` and maintain the existing priority order.
- Modify: `apps/pixcode-cli/packages/core/src/runtime/internal-methods.ts`
  - Expose runtime internal active-loop runtime command drain method.
- Modify: `apps/pixcode-cli/packages/core/src/runtime/internal.ts`
  - Incorporate new internal methods into the `AgentRuntimeInternal` type.
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/index.ts`
  - Hook new methods to the runtime prototype.
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/background-notifications.ts`
  - Reuse existing `persistBackgroundTaskNotificationCommand()` and add active-loop runtime command intake helper.
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/turn-loop.ts`
  - Call the active-loop runtime command drain before the next provider request projection.
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/runtime-command-queue.ts`
  - The idle `task-notification` command path maintains the existing semantics; reuses the extracted helpers when necessary to avoid persistence logic bifurcation.
- Modify/Test: `apps/pixcode-cli/packages/core/tests/runtime-command-queue.test.ts`
  - Override the priority cap, removal semantics and FIFO behavior of the queue drain API.
- Modify/Test: `apps/pixcode-cli/packages/core/tests/subagent-background.test.ts`
  - Updated the old assertion that "notification is used as an independent next turn after active prompt"; added active-loop confluence assertion.
- Modify/Test: `apps/pixcode-cli/packages/core/tests/runtime-tool-loop.test.ts`
  - Override main runtime background Bash/Agent notification to be merged after tool results but before next provider request.
- Modify/Test: `apps/pixcode-cli/packages/core/tests/runtime-compact.test.ts`
  - Overriding active-loop merging before and after compact projection does not break model-only synthetic history.
- Modify: `docs/testing/conversation-session-background-e2e-coverage-matrix.md`
  - Update background notification active-loop coverage status.
- Modify: `docs/conversation-session-case-catalog.md`
  - If the existing BG case semantic description mentions "next turn only", change it to "active-loop intake or wake idle fallback".
- Optional Modify: `packages/desktop/test/e2e/conversation-session/background/conversation-session-background.test.ts`
  - If the fixture replay can stably observe the active-loop confluence, then add the case; otherwise, only the manual-review/coverage document will be updated, and flaky E2E will not be forcibly added.

---

## Phase 0: Freeze Baseline And Acceptance

**Purpose:** Fix the current deviation, target behavior, and acceptance criteria before moving the code to avoid continuing patch-on-patch.

**Checklist:**

- [ ] Re-read this plan.
- [ ] Run `git diff --stat` to confirm that the current worktree is still background/subagent/BG06 related changes, and there are no irrelevant UI or remote-control changes mixed in.
- [ ] Confirm target queue semantics:
  - command queue supports `prompt` / `task-notification` and `now < next < later`.
  - background Agent completion enqueue `mode: "task-notification", priority: "next"`.
  - Bash completion enqueue `mode: "task-notification", priority: "next"`.
- [ ] Review current pixcode bias:
  - `apps/pixcode-cli/packages/core/src/runtime/methods/runtime-command-queue.ts`: `task-notification` is called as outer command `executeTurnCommand(command.text)`.
  - `apps/pixcode-cli/packages/core/src/runtime/methods/turn-loop.ts`: Only drain steer and old subagent notification are available before the next provider request, but there is no drain runtime command queue task-notification.
- [ ] Record acceptance criteria:
  - Active loop is running and will enter the next provider request: pending task notification must enter this request.
  - Active loop has ended or runtime idle: pending task notification must be executed according to the existing idle command wake path.
  - Nested Bash completion after Subagent child sealed: notification must be suppressed and child model turn will not be triggered.

**Pass Criteria:**

- [ ] No code modifications.
- [ ] can explain "current deviation" and "target behavior" using the above target queue semantics and current source code location.

---

## Phase 1: Add Queue-Level Drain API

**Purpose:** Allows the active loop to view pending command candidates with a priority of at least `next` from the runtime command queue. The rank model is: `now = 0`, `next = 1`, `later = 2`, so the judgment is written as `rank <= rank(next)`. The queue layer is only responsible for priority ordering and does not care about the command mode; when actually consuming, the runtime intake explicitly `removeById()` by id.

**Interfaces:**

- Add type export:

```ts
export interface RuntimeCommandQueue {
  getByMaxPriority(maxPriority: RuntimeCommandPriority): readonly RuntimeCommand[];
}
```

- Selection rule:
  - Only return `RUNTIME_COMMAND_PRIORITY_ORDER[command.priority] <= RUNTIME_COMMAND_PRIORITY_ORDER[maxPriority]`.
  - The `<=` here refers to rank, not "lower priority" in natural language; the smaller the rank, the higher the priority.
  - Each selection still reuses the existing priority ordering; the same priority maintains the original enqueuing order.
  - The returned command is not removed from the queue; the caller uses `removeById()` to delete it after confirming that it is consumed.

**Checklist:**

- [ ] Reread this plan and the current `git diff`.
- [ ] First write the failing test in `apps/pixcode-cli/packages/core/tests/runtime-command-queue.test.ts`:
  - `getByMaxPriority("next")` returns all `now` and `next` commands.
  - Do not return `later` commands.
  - Same as priority FIFO.
  - After candidate reading, the queue can still be retrieved normally by `dequeue()`.
- [ ] run:

```bash
pnpm --dir apps/pixcode-cli exec vitest packages/core/tests/runtime-command-queue.test.ts --run
```

Expected: The new test failed. The error should point to `getByMaxPriority` not being implemented or having inconsistent behavior.

- [ ] Modify `apps/pixcode-cli/packages/core/src/runtime/command-queue.ts` to implement `getByMaxPriority()`.
- [ ] Run again:

```bash
pnpm --dir apps/pixcode-cli exec vitest packages/core/tests/runtime-command-queue.test.ts --run
```

Expected: PASS.

**Pass Criteria:**

- [ ] Queue API single test passed.
- [ ] `dequeue()` / `peek()` / `snapshot()` existing behavior unchanged.
- [ ] Queue API is not filtered by command mode; mode-specific behavior is only handled in the runtime intake processor.

---

## Phase 2: Extract Active-Loop Runtime Command Intake Helper

**Purpose:** Reuse the existing persistence and convert the pending runtime commands extracted from the active loop according to priority candidates + whitelist into entries that should be entered into the runtime history before the next provider request. At this stage, only the `task-notification` adapter is implemented; ordinary prompt / target continuation does not enter active-loop intake.

**Interfaces:**

- Add internal method:

```ts
drainPendingRuntimeCommandsForActiveLoop(traceContext: TraceContext): Promise<{
  drained: number;
  messageIds: MessageId[];
  consumedCommandIds: RuntimeCommandId[];
}>;
```

- Behavior:
  - Get candidate commands from `runtimeCommandQueue.getByMaxPriority("next")`.
  - Call `persistBackgroundTaskNotificationCommand()` on command with `mode === "task-notification"` to keep model-only synthetic input.
  - right `mode === "prompt"` of command Don't do it active-loop consumption, keep at queue in, continue to wait outer runtime command queue drain.
  - `mode === "target-continuation"` / `mode === "target-continuation-loop"` must maintain the original queue execution semantics and cannot be directly converted into a history entry in the active loop.
  - `executeTurnCommand()` is not called and no new turn is created.
  - Does not trigger `runPostCommandActiveTargetLoop()`; active-loop will still use the existing prompt/target post-turn logic after the end of this round.
  - If there are no commands, return `{ drained: 0, messageIds: [], consumedCommandIds: [] }`.

**Checklist:**

- [ ] Reread this plan and the current `git diff`.
- [ ] Write the failing test first in `apps/pixcode-cli/packages/core/tests/subagent-background.test.ts` or more appropriately runtime test:
  - enqueue two task-notifications.
  - Call internal helpers.
  - Assert that there are two items `source === "background_task"` and `visibility === "model-only"` in `sessionStore.savedMessages`.
  - Assert that `messageHistory.toRuntimeEntries()` contains two `<task-notification>`.
  - Assert that modelAdapter was not called.
  - enqueue calls the internal helper after a `prompt` command; asserts that the command remains in the queue and the promise is not settled.
- [ ] Run focused test and confirm failure:

```bash
pnpm --dir apps/pixcode-cli exec vitest packages/core/tests/subagent-background.test.ts --run
```

- [ ] Revise:
  - `apps/pixcode-cli/packages/core/src/runtime/methods/background-notifications.ts`
  - `apps/pixcode-cli/packages/core/src/runtime/internal-methods.ts`
  - `apps/pixcode-cli/packages/core/src/runtime/internal.ts`
  - `apps/pixcode-cli/packages/core/src/runtime/methods/index.ts`
- [ ] Run focused test again.

**Pass Criteria:**

- [ ] Active-loop runtime command helper only does command intake/persistence and does not start additional turns.
- [ ] No additional model request is initiated.
- [ ] Non-`task-notification` command modes are not silently swallowed and remain in the outer runtime command queue.
- [ ] idle command path can still reuse `persistBackgroundTaskNotificationCommand()`.

---

## Phase 3: Wire Active-Loop Intake Before Provider Projection

**Purpose:** Connect the helper to the legal boundaries of `runRegularTurnLoop()`: after the steward drain and before the compact/provider projection. In this way, if background completion catches up with the next roundtrip, it will be merged into this round of model requests.

**Placement:**

In `apps/pixcode-cli/packages/core/src/runtime/methods/turn-loop.ts`:

```ts
await this.drainPendingSubagentNotifications(state.turnTraceContext);
const drainedRuntimeCommands = await this.drainPendingRuntimeCommandsForActiveLoop(
  state.turnTraceContext,
);
if (drainedRuntimeCommands.drained > 0) {
  state.repeatedToolCallSignature = undefined;
  state.repeatedToolCallStreakCount = 0;
}
```

The exact placement must remain before:

```ts
const providerProjection = buildRuntimeProviderRequestMessages(this, {
  entries: this.messageHistory.toRuntimeEntries(),
  applyCacheControl: true,
});
```

**Checklist:**

- [ ] Reread this plan and the current `git diff`.
- [ ] Write a failed test in `apps/pixcode-cli/packages/core/tests/runtime-tool-loop.test.ts`: background Bash enqueue notification after a tool step is executed and before the next provider request.
  - The first model request returns a foreground tool call, and the tool result triggers the background notification enqueue.
  - The `messages` of the second model request must contain both tool result and `<task-notification>`.
  - Assert that there is no third "notification-only" model request.
- [ ] run:

```bash
pnpm --dir apps/pixcode-cli exec vitest packages/core/tests/runtime-tool-loop.test.ts --run -t "background notification"
```

Expected: The new test fails first, and the notification appears as an independent request only after the current prompt command is completed.

- [ ] Modify `apps/pixcode-cli/packages/core/src/runtime/methods/turn-loop.ts` and access the helper.
- [ ] Update old tests:
  - If "queues task-notification commands behind an active prompt command" in `apps/pixcode-cli/packages/core/tests/subagent-background.test.ts` only asserts that the in-flight request will not be interrupted during the active prompt, it should be retained; if it is asserted that the prompt must be an independent notification turn after completion, it should be changed to active-loop merging or idle fallback to cover respectively.
- [ ] run:

```bash
pnpm --dir apps/pixcode-cli exec vitest packages/core/tests/subagent-background.test.ts packages/core/tests/runtime-tool-loop.test.ts --run
```

**Pass Criteria:**

- [ ] Notification does not interrupt the current in-flight provider request.
- [ ] If the active loop will continue to the next provider request, the notification will appear on the next request.
- [ ] If the active loop does not continue, the idle wake fallback is still retained.
- [ ] Prompt command is not silently swallowed by the active-loop processor; if prompt is consumed in this period, it must be covered by resolve/visibility test; if prompt is not consumed in this period, it must still be executed according to next-turn queue semantics.

---

## Phase 4: Preserve Idle Wake Fallback

**Purpose:** Ensure that the background notification during runtime idle still wakes up the main agent according to the current command queue path; this path is the basis of the background subagent/bash main link.

**Checklist:**

- [ ] Reread this plan and the current `git diff`.
- [ ] Preserve and update if necessary the idle wake test in `apps/pixcode-cli/packages/core/tests/subagent-background.test.ts`:
  - `runs each idle background notification as a model-only task-notification command`
  - `wakes idle runtime synchronously when a background notification is enqueued`
- [ ] Add or update tests to make it clear that active-loop runtime command helper will not swallow idle notification:
  - runtime idle.
  - enqueue notification.
  - `enqueueRuntimeCommand()` triggers drain.
  - model request latest message contains `<task-notification>`.
- [ ] run:

```bash
pnpm --dir apps/pixcode-cli exec vitest packages/core/tests/subagent-background.test.ts --run
```

**Pass Criteria:**

- [ ] Idle notification still starts model-only synthetic notification turn.
- [ ] `persistBackgroundTaskNotificationCommand()` still only drops the model-only session message and does not leak it in the user-visible content.
- [ ] The post-notification goal continuation logic of `runtime-command-queue.ts` still only serves the idle notification command and does not affect the active-loop intake.

---

## Phase 5: Goal Interaction Regression

**Purpose:** Protect the existing conclusion of goal + background: goal verification must wait until the running background settles, and notification is consumed before doing verifier/continuation.

**Checklist:**

- [ ] Reread this plan and the current `git diff`.
- [ ] Update or add `apps/pixcode-cli/packages/core/tests/runtime-tool-loop.test.ts` goal related use cases:
  - After the active loop merges with the notification, the post-turn goal loop of the same prompt command will continue to check the active target.
  - If `RuntimeTaskRegistry` still has a running background task, verifier defer.
  - When the first of multiple notifications merges and the second idle fallback occurs, the goal loop does not rush the queued command.
  - When `targetCompletionVerification.enabled === false`, the notification does not unconditionally start the active target continuation.
- [ ] Run:

```bash
pnpm --dir apps/pixcode-cli exec vitest packages/core/tests/runtime-tool-loop.test.ts --run -t "target"
```

- [ ] Then run the complete runtime tool-loop focused suite:

```bash
pnpm --dir apps/pixcode-cli exec vitest packages/core/tests/runtime-tool-loop.test.ts --run
```

**Pass Criteria:**

- [ ] Goal verification will not precede notification consumption.
- [ ] Running background task will still defer verifier.
- [ ] Queued prompt still takes precedence over subsequent iterations of the post-notification goal loop.
- [ ] Old problem of "pause/stuck after goal steer" is not restored.

---

## Phase 6: Subagent And Nested Background Bash Semantics

**Purpose:** Align BG06 semantics with the new active-loop intake: the child runtime can consume nested Bash notification when it is active; after the child runtime is sealed, it will only cleanup and not be resurrected.

**Checklist:**

- [ ] Reread this plan and the current `git diff`.
- [ ] Update BG06 single test in `apps/pixcode-cli/packages/core/tests/runtime-tool-loop.test.ts` or `subagent-background.test.ts`:
  - Bash background completion in the subagent child runtime occurs before the next provider request in the child loop.
  - child's second provider request contains nested Bash `<task-notification>`.
  - parent Agent result is not overwritten due to nested Bash subsequent results.
- [ ] Preserve sealed post cleanup-only tests:
  - child `executeTurn()` has been returned and sealed.
  - nested Bash completion only updates task terminal/event/artifact.
  - Do not enqueue child task-notification command.
  - Do not trigger child model request.
- [ ] run:

```bash
pnpm --dir apps/pixcode-cli exec vitest packages/core/tests/runtime-tool-loop.test.ts packages/core/tests/subagent-background.test.ts --run -t "background"
```

**Pass Criteria:**

- [ ] Child runtime active-loop merging only occurs at legal boundaries where the child is still active.
- [ ] Keep notification suppression after Child sealed.
- [ ] Main runtime queue is not polluted by child nested Bash.
- [ ] Parent Agent output does not append nested Bash completion result.

---

## Phase 7: Compact, Prompt Projection, And Visibility Regression

**Purpose:** Ensure that active-loop runtime command intake does not reintroduce non-incremental trajectory, cache anchor drift, or UI visible leaks after inserting synthetic user entries.

**Checklist:**

- [ ] Reread this plan and the current `git diff`.
- [ ] Update `apps/pixcode-cli/packages/core/tests/runtime-compact.test.ts`:
  - When mid-turn compact is triggered after active-loop runtime command drain, `<task-notification>` remains in provider-visible history.
  - compact does not turn model-only notification into real user message.
  - cache-control is still uniformly projected by `buildRuntimeProviderRequestMessages()`.
- [ ] run:

```bash
pnpm --dir apps/pixcode-cli exec vitest packages/core/tests/runtime-compact.test.ts --run -t "task-notification"
```

- [ ] If there is track conversion helper test coverage, add an "active-loop notification append-only" fixture or snapshot check after merging.

**Pass Criteria:**

- [ ] The notification position in the Provider request body is stable and append-only.
- [ ] Session visible content does not display model-only `<task-notification>`.
- [ ] Do not restore previously fixed non-incremental snapshot issues.

---

## Phase 8: E2E Coverage And Docs

**Purpose:** Reflect semantic changes into conversation-session background coverage to avoid documentation still describing the old "next turn only" behavior.

**Checklist:**

- [ ] Reread this plan and the current `git diff`.
- [ ] Update `docs/testing/conversation-session-background-e2e-coverage-matrix.md`:
  - Add or update coverage row for active-loop intake.
  - Explicitly idle wake fallback is still overridden.
  - Clarify that BG06 nested Bash terminal cleanup-only still has boundary semantics.
- [ ] Update the corresponding summary items in `docs/testing/conversation-session-e2e-coverage-matrix.md`.
- [ ] Update background case description in `docs/conversation-session-case-catalog.md`.
- [ ] If new E2E case is added, update:
  - `packages/desktop/test/e2e/conversation-session/background/conversation-session-background.test.ts`
  - `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-background.json`
  - `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-background.json`
- [ ] Run coverage/doc gate:

```bash
node scripts/audit-conversation-session-case-coverage.mjs --check --json
pnpm typecheck:e2e
```

- [ ] If you add a new fixture, run:

```bash
pnpm e2e:fixture:check -- --case conversation-session-background
```

**Pass Criteria:**

- [ ] Coverage matrix is ​​consistent with the test code.
- [ ] Case catalog no longer describes background notification as only next turn.
- [ ] E2E fixture/deepseek replay JSON structure verification passed.

---

## Phase 9: Final Verification

**Purpose:** Do a complete regression before submitting to ensure that the active-loop merge does not destroy the existing background/subagent/bash/workflow main link.

**Checklist:**

- [ ] Reread this plan and the current `git diff`.
- [ ] Run focused core tests:

```bash
pnpm --dir apps/pixcode-cli exec vitest \
  packages/core/tests/runtime-command-queue.test.ts \
  packages/core/tests/subagent-background.test.ts \
  packages/core/tests/runtime-tool-loop.test.ts \
  packages/core/tests/runtime-compact.test.ts \
  --run
```

- [ ] Run Bash/background focused tests:

```bash
pnpm --dir apps/pixcode-cli exec vitest \
  packages/adapters/src/exec/index.test.ts \
  packages/core/tests/bash-run-conformance.test.ts \
  --run -t "background|auto-background|task-notification"
```

- [ ] Run workflow detach focused test:

```bash
pnpm --dir apps/pixcode-cli exec vitest packages/bootstrap/tests/script-workflow.test.ts --run -t "background"
```

- [ ] Run repo gates:

```bash
pnpm typecheck
pnpm lint
git diff --check
node scripts/audit-conversation-session-case-coverage.mjs --check --json
```

- [ ] Manual review `git diff`:
  - Confirm that no external product keywords have been added.
  - Confirm that no excessive timer/poller has been added.
  - Confirm that active-loop command intake is priority-first; all drained command modes have clear adapter, retention or replacement policies, and are not swallowed silently.
  - Confirm that there are no changes to the established divergence of Bash single output-file that is not overridden.
  - Confirm that there is no automatic submission.

**Pass Criteria:**

- [ ] Focused tests all passed.
- [ ] `pnpm typecheck` passes.
- [ ] `pnpm lint` Pass or only existing warnings that are not relevant to this task.
- [ ] `git diff --check` passed.
- [ ] Coverage audit passed.
- [ ] The final behavioral summary can clearly distinguish:
  - active-loop intake
  - idle wake fallback
  - subagent child sealed cleanup-only

---

## Expected End State

- Background completion is still uniformly written to the `task-notification` of the runtime command queue.
- When Active loop fetches a command from the runtime command queue, it first obtains candidates by `rank <= rank(next)`, that is, it takes `now` / `next`, and then filters according to the explicit whitelist; only `task-notification` is released at this stage.
- Main/subagent child runtime If it is in the active loop and is about to send the next provider request, it will first consume pending commands with legal priority and allowed by the whitelist; among them, background `task-notification` will be used as a model-only synthetic input to allow the model to see the results in the latest legal roundtrip.
- When Runtime is idle, notification still serves as a model-only synthetic task-notification command to wake up the next turn.
- Goal verifier is still waiting for the running background task to settle; notification is consumed before entering post-turn verification/continuation.
- The nested background Bash after Subagent child runtime terminal will not resurrect the child, will not pollute the main queue, and will not overwrite the parent Agent output.
- The current background subagent/bash/workflow registry -> notification -> wake main link will not be rewritten, only the active-query confluence gap will be filled.
