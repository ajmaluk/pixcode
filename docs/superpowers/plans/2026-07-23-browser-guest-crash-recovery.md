# Browser Guest Crash Recovery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Browser and browser-use tab maintain stable tab identity and session ownership after the Electron guest is terminated abnormally, restore in place with the most recent valid URL, and reconnect to CDP.

**Architecture:** Normal dialogue switching continues to retain the original `<webview>`. `UnifiedBrowserView` listens to the guest `render-process-gone`, and only increments the guest generation for recoverable reasons such as killed/crashed/oom/memory-eviction, allowing `BrowserViewportSurface` to replace the failed node; the most recent non-`about:blank` URL is saved in the renderer workspaceKey isolation memory, and the new guest `dom-ready` reports a new one using the same browserKey/tabId. webContentsId and restore the URL. The old guest listener cleanup of main is changed to best-effort to avoid blocking the destroyed session and replacing the guest attach; relay and PixCode session protocol do not add new status.

**Tech Stack:** React 19, Electron `<webview>`, TypeScript, Vitest + Testing Library.

## Global Constraints

- The normal A → B → A switch must not rebuild, refresh or unload a surviving `<webview>`.
- User explicitly closing a tab/window and PixCode process exiting should not be automatically restored.
- Desktop `desktop-continuous` only uses the existing attach link of renderer/main; mobile `web-remote-replayable` does not add snapshot or runtime.
- URL isolation key uses `workspaceIdentity?.trim() || workspacePath`, and the actual tab URL is bucketed according to the stable side-pane tab id.
- UI logs use `packages/ui/src/logger.ts` uniformly; abnormal exit is a low-frequency lifecycle `warn`, and ordinary events do not add production info traffic.
- Follow the root directory `DESIGN.md` before modifying the UI; this fix does not add new visual styles or copywriting.
- Write failure tests first for each production behavior and observe expected failures; execute `pnpm typecheck` and `pnpm lint` after completion.

---

### Task 1: Electron webview abnormal exit type and failure regression

**Files:**

- Modify: `packages/ui/src/electron-webview.d.ts`
- Modify: `packages/ui/test/UnifiedBrowserView.test.ts`

**Interfaces:**

- Produces: `ElectronWebviewRenderProcessGoneEvent`, including `details.reason` and `details.exitCode`.
- Consumes: Electron local documentation `docs/electron/docs/api/webview-tag.md` and `structures/render-process-gone-details.md`.

- [x] **Step 1: Write a failed test with recoverable exit**

In `UnifiedBrowserView.test.ts` create a hidden tab that has navigated to `https://example.com/restorable` and redirect it to the original webview
distribute `{ reason: "killed", exitCode: 1 }` of `render-process-gone`;Assert that the node is replaced and the new node
`dom-ready` then attach with the same browserKey, sessionId and new webContentsId, and load the latest URL.

- [x] **Step 2: Write failed tests with unrecoverable reasons**

Dispatch `launch-failed`; assert that nodes are not replaced to avoid infinite recovery loops.

- [x] **Step 3: Run test to confirm RED**

Run: `.\node_modules\.bin\vitest.CMD run packages/ui/test/UnifiedBrowserView.test.ts`

Expected: New use case FAIL because Electron webview type and `UnifiedBrowserView` have not been handled yet
`render-process-gone`.

### Task 2: Minimal guest replacement and URL recovery

**Files:**

- Modify: `packages/ui/src/browser-use/UnifiedBrowserView.tsx`
- Modify: `packages/ui/src/browser-use/BrowserViewportSurface.tsx`
- Modify: `packages/ui/src/embeddedBrowserHelpers.ts`

**Interfaces:**

- Produces: `isRecoverableBrowserGuestExitReason(reason: string): boolean`.
- Produces: `webviewGeneration: number` parameter of `BrowserViewportSurface` as `<webview>` React key.
- Consumes: `UnifiedBrowserView` already has `browserKey`, `initialUrl`, `onUrlChange`, `browserViewAttachGuest`.

- [x] **Step 1: Implement exit reason access control**

Only `abnormal-exit`, `killed`, `crashed`, `oom`, `memory-eviction` are allowed to enter recovery;
`clean-exit`, `launch-failed`, `integrity-failure` are not automatically rebuilt. When such a guest never successfully exits the screen, the renderer
Must display failure status with `reason/exitCode` and user-triggered single retry entry; cannot just write errors without rendering consumers
field, allowing the user to see a silent gray screen. Manual retries can increment the guest generation and restore the most recent URL, but must not be changed to background automatic
Cycle reconstruction. Editing of the address bar is still allowed in the failed state; submitting a legal new URL must be equivalent to a user-triggered rebuild: exit the failed state immediately,
Increment the guest generation and navigate to the just submitted URL after the new guest `dom-ready`. You cannot just queue the URL and stay there.
in failed state. Invalid URLs must remain in a failed state and must not trigger a rebuild.

The external `navigationRequest` is also a trusted explicit navigation intent: when the guest is already in the failed state above, it must be
Rebuild the guest as usual and consume the target URL. Request receipt MUST NOT be issued after only writing `pendingUrlRef`; must wait until new guest
`dom-ready` takes over the queued URL, and returns the receipt after `loadURL` succeeds or clearly fails, to prevent the upper layer from clearing unexecuted navigation intentions in advance.

- [x] **Step 2: Implement recent URL and guest generation**

Logging of the most recent non-about:blank URL during normal navigation/status sync. Enqueue this URL on resumable exit
`pendingUrlRef`, clears guest attach/load deduplication status, increments generation and retains tab metadata.

- [x] **Step 3: Let surface only replace the failed webview**

Will generation used as `<webview>` key;ordinary prop/render/Conversation switching maintained generation constant.

- [x] **Step 4: New guest re-attach and navigate**

After the new node `dom-ready` continues to call the existing `browserViewAttachGuest({ key: browserKey, ... })`,
Then consume the pending URL. Added Chinese comments to record the reason why the old implementation only retained the DOM and did not cover the Chromium guest termination.

- [x] **Step 5: Run test to confirm GREEN**

Run: `.\node_modules\.bin\vitest.CMD run packages/ui/test/UnifiedBrowserView.test.ts`

Expected: All passed, and the recoverable/unrecoverable branches have assertions.

### Task 3: browser-use URL to enter workspace isolation memory

**Files:**

- Modify: `packages/ui/src/app-shell/AnimatedSidePanePanel.tsx`
- Modify: `packages/ui/test/UnifiedBrowserView.test.ts`

**Interfaces:**

- Consumes: `browserRestoreUrls: Record<sidePaneTabId, string>` with
  `onBrowserUrlChange(sidePaneTabId, url)`.
- Produces: browser-use `initialUrl` / `onUrlChange` wiring of `UnifiedBrowserView`.

- [x] **Step 1: Add browser-use URL return assertion**

Assert `onUrlChange` when a component navigation event updates the URL when a non-empty URL is received; use the same URL when restoring a new guest.

- [x] **Step 2: Access browser-use tab**

Use `tab.id` to read and write `browserRestoreUrls` for `tab.type === "browser-use"`, same as human Browser
Keep the same isolation layer and don't change main/protocol.

- [x] **Step 3: Run related UI regression**

Run:
`.\node_modules\.bin\vitest.CMD run packages/ui/test/UnifiedBrowserView.test.ts packages/ui/test/workspaceSidePane.test.ts packages/ui/test/taskSidePaneMemory.test.ts`

Expected: All three files passed.

### Task 3.5: Main process replaces guest binding race condition

**Files:**

- Modify: `packages/desktop/src/main/browserView/browserGuestManager.ts`
- Modify: `packages/desktop/test/browserGuestManager.test.ts`

- [x] **Step 1: Use real crash logs to locate IPC attach interrupts**

The first round of `Page.crash` smoke proves that the page and URL have been restored, but `tab.downloadCleanup` is called on the destroyed session.
`Object has been destroyed` is thrown when `removeListener` is used, causing the CDP attach of the new guest to fail prematurely.

- [x] **Step 2: Fix the failed tests first, and then clean up and downgrade the old monitors**

The test simulates the old session cleanup and throws errors, and asserts that the alternative guest with the same tab key can still be attached; the implementation uses `try/finally` to ensure
Clean up the reference release and proceed with subsequent unbinding/rebinding.

- [x] **Step 3: Rerun a real Electron crash**

In the second round of smoke, guest 2 → 3, the original URL is restored; the main record is cleaned and downgraded to continue.
`attachGuest ... cdp=true`, no more IPC handler errors.

### Task 4: Evidence, Matrix and Warehouse Access Control

**Files:**

- Modify: `docs/testing/browser-use-coverage-matrix.md`
- Modify: `docs/testing/conversation-session-e2e-coverage-matrix.md`

**Interfaces:**

- Consumes: BCP-207/208, J07 and actual test results.

- [x] **Step 1: Update coverage status**

Change the proven part of component/main unit from planned to automation path, and record the real Electron
`Page.crash`, the same as the smoke result of workspace A → B → A.

- [x] **Step 2: Run type and lint access**

Run: `pnpm typecheck`

Expected: exit 0.

Run: `pnpm lint`

Expected: exit 0; the warehouse already has warnings recorded separately.

- [x] **Step 3: Check diff and commit**

Only the files listed in this plan are temporarily stored, excluding `packages/desktop/.codex-*` user reproduction products.

Run: `git diff --check`

Expected: exit 0.

Commit: `fix(ui): recover crashed browser guests`
