# WSL Active Run Lifecycle Review Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fixed the problem of window-level WSL Host Pool mistaking `sendPrompt` ACK as the end of the run, and allowing the workspace release to synchronously recycle task metadata and dynamic event subscriptions on the Host side.

**Architecture:** `IPixCodeTaskService` exposes task-ready dynamic events driven by `PixCodeTaskIndexSyncer.onSessionReadyEvent`; Host uses workspace/task as the only active-run truth source, and ends counting when ready or startup fails. The total number of Hosts is aggregated by the tracker. After the workspace runtime is released successfully, the Host synchronously deletes the task meta, ready monitoring and dynamic event subscriptions of the workspace, and can re-establish the subscription when reattaching.

**Tech Stack:** TypeScript, Vitest, Electron UtilityProcess, `@pixcode/rpc` dynamic event, PixCode task index syncer.

## Global Constraints

- Start by updating and complying with the Active Run authority boundaries in `docs/superpowers/specs/2026-07-20-window-scoped-wsl-host-pooling-design.md`.
- The workspace identity uniformly uses `resolveWorkspaceKey({ workspaceIdentity, workspacePath })`; file execution still uses `workspacePath`.
- The desktop side continues to use `desktop-continuous`; this time the snapshot/gap/queue semantics of `web-remote-replayable` on the mobile side will not be changed.
- Fixed reasons and key timing comments to be in Chinese.
- `pnpm typecheck`, `pnpm lint` and affected single tests must be executed before completion.

---

### Task 1: Expose task ready authoritative event

**Files:**

- Modify: `packages/services/src/session/pixcodeTaskService.ts`
- Modify: `packages/services/src/pixcode-agent/pixcodeTaskServiceAdapter.ts`
- Test: `packages/services/test/pixcodeLegacyTaskCompatTaskIndex.test.ts`

**Interfaces:**

- Consumes: `PixCodeTaskIndexSyncer.onSessionReadyEvent`, the event reason is `prompt_completed | prompt_failed`.
- Produces: `PixCodeTaskReadyOutcome` and `IPixCodeTaskService.onDynamicTaskReady(taskId): Event<PixCodeTaskReadyOutcome>`.

- [x] **Step 1: Write failing tests**

  Subscribe to `service.onDynamicTaskReady(taskId)` in the adapter test, inject `prompt_completed`, `prompt_failed` and the ready events of other tasks respectively, and assert that only two events of the target task are received.

- [x] **Step 2: Verification test fails first**

  Run: `pnpm vitest run packages/services/test/pixcodeLegacyTaskCompatTaskIndex.test.ts`

  Expected: FAIL, prompting that `onDynamicTaskReady` does not exist.

- [x] **Step 3: Implement minimal interface and adapter mapping**

  ```ts
  export interface PixCodeTaskReadyOutcome {
    taskId: string;
    reason: "prompt_completed" | "prompt_failed";
  }

  onDynamicTaskReady(taskId: string): Event<PixCodeTaskReadyOutcome> {
    return Event.filter(
      Event.map(taskIndexSyncer.onSessionReadyEvent, (event) => ({
        taskId: event.target.taskId,
        reason: event.reason,
      })),
      (event) => event.taskId === taskId,
    );
  }
  ```

- [x] **Step 4: Verification service test passed**

  Run: `pnpm vitest run packages/services/test/pixcodeLegacyTaskCompatTaskIndex.test.ts`

  Expected: PASS.

### Task 2: Drive the only active-run tracker with ready

**Files:**

- Modify: `packages/desktop/src/host/hostWorkspaceTaskTracker.ts`
- Modify: `packages/desktop/src/host/index.ts`
- Test: `packages/desktop/test/hostWorkspaceTaskTracker.test.ts`

**Interfaces:**

- Consumes: `onDynamicTaskReady(taskId)` and `workspacePath/workspaceIdentity` in task meta.
- Produces: `begin(taskId, context)`, `finish(taskId, context)`, `getRunningTaskCount(context)`, `getTotalRunningTaskCount()`, `clearWorkspace(context)`; the same workspace/task repeated begin is idempotent.

- [x] **Step 1: Write failed tests for ACK-before-ready, repeated begin, cross-workspace aggregation and clear**

  The test does not call finish after begin (the simulation only receives ACK), and the assertion workspace is still 1; then the simulation ready drops to 0. Then assert that the same task is repeated, begin is not incremented, the total number of the two workspaces is correct, and clear only removes the target workspace.

- [x] **Step 2: Verify tracker test failed first**

  Run: `pnpm vitest run packages/desktop/test/hostWorkspaceTaskTracker.test.ts`

  Expected: FAIL, indicating that the new signature or aggregation API does not exist.

- [x] **Step 3: Implement task-keyed tracker and connect to Host**

  Establish a ready listener and begin before `sendPrompt`; ACK does not end the count, and ready or `sendPrompt` rejects to finish. Removed standalone `runningPromptCount`, `AgentRunningTaskCountChanged` is derived from `tracker.getTotalRunningTaskCount()`.

  ```text
  sendPrompt start -> subscribe ready -> begin(workspace, task) -> remote ACK
                                  |                         |
                                  | +-- stay active
                                  +-> prompt_completed/failed -> finish -> Main can release workspace
  ```

- [x] **Step 4: Verify that tracker and Host type checks pass**

  Run: `pnpm vitest run packages/desktop/test/hostWorkspaceTaskTracker.test.ts`

  Expected: PASS.

### Task 3: workspace release Clean up Host proxy status

**Files:**

- Create: `packages/desktop/src/host/hostRemoteWorkspaceProxyState.ts`
- Modify: `packages/desktop/src/host/index.ts`
- Test: `packages/desktop/test/hostRemoteWorkspaceProxyState.test.ts`

**Interfaces:**

- Consumes: `releaseWorkspacePreparation(context)` success result and `resolveWorkspaceKey(context)`.
- Produces: workspace-keyed subscription disposable map, and the behavior of cleaning task meta, ready subscription, tracker entry and dynamic workspace subscription after release.

- [x] **Step 1: Failed test of write release and reattach**

  Extract the workspace proxy-state registry that can be single-tested; register task meta, workspace subscription, and active ready listener and then release, assert that all three types of references are cleared, and then resubscribe to the same workspace successfully.

- [x] **Step 2: Verification test fails first**

  Run: `pnpm vitest run packages/desktop/test/hostRemoteWorkspaceProxyState.test.ts`

  Expected: FAIL, indicating that the registry/clear API does not exist.

- [x] **Step 3: Implement release cleanup**

  Only clean up after the underlying `releaseWorkspacePreparation` succeeds; the subscription container is changed from `Set` to `Map<workspaceKey, Disposable>`, and is deleted after calling `dispose()` during cleanup to avoid accumulated monitoring during the shared Host life cycle.

- [x] **Step 4: Run full verification**

  Run:

  ```powershell
  pnpm vitest run packages/desktop/test/hostWorkspaceTaskTracker.test.ts packages/desktop/test/hostRemoteWorkspaceProxyState.test.ts packages/services/test/pixcodeLegacyTaskCompatTaskIndex.test.ts
  pnpm typecheck
  pnpm lint
  ```

  Expected: All exit code 0.

- [x] **Step 5: Submit**

  ```powershell
  git add docs/superpowers/plans/2026-07-20-wsl-active-run-lifecycle-review-fix.md packages/services/src/session/pixcodeTaskService.ts packages/services/src/pixcode-agent/pixcodeTaskServiceAdapter.ts packages/services/test/pixcodeLegacyTaskCompatTaskIndex.test.ts packages/desktop/src/host/hostWorkspaceTaskTracker.ts packages/desktop/src/host/hostRemoteWorkspaceProxyState.ts packages/desktop/src/host/index.ts packages/desktop/test/hostWorkspaceTaskTracker.test.ts packages/desktop/test/hostRemoteWorkspaceProxyState.test.ts
  git commit -m "fix(remote): track WSL active runs until ready"
  ```
