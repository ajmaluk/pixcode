# Main Active Runtime Snapshot Implementation Plan

> Status (2026-07-15): Historical legacy UI implementation plan. `isMainActive` still exists in the task compatibility layer,
> However, the V4 conversation main link uses the phase, active works, and rows/control projection of the snapshot to determine the foreground work;
> The `useTaskRestore`, task-stream handler and old E2E paths below are not current implementation entries.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Converg `isMainActive` from the local temporary UI guess to a temporary projection synchronized with runtime snapshot / live monitor, ensuring that the bottom fake loading is not displayed when main idle + background running, ordinary messages do not enter the queue, and the queued prompt can be drained normally, and restore / reconnect will not misjudge the still running main turn.

**Architecture:** `mainActive` is used as the ephemeral field of `PixCodeSessionRuntimeSnapshot.runtime`, generated from the agent runtime active turn projection; the UI is uniformly synchronized to `TaskUiState.isMainActive` through `applyTaskSnapshotEphemeralRuntimeState()` and live stream/background monitor. The old `runtime.status`, `activeInputId`, and `activeTurnKind` status streams remain unchanged, and `isMainActive` is only read by three types of consumption points: main loading display, ordinary sending queue judgment, and queued prompt drain judgment.

**Tech Stack:** TypeScript, Zod protocol schema, Zustand store, Vitest, WDIO conversation-session E2E, pnpm workspace.

## Global Constraints

- Do not submit automatically; after implementation is completed and verification is passed, keep the workspace changes and wait for user confirmation.
- Do not write `runtime.activeTurnId` into `activeInputId`; the semantics are different.
- Do not change existing `runtime.status` / `displayedStatus` / `activeInputId` main status streams.
- Don't let background-only event set `isMainActive` to `true`.
- Snapshot synchronization must respect the existing stale / terminal freshness judgment and cannot allow the old snapshot to roll back `isMainActive` to an error state.
- Each phase must first complete the corresponding single test and pass it before entering the next phase.
- Finally, targeted E2E must be run to verify the three user-visible paths of foreground, background-only, and queue/drain.

---

## Scope And Non-Goals

### In Scope

- Add `mainActive` to protocol/runtime snapshot surface.
- mapper/projection layer generates `mainActive` from runtime active turn.
- UI snapshot restore / snapshot sync synchronizes `mainActive`.
- background monitor / foreground live stream event continues to maintain `isMainActive`.
- Added unit tests and targeted E2E.

### Out Of Scope

- Do not change the behavior of background task control, TaskStop, subagent runtime registry, and Bash auto-background.
- Do not adjust provider-visible content.
- The overall status system of ChatView will not be reconstructed.
- No new DB persistent fields are added; `mainActive` is a runtime ephemeral snapshot, not a task-index persistent state.

---

## Current Files And Responsibilities

- `packages/shared/src/pixcode-protocol/index.ts`
  - Define the Zod schema of the session runtime snapshot.
  - Added `runtime.mainActive?: boolean`.

- `packages/shared/src/pixcode-task-types.ts`
  - Define the snapshot TypeScript interface consumed on the UI/service side.
  - Added `PixCodeSessionRuntimeSnapshot.mainActive?: boolean`.

- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/session-mapper.ts`
  - Convert agent runtime projection / active turn to PixCode protocol snapshot.
  - Responsible for setting `mainActive: Boolean(input.activeTurn)`.

- `apps/pixcode-cli/packages/bootstrap/tests/pixcode-protocol.test.ts`
  - Override session mapper generation for `mainActive`.

- `packages/ui/src/hooks/taskSnapshotRuntimeStateSync.ts`
  - UI unified recovery of runtime ephemeral state.
  - Add synchronization of `runtime.mainActive` to `TaskUiState.isMainActive`.

- `packages/ui/src/hooks/taskStreamEventSnapshotSync.ts`
  - The live event pulls back the alignment entry of the snapshot.
  - Only apply `mainActive` in the accepted snapshot path and cannot bypass the existing stale judgment.

- `packages/ui/src/hooks/useTaskRestore.ts`
  - Read fresh snapshot and call `applyTaskSnapshotEphemeralRuntimeState()` when switching/restoring task.
  - Confirm restore path restores `isMainActive` with new fields.

- `packages/ui/src/store/pixcodeSessionStoreTaskSlice.ts`
  - Already have `setTaskMainActive()` and `setTaskRuntimeState(non-running)` cleaning logic.
  - Only make small adjustments when necessary to avoid adding duplicate cleaning paths.

- `packages/ui/src/hooks/taskStreamEventHandlers.ts`
  - foreground live stream event handler.
  - Keep main activity event set to `isMainActive=true`; do not let background child tool event set to true.

- `packages/ui/src/lib/pixcodeTaskRuntimeMonitor.ts`
  - inactive/background task event monitor.
  - Keep active task run started / main chunks set to true; terminal clears false through runtime non-running.

- `packages/ui/test/chatStatus.test.ts`
  - Override mainActivity status derivation.

- `packages/ui/test/usePixCodeChatSendPromptQueuePolicy.test.ts`
  - Override whether normal sending enters the queue.

- `packages/ui/test/pixcodeTaskRuntimeMonitorQueueDrain.test.ts`
  - Override queued prompt drain.

- `packages/ui/test/taskSnapshotRuntimeStateSync.test.ts`
  - Modify if it already exists; create if it does not exist.
  - Override snapshot synchronization `mainActive`.

- `packages/desktop/test/e2e/conversation-session/background/conversation-session-background.test.ts`
  - Targeted E2E covers foreground loading, background-only no fake loading, and background running to send ordinary messages directly.

---

## Phase 0: Baseline Audit And Red Test Plan

**Purpose:** Before changing the implementation, confirm the current consumption side and missing side of `isMainActive`, and write the tests that must fail this round.

**Files:**

- Inspect: `packages/ui/src/store/pixcodeSessionStoreTaskSlice.ts`
- Inspect: `packages/ui/src/hooks/taskSnapshotRuntimeStateSync.ts`
- Inspect: `packages/ui/src/hooks/taskStreamEventSnapshotSync.ts`
- Inspect: `packages/ui/src/hooks/useTaskRestore.ts`
- Inspect: `packages/ui/src/hooks/taskStreamEventHandlers.ts`
- Inspect: `packages/ui/src/lib/pixcodeTaskRuntimeMonitor.ts`
- Inspect: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/session-mapper.ts`
- Inspect: `apps/pixcode-cli/packages/bootstrap/tests/pixcode-protocol.test.ts`

### Checklist

- [ ] Run current usage scan:

```bash
rg -n "isMainActive|setTaskMainActive|mainActive|activeTurnId|activeTurnKind" \
  packages/ui/src packages/ui/test packages/shared/src apps/pixcode-cli/packages/bootstrap
```

Expected:

- `isMainActive` appears only in store, explicit main-active writers, send/queue/drain/display consumers, and tests.
- No existing `mainActive` protocol field yet.

- [ ] Confirm current tests still pass before starting:

```bash
pnpm exec vitest run \
  packages/ui/test/chatStatus.test.ts \
  packages/ui/test/usePixCodeChatSendPromptQueuePolicy.test.ts \
  packages/ui/test/pixcodeTaskRuntimeMonitorQueueDrain.test.ts
```

Expected: PASS before this plan starts changing snapshot behavior.

- [ ] Write down the RED expectations for Phase 1 and Phase 2:
  - Protocol snapshot from active turn should contain `runtime.mainActive === true`.
  - Protocol snapshot from idle runtime should contain `runtime.mainActive === false`.
  - UI snapshot sync should set `TaskUiState.isMainActive` from `runtime.mainActive`.
  - Accepted terminal runtime should leave `isMainActive === false`.

**Phase 0 Exit Criteria**

- [ ] Current baseline tests pass.
- [ ] No code has been changed except, if desired, local notes in this plan.
- [ ] Proceed to Phase 1 only after confirming the test targets and file paths.

---

## Phase 1: Add `runtime.mainActive` To Protocol Snapshot Surface

**Purpose:** Let the snapshot itself carry the fact whether main is active to avoid the UI temporarily guessing from `activeTurnId`.

**Files:**

- Modify: `packages/shared/src/pixcode-protocol/index.ts`
- Modify: `packages/shared/src/pixcode-task-types.ts`
- Modify: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/session-mapper.ts`
- Test: `apps/pixcode-cli/packages/bootstrap/tests/pixcode-protocol.test.ts`

**Interfaces Produced:**

```ts
// packages/shared/src/pixcode-task-types.ts
export interface PixCodeSessionRuntimeSnapshot {
  mainActive?: boolean;
}
```

```ts
// packages/shared/src/pixcode-protocol/index.ts
mainActive: z.boolean().optional();
```

**Implementation Notes:**

- In the session mapper, compute:

```ts
const mainActive = Boolean(input.activeTurn);
```

- Include `mainActive` in the runtime snapshot object.
- Keep `activeTurnId` and `activeTurnKind` unchanged.
- Emit explicit `false` for idle snapshots when the mapper owns the runtime object. Keep schema optional for backward compatibility with older snapshots.

### Checklist

- [ ] Add RED protocol test for active turn snapshot.

Add a test near existing active turn snapshot tests in:
`apps/pixcode-cli/packages/bootstrap/tests/pixcode-protocol.test.ts`

Test intent:

```ts
it("marks runtime mainActive while a session active turn exists", async () => {
  // Arrange fake app runtime with getActiveTurnInfo() returning a regular active turn.
  // Act buildSessionSnapshot(...).
  // Assert snapshot.runtime.mainActive === true.
  // Assert snapshot.runtime.activeTurnId is still the runtime turn id.
});
```

Expected RED before implementation:

```bash
pnpm --filter @pixcode/pixcode-cli-bootstrap test -- pixcode-protocol.test.ts -t "marks runtime mainActive"
```

If the package script differs locally, use:

```bash
pnpm exec vitest run apps/pixcode-cli/packages/bootstrap/tests/pixcode-protocol.test.ts -t "marks runtime mainActive"
```

Expected: FAIL because `runtime.mainActive` is missing.

- [ ] Add RED protocol test for idle snapshot.

Test intent:

```ts
it("marks runtime mainActive false when no session active turn exists", async () => {
  // Arrange fake runtime getActiveTurnInfo() returns undefined.
  // Assert snapshot.runtime.mainActive === false.
  // Assert snapshot.runtime.activeTurnId is undefined.
});
```

- [ ] Implement schema/type changes.

Change:

- `packages/shared/src/pixcode-protocol/index.ts`
- `packages/shared/src/pixcode-task-types.ts`

- [ ] Implement mapper change.

Change:

- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/session-mapper.ts`

Add `mainActive` to the runtime snapshot object generated from active turn state.

- [ ] Run Phase 1 tests.

```bash
pnpm exec vitest run apps/pixcode-cli/packages/bootstrap/tests/pixcode-protocol.test.ts -t "mainActive"
pnpm typecheck
```

Expected:

- New protocol tests pass.
- Typecheck passes.

**Phase 1 Exit Criteria**

- [ ] Active runtime snapshot has `mainActive: true`.
- [ ] Idle runtime snapshot has `mainActive: false`.
- [ ] `activeTurnId` is still not used as `activeInputId`.
- [ ] Phase 1 tests and `pnpm typecheck` pass before Phase 2.

---

## Phase 2: Sync `mainActive` From Accepted Snapshots Into UI Store

**Purpose:** Let restore / reconnect use `mainActive` in snapshot, and only apply it on the accepted snapshot path to avoid the stale snapshot rollback state.

**Files:**

- Modify: `packages/ui/src/hooks/taskSnapshotRuntimeStateSync.ts`
- Modify: `packages/ui/src/hooks/taskStreamEventSnapshotSync.ts`
- Test: `packages/ui/test/taskSnapshotRuntimeStateSync.test.ts` or create it if missing
- Test: `packages/ui/test/pixcodeTaskRuntimeMonitorQueueDrain.test.ts`

**Interfaces Consumed:**

```ts
runtime?: Pick<
  PixCodeSessionRuntimeSnapshot,
  | "activeTurnKind"
  | "mainActive"
  | "contextUsage"
  | "apiRetry"
  | "goalStats"
  | "goalVerifications"
  | "plan"
  | "todoGroups"
>
```

**Implementation Notes:**

- `applyTaskSnapshotEphemeralRuntimeState()` should apply `runtime.mainActive` only when the field is present:

```ts
if (runtime?.mainActive !== undefined) {
  store.setTaskMainActive(workspacePath, taskId, runtime.mainActive, workspaceIdentity);
}
```

- Do not infer `mainActive` from `activeTurnId` in UI.
- Do not write `activeTurnId` into `activeInputId`.
- `setTaskRuntimeState(non-running)` remains the terminal cleanup path and still clears `isMainActive=false`.
- In `syncTaskSnapshotAfterEvent()`, keep calling `applyTaskSnapshotEphemeralRuntimeState()` only after the existing freshness/stale decisions have accepted the snapshot for ephemeral sync.
- If a test exposes that stale terminal snapshots still apply ephemeral fields, adjust the call site by passing a filtered runtime object for stale terminal branches rather than adding ad hoc guards inside the store.

### Checklist

- [ ] Add RED test: snapshot runtime restores main active.

Create or update:
`packages/ui/test/taskSnapshotRuntimeStateSync.test.ts`

Test intent:

```ts
it("restores isMainActive from runtime.mainActive", () => {
  applyTaskSnapshotEphemeralRuntimeState({
    runtime: {
      mainActive: true,
      activeTurnKind: "regular",
    },
    workspacePath,
    taskId,
  });

  expect(getTaskUiState(workspaceState, taskId).isMainActive).toBe(true);
});
```

Expected RED:

```bash
pnpm exec vitest run packages/ui/test/taskSnapshotRuntimeStateSync.test.ts -t "restores isMainActive"
```

Expected: FAIL before implementation.

- [ ] Add RED test: snapshot runtime can clear main active.

Test intent:

```ts
it("clears isMainActive when accepted runtime.mainActive is false", () => {
  store.setTaskMainActive(workspacePath, taskId, true);
  applyTaskSnapshotEphemeralRuntimeState({
    runtime: { mainActive: false },
    workspacePath,
    taskId,
  });

  expect(getTaskUiState(workspaceState, taskId).isMainActive).toBe(false);
});
```

- [ ] Implement `mainActive` sync in `applyTaskSnapshotEphemeralRuntimeState()`.

- [ ] Run Phase 2 focused tests.

```bash
pnpm exec vitest run \
  packages/ui/test/taskSnapshotRuntimeStateSync.test.ts \
  packages/ui/test/pixcodeTaskRuntimeMonitorQueueDrain.test.ts
```

Expected: PASS.

- [ ] Run regression tests for send/queue policy.

```bash
pnpm exec vitest run \
  packages/ui/test/chatStatus.test.ts \
  packages/ui/test/usePixCodeChatSendPromptQueuePolicy.test.ts \
  packages/ui/test/pixcodeTaskRuntimeMonitorQueueDrain.test.ts
```

Expected: PASS.

**Phase 2 Exit Criteria**

- [ ] Restore path can set `isMainActive=true` from snapshot.
- [ ] Accepted snapshot can clear `isMainActive=false`.
- [ ] No UI code infers `mainActive` from `activeTurnId`.
- [ ] Focused UI tests pass before Phase 3.

---

## Phase 3: Align Live Event And Background Monitor Updates

**Purpose:** Ensure that after switching to the background, the monitor maintains `isMainActive` just like updating other runtime states, and the background-only event does not pollute the main active.

**Files:**

- Modify: `packages/ui/src/hooks/taskStreamEventHandlers.ts`
- Modify: `packages/ui/src/lib/pixcodeTaskRuntimeMonitor.ts`
- Test: `packages/ui/test/pixcodeTaskRuntimeMonitorQueueDrain.test.ts`
- Test: `packages/ui/test/usePixCodeChatSendPromptQueuePolicy.test.ts`

**Implementation Notes:**

- Keep setting `isMainActive=true` for main turn facts:
  - `task_run_started`
  - `goal_iteration_started`
  - running context compaction timeline
  - `agent_message_chunk`
  - `agent_thought_chunk`
  - background monitor `task_run_started` for inactive task
- Do not set `isMainActive=true` for background-only facts:
  - `background_bash_jobs_update`
  - mirrored child `tool_call` / `tool_call_update` from background subagent
  - background control UI updates
- Do not duplicate terminal cleanup; terminal/non-running remains centralized in `setTaskRuntimeState(non-running)`.

### Checklist

- [ ] Audit live writers.

```bash
rg -n "setTaskMainActive" packages/ui/src/hooks packages/ui/src/lib
```

Expected:

- Writers correspond to main turn start/chunk paths or queued prompt drain/direct send.
- No background-only update path writes `true`.

- [ ] Add or confirm test: background-only streaming does not queue normal prompt.

Existing target:
`packages/ui/test/usePixCodeChatSendPromptQueuePolicy.test.ts`

Expected assertion:

```ts
expect(
  shouldQueuePromptForMainActivity({
    currentStatus: "idle",
    runtimeState: { activeInputId: "background-run", status: "streaming" },
    isMainActive: false,
    stopRequested: false,
    queuedPromptCount: 0,
  }),
).toBe(false);
```

- [ ] Add or confirm test: main-active streaming still queues normal prompt.

Expected assertion:

```ts
expect(
  shouldQueuePromptForMainActivity({
    currentStatus: "idle",
    runtimeState: { activeInputId: "main-run", status: "streaming" },
    isMainActive: true,
    stopRequested: false,
    queuedPromptCount: 0,
  }),
).toBe(true);
```

- [ ] Add or confirm test: queued drain proceeds when only background keeps runtime streaming.

Existing target:
`packages/ui/test/pixcodeTaskRuntimeMonitorQueueDrain.test.ts`

Expected assertion:

- runtime status can be `streaming`
- activeInputId can be set to a background id
- `isMainActive` remains false
- `triggerTaskQueuedPromptDrain(...)` calls `sendPrompt(...)`

- [ ] Run Phase 3 focused tests.

```bash
pnpm exec vitest run \
  packages/ui/test/usePixCodeChatSendPromptQueuePolicy.test.ts \
  packages/ui/test/pixcodeTaskRuntimeMonitorQueueDrain.test.ts
```

Expected: PASS.

**Phase 3 Exit Criteria**

- [ ] Live main events set `isMainActive=true`.
- [ ] Background-only events do not set `isMainActive=true`.
- [ ] Terminal cleanup is not duplicated.
- [ ] Queue policy and drain tests pass before Phase 4.

---

## Phase 4: Restore / Reconnect Regression Coverage

**Purpose:** Fill the real gap in this round: `isMainActive` and runtime snapshot are consistent during restore/reconnect.

**Files:**

- Test: `packages/ui/test/taskSnapshotRuntimeStateSync.test.ts`
- Test: `packages/ui/test/usePixCodeChatSendPromptQueuePolicy.test.ts`
- Optional Test: `packages/ui/test/taskStreamEventSnapshotSync.test.ts` if existing helpers make stale snapshot behavior easy to isolate

### Checklist

- [ ] Add unit test: restore active snapshot makes normal send queue.

Test structure:

```ts
// 1. Apply snapshot ephemeral runtime { mainActive: true, activeTurnKind: "regular" }.
// 2. Set task runtime state to streaming.
// 3. Call shouldQueuePromptForMainActivity(... isMainActive from store ...).
// 4. Expect true.
```

- [ ] Add unit test: restore completed snapshot allows direct send.

Test structure:

```ts
// 1. Set isMainActive true.
// 2. Apply accepted runtime { mainActive: false } or setTaskRuntimeState(..., "completed").
// 3. Call shouldQueuePromptForMainActivity(...).
// 4. Expect false when no queued prompt, stop, timeline, or goal active.
```

- [ ] Add stale-snapshot regression if feasible.

Test intent:

- Current store has a new main active run.
- A stale terminal snapshot for an older run is processed.
- Existing stale guard prevents runtime terminal application.
- `isMainActive` remains true.

If the current test harness cannot call `syncTaskSnapshotAfterEvent()` cleanly without heavy setup, record this as covered by existing stale runtime tests and do not introduce a brittle mock-heavy test.

- [ ] Run Phase 4 tests.

```bash
pnpm exec vitest run \
  packages/ui/test/taskSnapshotRuntimeStateSync.test.ts \
  packages/ui/test/chatStatus.test.ts \
  packages/ui/test/usePixCodeChatSendPromptQueuePolicy.test.ts \
  packages/ui/test/pixcodeTaskRuntimeMonitorQueueDrain.test.ts
```

Expected: PASS.

**Phase 4 Exit Criteria**

- [ ] Active snapshot -> `isMainActive=true` -> normal send queues.
- [ ] Completed snapshot / terminal runtime -> `isMainActive=false` -> normal send can direct-send.
- [ ] Stale snapshot does not overwrite current active main semantics.
- [ ] Phase 4 tests pass before E2E.

---

## Phase 5: Targeted E2E Validation

**Purpose:** Verify that there is no regression in user-visible behavior, especially background-only no longer causes fake loading, while foreground still maintains the original loading.

**Files:**

- Modify if needed: `packages/desktop/test/e2e/conversation-session/background/conversation-session-background.test.ts`
- Modify if needed: `docs/conversation-session-case-catalog.md`
- Modify if needed: `docs/testing/conversation-session-background-e2e-coverage-matrix.md`
- Modify if needed: `docs/testing/conversation-session-e2e-coverage-matrix.md`
- Modify if needed: E2E fixture JSON files under:
  - `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-background.json`
  - `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-background.json`

### Checklist

- [ ] Confirm or add E2E: background subagent child tool update does not show main loading.

Expected:

- Background Agent control row is visible.
- Renderer store may receive child tool update.
- `chat-view` remains idle for main.
- No visible bottom `chat-loading`.

- [ ] Confirm or add E2E: foreground subagent child tool update still shows main loading.

Expected:

- Foreground Agent child tool update keeps main streaming.
- Bottom `chat-loading` appears.

- [ ] Confirm or add E2E: background running does not queue normal user prompt.

Expected:

- Main is idle.
- Background task is still running.
- User sends ordinary text.
- Provider receives the message as a new request.
- `queueCount` remains 0.

- [ ] Run targeted E2E only.

```bash
# workdir: packages/desktop
./node_modules/.bin/wdio run wdio.conf.ts \
  --spec ./test/e2e/conversation-session/background/conversation-session-background.test.ts \
  --mochaOpts.grep "Background subagent's child tool update|foreground subagent's child tool update|background task running user normal messages should be sent directly"
```

Expected:

- Targeted E2E passes.

**Phase 5 Exit Criteria**

- [ ] Targeted E2E passes.
- [ ] E2E docs / matrix / fixtures stay consistent if any E2E case is added or renamed.
- [ ] No broad E2E run is required unless targeted E2E or unit tests expose shared fixture risk.

---

## Phase 6: Final Verification And Review

**Purpose:** Complete verification before submission, but not automatic submission.

### Checklist

- [ ] Run focused unit tests.

```bash
# workdir: apps/pixcode-cli
./node_modules/.bin/vitest run \
  packages/bootstrap/tests/pixcode-protocol.test.ts -t "mainActive|last projected turn"
pnpm exec vitest run \
  packages/ui/test/taskSnapshotRuntimeStateSync.test.ts \
  packages/ui/test/chatStatus.test.ts \
  packages/ui/test/usePixCodeChatSendPromptQueuePolicy.test.ts \
  packages/ui/test/pixcodeTaskRuntimeMonitorQueueDrain.test.ts
```

Expected: PASS.

- [ ] Run typecheck.

```bash
pnpm typecheck
```

Expected: exit 0.

- [ ] Run lint.

```bash
pnpm lint
```

Expected: exit 0. Existing warnings are acceptable only if lint exits 0 and none are introduced by this change.

- [ ] Run whitespace check.

```bash
git diff --check
```

Expected: no output.

- [ ] Run targeted E2E from Phase 5.

Expected: PASS.

- [ ] Review diff boundaries.

```bash
git diff --stat
rg -n "mainActive|isMainActive|setTaskMainActive|activeTurnId|activeInputId" \
  packages/shared/src packages/ui/src packages/ui/test apps/pixcode-cli/packages/bootstrap
```

Expected:

- `mainActive` appears in protocol type/schema, mapper, UI snapshot sync, store, tests.
- `activeTurnId` is not written into `activeInputId`.
- `isMainActive` is consumed only by main loading, normal send queue decision, queued prompt drain, and tests.

**Phase 6 Exit Criteria**

- [ ] Unit tests pass.
- [ ] Typecheck passes.
- [ ] Lint exits 0.
- [ ] `git diff --check` passes.
- [ ] Targeted E2E passes.
- [ ] Final response reports verification evidence.
- [ ] Do not commit automatically.

---

## Expected Final Behavior

- Foreground main turn running:
  - `runtime.status` can be `streaming`
  - `TaskUiState.isMainActive === true`
  - bottom loading is visible
  - ordinary user send enters queue
  - queued prompt drain waits

- Background-only task running while main idle:
  - `runtime.status` may still be `streaming` because background task/control state is active
  - `TaskUiState.isMainActive === false`
  - bottom fake loading is hidden
  - ordinary user send goes directly
  - queued prompt drain can proceed

- Restore/reconnect active main turn:
  - snapshot carries `runtime.mainActive === true`
  - UI restore sets `TaskUiState.isMainActive === true`
  - bottom loading and queue behavior match an active main turn before live chunk arrives

- Restore/reconnect completed task:
  - snapshot carries `runtime.mainActive === false` or terminal runtime clears it
  - UI restore leaves `TaskUiState.isMainActive === false`
  - no fake loading
  - ordinary user send can start a new turn

---

## Self-Review Checklist

- [ ] The plan does not introduce a new durable DB field.
- [ ] The plan does not rename or repurpose `activeInputId`.
- [ ] The plan does not infer `mainActive` in ChatView/usePixCodeChat from `activeTurnId`.
- [ ] The plan keeps terminal cleanup centralized in `setTaskRuntimeState(non-running)`.
- [ ] The plan includes RED/GREEN unit tests before each implementation phase.
- [ ] The plan includes targeted E2E before final completion.
- [ ] The plan explicitly says not to auto-commit.
