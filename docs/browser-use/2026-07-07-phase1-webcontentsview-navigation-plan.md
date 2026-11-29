# Phase 1: main base navigation capability implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let `BrowserViewManager` + `executeBrowserCommandOnView` support back/forward/reload navigation commands, laying the foundation for later human navigation IPC and agent multi-tab addressing; pure main side, unit-testable, no UI touched.

**Architecture:** `back`/`forward`/`reload` are already in the `BrowserCommand` discriminated union, but the executor still returns `capability_unsupported`. This phase: extend the `ControlledView.webContents` abstraction with `goBack/goForward/reload`, implement these three commands in the executor (best-effort return latest state), then wire `browserViewManager.toControlledView` to the real `webContents.navigationHistory`.

**Tech Stack:** TypeScript, Electron 41 `WebContentsView`/`webContents.navigationHistory`, vitest.

## Global Constraints

- Comments and documentation use Chinese (AGENTS.md).
- Import paths use the absolute-path convention (following the file's existing style).
- Commits follow Conventional Commits.
- Branch: current `feat/browser-use-cdp`; do not submit directly to staging.
- Executor errors must return structured results, not throw (ensuring the host↔main bridge receives results).
- Navigation commands best-effort return the latest `state`; `goBack/goForward/reload` are fire-and-forget (Electron has no promise), so readState taking the current value is enough, without blocking.

---

### Task 1: executor implements back/forward/reload + extends ControlledView

**Files:**

- Modify: `packages/desktop/src/main/browserView/browserCommandExecutor.ts`
- Test: `packages/desktop/test/browserCommandExecutor.test.ts`

**Interfaces:**

- Consumes: (none; this task is the starting point)
- Produces:
  - `ControlledViewWebContents` adds methods: `goBack(): void`, `goForward(): void`, `reload(): void`
  - For `command.method` `"back"|"forward"|"reload"`, the executor returns `{ok:true, state}` (no longer `capability_unsupported`)

- [ ] **Step 1: Write failing tests**

In `makeView` in `packages/desktop/test/browserCommandExecutor.test.ts`, add three stub methods to `webContents` and add three cases. First change `makeView`:

```typescript
function makeView(
  overrides: Partial<{ cdpSend: (m: string, p?: unknown) => Promise<unknown> }> = {},
): ControlledView {
  return {
    webContents: {
      loadURL: vi.fn(async () => {}),
      getURL: () => "https://example.com",
      getTitle: () => "Example",
      canGoBack: () => true,
      canGoForward: () => true,
      goBack: vi.fn(() => {}),
      goForward: vi.fn(() => {}),
      reload: vi.fn(() => {}),
    },
    cdp: {
      send: overrides.cdpSend ?? vi.fn(async () => ({ data: "iVBORw0KGgo=" })),
    },
  };
}
```

Add inside `describe("executeBrowserCommandOnView", ...)`:

```typescript
it("back calls goBack and returns state", async () => {
  const view = makeView();
  const r = await executeBrowserCommandOnView(view, { method: "back" });
  expect(view.webContents.goBack).toHaveBeenCalledTimes(1);
  expect(r.ok).toBe(true);
  expect(r.state?.url).toBe("https://example.com");
});

it("forward calls goForward and returns state", async () => {
  const view = makeView();
  const r = await executeBrowserCommandOnView(view, { method: "forward" });
  expect(view.webContents.goForward).toHaveBeenCalledTimes(1);
  expect(r.ok).toBe(true);
});

it("reload calls reload and returns state", async () => {
  const view = makeView();
  const r = await executeBrowserCommandOnView(view, { method: "reload" });
  expect(view.webContents.reload).toHaveBeenCalledTimes(1);
  expect(r.ok).toBe(true);
});
```

- [ ] **Step 2: Run tests to confirm failure**

Run: `npx vitest run packages/desktop/test/browserCommandExecutor.test.ts`
Expected: the 3 new cases FAIL (back/forward/reload take the default branch and return `ok:false` `capability_unsupported`; and stubs such as `goBack` are not called).

- [ ] **Step 3: Extend the ControlledView interface**

In the `ControlledViewWebContents` interface in `browserCommandExecutor.ts`, add three methods:

```typescript
export interface ControlledViewWebContents {
  loadURL(url: string): Promise<void>;
  getURL(): string;
  getTitle(): string;
  canGoBack(): boolean;
  canGoForward(): boolean;
  goBack(): void;
  goForward(): void;
  reload(): void;
}
```

- [ ] **Step 4: Implement the three commands in the executor**

In the `switch (command.method)` in `executeBrowserCommandOnView`, after `case "getState"`, add:

```typescript
      case "back": {
        view.webContents.goBack();
        return done({ ok: true, state: readState(view.webContents) });
      }
      case "forward": {
        view.webContents.goForward();
        return done({ ok: true, state: readState(view.webContents) });
      }
      case "reload": {
        view.webContents.reload();
        return done({ ok: true, state: readState(view.webContents) });
      }
```

- [ ] **Step 5: Run tests to confirm passing**

Run: `npx vitest run packages/desktop/test/browserCommandExecutor.test.ts`
Expected: PASS (existing cases + 3 new cases all green).

- [ ] **Step 6: Commit**

```bash
git add packages/desktop/src/main/browserView/browserCommandExecutor.ts packages/desktop/test/browserCommandExecutor.test.ts
git commit -m "feat(browser-use): implement back/forward/reload commands in executor (phase 1)"
```

---

### Task 2: wire browserViewManager.toControlledView to real navigation

**Files:**

- Modify: `packages/desktop/src/main/browserView/browserViewManager.ts`
- Test: `packages/desktop/test/browserViewManagerDisplay.test.ts` (verifies toControlledView mapping, if that test uses a fake WebContentsView)

**Interfaces:**

- Consumes: Task 1's `ControlledViewWebContents.goBack/goForward/reload`
- Produces: the `webContents` returned by `toControlledView` now maps `goBack/goForward/reload` to the real `wc.navigationHistory.goBack()`/`goForward()` and `wc.reload()`

- [ ] **Step 1: Wire toControlledView**

In `toControlledView` in `browserViewManager.ts`, add three methods to the returned object's `webContents` (`wc` is `managed.view.webContents`):

```typescript
  private toControlledView(managed: ManagedView): ControlledView {
    const wc = managed.view.webContents;
    return {
      webContents: {
        loadURL: (url) => wc.loadURL(url),
        getURL: () => wc.getURL(),
        getTitle: () => wc.getTitle(),
        canGoBack: () => wc.navigationHistory.canGoBack(),
        canGoForward: () => wc.navigationHistory.canGoForward(),
        goBack: () => wc.navigationHistory.goBack(),
        goForward: () => wc.navigationHistory.goForward(),
        reload: () => wc.reload(),
      },
      cdp: {
        send: (method, params) => wc.debugger.sendCommand(method, params),
      },
    };
  }
```

- [ ] **Step 2: typecheck to confirm no type errors**

Run: `npx tsc --noEmit -p packages/desktop/tsconfig.main.json 2>&1 | grep -E "browserViewManager|browserCommandExecutor"`
Expected: no output (zero type errors in my two files).

- [ ] **Step 3: Run manager and executor tests to confirm no regressions**

Run: `npx vitest run packages/desktop/test/browserViewManagerDisplay.test.ts packages/desktop/test/browserCommandExecutor.test.ts`
Expected: PASS (all green).

- [ ] **Step 4: Commit**

```bash
git add packages/desktop/src/main/browserView/browserViewManager.ts
git commit -m "feat(browser-use): wire toControlledView goBack/forward/reload to navigationHistory (phase 1)"
```

---

## Self-Review

**1. Spec coverage**: This plan covers only the unit-testable subset "navigation commands (back/forward/reload)" in spec section 10 phase 1. Phase 1 also includes "new navigation IPC + human navigation methods", involving renderer/preload/main handler integration, not pure unit tests — split into a separate phase 1b plan (write it when turning to UI), avoiding mixing UI wiring into this plan. navigate is already implemented; devtools/executeJavaScript belong to the element-picker phase (phase 3).

**2. Placeholder scan**: no TBD/TODO; each step includes complete code and commands.

**3. Type consistency**: `goBack/goForward/reload` signatures are consistent in three places (interface declaration = executor call = manager mapping = test stub), returning `void`. `readState`/`done` reuse existing functions in the file; no new names invented.

---

## Execution Handoff

The phase 1 plan has been saved to `docs/browser-use/2026-07-07-phase1-webcontentsview-navigation-plan.md`. Two execution options:

1. **Subagent-Driven (recommended)** — dispatch a new subagent per task, review between tasks, iterate quickly
2. **Inline Execution** — batch execution in this session, checkpoint reviews

Which one?
