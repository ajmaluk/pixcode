# Goal Continue Loop Runtime Convergence Plan

> This plan is a small-scale refactoring plan, not a rewrite of the background/subagent mechanism. The execution proceeds phase by phase; before the start of each phase, review this file and the current workspace diff; each phase must first add tests, confirm failure, implement, and confirm passing before entering the next phase. Don't create a git commit unless the user explicitly asks for it in the current task.

**Goal:** Take back the goal continue loop that currently exists but is scattered in two places `AgentRuntime`: `bootstrap/input-facade.ts` no longer maintains the `continueActiveTargetTurns()` while loop after the ordinary prompt, and `core/runtime-command-queue.ts` no longer maintains the `continueTargetAfterTaskNotification()` while loop after the task-notification.

**Architecture:** The runtime has a unified active target continuation driver. Ordinary user prompts, background `task-notification`, and the first continuation after `/goal` creates a target only trigger this driver; the driver reads the active target, runtime command queue, running background projection, and verifier config based on the current facts, and does not add a persistent deferred state.

**Tech Stack:** TypeScript, `AgentRuntime`, `RuntimeCommandQueue`, bootstrap input facade, session target, Vitest.

---

## Global constraints

- Only this plan and current implementation shall prevail, without reference to other branches.
- This is a small-scale refactoring: only the ownership of existing loops will be migrated, and background/subagent capabilities will not be added.
- Subagent creation, execution, automatic backgrounding, and completion notification writing are not modified.
- Do not modify background task output display and reading.
- The decision semantics of active target completion verification are not modified.
- Steer semantics are not modified; steer still only serves active turn internal input and does not trigger post-turn goal loop.
- Do not add global `deferredGoalVerification`, timer, polling, retry, fake-notified status.
- Do not converge desktop/mobile external command queue semantics into this reconstruction.
- No new provider-visible copy will be added.
- Do not introduce external product-specific keywords in new code identifiers, comments, test names, and user-visible copy.
- Do not automatically submit commits.

---

## Current issues

The same strategy of "whether to continue the active goal after the turn is completed" is now written in two places:

1. Ordinary user prompt:
   - File: `apps/pixcode-cli/packages/bootstrap/src/app/input-facade.ts`
   - Current logic: After `runPromptTurn()` calls `deps.runtime.executeTurn(...)`, the bootstrap local `continueActiveTargetTurns()` while loop continues to run the active target.

2. background task notification:
   - File: `apps/pixcode-cli/packages/core/src/runtime/methods/runtime-command-queue.ts`
   - Current logic: `task-notification` command After running the notification turn, write `continueTargetAfterTaskNotification()` while loop to continue running the active target.

The responsibilities of these two loops are essentially the same: after a turn is completed, determine whether a verifier or continuation is needed based on the current facts. They are split between the bootstrap and core runtime layers, causing task-notification to become a special path, and also making subsequent rules such as queue-aware abdicate, verifier disabled, and running background defer easy to repeat or fork.

---

## Target form

The runtime provides a unified driver internally:

```ts
continueActiveTargetLoop({
  abortSignal,
  inputId,
  traceContext,
  trigger,
  verifyBeforeFirstContinue,
})
```

Call entry:

- After the normal user prompt command is completed, the runtime command execution side calls the driver.
- After the background `task-notification` command is completed, the runtime command execution side calls the same driver.
- The first continuation after `/goal` creates the target, the `continueActiveTarget` API of bootstrap requests the runtime to be enqueued; the same driver is called when the queue consumes the command.

Key semantics:

- After normal prompt: `trigger: "user-prompt"`, `verifyBeforeFirstContinue: true`.
- After task-notification: `trigger: "task-notification"`, `verifyBeforeFirstContinue: true`.
- `/goal` first continuation: `trigger: "manual"`, `verifyBeforeFirstContinue: false`, retains the old semantics of running directly after creating the goal, but must first enter the runtime command queue.
- Automatic post-command driver checks `runtimeCommandQueue.hasPending()` before each round of continuation; when there is a pending command, it immediately stops the loop and lets the queue drain.
- The queued manual driver can start the first round of continuation after consuming its own queue slot; if there is a pending command after the first round, it will stop this round of loop and let the queue drain.
- The driver does not save the global state of "previous defer"; the background completion notification itself is the next trigger source.
- When task-notification and verifier disabled, notification is not interpreted as "continue active goal unconditionally".

Implementation boundaries:

- `input-facade.ts` is only responsible for user input boundaries: input history, attachments, custom command prompt, event subscription.
- goal continue while loop no longer exists in bootstrap layer.
- `runtime-command-queue.ts` no longer has a dedicated goal while loop for task-notification.
- `continueActiveTargetIfIdle(...)` is retained as the existing single-shot runtime API; the new manual loop public API enqueues the `target-continuation-loop` command, and command drain internally reuses `executeTargetContinuationCommand(...)` to prevent the post-command driver from re-queuing itself.

---

## File range

### Must change files

- `apps/pixcode-cli/packages/core/src/runtime/types.ts`
- `apps/pixcode-cli/packages/core/src/runtime/command-queue.ts`
- `apps/pixcode-cli/packages/core/src/runtime/internal-methods.ts`
- `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts`
- `apps/pixcode-cli/packages/core/src/runtime/methods/index.ts`
- `apps/pixcode-cli/packages/core/src/runtime/methods/target.ts`
- `apps/pixcode-cli/packages/core/src/runtime/methods/target-continuation-loop.ts`
- `apps/pixcode-cli/packages/core/src/runtime/methods/runtime-command-queue.ts`
- `apps/pixcode-cli/packages/bootstrap/src/app/input-facade.ts`
- `apps/pixcode-cli/packages/core/tests/runtime-tool-loop.test.ts`
- `apps/pixcode-cli/docs/design/v2/session-target.md`

### Do not change the file

- `apps/pixcode-cli/packages/core/src/subagent/runner.ts`
- `apps/pixcode-cli/packages/core/src/subagent/completion-notification.ts`
- `apps/pixcode-cli/packages/core/src/runtime/methods/background-notifications.ts`
- `apps/pixcode-cli/packages/core/src/tool/handlers/agent.ts`

---

## Phase 0: Baseline Check

**Goal:** Confirm the current workspace and current implementation without changing the code.

**Checklist:**

- [x] View workspace status.

```bash
git status --short
git diff --name-status
git diff --cached --name-status
```

Passing standards:

- Staged, unstaged, and untracked files have clear boundaries.
- No commit created.

- [x] Check the current two loops.

```bash
rg -n "continueActiveTargetTurns|continueTargetAfterTaskNotification|hasPendingTaskNotificationCommand|executeTargetContinuationCommand|continueActiveTargetIfIdle|runtimeCommandQueue" \
  apps/pixcode-cli/packages/core/src \
  apps/pixcode-cli/packages/bootstrap/src
```

Passing standards:

- `continueActiveTargetTurns` is located in `input-facade.ts`.
- `continueTargetAfterTaskNotification` and `hasPendingTaskNotificationCommand` are in `runtime-command-queue.ts`.
- `executeTargetContinuationCommand` is located in `target.ts`.
- `continueActiveTargetIfIdle` still exists as a single-shot API.

- [x] Confirm that background-running defer fix is ​​still in place.

```bash
cd apps/pixcode-cli/packages/core
./node_modules/.bin/vitest run tests/runtime-tool-loop.test.ts -t "continues active goals without verification while background tasks are running|defers goal completion verification while background tasks are still running"
```

Passing standards:

- Both tests passed.
- running background defer in `target.ts` is only triggered when `verifyBeforeContinue === true`.

---

## Phase 1: Extract Runtime-Owned Driver

**Goal:** Extract a unified active target loop in the runtime, and the caller will not be migrated yet.

**Modify file:**

- `apps/pixcode-cli/packages/core/src/runtime/types.ts`
- `apps/pixcode-cli/packages/core/src/runtime/command-queue.ts`
- `apps/pixcode-cli/packages/core/src/runtime/internal-methods.ts`
- `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts`
- `apps/pixcode-cli/packages/core/src/runtime/methods/index.ts`
- `apps/pixcode-cli/packages/core/src/runtime/methods/target.ts`
- `apps/pixcode-cli/packages/core/src/runtime/methods/target-continuation-loop.ts`
- `apps/pixcode-cli/packages/core/tests/runtime-tool-loop.test.ts`

**New type:**

```ts
export type ActiveTargetLoopTrigger =
  | "manual"
  | "user-prompt"
  | "task-notification";

export interface ContinueActiveTargetLoopOptions {
  abortSignal?: AbortSignal;
  inputId?: string;
  traceContext?: TraceContext;
  trigger: ActiveTargetLoopTrigger;
  verifyBeforeFirstContinue?: boolean;
}
```

**New runtime method:**

```ts
continueActiveTargetLoop(
  options: ContinueActiveTargetLoopOptions,
): Promise<TurnResult | null>;
```

**Implementation requirements:**

- The public method implementation is placed in `apps/pixcode-cli/packages/core/src/runtime/methods/target-continuation-loop.ts` and is responsible for enqueuing the `target-continuation-loop` command.
- The internal driver `runActiveTargetContinuationLoop(...)` is placed in the same file and is called when the queue consumes command or post-command hook.
- Automatic post-command driver checks `this.runtimeCommandQueue.hasPending()` before starting each round.
- The queued manual driver does not give way in the first round due to queue pending. After the first round, it gives way according to pending queue.
- Use `executeTargetContinuationCommand.call(this, ...)` to execute a single round of verifier/continuation.
- Do not call `continueActiveTargetIfIdle(...)`.
- First pass `verifyBeforeContinue` from `verifyBeforeFirstContinue === true`.
- After each continuation succeeds, the next round `verifyBeforeContinue = true`.
- When `trigger === "task-notification"` and verifier is disabled, it will be returned directly without direct continuation.

**Checklist:**

- [x] Add test: `runs the runtime-owned active target loop until verification stops it`.

Test points:

- Create active target.
- The first verifier returns `passed: false` and a non-empty `nextAction`.
- The driver performs a continuation turn.
- The second verifier returns `passed: true`.
- The request sequence is `["verifier-fail", "continuation", "verifier-pass"]`.
- The return value is the `TurnResult` of the continuation turn.

- [x] Run the new test and confirm the failure.

```bash
cd apps/pixcode-cli/packages/core
./node_modules/.bin/vitest run tests/runtime-tool-loop.test.ts -t "runs the runtime-owned active target loop until verification stops it"
```

Failure criteria:

- `continueActiveTargetLoop` does not exist or is not exposed.

- [x] Added `ActiveTargetLoopTrigger` and `ContinueActiveTargetLoopOptions` in `types.ts`.
- [x] Add `target-continuation-loop` runtime command in `command-queue.ts`.
- [x] Add `continueActiveTargetLoop(...)` in `internal-methods.ts`.
- [x] Add public method declaration in `agent-runtime.ts`.
- [x] Implement `continueActiveTargetLoop(...)` in `target-continuation-loop.ts`.
- [x] Install `continueActiveTargetLoop(...)` in `methods/index.ts`.
- [x] Run Phase 1 tests.

```bash
cd apps/pixcode-cli/packages/core
./node_modules/.bin/vitest run tests/runtime-tool-loop.test.ts -t "runs the runtime-owned active target loop until verification stops it"
```

Passing standards:

- Test passed.
- `continueActiveTargetIfIdle(...)` is not called within `continueActiveTargetLoop(...)`.
- `continueActiveTargetIfIdle(...)` remains.

---

## Phase 2: Prompt Command connects to Driver and removes Bootstrap Loop

**Goal:** After the normal user prompt command is completed, the driver is called by the runtime command execution side; `input-facade.ts` no longer has its own while loop.

**Modify file:**

- `apps/pixcode-cli/packages/core/src/runtime/types.ts`
- `apps/pixcode-cli/packages/core/src/runtime/methods/runtime-command-queue.ts`
- `apps/pixcode-cli/packages/bootstrap/src/app/input-facade.ts`
- `apps/pixcode-cli/packages/core/tests/runtime-tool-loop.test.ts`

**Interface adjustment:**

Add a post-turn driver option to the prompt command to prevent all bare `runtime.executeTurn(...)` calls from being expanded into automatic goal continuations:

```ts
export interface ExecuteTurnOptions {
  ...
  continueActiveTargetAfterTurn?: boolean;
}
```

Runtime command execution-side semantics:

```ts
const result = await this.executeTurnCommand(
  command.input,
  command.attachments,
  command.options,
);
const continuationResult =
  command.options?.continueActiveTargetAfterTurn === true
    ? await this.continueActiveTargetLoop({
        abortSignal: command.options.abortSignal,
        inputId: command.options.inputId,
        traceContext: command.options.traceContext ?? command.traceContext,
        trigger: "user-prompt",
        verifyBeforeFirstContinue: true,
      })
    : null;
command.resolve(continuationResult ?? result);
```

bootstrap semantics:

- `runPromptTurn()` only calls `deps.runtime.executeTurn(...)`.
- `runPromptTurn()` passes `continueActiveTargetAfterTurn: true` to `executeTurn(...)`.
- `input-facade.ts` Removed `continueActiveTargetTurns(...)`.
- The `continueActiveTarget` API calls `runtime.continueActiveTargetLoop(...)` instead, with `verifyBeforeFirstContinue: false`.

**Checklist:**

- [x] Add core test: `prompt command can run post-turn active target loop when requested`.

Test points:

- Create active target.
- Call `runtime.executeTurn("finish target", undefined, { continueActiveTargetAfterTurn: true })`.
- The first request is the user prompt.
- verifier returns `passed: false` and a non-empty `nextAction`.
- continuation requests execution once.
- The second verifier returns `passed: true`.
- `executeTurn(...)` resolves as continuation result.

- [x] Add core test: `plain executeTurn does not run post-turn active target loop without opt-in`.

Test points:

- Create active target.
- Call `runtime.executeTurn("plain prompt")` without passing `continueActiveTargetAfterTurn`.
- Assert only prompt request, no verifier or continuation request.

- [x] Add core test: `prompt post-turn active target loop propagates continuation errors`.

Test points:

- Create active target.
- prompt turn completed successfully.
- verifier returns `passed: false` and a non-empty `nextAction`.
- continuation request throws an error.
- `executeTurn(...)` does not swallow the error, and finally wraps the error reject with the existing `Turn execution failed`, and the underlying cause retains the continuation error.

- [x] Add core test: `manual active target loop starts without first verification`.

Test points:

- Create active target.
- Call `runtime.continueActiveTargetLoop({ trigger: "manual", verifyBeforeFirstContinue: false })`.
- Assert that the first request is a continuation without running verifier first.
- After continuation, run verifier according to the existing strategy in the next round.

- [x] Add core test: `manual active target loop queues behind an active prompt turn`.

Test points:

- Create active target.
- Start a blocked normal prompt turn.
- Call `runtime.continueActiveTargetLoop({ trigger: "manual", verifyBeforeFirstContinue: false })`.
- Assert that the manual loop will not settle prematurely during the active prompt.
- After the prompt is completed, the queue consumes the manual continuation command and starts the first round of continuation.

- [x] Run the new core test in Phase 2 to confirm that the first two failed.

```bash
cd apps/pixcode-cli/packages/core
./node_modules/.bin/vitest run tests/runtime-tool-loop.test.ts -t "prompt command can run post-turn active target loop when requested|plain executeTurn does not run post-turn active target loop without opt-in|manual active target loop starts without first verification|manual active target loop queues behind an active prompt turn"
```

Failure criteria:

- `continueActiveTargetAfterTurn` has not yet taken effect.
- `runRuntimeCommand` prompt branch has not yet called the driver.

- [x] Add `continueActiveTargetAfterTurn?: boolean` in `ExecuteTurnOptions`.
- [x] Confirm that `PromptRuntimeCommand` continues to reuse `ExecuteTurnOptions` without additionally copying fields.
- [x] Modify `continueActiveTargetLoop(...)` public API: only responsible for enqueuing `target-continuation-loop` command.
- [x] Modify `runtime-command-queue.ts`: call internal driver when consuming `target-continuation-loop` command.
- [x] Modify the prompt branch of `runtime-command-queue.ts`: `executeTurnCommand(...)` and then press `continueActiveTargetAfterTurn` to call the driver, and use `continuationResult ?? result` to resolve.
- [x] Modify `input-facade.ts`: delete `continueActiveTargetTurns(...)`.
- [x] Modify `input-facade.ts`: `runPromptTurn()` passes `continueActiveTargetAfterTurn: true` to `executeTurn(...)`.
- [x] Modify `input-facade.ts`: `continueActiveTarget` calls `runtime.continueActiveTargetLoop({ trigger: "manual", verifyBeforeFirstContinue: false })`.
- [x] Confirm that the steer path does not pass `continueActiveTargetAfterTurn` nor call `continueActiveTargetLoop(...)`.

```bash
rg -n "continueActiveTargetTurns|continueActiveTargetAfterTurn|continueActiveTargetLoop|steerTurn" apps/pixcode-cli/packages/bootstrap/src/app/input-facade.ts
```

Passing standards:

- `continueActiveTargetTurns` has no results.
- `continueActiveTargetAfterTurn` only appears in `executeTurn(...)` options of `runPromptTurn()`.
- `continueActiveTargetLoop` only appears in `continueActiveTarget` API.
- The steer branch has no post-turn driver call.

- [x] Run Phase 2 tests.

```bash
cd apps/pixcode-cli
./node_modules/.bin/vitest run packages/core/tests/runtime-tool-loop.test.ts -t "prompt command can run post-turn active target loop when requested|plain executeTurn does not run post-turn active target loop without opt-in|manual active target loop starts without first verification|manual active target loop queues behind an active prompt turn|continues an active target when idle and accounts usage"
./node_modules/.bin/vitest run packages/bootstrap/tests/session-persistence.test.ts -t "submitPrompt|routes sendInput\\(auto\\) into the active turn queue"
```

Passing standards:

- Execute post-turn driver after runtime prompt command opt-in.
- Bare `runtime.executeTurn(...)` is not expanded behavior.
- `/goal` manual continuation still starts directly without verifier first.
- input-facade no longer holds a while loop.
- The steer path does not trigger the post-turn driver.

---

## Phase 3: Task Notification Command is connected to the same Driver

**Goal:** The task-notification command calls the same runtime driver after completing the notification turn and deletes the dedicated while loop.

**Modify file:**

- `apps/pixcode-cli/packages/core/src/runtime/methods/runtime-command-queue.ts`
- `apps/pixcode-cli/packages/core/tests/runtime-tool-loop.test.ts`

**Implementation requirements:**

In the task-notification branch:

```ts
await this.executeTurnCommand(command.text, undefined, {
  inputSource: "background_task",
  inputVisibility: "model-only",
  recordedInputMessageId: messageId,
  skipInputRecord: true,
  skipUserPromptSubmitHooks: true,
  traceContext: command.traceContext,
});
await this.continueActiveTargetLoop({
  traceContext: command.traceContext,
  trigger: "task-notification",
  verifyBeforeFirstContinue: true,
});
```

delete:

- `hasPendingTaskNotificationCommand(...)`
- `continueTargetAfterTaskNotification(...)`
- `runtime-command-queue.ts` import of `executeTargetContinuationCommand`

**Checklist:**

- [x] Add test: `task notification trigger yields to queued runtime commands before another target iteration`.

Test points:

- Create active target.
- enqueue background `task-notification`.
- verifier returns `passed: false` after notification turn.
- Block after the continuation turn starts.
- continuation blocks the enqueue normal user prompt.
- After the continuation is completed, the driver sees `runtimeCommandQueue.hasPending()` and stops the second round of verifier.
- The request sequence is `["notification", "verifier-fail", "continuation", "prompt"]`.

- [x] Add test: `task notification trigger does not continue active target when verification is disabled`.

Test points:

- runtime config setting `targetCompletionVerification: { enabled: false }`.
- Create active target.
- enqueue background `task-notification`.
- Assert that only notification requests occur.
- Assert that there is no verifier request.
- Assert that there is no continuation request.

- [x] Run the new test and confirm the failure.

```bash
cd apps/pixcode-cli/packages/core
./node_modules/.bin/vitest run tests/runtime-tool-loop.test.ts -t "task notification trigger yields to queued runtime commands before another target iteration|task notification trigger does not continue active target when verification is disabled"
```

Failure criteria:

- The current task-notification dedicated loop does not give way to the overall queue-aware.
- Direct continuation appears after notification when verifier disabled.

- [x] Modify `runtime-command-queue.ts` and delete the dedicated task-notification goal loop.
- [x] Modify the task-notification branch to call `this.continueActiveTargetLoop(...)` after notification turn.
- [x] Run Phase 3 tests.

```bash
cd apps/pixcode-cli/packages/core
./node_modules/.bin/vitest run tests/runtime-tool-loop.test.ts -t "task notification trigger yields to queued runtime commands before another target iteration|task notification trigger does not continue active target when verification is disabled|runs pending background notifications before goal completion verification|continues the post-notification goal loop until verification stops it"
```

Passing standards:

- `runtime-command-queue.ts` no longer has a dedicated while loop for task-notification.
- task-notification and user prompt reuse the same runtime-owned driver.
- queued prompt is not preempted by notification follow-up.
- notification does not start direct continuation when verifier disabled.

---

## Phase 4: Boundary test completion

**Target:** Override the boundaries of no active target, running background defer, queue-aware prompt opt-in.

**Modify file:**

- `apps/pixcode-cli/packages/core/tests/runtime-tool-loop.test.ts`

**Checklist:**

- [x] Add test: `task notification without active target only sends the notification turn`.

Test points:

- Do not set active target.
- enqueue background `task-notification`.
- Assert that there is only one model request.
- Assert that the request content contains notification.

- [x] Add test: `task notification target loop defers verification while another background task is running`.

Test points:

- First append a running `BackgroundTaskStarted` event.
- Create active target.
- enqueue completed `task-notification`.
- Assert only notification request.
- Assert that there is no verifier request.
- Assert that there is no continuation request.

- [x] Add test: `post-turn active target loop yields when a prompt is already queued`.

Test points:

- The first prompt command opt-in post-turn driver.
- The first prompt enqueues the second prompt when executed.
- After the first prompt is completed, the driver sees queue pending and does not start the verifier.
- The second prompt is executed first.

- [x] Run Phase 4 tests.

```bash
cd apps/pixcode-cli/packages/core
./node_modules/.bin/vitest run tests/runtime-tool-loop.test.ts -t "task notification without active target only sends the notification turn|task notification target loop defers verification while another background task is running|post-turn active target loop yields when a prompt is already queued|defers goal completion verification while background tasks are still running"
```

Passing standards:

- No active target does not request additional models.
- running background defer still only affects verifier.
- prompt post-turn driver respects queue pending.
- There is no new deferred state.

---

## Phase 5: Documentation, cleaning, and overall verification

**Goal:** Update spec, clean up old names, run focused verification.

**Modify file:**

- `apps/pixcode-cli/docs/design/v2/session-target.md`
- Implementation and test files listed in this plan.

**Checklist:**

- [x] Update `apps/pixcode-cli/docs/design/v2/session-target.md` to add the following semantics:

```md
Active target post-turn continuation is owned by the runtime.
Bootstrap can request the runtime to run the post-turn active target loop for accepted user prompts, but bootstrap does not own the loop.
Background task notifications reuse the same runtime-owned active target loop after their model-only notification turn completes.
The loop reads current runtime/session facts each iteration and stops before continuation when the runtime command queue already has pending work.
```

- [x] Search for old loop names.

```bash
rg -n "continueActiveTargetTurns|continueTargetAfterTaskNotification|hasPendingTaskNotificationCommand|backgroundEnabled" \
  apps/pixcode-cli/packages/core \
  apps/pixcode-cli/packages/bootstrap \
  apps/pixcode-cli/docs
```

Passing standards:

- `continueActiveTargetTurns` has no results.
- `continueTargetAfterTaskNotification` has no result.
- No results for `hasPendingTaskNotificationCommand`.
- No results for `backgroundEnabled`.

- [x] Search whether the clear text of external product-specific keywords has been added in this diff.

```bash
git diff -- apps/pixcode-cli/packages/core/src apps/pixcode-cli/packages/bootstrap/src apps/pixcode-cli/packages/core/tests apps/pixcode-cli/packages/bootstrap/tests apps/pixcode-cli/docs/design/v2/loop/runtime-active-target-loop-plan.md \
  | perl -ne 'BEGIN { @blocked = map { pack("H*", $_) } ("434c41554445", "436c61756465", "636c61756465") } for $word (@blocked) { if (index($_, $word) >= 0) { print; $found = 1 } } END { exit($found ? 1 : 0) }'
```

Passing standards:

- The command has no output.
- exit code is 0.

- [x] Run focused tests.

```bash
cd apps/pixcode-cli
./node_modules/.bin/vitest run packages/core/tests/runtime-tool-loop.test.ts
./node_modules/.bin/vitest run packages/core/tests/runtime-command-queue.test.ts packages/core/tests/runtime-cancel.test.ts packages/core/tests/runtime-compact.test.ts
./node_modules/.bin/vitest run packages/bootstrap/tests/session-persistence.test.ts -t "submitPrompt|routes sendInput\(auto\) into the active turn queue"
```

Passing standards:

- All the above focused tests passed.
- `packages/bootstrap/tests/session-persistence.test.ts` currently still has provider-visible prompt fixture class failed when running in full; this is not the passing criterion for this runtime-owned loop change.

- [x] Run type checking and lint.

```bash
cd apps/pixcode-cli
pnpm --filter @pixcode/core typecheck
pnpm --filter @pixcode/bootstrap typecheck
pnpm --filter @pixcode/core lint
pnpm --filter @pixcode/bootstrap lint
```

Passing standards:

- `@pixcode/core` / `@pixcode/bootstrap` typecheck passed.
- Full lint is currently still blocked by the existing `max-lines` rule in the warehouse; the focused lint of this modified file has no new issues except `max-lines`.

- [x] Run diff hygiene.

```bash
git diff --check
git status --short
```

Passing standards:

- `git diff --check` passes.
- The workspace contains only the expected files.
- No commit created.

---

## Final acceptance checklist

- [x] runtime has only active target continue while loop.
- [x] `input-facade.ts` no longer contains `continueActiveTargetTurns(...)`.
- [x] `runtime-command-queue.ts` no longer contains `continueTargetAfterTaskNotification(...)`.
- [x] Normal user prompt triggers post-turn driver via runtime command opt-in.
- [x] Bare `runtime.executeTurn(...)` does not automatically trigger the goal loop when opt-in is not passed.
- [x] `/goal` uses `continueActiveTargetLoop(...)` for the first continuation after creating the target, and there is no verifier in the first round after queue consumption.
- [x] task-notification reuses the same `continueActiveTargetLoop(...)`.
- [x] driver respects `runtimeCommandQueue.hasPending()` before each continuation.
- [x] No direct continuation when task-notification and verifier disabled.
- [x] running background task still defer verifier, does not block manual continuation of verifier disabled.
- [x] steer active turn path does not trigger post-turn driver.
- [x] There is no new global deferred status, timer, polling, retry, fake-notified cover.
- [x] focused tests, typecheck, lint, diff check completed.
- [x] No commit created.
