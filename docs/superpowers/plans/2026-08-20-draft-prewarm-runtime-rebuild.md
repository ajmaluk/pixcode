# Draft warm-up session runtime replacement and reconstruction Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After CUA Helper is ready and triggers agent runtime recycling, the draft state can automatically rebuild the preheating session and retransmit the image to the new session. Sending is prohibited during the rebuilding period.

**Architecture:** Reuse the existing `invalidateDraftRuntime` + `invalidationVersion` reconstruction channel - increment the version number when the runtime is replaced, and the coordinator automatically retires the old session and rebuilds it. Gate gates are separated into independent hooks (aligned with `useDraftModelReadinessGate` paradigm) and do not stack logic in SessionPane that exceeds max-lines. The accessory side decouples the "void" and "wake-up" chains and uses `restartEpoch` to wake them up in a unified manner.

**Tech Stack:** React 19 + zustand + vitest; `packages/ui` is the main battlefield.

**Spec:** `docs/superpowers/specs/2026-08-20-draft-prewarm-runtime-rebuild-design.md`

## Global Constraints

- Branch `fix/draft-prewarm-runtime-rebuild`, based on `feat/cua-merge-0819`. Do not mention the merge branch directly.
- Disable `--no-verify` from skipping git hooks.
- test from**repository root**run:`pnpm exec vitest run <path> -t "<Use case name>"`. from `packages/ui` Directory running will hit the root level workspace Configuration failed.
- The scope is only in **draft state** (`sessionId === null`). The formal conversational state (replaced after being sent) is non-objective and should not be changed casually.
- Do not modify the recycling semantics of `packages/services` and do not touch `hasActiveTurnRef`.
- The upper limit of rebuild timeout is **5000ms**; the upper limit of `runtimeRebuildRetryCount` is **5**; the upper limit of `autoRetryCount` remains unchanged at **1**.
- SessionPane.tsx has been `oxlint-disable eslint(max-lines)`, new logic will be hooked, and large sections of logic must not be added to it.

---

### Task 1: Lock coordinator reconstruction hypothesis

The entire solution is based on the assumption that incrementing `invalidationVersion` after `binding.discard()` can unblock `blockedInvalidationVersion` and re-establish the warm-up session. The conclusion from code reading is that `useDraftSessionPrewarm.ts:297-302` will clear the gate when the version changes, but there is no test to lock it. Prove it with tests first. If it doesn't hold true, the whole plan will have to be redone.

**This task is not expected to require changes to the product code** - only testing. If a test fails unexpectedly, stop and report it. Don't change the test to accommodate the implementation.

**Files:**

- Test: `packages/ui/test/v4DraftSessionPrewarm.test.ts` (append use case inside `describe("useDraftSessionPrewarm workspace owner")`)

**Interfaces:**

- Consumes: The file already has `PrewarmHarness`, `acceptedCreateAck`, `flushMicrotasks`, `installMinimalDom`, `mountedRoots`
- Produces: None (pure testing)

- [ ] **Step 1: Write use cases**

Insert after the last `it(...)` and before the end of `});` in `packages/ui/test/v4DraftSessionPrewarm.test.ts`:

```ts
it("increment invalidationVersion after discarding → unblock and rebuild the warm-up session", async () => {
  const calls: Array<{ type: string; sessionId: string | null }> = [];
  let createCount = 0;
  const dispatch = vi.fn(async (type: string, _payload: unknown, sessionId: string | null) => {
    calls.push({ type, sessionId });
    if (type === "createSession") {
      createCount += 1;
      return acceptedCreateAck(`draft-${createCount}`);
    }
    return { status: "accepted" as const };
  });
  const transportIdentity = {};
  const observed: Array<{ sessionId: string; discard(): void } | null> = [];
  const root = createRoot(installMinimalDom());
  mountedRoots.push(root);
  const renderVersion = (invalidationVersion: number) =>
    createElement(PrewarmHarness, {
      workspaceKey: "/local/workspace",
      paneId: "workspace-main",
      invalidationVersion,
      transportIdentity,
      dispatchCommand: dispatch,
      onRender: (binding) => observed.push(binding),
    });

  await act(async () => {
    root.render(renderVersion(0));
    await flushMicrotasks();
  });
  expect(observed.at(-1)?.sessionId).toBe("draft-1");

  // Subscription failure path: SessionPane will call discard(), which marks the current version as blocked.
  await act(async () => {
    observed.at(-1)?.discard();
    await flushMicrotasks();
  });
  expect(observed.at(-1)).toBeNull();

  //Do not rebuild the same version (blocked takes effect).
  await act(async () => {
    root.render(renderVersion(0));
    await flushMicrotasks();
  });
  expect(calls.filter((call) => call.type === "createSession")).toHaveLength(1);

  // Increment version → Unblock → Rebuild.
  await act(async () => {
    root.render(renderVersion(1));
    await flushMicrotasks();
  });
  expect(calls.filter((call) => call.type === "createSession")).toHaveLength(2);
  expect(observed.at(-1)?.sessionId).toBe("draft-2");
});
```

- [ ] **Step 2: Run the use case**

```bash
pnpm exec vitest run packages/ui/test/v4DraftSessionPrewarm.test.ts -t "increment invalidationVersion after discard"
```

Expected: PASS (assumed). If FAIL, **Stop and report** - it means that the clearing conditions of `blockedInvalidationVersion` are inconsistent with the code reading conclusion, and the solution needs to be redesigned.

- [ ] **Step 3: Submit**

```bash
git add packages/ui/test/v4DraftSessionPrewarm.test.ts
git commit -m "test(ui): behavior of rebuilding warm-up session by invalidationVersion after locking discard"
```

---

### Task 2: Add useDraftRuntimeRebuildGate

Rebuild is triggered when the runtime is replaced, and `rebuilding=true` is given during the rebuild for sending access control. The reason for drawing an independent hook: SessionPane has exceeded max-lines, and `composer/useDraftModelReadinessGate.ts` has established the paradigm of gate control hook.

**Files:**

- Create: `packages/ui/src/v4/composer/useDraftRuntimeRebuildGate.ts`
- Test: `packages/ui/test/v4DraftRuntimeRebuildGate.test.ts`

**Interfaces:**

- Consumes: `invalidateDraftRuntime(workspacePath, workspaceIdentity?)` of `usePixCodeSessionStore` (`@/store/pixcodeSessionStore.js`); `onRuntimeRestart: (listener: () => void) => () => void`
- Produces:

  ```ts
  export const DRAFT_RUNTIME_REBUILD_TIMEOUT_MS = 5000;
  export interface DraftRuntimeRebuildGate {
    rebuilding: boolean;
  }
  export function useDraftRuntimeRebuildGate(params: {
    enabled: boolean;
    workspacePath: string;
    workspaceIdentity?: string;
    prewarmSessionId: string | null;
    onRuntimeRestart?: (listener: () => void) => () => void;
    timeoutMs?: number;
  }): DraftRuntimeRebuildGate;
  ```

- [ ] **Step 1: Write failing tests**

Create `packages/ui/test/v4DraftRuntimeRebuildGate.test.ts`:

```ts
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DRAFT_RUNTIME_REBUILD_TIMEOUT_MS,
  useDraftRuntimeRebuildGate,
  type DraftRuntimeRebuildGate,
} from "@/v4/composer/useDraftRuntimeRebuildGate.js";

const mocks = vi.hoisted(() => ({
  invalidateDraftRuntime: vi.fn(),
}));

vi.mock("@/store/pixcodeSessionStore.js", () => ({
  usePixCodeSessionStore: {
    getState: () => ({ invalidateDraftRuntime: mocks.invalidateDraftRuntime }),
  },
}));

interface ProbeOptions {
  enabled: boolean;
  prewarmSessionId: string | null;
  onRuntimeRestart?: (listener: () => void) => () => void;
}

let latest: DraftRuntimeRebuildGate | null = null;

function Probe(options: ProbeOptions) {
  latest = useDraftRuntimeRebuildGate({
    enabled: options.enabled,
    onRuntimeRestart: options.onRuntimeRestart,
    prewarmSessionId: options.prewarmSessionId,
    workspaceIdentity: undefined,
    workspacePath: "/workspace",
  });
  return null;
}

function installMinimalDom(): HTMLElement {
  const container = document.createElement("div");
  document.body.appendChild(container);
  return container;
}

function renderProbe(options: ProbeOptions) {
  const root = createRoot(installMinimalDom());
  act(() => root.render(createElement(Probe, options)));
  return {
    rerender(next: ProbeOptions) {
      act(() => root.render(createElement(Probe, next)));
    },
    root,
  };
}

/** Capture the restart listener registered by the hook for active triggering by the test. */
function createRestartHook() {
  const listeners = new Set<() => void>();
  return {
    fire() {
      for (const listener of [...listeners]) listener();
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

beforeEach(() => {
  latest = null;
  mocks.invalidateDraftRuntime.mockReset();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useDraftRuntimeRebuildGate", () => {
  it("Draft state replacement → trigger invalidateDraftRuntime and enter rebuilding", () => {
    const restart = createRestartHook();
    renderProbe({
      enabled: true,
      onRuntimeRestart: restart.subscribe,
      prewarmSessionId: "draft-1",
    });

    expect(latest?.rebuilding).toBe(false);
    act(() => restart.fire());

    expect(mocks.invalidateDraftRuntime).toHaveBeenCalledWith("/workspace", undefined);
    expect(latest?.rebuilding).toBe(true);
  });

  it("New preheating session arrives → cancel rebuilding", () => {
    const restart = createRestartHook();
    const probe = renderProbe({
      enabled: true,
      onRuntimeRestart: restart.subscribe,
      prewarmSessionId: "draft-1",
    });
    act(() => restart.fire());
    expect(latest?.rebuilding).toBe(true);

    probe.rerender({
      enabled: true,
      onRuntimeRestart: restart.subscribe,
      prewarmSessionId: "draft-2",
    });

    expect(latest?.rebuilding).toBe(false);
  });

  it("Timeout and no rebuilding → cancel rebuilding and fall back to send without preheating", () => {
    const restart = createRestartHook();
    renderProbe({
      enabled: true,
      onRuntimeRestart: restart.subscribe,
      prewarmSessionId: "draft-1",
    });
    act(() => restart.fire());
    expect(latest?.rebuilding).toBe(true);

    act(() => {
      vi.advanceTimersByTime(DRAFT_RUNTIME_REBUILD_TIMEOUT_MS);
    });

    expect(latest?.rebuilding).toBe(false);
  });

  it("Non-draft state replacement → does not trigger invalidate, does not disable sending", () => {
    const restart = createRestartHook();
    renderProbe({
      enabled: false,
      onRuntimeRestart: restart.subscribe,
      prewarmSessionId: null,
    });
    act(() => restart.fire());

    expect(mocks.invalidateDraftRuntime).not.toHaveBeenCalled();
    expect(latest?.rebuilding).toBe(false);
  });

  it("Update again during reconstruction → the timer is reset and will not be released in advance", () => {
    const restart = createRestartHook();
    renderProbe({
      enabled: true,
      onRuntimeRestart: restart.subscribe,
      prewarmSessionId: "draft-1",
    });
    act(() => restart.fire());

    act(() => {
      vi.advanceTimersByTime(DRAFT_RUNTIME_REBUILD_TIMEOUT_MS - 1000);
      restart.fire();
    });
    act(() => {
      vi.advanceTimersByTime(1500);
    });

    expect(latest?.rebuilding).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to confirm failure**

```bash
pnpm exec vitest run packages/ui/test/v4DraftRuntimeRebuildGate.test.ts
```

Expected: FAIL - Unable to resolve `@/v4/composer/useDraftRuntimeRebuildGate.js`.

- [ ] **Step 3: Implement hook**

Create `packages/ui/src/v4/composer/useDraftRuntimeRebuildGate.ts`:

```ts
import { useCallback, useEffect, useRef, useState } from "react";
import { usePixCodeSessionStore } from "@/store/pixcodeSessionStore.js";

/**
 * Reconstruction upper limit: measured agent start→ready is about 550-650ms, createSession is several hundred ms,
 * 5s has ample margin. Timeout only releases the access control, but does not cancel the reconstruction - the late binding will still take effect normally.
 */
export const DRAFT_RUNTIME_REBUILD_TIMEOUT_MS = 5000;

export interface DraftRuntimeRebuildGate {
  /** The warm-up session is being rebuilt; when true, sending must be prohibited to prevent attachments from hanging on the disappeared session. */
  rebuilding: boolean;
}

/**
 * The agent runtime (workspace-dispose) will be recycled due to reasons such as CUA Helper being ready, and the draft state that has not yet been persisted will be recycled.
 * The warm-up session is flushed together. This hook increments draftRuntimeInvalidationVersion during generation change to trigger rebuilding.
 * And give rebuilding=true in the rebuild window for sending access control.
 */
export function useDraftRuntimeRebuildGate(params: {
  /** Only enabled in draft state (sessionId === null); formal sessions are handled by CLI cold-session-resume. */
  enabled: boolean;
  workspacePath: string;
  workspaceIdentity?: string;
  /** The current preheating session id; when it changes to a new non-null value, the reconstruction is completed. */
  prewarmSessionId: string | null;
  onRuntimeRestart?: (listener: () => void) => () => void;
  timeoutMs?: number;
}): DraftRuntimeRebuildGate {
  const {
    enabled,
    onRuntimeRestart,
    prewarmSessionId,
    timeoutMs = DRAFT_RUNTIME_REBUILD_TIMEOUT_MS,
    workspaceIdentity,
    workspacePath,
  } = params;
  const [rebuilding, setRebuilding] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The warm-up session id during generation change; used to determine "new session has arrived". */
  const pendingFromRef = useRef<string | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current === null) return;
    clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  useEffect(() => {
    if (!onRuntimeRestart) return;
    return onRuntimeRestart(() => {
      if (!enabled) return;
      pendingFromRef.current = prewarmSessionId;
      setRebuilding(true);
      clearTimer();
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        // Timeout only unlocks the door: reconstruction is still in progress, and late bindings will update effectiveSessionId as usual.
        setRebuilding(false);
      }, timeoutMs);
      usePixCodeSessionStore.getState().invalidateDraftRuntime(workspacePath, workspaceIdentity);
    });
  }, [
    clearTimer,
    enabled,
    onRuntimeRestart,
    prewarmSessionId,
    timeoutMs,
    workspaceIdentity,
    workspacePath,
  ]);

  useEffect(() => {
    if (!rebuilding) return;
    if (prewarmSessionId === null || prewarmSessionId === pendingFromRef.current) return;
    clearTimer();
    pendingFromRef.current = null;
    setRebuilding(false);
  }, [clearTimer, prewarmSessionId, rebuilding]);

  return { rebuilding };
}
```

- [ ] **Step 4: Run the test to confirm it passed**

```bash
pnpm exec vitest run packages/ui/test/v4DraftRuntimeRebuildGate.test.ts
```

Expected: 5 passed.

- [ ] **Step 5: Submit**

```bash
git add packages/ui/src/v4/composer/useDraftRuntimeRebuildGate.ts packages/ui/test/v4DraftRuntimeRebuildGate.test.ts
git commit -m "feat(ui): Add new draft warm-up session replacement and rebuild access control hook"
```

---

### Task 3: Access SessionPane and copywriting

Hang Task 2's hook in SessionPane, and merge `rebuilding` into composer's `disabled`.

**Files:**

- Modify: `packages/ui/src/v4/SessionPane.tsx` (hang hook near `:1483`, `disabled` of `:3494` adds conditions)
- Modify: `packages/ui/src/i18n/locales/zh-CN.ts`
- Modify: `packages/ui/src/i18n/locales/en-US.ts`

**Interfaces:**

- Consumes: Task 2's `useDraftRuntimeRebuildGate`; SessionPane's existing `onRuntimeRestart` (props, `:446`), `prewarmSessionId` (`:1483`), `sessionId`, `workspacePath`, `workspaceIdentity`
- Produces: No new exports

- [ ] **Step 1: Add copy**

In `packages/ui/src/i18n/locales/zh-CN.ts`, insert **after** the line `"chat.attachments.upload.runtimeRestarted"`:

```ts
  "chat.composer.draftRuntimeRebuilding": "The session is being rebuilt, please wait",
```

In `packages/ui/src/i18n/locales/en-US.ts`, insert after the corresponding `"chat.attachments.upload.runtimeRestarted"`:

```ts
  "chat.composer.draftRuntimeRebuilding": "Rebuilding session, please wait",
```

- [ ] **Step 2: Hang hook**

`packages/ui/src/v4/SessionPane.tsx`, inserted after `const prewarmSessionId = prewarmBinding?.sessionId ?? null;` (`:1483`):

```tsx
// Runtime replacement (CUA Helper readiness, liveness recovery, etc. trigger workspace-dispose) will flush the draft state
// A warm-up session that has not yet been persisted; sending is prohibited during reconstruction to prevent attachments from hanging on the disappeared session.
const { rebuilding: draftRuntimeRebuilding } = useDraftRuntimeRebuildGate({
  enabled: sessionId === null,
  onRuntimeRestart,
  prewarmSessionId,
  workspaceIdentity,
  workspacePath,
});
```

And add in the import area at the top of the file:

```ts
import { useDraftRuntimeRebuildGate } from "@/v4/composer/useDraftRuntimeRebuildGate.js";
```

- [ ] **Step 3: Access disabled**

`packages/ui/src/v4/SessionPane.tsx:3494`, put

```tsx
      disabled={connecting || queueEditActiveForCurrentComposer || quotaBanner.state.blocksSubmit}
```

Change to

```tsx
      disabled={
        connecting ||
        draftRuntimeRebuilding ||
        queueEditActiveForCurrentComposer ||
        quotaBanner.state.blocksSubmit
      }
```

- [ ] **Step 4: Run the existing SessionPane test to confirm there are no regressions**

```bash
pnpm exec vitest run packages/ui/test/v4SessionPaneComposerContinuity.test.ts packages/ui/test/v4SessionPaneLayoutParity.test.ts packages/ui/test/v4SessionPaneReadOnly.test.ts
```

Expected: All PASS.

- [ ] **Step 5: typecheck**

```bash
pnpm exec tsc -p packages/ui/tsconfig.json --noEmit
```

Expected: No output (the command has been verified to pass cleanly before changes, and any output is introduced by this task).

- [ ] **Step 6: Submit**

```bash
git add packages/ui/src/v4/SessionPane.tsx packages/ui/src/i18n/locales/zh-CN.ts packages/ui/src/i18n/locales/en-US.ts
git commit -m "feat(ui): disable sending during rebuild warmup session"
```

---

### Task 4: Attachment invalidation and wake-up decoupling

The replacement callback of `useComposerAttachments.ts:461` reads `targetsRef.current` - the old value written during the rendering period. When it is replaced, it still holds the expired sessionId, so the old id is added to the queue. This is the cause of the `sessionNotFound` in the production log. Change to "Always set `waitingSession` and wake up uniformly by `restartEpoch`".

**Files:**

- Modify: `packages/ui/src/v4/composer/useComposerAttachments.ts` (`:437-451` wake-up effect, `:461-515` replacement callback)
- Test: `packages/ui/test/useComposerAttachmentsUpload.test.ts`

**Interfaces:**

- Consumes: The file already has `enqueueUpload`, `updateItem`, `readComposerAttachmentScope`
- Produces: No new export (`restartEpoch` is hook internal state)

- [ ] **Step 1: Write failing tests**

Append inside `describe` at the end of `packages/ui/test/useComposerAttachmentsUpload.test.ts`:

```ts
it("After the generation change, the old sessionId will not be added to the queue, and it will be retransmitted after the new session arrives", async () => {
  const transfer = createTransferService();
  mocks.service = transfer.service;
  const restartListeners = new Set<() => void>();
  const onRuntimeRestart = (listener: () => void) => {
    restartListeners.add(listener);
    return () => restartListeners.delete(listener);
  };
  const probe = renderProbe({
    attachmentSessionId: "draft-1",
    localDesktop: true,
    onRuntimeRestart,
    scopeId: "rebuild-requeue",
  });
  await addPaths(["/tmp/a.png"]);
  await vi.waitFor(() => expect(latestApi?.attachments[0]?.uploadStatus).toBe("ready"));

  act(() => {
    for (const listener of [...restartListeners]) listener();
  });

  // After the generation change, it must be waitingSession - you cannot join the team with the expired draft-1.
  expect(latestApi?.attachments[0]?.uploadStatus).toBe("waitingSession");
  expect(latestApi?.attachments[0]?.attachmentRef).toBeUndefined();

  probe.rerender({
    attachmentSessionId: "draft-2",
    localDesktop: true,
    onRuntimeRestart,
    scopeId: "rebuild-requeue",
  });

  await vi.waitFor(() =>
    expect(latestApi?.attachments[0]?.uploadStatus).not.toBe("waitingSession"),
  );
  probe.root.unmount();
});

it("sessionId unchanged can also be awakened by restartEpoch, and will not be stuck in waitingSession forever", async () => {
  const transfer = createTransferService();
  mocks.service = transfer.service;
  const restartListeners = new Set<() => void>();
  const onRuntimeRestart = (listener: () => void) => {
    restartListeners.add(listener);
    return () => restartListeners.delete(listener);
  };
  const probe = renderProbe({
    attachmentSessionId: "session-1",
    localDesktop: true,
    onRuntimeRestart,
    scopeId: "rebuild-same-session",
  });
  await addPaths(["/tmp/b.png"]);
  await vi.waitFor(() => expect(latestApi?.attachments[0]?.uploadStatus).toBe("ready"));

  act(() => {
    for (const listener of [...restartListeners]) listener();
  });

  // The sessionId remains unchanged, and the effect of :441 will not be re-run due to dependency changes; restartEpoch must make up for the wake-up.
  await vi.waitFor(() =>
    expect(latestApi?.attachments[0]?.uploadStatus).not.toBe("waitingSession"),
  );
  probe.root.unmount();
});
```

- [ ] **Step 2: Run test to confirm failure**

```bash
pnpm exec vitest run packages/ui/test/useComposerAttachmentsUpload.test.ts -t "Do not enqueue the old sessionId after the replacement"
```

Expected: FAIL - The current implementation will `queued` with the old sessionId.

- [ ] **Step 3: Add restartEpoch and change to wake up effect**

Insert after `const [attachmentError, setAttachmentError] = useState<string | null>(null);`(`:186`) in `packages/ui/src/v4/composer/useComposerAttachments.ts`:

```ts
/** Runtime generation count: sessionId may not change after generation replacement, and relying solely on it as a dependency will miss wake-up. */
const [restartEpoch, setRestartEpoch] = useState(0);
```

Put the wake-up effect dependency array of `:437-451` by

```ts
  }, [
    attachmentSessionId,
    enqueueUpload,
    remoteSessionId,
    scopeKey,
    updateItem,
    workspaceIdentity,
  ]);
```

Change to

```ts
  }, [
    attachmentSessionId,
    enqueueUpload,
    remoteSessionId,
    restartEpoch,
    scopeKey,
    updateItem,
    workspaceIdentity,
  ]);
```

- [ ] **Step 4: Change the generation callback and no longer use the stale sessionId to join the queue**

Put `:497-511`

```ts
updateItem(targetScopeKey, item.id, (current) => ({
  ...current,
  uploadStatus: target?.sessionId ? "queued" : "waitingSession",
  uploadProgress: 0,
  uploadError: intl.formatMessage({
    id: "chat.attachments.upload.runtimeRestarted",
  }),
  uploadErrorKind: "runtimeRestarted",
  attachmentRef: undefined,
  staged: false,
  adopted: false,
  showComplete: false,
  autoRetryCount: current.autoRetryCount + 1,
}));
if (target?.sessionId) enqueueUpload(targetScopeKey, item.id);
```

Change to

```ts
// After the replacement, the sessionId in targetsRef must be stale (written during the rendering period), and adding it to the queue will cause a direct collision.
// sessionNotFound. Always dropped to waitingSession, wake-up effect driven by restartEpoch
// Enqueue new sessions uniformly after they arrive.
updateItem(targetScopeKey, item.id, (current) => ({
  ...current,
  uploadStatus: "waitingSession",
  uploadProgress: 0,
  uploadError: intl.formatMessage({
    id: "chat.attachments.upload.runtimeRestarted",
  }),
  uploadErrorKind: "runtimeRestarted",
  attachmentRef: undefined,
  staged: false,
  adopted: false,
  showComplete: false,
  autoRetryCount: current.autoRetryCount + 1,
}));
```

And add the following at the end of the `for` loop of the callback and before the end of `}` (that is, after the `}` of `:513` and before `});`

```ts
setRestartEpoch((current) => current + 1);
```

Regarding the item "no repeated retransmissions within the same `restartEpoch`" in the spec: it is naturally guaranteed by the monotonic increase of `restartEpoch` - `onRuntimeRestart` only fires once for each generation, `restartEpoch` only +1, and the wake-up effect only runs once. The use case is not constructed separately because to assert it requires observing the internal enqueue times in `localDesktop` mode, the cost of testing is higher than its protective value.

- [ ] **Step 5: Run the test to confirm it passed**

```bash
pnpm exec vitest run packages/ui/test/useComposerAttachmentsUpload.test.ts
```

Expected: All PASS (including existing use cases, note that `:499` behavior changes may affect existing assertions; if the existing use case fails, check whether the assertion it asserts is "directly queued after replacement", which is a behavior that is overturned by this task. If so, update the assertion synchronously and explain it in the commit message).

- [ ] **Step 6: Submit**

```bash
git add packages/ui/src/v4/composer/useComposerAttachments.ts packages/ui/test/useComposerAttachmentsUpload.test.ts
git commit -m "fix(ui): After the replacement, attachments will no longer be enqueued with the stale sessionId, but will be awakened by restartEpoch instead"
```

---

### Task 5: Independent counting of generation retransmissions

`:481` of `autoRetryCount >= 1` will cause a generation change to burn the user-visible upload retry quota. dev actually measured that the same workspace has reached `runtimeGeneration=4` (3 generations), and the merge count will falsely report failure during normal use. Split into two counters.

**Files:**

- Modify: `packages/ui/src/store/composerAttachmentUploadStore.ts` (`ComposerAttachmentUploadItem` added field)
- Modify: `packages/ui/src/v4/composer/useComposerAttachments.ts` (`:481` determination, `:509` increment, `:556`/`:842`/`:896` three initializations)
- Test: `packages/ui/test/useComposerAttachmentsUpload.test.ts`

**Interfaces:**

- Consumes: `restartEpoch` of Task 4
- Produces: `ComposerAttachmentUploadItem.runtimeRebuildRetryCount: number`

- [ ] **Step 1: Write failing tests**

Append at the end of `packages/ui/test/useComposerAttachmentsUpload.test.ts`:

```ts
it("It will still be retransmitted after 5 consecutive generation changes, and it will be judged as failed only after the 6th time, and autoRetryCount will not be consumed", async () => {
  const transfer = createTransferService();
  mocks.service = transfer.service;
  const restartListeners = new Set<() => void>();
  const onRuntimeRestart = (listener: () => void) => {
    restartListeners.add(listener);
    return () => restartListeners.delete(listener);
  };
  const probe = renderProbe({
    attachmentSessionId: "draft-1",
    localDesktop: true,
    onRuntimeRestart,
    scopeId: "rebuild-quota",
  });
  await addPaths(["/tmp/c.png"]);
  await vi.waitFor(() => expect(latestApi?.attachments[0]?.uploadStatus).toBe("ready"));

  for (let round = 0; round < 5; round += 1) {
    act(() => {
      for (const listener of [...restartListeners]) listener();
    });
    expect(latestApi?.attachments[0]?.uploadStatus).toBe("waitingSession");
    expect(latestApi?.attachments[0]?.autoRetryCount).toBe(0);
  }

  act(() => {
    for (const listener of [...restartListeners]) listener();
  });
  expect(latestApi?.attachments[0]?.uploadStatus).toBe("failed");
  probe.root.unmount();
});
```

- [ ] **Step 2: Run test to confirm failure**

```bash
pnpm exec vitest run packages/ui/test/useComposerAttachmentsUpload.test.ts -t "Retransmission after 5 consecutive generation changes"
```

Expected: FAIL - The current second generation replacement will be judged as failed because `autoRetryCount >= 1`.

- [ ] **Step 3: Add fields**

`packages/ui/src/store/composerAttachmentUploadStore.ts`, insert after `autoRetryCount: number;` (`:25`):

```ts
/** The number of retransmissions triggered by runtime generation changes; counted separately from failed upload retries to prevent generation changes from burning the user visible quota. */
runtimeRebuildRetryCount: number;
```

- [ ] **Step 4: Change judgment and initialization**

`packages/ui/src/v4/composer/useComposerAttachments.ts`:

Change `:481`’s `if (item.autoRetryCount >= 1) {` to

```ts
          if (item.runtimeRebuildRetryCount >= COMPOSER_ATTACHMENT_REBUILD_RETRY_LIMIT) {
```

Change the `autoRetryCount: current.autoRetryCount + 1,` in the modified paragraph in Task 4 to

```ts
            runtimeRebuildRetryCount: current.runtimeRebuildRetryCount + 1,
```

In the file near the constant declaration area such as `export const ATTACHMENT_UPLOAD_CHUNK_BYTES` (next to the definition of `COMPOSER_ATTACHMENT_COMPLETE_VISIBLE_MS`) add:

```ts
/** The upper limit of generation change and retransmission: dev actually measured that the same workspace can reach generation 4, and 5 is used to leave a margin. */
export const COMPOSER_ATTACHMENT_REBUILD_RETRY_LIMIT = 5;
```

Three item initializations (`:556`, `:842`, `:896`, all `autoRetryCount: 0,`) are added respectively:

```ts
        runtimeRebuildRetryCount: 0,
```

- [ ] **Step 5: Run full ui attachment test**

```bash
pnpm exec vitest run packages/ui/test/useComposerAttachmentsUpload.test.ts packages/ui/test/chatAttachments.test.ts packages/ui/test/v4ConversationComposerAttachmentProgress.test.ts
```

Expected: All PASS. If an existing use case constructs a `ComposerAttachmentUploadItem` literal, add `runtimeRebuildRetryCount: 0`.

- [ ] **Step 6: typecheck and submit**

```bash
pnpm exec tsc -p packages/ui/tsconfig.json --noEmit
git add packages/ui/src/store/composerAttachmentUploadStore.ts packages/ui/src/v4/composer/useComposerAttachments.ts packages/ui/test/useComposerAttachmentsUpload.test.ts
git commit -m "fix(ui): Independent counting of generation retransmissions, no longer burning upload failed retry quota"
```

---

## Closing verification

- [ ] Run a single test of the affected range

```bash
pnpm exec vitest run packages/ui/test/v4DraftSessionPrewarm.test.ts packages/ui/test/v4DraftRuntimeRebuildGate.test.ts packages/ui/test/useComposerAttachmentsUpload.test.ts packages/ui/test/v4SessionPaneComposerContinuity.test.ts
```

- [ ] dev end-to-end manual verification (single test cannot cover the actual replacement timing)

```bash
PIXCODE_CUA_DEV_MODE=1 pnpm run dev:desktop
```

Immediately after the cold start, paste a screenshot in the draft state (**must be pasted, cannot drag local files** - local files are not uploaded by `localZeroCopy`, and there will be no problem in reproducing), and wait for the `cua helper ready` log to appear. Expected: The send button is briefly grayed out and displays "Session is being rebuilt, please wait", then automatically recovers, the image is re-uploaded, and `sessionNotFound` is no longer reported when clicking send.

- [ ] `fault.subscribe.sessionNotFound` no longer appears in the confirmation log

---

## Known risks

- This solution **does not eliminate the recycling itself**. The user will still experience a session replacement and a retransmission, but it can heal itself.
- Formal session state (replaced after being sent) is not in scope and will still fail - this is the responsibility of the CLI `cold-session-resume`, which will return `notFound` for unpersisted sessions. This is a separate follow-up item.
- Task 3's SessionPane changes are not directly covered by a single test (this component has 3787 lines, and the test cost is high), and it relies on Task 2's hook test + manual verification at the end.
