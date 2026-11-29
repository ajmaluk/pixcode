# Electron Service Context Reload and I55 Repair Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fixed 6 Electron service ContextId preflight timeouts, real restart race conditions for I38/I39/I42, and I55 not explicitly establishing the `high` preflight state.

**Architecture:** Keep the existing `wdio-electron-service@9.2.1` launcher/capability contract, and use the project E2E service wrapper to include the main-process probe into the `before` completion condition; the old service will only reconnect to the bridge once when it swallows the first ContextId and fails. Real App reload inserts the old PID exit barrier through `overwriteCommand` between WebdriverIO `reloadSession` internal delete and new session creation; the wrapper's `onReload` reinitializes the CDP bridge and window binding. I55 Before creating Session A, explicitly select `high` through the real toolbar/V4 command, and then verify B inheritance and A/B isolation.

**Tech Stack:** WebdriverIO 9, `wdio-electron-service` 9.2.1, Electron 41, Mocha, Vitest, TypeScript.

## Global Constraints

- No fixed sleep is added; healthy startup only allows one readiness probe.
- bridge retry at most once, second failure must be propagated as infrastructure failure.
- After the internal delete of `reloadSession()` is completed and before creating a new session, you must wait for the old Electron main PID to exit, and then the service must be rebuilt through `onReload`; repeating `deleteSession()` in the outer layer is prohibited.
- I55's `high` can only be created by real user configuration actions and cannot be forged by the localStorage seed after the renderer is mounted.
- The reasons for bugs and reasons for fixing are kept in Chinese.
- Execute focused unit, fixture check, target E2E, desktop E2E typecheck, full typecheck and lint.
- Final commit to Conventional Commit.

---

### Task 1: Lock the Electron service readiness and reload contract

**Files:**

- Create: `packages/desktop/test/e2e/helpers/e2e-electron-service.ts`
- Create: `packages/desktop/test/e2e/helpers/e2e-electron-service-lifecycle.ts`
- Create: `packages/desktop/test/e2eElectronServiceLifecycle.test.ts`
- Modify: `packages/desktop/wdio.conf.ts`

- [x] Write the failure test first: health initialization is only called once; the first probe failure will reset/reconnect; the second failure is propagated; the service module exports the official launcher and custom worker at the same time.
- [x] Configure WDIO to load the local reload-aware service module and maintain the original `wdio-electron-service` launcher capabilities and rootDir configuration.
- [x] wrapper completes main-process bridge probe before root preflight, distinguishing service readiness and renderer readiness in errors.

### Task 2: Add old process exit barrier and service reconnection for real App reload

**Files:**

- Create: `packages/desktop/test/e2e/helpers/e2e-electron-reload.ts`
- Create: `packages/desktop/test/e2eElectronReload.test.ts`
- Modify: `packages/desktop/test/e2e/helpers/model-provider-restart.ts`

- [x] Write the failed test first: quit request returns the old primary PID; wait for the surviving process to exit; the PID must be reported after timeout; reload is called after the exit is completed.
- [x] `restartIntoWorkspace()` calls the safe reload helper after saving preferences; the helper wraps WDIO internal delete, waits for the old PID before creating a new session, and then restores localStorage and reloads the renderer.
- [x] Fixed `waitForSelectedModel()` diagnostic reading atomic `pixcode-last-agent-config`, removing misleading output for old detached keys.

### Task 3: Fix I55 by confirm semantics

**Files:**

- Modify: `packages/desktop/test/e2e/conversation-session/models/conversation-session-thought-level-session-isolation.test.ts`
- Modify: `docs/conversation-session-case-catalog.md`
- Modify: `docs/testing/conversation-session-e2e-coverage-matrix.md`
- Modify: `docs/testing/conversation-session-e2e-human-readable-cases.md`

- [x] After `prepareV4ConversationE2E()` and before starting A, actually switch DeepSeek thought to `high` and wait for V4 projection.
- [x] A initial release, B inheritance, A→max, and B/A continuation all retain network capture assertions.
- [x] Do not modify the provider default file and shared localStorage seed to accommodate the case.

### Task 4: Verification and submission

- [x] Run Electron lifecycle/reload, window target, preference seed focused unit.
- [x] Run fixture check on I55, Turbo switch/recovery.
- [x] Run I55, I38/I39/I42 target E2E respectively; I55 passed 3 consecutive times after repair, and I38/I39/I42 real reload 3/3 passed.
- [x] Run `pnpm --filter @pixcode/desktop typecheck:e2e`, `pnpm typecheck`, `pnpm lint`.
- [x] After checking there is no Electron/host/agent/Chromedriver Residual and review final diff.
- [x] Only temporarily save this task file and submit Conventional Commit.
