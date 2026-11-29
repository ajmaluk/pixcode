# Electron Service Preflight Ordering Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate the ContextId/window race condition caused by the concurrent initialization of Desktop E2E project preflight and `wdio-electron-service` at the same stage.

**Architecture:** `config.before` only saves worker specs and does not execute any browser commands; `mochaOpts.rootHooks.beforeAll` executes renderer bridge preflight after waiting for all service/config `before` hooks in WDIO. You must use a root hook that is truly managed by Mocha, and cannot use WDIO config `beforeSuite` that will swallow ordinary exceptions; preflight rejection must abort the test body and generate a non-zero failure count, and prohibit `reloadSession()` within the same hook.

**Tech Stack:** WebdriverIO 9, `wdio-electron-service` 9, Mocha, Vitest, TypeScript.

## Global Constraints

- No fixed sleep or pseudo-completion poll based on `browser.electron` single field.
- Mocha root `beforeAll` must reuse `currentE2EWorkerSpecs`, retaining spec ownership in errors.
- Disable using WDIO config `beforeSuite` to host failure barriers; their normal exceptions are not propagated to Mocha.
- Preflight failure must not create a second Electron session within a worker hook.
- Use Chinese comments for bug reasons and repair reasons, and record independent `before-suite` lifecycle.
- Keep the user's existing I55 uncommitted changes. This commit only includes files listed in this plan.
- Must execute `pnpm --filter @pixcode/desktop typecheck:e2e`, `pnpm typecheck`, `pnpm lint`.

---

### Task 1: Serialize Electron service and renderer preflight

**Files:**

- Modify: `docs/testing/desktop-e2e-runtime-performance.md`
- Modify: `packages/desktop/wdio.conf.ts`
- Modify: `packages/desktop/test/e2eWindowTargetBinding.test.ts`
- Create: `packages/desktop/test/e2eRendererBridgeRootHook.test.ts`
- Create: `packages/desktop/test/e2e/helpers/e2e-renderer-bridge-root-hook.ts`
- Modify: `packages/desktop/test/e2e/helpers/e2e-worker-isolation.ts`
- Modify: `packages/desktop/test/e2eWorkerIsolation.test.ts`
- Modify: `packages/desktop/test/e2e/reporting/e2e-reporting-types.ts`

**Interfaces:**

- Consumes: WDIO `before(capabilities, specs)` and Mocha root `beforeAll` lifecycles.
- Produces: `before` only sets `currentE2EWorkerSpecs`; `mochaOpts.rootHooks.beforeAll` calls `runE2ERendererBridgePreflight(currentE2EWorkerSpecs)`; failure is counted as root-hook failure by Mocha, test body is not executed.

- [ ] **Step 1: Write the failed configuration contract test first**

Read `wdio.conf.ts` in `e2eWindowTargetBinding.test.ts`, assert that `before` does not call preflight, the configuration does not declare WDIO `beforeSuite`, `mochaOpts.rootHooks` calls preflight and records `before-suite`, and asserts that `runE2ERendererBridgePreflight` function fragment does not contain `browser.reloadSession()`. In `e2eRendererBridgeRootHook.test.ts`, use a real Mocha runner to verify that preflight rejection generates a failure and the test body is not executed. The health path order is preflight followed by test body.

- [ ] **Step 2: Run the test and confirm that it fails due to the old implementation**

Run: `pnpm vitest run packages/desktop/test/e2eWindowTargetBinding.test.ts`

Expected: FAIL, the error points to `async beforeSuite` still declared, `rootHooks` missing or the preflight function still containing `browser.reloadSession()`.

- [ ] **Step 3: Implement minimal repair**

Implement the following lifecycle structure in `wdio.conf.ts`:

```ts
async before(_capabilities, specs) {
  currentE2EWorkerSpecs = specs;
},
mochaOpts: {
  rootHooks: createE2ERendererBridgeRootHooks(async () => {
    await measureE2ELifecyclePhase("before-suite", { specs: currentE2EWorkerSpecs }, async () => {
      await runE2ERendererBridgePreflight(currentE2EWorkerSpecs);
    });
  }),
},
```

`createE2ERendererBridgeRootHooks` only registers the callback as a real Mocha `beforeAll`. `runE2ERendererBridgePreflight` only executes `waitForE2ERendererBridgePreflight()` once; returns successfully, otherwise calls `createE2ERendererBridgePreflightError(..., false)` directly. Delete the no longer used `shouldRebuildE2ESessionAfterPreflightFailure` import, implementation and corresponding unit test, and add `"before-suite"` to `E2ELifecyclePhase`.

- [ ] **Step 4: Run the targeted single test and confirm it passes**

Run: `pnpm vitest run packages/desktop/test/e2eWindowTargetBinding.test.ts packages/desktop/test/e2eRendererBridgeRootHook.test.ts packages/desktop/test/e2eWorkerIsolation.test.ts packages/desktop/test/e2eReportingLifecycle.test.ts`

Expected: PASS, 0 failures.

- [ ] **Step 5: Perform mandatory verification**

Run: `pnpm --filter @pixcode/desktop typecheck:e2e`

Run: `pnpm typecheck`

Run: `pnpm lint`

Expected: Three commands exit 0; existing warnings and new failures are reported separately.

- [ ] **Step 6: Review and submit**

Only stage seven implementation/test files and two documents for this task. Review staged diff and submit:

```text
fix(desktop-e2e): serialize renderer preflight startup
```
