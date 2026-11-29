# Browser Background Screenshot Surface Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers: subagent-driven-development (recommended) or superpowers: executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Backstage without switching the user ' s current sidebar tab, no focus and no blinking browser-use `<webview>` Create a verifiable screenshot synthesis surface to eliminate Chromium from the old `800 × 450` surface flatten generation `1274 × 720` Cut-off.

**Architecture:** `BrowserGuestManager` Real access to all screenshot types CDP Before, through injections. `BrowserScreenshotSurfaceCoordinator` Start a handshake with a full-fledged Browner scope to the owner of the record. Sender will target browser-use tab temporarily places a capture player below the current sidebar content area, waiting `<webview>` Two consecutive dimensions after stabilization ACK; Main Validation Window, Sender, Request, Best id and View `Page.captureScreenshot` and wait for the real rest settle after the rest.

**Tech Stack:** TypeScript 6, Electron 41 `<webview>`/IPC/CDP, React 19, Radix Tabs, Tailwind CSS I'm not sure what I'm talking about, but I'm not sure what I'm saying.

## Global Constraints

- Design the facts. `docs/superpowers/specs/2026-07-23-browser-background-screenshot-surface-design.md` Whichever is applicable; Update first `docs/testing/browser-use-coverage-matrix.md` It's... BCP-213, change to achieve. BCP-209 \_Other Organiser `release/v3.5.0` For " Visible Cut-off Chart Absolute Path ", this restoration is extended to the next unoccupied number.
- Another working tree exists crash-recovery Mission right. `browserGuestManager.ts`,`browserGuestManager.test.ts`,`AnimatedSidePanePanel.tsx`, `UnifiedBrowserView.tsx`,`BrowserViewportSurface.tsx`,`electron-webview.d.ts` and its tests for non-submission of changes; These documents must be stabilized and rereaded before execution, and they are prohibited from covering or withdrawing from them.
- Do Not Modify `@pixcode/protocol`, do not add relay, tsk, sstream, queue, snapshot or replayable status; prepare/ready/release Only the instant platform of dsktopmain and owner renderer IPC.
- Workspace identity continues to be used `workspaceKey = workspaceIdentity?.trim() || workspacePath`; Message must be carried simultaneously `workspaceKey`,`sessionId`,`browserId`,`browserGeneration`,`tabId`,`webContentsId` and `requestId`.
- default total budget fixed to `3000ms`;♪ My heart will be filled ♪ ♪ by the pepare payload ♪ `timeoutMs` Local authentication insurance for renderer, renderer `timeoutMs + 1000ms`. Viewport allows each side more than the maximum `1px` rounded error.
- Backstage capture player has to `pointer-events: none`,`inert`,`aria-hidden=true`, does not change the active value of Radix Tabs, does not call `.focus()`.
- UI HF handshake log only used `packages/ui/src/logger.ts` It's... `logger.debug`; I'm gonna need it now. `logger.debug`, not recording pictures base64, page body or complete URL.
- Do not call if the screenshot is not ready `Page.captureScreenshot`; Visible screenshot returns failed to structure and automatic end-of-wind cut-off follows the existing best-effort Skip semantics.
- Color, hierarchy and background of Capture player only used `DESIGN.md` Semantics of the text; Platform special sentencing, visible alerts or new text files are not allowed, so no new i18n key is generated.
- desktop `desktop-continuous` With Mobile `web-remote-replayable` The existing permanent picture remains the same; The phone's still passing. shared-host Attachment transfers own desk window, does not create independent Browner runtime.
- Windows, macOS, Linux shares the same interface; Implementation required to achieve completion `pnpm typecheck` and `pnpm lint`.

---

## File Structure

### New files

- `packages/desktop/src/main/browserView/browserScreenshotSurfaceCoordinator.ts`
  - Only mainside prepare/ready/release Request association, default `3000ms` Timeout, abort, window/sender/viewport Validation and so forth cleanup.
- `packages/desktop/test/browserScreenshotSurfaceCoordinator.test.ts`
  - With make sender/send Callback overwhelms the coordinates, not start Electron.
- `packages/ui/src/browser-use/BrowserUseSidePaneContent.tsx`
  - Only responsible. browser-use `TabsContent` It's... capture-layer Layout and interactive isolation.
- `packages/ui/src/browser-use/useBrowserScreenshotSurfaceRequest.ts`
  - Only for sidebar root subscriptions prepare/release, complete scope matching and single request status.
- `packages/ui/src/browser-use/useBrowserScreenshotSurfaceReady.ts`
  - Just observe the current `<webview>` Wait for two stable plans and send ready.
- `packages/ui/test/BrowserUseSidePaneContent.test.ts`
  - Proves that an inactivated tab is temporary synthetic but not interactive/not focused, restores Hidden after releasing.
- `packages/desktop/scripts/browser-screenshot-surface-smoke.mjs`
  - Use real Electron `<webview>` And four corners setinel to verify that no longer appears after the background Capture `800 × 450` Repeated cycle.

### Modified files

- `docs/testing/browser-use-coverage-matrix.md`
  - Add BCP-213, fixes the receiving and inspection boundary for this restoration.
- `packages/shared/src/platform.ts`
  - Defines three strict payloads and expands `IPlatformService`.
- `packages/shared/src/channels.ts`
  - Three more. `PlatformChannels` and request/response contract.
- `packages/desktop/src/preload/index.ts`
  - Exposure prepare/release I'm going to go to the hospital, I'm going to go to the hospital, I'm going to go to the hospital, and I'm going to go to the hospital, and I'm going to go to the hospital, and I'm going to go to the hospital, and I'm going to talk to you.
- `packages/desktop/src/renderer/src/main.tsx`
  - UI injection of preload Bridge `IPlatformService`.
- `packages/desktop/src/main/desktopBrowserViewIpc.ts`
  - Only accept credible source window ready, `windowId + senderWebContentsId` Give it to the coordinator.
- `packages/desktop/src/main/desktopMainIpcPlatform.ts`
  - Send ready callback into browser IPC Register function.
- `packages/desktop/src/main/index.ts`
  - Create a co-ordinater, inject it. `BrowserGuestManager`, and connect meain render send with renderer main ready.
- `packages/desktop/src/main/browserView/browserGuestManager.ts`
  - Yes. screenshot/elementScreenshot Add Read CSS "We're not allowed to do this."
- `packages/desktop/test/desktopBrowserViewIpc.test.ts`
  - A credible window binding that covers ready.
- `packages/desktop/test/preloadDisposer.test.ts`
  - Overwrite the new listner disposer with the ready source.
- `packages/desktop/test/browserGuestManager.test.ts`
  - Overwrite call order, failed Capture, success/abnormal/abort release and existing in-flight backpressure.
- `packages/ui/src/app-shell/AnimatedSidePanePanel.tsx`
  - Add a relative positional content stack and put browser-use Blanche to the new component.
- `packages/ui/src/browser-use/UnifiedBrowserView.tsx`
  - Receive instant; Backstage is ready to resume the layout, not change. `isVisible` Interactive syntax.
- `packages/ui/test/UnifiedBrowserView.test.ts`
  - Cover guest id, stabilize frame and view report matching doorbars.
- `packages/desktop/package.json`
  - Adds a visible, non-default real Electron smoke command.

---

### Task 1: Freeze BCP-213 Contracts with cross-process platform

**Files:**

- Modify: `docs/testing/browser-use-coverage-matrix.md:108-111`
- Modify: `packages/shared/src/platform.ts:52-68`
- Modify: `packages/shared/src/platform.ts:535-566`
- Modify: `packages/shared/src/channels.ts:202-212`
- Modify: `packages/shared/src/channels.ts:626-655`
- Modify: `packages/desktop/src/preload/index.ts:20-35`
- Modify: `packages/desktop/src/preload/index.ts:364-432`
- Modify: `packages/desktop/src/renderer/src/main.tsx:215-230`
- Test: `packages/desktop/test/preloadDisposer.test.ts`

**Interfaces:**

- Consumes: Yes, I do. `BrowserViewOperationPayload`,`BrowserViewportSize`,`IPlatformService`,`PlatformChannels`.
- Produces:

```ts
export interface BrowserViewScreenshotSurfacePreparePayload extends BrowserViewOperationPayload {
  requestId: string;
  webContentsId: number;
  viewport: BrowserViewportSize;
  timeoutMs?: number;
}

export interface BrowserViewScreenshotSurfaceReadyPayload extends BrowserViewScreenshotSurfacePreparePayload {}

export type BrowserViewScreenshotSurfaceReleasePayload = Omit<
  BrowserViewScreenshotSurfacePreparePayload,
  "viewport" | "timeoutMs"
>;
```

`IPlatformService` Add:

```ts
onBrowserViewScreenshotSurfacePrepare?(
  handler: (payload: BrowserViewScreenshotSurfacePreparePayload) => void,
): () => void;
onBrowserViewScreenshotSurfaceRelease?(
  handler: (payload: BrowserViewScreenshotSurfaceReleasePayload) => void,
): () => void;
browserViewScreenshotSurfaceReady?(
  payload: BrowserViewScreenshotSurfaceReadyPayload,
): void;
```

- [ ] **Step 1: Before writing a failed product contract in the overlay matrix**

Yes. `docs/testing/browser-use-coverage-matrix.md` It's... BCP-208 After which insert:

```markdown
| BCP-213 | Backend browser-use screenshot synthesis surface | inactive `<webview>` Before taking a screenshot, the current CSS viewport synthesis must be completed in the background capture layer of the owner renderer; no tab cutting, no focus grabbing; `Page.captureScreenshot` is prohibited before ready and after prepare fails; success, exception, cancellation and late settle are idempotent releases; the old `800 × 450` surface must not appear in the four-corner sentinel The cycle repeats | Automation: shared/preload/main IPC + coordinator/manager/UI component; real Electron compositor smoke |
```

- [ ] **Step 2: Write preload test**

Yes. `packages/desktop/test/preloadDisposer.test.ts` Add:

```ts
it("browser screenshot surface bridge forwards prepare/release, and uses send to report ready", async () => {
  const api = await loadPreload();
  const prepare = vi.fn();
  const release = vi.fn();
  const disposePrepare = api.onBrowserViewScreenshotSurfacePrepare(prepare) as () => void;
  const disposeRelease = api.onBrowserViewScreenshotSurfaceRelease(release) as () => void;
  const payload = {
    requestId: "shot-1",
    workspaceKey: "remote:ssh:dev:/repo",
    sessionId: "sess-1",
    browserId: "browser-1",
    browserGeneration: 3,
    tabId: "tab-1",
    webContentsId: 42,
    viewport: { width: 1274, height: 720 },
  };

  for (const handler of listeners.get(PlatformChannels.BrowserViewScreenshotSurfacePrepare) ?? []) {
    handler({}, payload);
  }
  const { viewport: _viewport, ...releasePayload } = payload;
  for (const handler of listeners.get(PlatformChannels.BrowserViewScreenshotSurfaceRelease) ?? []) {
    handler({}, releasePayload);
  }
  api.browserViewScreenshotSurfaceReady(payload);

  expect(prepare).toHaveBeenCalledWith(payload);
  expect(release).toHaveBeenCalledWith(expect.objectContaining({ requestId: "shot-1" }));
  expect(mockIpcSend).toHaveBeenCalledWith(
    PlatformChannels.BrowserViewScreenshotSurfaceReady,
    payload,
  );

  disposePrepare();
  disposeRelease();
  expect(mockIpcRenderer.removeListener).toHaveBeenCalledWith(
    PlatformChannels.BrowserViewScreenshotSurfacePrepare,
    expect.any(Function),
  );
  expect(mockIpcRenderer.removeListener).toHaveBeenCalledWith(
    PlatformChannels.BrowserViewScreenshotSurfaceRelease,
    expect.any(Function),
  );
});
```

- [ ] **Step 3: Run test to confirm that the contract does not exist**

Run:

```powershell
pnpm exec vitest run packages/desktop/test/preloadDisposer.test.ts -t "browser screenshot surface bridge"
```

Expected: FAIL, error includes `BrowserViewScreenshotSurfacePrepare` or `api.onBrowserViewScreenshotSurfacePrepare is not a function`.

- [ ] **Step 4: Add shared payload, channel and IPC contract**

Yes. `packages/shared/src/platform.ts` Stay close. `BrowserViewViewportChangedPayload` Add this task `Interfaces` Three types in, and `IPlatformService` The BrownerView Method Area adds three methods.

Yes. `packages/shared/src/channels.ts` Add:

```ts
/** Main → Renderer: Request the owner renderer to prepare the background guest composite surface before taking a screenshot. */
BrowserViewScreenshotSurfacePrepare: "pixcode:browser-view-screenshot-surface-prepare",
/** Renderer → Main: The viewport of the target guest for two consecutive animation frames has been stabilized. */
BrowserViewScreenshotSurfaceReady: "pixcode:browser-view-screenshot-surface-ready",
/** Main → Renderer: The screenshot ends or the preparation fails, and the temporary background composition layer is released. */
BrowserViewScreenshotSurfaceRelease: "pixcode:browser-view-screenshot-surface-release",
```

And... `PlatformIpcContract` Accession:

```ts
[PlatformChannels.BrowserViewScreenshotSurfacePrepare]: {
  request: BrowserViewScreenshotSurfacePreparePayload;
  response: void;
};
[PlatformChannels.BrowserViewScreenshotSurfaceReady]: {
  request: BrowserViewScreenshotSurfaceReadyPayload;
  response: void;
};
[PlatformChannels.BrowserViewScreenshotSurfaceRelease]: {
  request: BrowserViewScreenshotSurfaceReleasePayload;
  response: void;
};
```

- [ ] **Step 5: Achieve preload and renderer platform adapter**

Yes. `packages/desktop/src/preload/index.ts` Import three payload type, and `exposeInMainWorld("pixcode", …)` Add the following:

```ts
onBrowserViewScreenshotSurfacePrepare: (
  callback: (payload: BrowserViewScreenshotSurfacePreparePayload) => void,
): (() => void) => {
  const handler = (_event: unknown, payload: BrowserViewScreenshotSurfacePreparePayload) =>
    callback(payload);
  ipcRenderer.on(PlatformChannels.BrowserViewScreenshotSurfacePrepare, handler);
  return () =>
    ipcRenderer.removeListener(PlatformChannels.BrowserViewScreenshotSurfacePrepare, handler);
},
onBrowserViewScreenshotSurfaceRelease: (
  callback: (payload: BrowserViewScreenshotSurfaceReleasePayload) => void,
): (() => void) => {
  const handler = (_event: unknown, payload: BrowserViewScreenshotSurfaceReleasePayload) =>
    callback(payload);
  ipcRenderer.on(PlatformChannels.BrowserViewScreenshotSurfaceRelease, handler);
  return () =>
    ipcRenderer.removeListener(PlatformChannels.BrowserViewScreenshotSurfaceRelease, handler);
},
browserViewScreenshotSurfaceReady: (payload: BrowserViewScreenshotSurfaceReadyPayload): void => {
  ipcRenderer.send(PlatformChannels.BrowserViewScreenshotSurfaceReady, payload);
},
```

Yes. `packages/desktop/src/renderer/src/main.tsx` \_Other Organiser

```ts
onBrowserViewScreenshotSurfacePrepare: (handler) =>
  window.pixcode.onBrowserViewScreenshotSurfacePrepare?.(handler) ?? (() => {}),
onBrowserViewScreenshotSurfaceRelease: (handler) =>
  window.pixcode.onBrowserViewScreenshotSurfaceRelease?.(handler) ?? (() => {}),
browserViewScreenshotSurfaceReady: (payload) =>
  window.pixcode.browserViewScreenshotSurfaceReady?.(payload),
```

- [ ] **Step 6: Run Bridge Tests and shared/desktop typecheck**

Run:

```powershell
pnpm exec vitest run packages/desktop/test/preloadDisposer.test.ts
pnpm exec tsc -p packages/desktop/tsconfig.json --noEmit
```

Expected: preload suite PASS; TypeScript does not report new channels or `window.pixcode` The method is missing.

- [ ] **Step 7: Submission of Platform contracts**

```powershell
git add docs/testing/browser-use-coverage-matrix.md packages/shared/src/platform.ts packages/shared/src/channels.ts packages/desktop/src/preload/index.ts packages/desktop/src/renderer/src/main.tsx packages/desktop/test/preloadDisposer.test.ts
git commit -m "feat(browser-use): add screenshot surface IPC contract"
```

Expected: committee successfully and does not contain simultaneous crash-recovery Task file.

---

### Task 2: Main Sideshot Surface Concorder and Credible Ready Entry

**Files:**

- Create: `packages/desktop/src/main/browserView/browserScreenshotSurfaceCoordinator.ts`
- Create: `packages/desktop/test/browserScreenshotSurfaceCoordinator.test.ts`
- Modify: `packages/desktop/src/main/desktopBrowserViewIpc.ts:1-65`
- Modify: `packages/desktop/src/main/desktopMainIpcPlatform.ts:35-90`
- Modify: `packages/desktop/test/desktopBrowserViewIpc.test.ts`

**Interfaces:**

- Consumes: Task Three payloads, Electron Sender `webContents.id`Trustable. `BrowserWindow.fromWebContents(event.sender)`.
- Produces:

```ts
export interface BrowserScreenshotSurfaceLease {
  webContentsId: number;
  viewport: BrowserViewportSize;
  release(): void;
}

export interface BrowserScreenshotSurfaceCoordinator {
  prepare(input: {
    requestId: string;
    windowId: number;
    workspaceKey: string;
    sessionId: string;
    browserId: string;
    browserGeneration: number;
    tabId: string;
    webContentsId: number;
    viewport: BrowserViewportSize;
    signal: AbortSignal;
  }): Promise<BrowserScreenshotSurfaceLease>;
}

export class DesktopBrowserScreenshotSurfaceCoordinator implements BrowserScreenshotSurfaceCoordinator {
  constructor(options: {
    timeoutMs?: number;
    sendPrepare(windowId: number, payload: BrowserViewScreenshotSurfacePreparePayload): boolean;
    sendRelease(windowId: number, payload: BrowserViewScreenshotSurfaceReleasePayload): void;
    log?(message: string): void;
  });
  handleReady(input: {
    windowId: number;
    senderWebContentsId: number;
    payload: BrowserViewScreenshotSurfaceReadyPayload;
  }): void;
  handleWindowDestroyed(windowId: number): void;
  dispose(): void;
}
```

`desktopBrowserViewIpc.ts` Add:

```ts
export type ReportBrowserScreenshotSurfaceReady = (
  windowId: number,
  senderWebContentsId: number,
  payload: BrowserViewScreenshotSurfaceReadyPayload,
) => void;
```

- [ ] **Step 1: Failed testing of the writing co-ordinater status machine**

Create `packages/desktop/test/browserScreenshotSurfaceCoordinator.test.ts`, covering:

```ts
import { describe, expect, it, vi } from "vitest";
import { DesktopBrowserScreenshotSurfaceCoordinator } from "../src/main/browserView/browserScreenshotSurfaceCoordinator.js";

const input = {
  requestId: "shot-1",
  windowId: 7,
  workspaceKey: "remote:ssh:dev:/repo",
  sessionId: "sess-1",
  browserId: "browser-1",
  browserGeneration: 4,
  tabId: "tab-1",
  webContentsId: 42,
  viewport: { width: 1274, height: 720 },
};

describe("DesktopBrowserScreenshotSurfaceCoordinator", () => {
  it("Only accept ready with the same window/sender/request/guest and the viewport error does not exceed 1px", async () => {
    const sendPrepare = vi.fn(() => true);
    const sendRelease = vi.fn();
    const coordinator = new DesktopBrowserScreenshotSurfaceCoordinator({
      sendPrepare,
      sendRelease,
      timeoutMs: 100,
    });
    const pending = coordinator.prepare({ ...input, signal: new AbortController().signal });
    coordinator.handleReady({
      windowId: 7,
      senderWebContentsId: 700,
      payload: { ...input, viewport: { width: 1275, height: 719 } },
    });

    const lease = await pending;
    expect(lease).toMatchObject({
      webContentsId: 42,
      viewport: { width: 1275, height: 719 },
    });
    lease.release();
    lease.release();
    expect(sendRelease).toHaveBeenCalledTimes(1);
  });

  it("The default 3000ms timeout will release, late ready cannot revive the request", async () => {
    vi.useFakeTimers();
    const sendRelease = vi.fn();
    const coordinator = new DesktopBrowserScreenshotSurfaceCoordinator({
      sendPrepare: () => true,
      sendRelease,
    });
    const pending = coordinator.prepare({ ...input, signal: new AbortController().signal });
    await vi.advanceTimersByTimeAsync(3000);
    await expect(pending).rejects.toThrow("timed out");
    coordinator.handleReady({
      windowId: 7,
      senderWebContentsId: 700,
      payload: input,
    });
    expect(sendRelease).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
```

I'm going to add three independents to the same document. `it`: Error sender/window Neglected; Second time after the first video mismatch, ready to succeed; `handleWindowDestroyed` and `dispose` Both reject pending and releasing only once.

- [ ] **Step 2: Write credible IPC Failed test**

Yes. `packages/desktop/test/desktopBrowserViewIpc.test.ts` Add:

```ts
it("Only give the screenshot surface ready of the trusted sender window to the coordinator", async () => {
  const reportReady = vi.fn();
  const sender = { id: 700 };
  h.fromWebContents.mockReturnValue({ id: 17, isDestroyed: () => false });
  const { registerBrowserViewIpcHandlers } = await import("../src/main/desktopBrowserViewIpc.js");
  registerBrowserViewIpcHandlers(undefined, undefined, reportReady);
  const handler = h.listeners.get(PlatformChannels.BrowserViewScreenshotSurfaceReady);
  const payload = {
    requestId: "shot-1",
    workspaceKey: "workspace-1",
    sessionId: "sess-1",
    browserId: "browser-1",
    browserGeneration: 2,
    tabId: "tab-1",
    webContentsId: 42,
    viewport: { width: 1274, height: 720 },
  };

  handler?.({ sender }, payload);

  expect(reportReady).toHaveBeenCalledWith(17, 700, payload);
});
```

Also expand the test's Electron mark to:

```ts
listeners: new Map<string, IpcHandler>(),
ipcMain: {
  handle: vi.fn((channel: string, handler: IpcHandler) => h.handlers.set(channel, handler)),
  on: vi.fn((channel: string, handler: IpcHandler) => h.listeners.set(channel, handler)),
},
```

- [ ] **Step 3: Run two tests, confirm files and IPC The entrance does not yet exist**

Run:

```powershell
pnpm exec vitest run packages/desktop/test/browserScreenshotSurfaceCoordinator.test.ts packages/desktop/test/desktopBrowserViewIpc.test.ts
```

Expected: FAIL, at least contain `Cannot find module '../src/main/browserView/browserScreenshotSurfaceCoordinator.js'`.

- [ ] **Step 4: Achieving minimum coordination mode machine**

Create `packages/desktop/src/main/browserView/browserScreenshotSurfaceCoordinator.ts`. Core realization must use one `pendingByRequestId`and unanimously adopted `finishError` / `finishReady` Cleanup timer and abort solution:

```ts
import { BROWSER_SCREENSHOT_SURFACE_PREPARE_TIMEOUT_MS } from "@pixcode/shared";

const DEFAULT_SCREENSHOT_SURFACE_TIMEOUT_MS = BROWSER_SCREENSHOT_SURFACE_PREPARE_TIMEOUT_MS;
const VIEWPORT_TOLERANCE_PX = 1;

function sameViewport(expected: BrowserViewportSize, actual: BrowserViewportSize): boolean {
  return (
    Math.abs(expected.width - actual.width) <= VIEWPORT_TOLERANCE_PX &&
    Math.abs(expected.height - actual.height) <= VIEWPORT_TOLERANCE_PX
  );
}

function releaseOnce(callback: () => void): () => void {
  let released = false;
  return () => {
    if (released) return;
    released = true;
    callback();
  };
}
```

`prepare` It is necessary to:

1. Signing and then calling. `sendPrepare`, to prevent the loss of sync;
2. `sendPrepare=false` I'm not sure if I'm going to be able to do this, but I'm going to do it.
3. error message fixed to `browser screenshot surface preparation cancelled`;
4. The timeout message format is fixed to `browser screenshot surface preparation timed out after ${timeoutMs}ms`, where the value takes the current actual coordonator `timeoutMs`, the default message is `browser screenshot surface preparation timed out after 3000ms`;
5. Report mismatch only remembers debug and continues to wait for the next rect. ready, no advance.

`handleReady` A comparison must be made on a case by case basis:

```ts
entry.windowId === input.windowId;
entry.senderWebContentsId === undefined || entry.senderWebContentsId === input.senderWebContentsId;
entry.payload.requestId === input.payload.requestId;
entry.payload.workspaceKey === input.payload.workspaceKey;
entry.payload.sessionId === input.payload.sessionId;
entry.payload.browserId === input.payload.browserId;
entry.payload.browserGeneration === input.payload.browserGeneration;
entry.payload.tabId === input.payload.tabId;
entry.payload.webContentsId === input.payload.webContentsId;
sameViewport(entry.payload.viewport, input.payload.viewport);
```

First time trusted ready will `senderWebContentsId` Freezing as current sder; Follow-up from other renderers ready must be ignored.

- [ ] **Step 5: Registration credible ready IPC and upload to plainform handler**

Yes. `packages/desktop/src/main/desktopBrowserViewIpc.ts`:

```ts
ipcMain.on(
  PlatformChannels.BrowserViewScreenshotSurfaceReady,
  (event, payload: BrowserViewScreenshotSurfaceReadyPayload) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) return;
    reportBrowserScreenshotSurfaceReady?.(win.id, event.sender.id, payload);
  },
);
```

Take it. `reportBrowserScreenshotSurfaceReady` As `registerBrowserViewIpcHandlers` and `registerDesktopBrowserIpcHandlers` is the third optional parameter.

Yes. `packages/desktop/src/main/desktopMainIpcPlatform.ts` \_Other Organiser `registerDesktopBrowserIpcHandlers`.

- [ ] **Step 6: Run Coordinator with IPC Testing**

Run:

```powershell
pnpm exec vitest run packages/desktop/test/browserScreenshotSurfaceCoordinator.test.ts packages/desktop/test/desktopBrowserViewIpc.test.ts
```

Expected: Two seuite all PASS; fake timer does not process rejection when the test exits.

- [ ] **Step 7: Submission Concorder**

```powershell
git add packages/desktop/src/main/browserView/browserScreenshotSurfaceCoordinator.ts packages/desktop/src/main/desktopBrowserViewIpc.ts packages/desktop/src/main/desktopMainIpcPlatform.ts packages/desktop/test/browserScreenshotSurfaceCoordinator.test.ts packages/desktop/test/desktopBrowserViewIpc.test.ts
git commit -m "feat(browser-use): coordinate screenshot surfaces"
```

---

### Task 3: Browner GuestManager Intercept Frontbar

**Files:**

- Modify: `packages/desktop/src/main/browserView/browserGuestManager.ts:18-115`
- Modify: `packages/desktop/src/main/browserView/browserGuestManager.ts:220-252`
- Modify: `packages/desktop/src/main/browserView/browserGuestManager.ts:808-860`
- Modify: `packages/desktop/src/main/index.ts:237-285`
- Modify: `packages/desktop/src/main/index.ts:1726-1745`
- Test: `packages/desktop/test/browserGuestManager.test.ts`

**Interfaces:**

- Consumes: Task Two. `BrowserScreenshotSurfaceCoordinator` and `BrowserScreenshotSurfaceLease`.
- Produces: `BrowserGuestManager` Constructor's seventh option depends on:

```ts
constructor(
  log?: (msg: string) => void,
  attachTimeoutMs?: number,
  onCloseTabRequested?: (
    tabId: string,
    owner?: BrowserGuestExecutionContext,
  ) => void,
  onOpenTabRequested?: (
    tabId: string,
    owner: BrowserGuestExecutionContext,
  ) => void,
  onVisibilityChanged?: (
    visible: boolean,
    owner: BrowserGuestExecutionContext,
    tabId?: string,
  ) => void,
  onViewportChanged?: (
    viewport: BrowserViewportSize | null,
    owner: BrowserGuestExecutionContext,
    tabId: string,
  ) => void,
  screenshotSurfaceCoordinator?: BrowserScreenshotSurfaceCoordinator,
)
```

`GuestWebContents` Add read-only `id: number`.

- [ ] **Step 1: Add real id for best make and write call order failed test**

Take it. `makeGuest` was replaced by `makeGuest(id: number, spy: GuestSpy)`, add the object's first field `id`;`registerGuest` was replaced by `makeGuest(id, spy)`.

Yes. `packages/desktop/test/browserGuestManager.test.ts` Accession:

```ts
it("background screenshot must be prepared ready before entering CDP, and released after settling", async () => {
  registerGuest(209);
  const order: string[] = [];
  const release = vi.fn(() => order.push("release"));
  const coordinator = {
    prepare: vi.fn(
      async (input: { webContentsId: number; viewport: { width: number; height: number } }) => {
        order.push("prepare");
        expect(input.webContentsId).toBe(209);
        expect(input.viewport).toEqual({ width: 800, height: 600 });
        return {
          webContentsId: 209,
          viewport: { width: 800, height: 600 },
          release,
        };
      },
    ),
  };
  const guest = guestRegistry.get(209)!;
  const sendCommand = guest.debugger.sendCommand;
  guest.debugger.sendCommand = async (method, params) => {
    if (method === "Page.captureScreenshot") order.push("capture");
    return sendCommand(method, params);
  };
  const mgr = new BrowserGuestManager(
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    coordinator,
  );
  mgr.attachGuest("tab-209", 209);

  await expect(mgr.execute("tab-209", { method: "screenshot" })).resolves.toMatchObject({
    ok: true,
    image: { base64: "PNGDATA" },
  });

  expect(order).toEqual(["prepare", "capture", "release"]);
});
```

The tests are still in use. `expect.objectContaining` It's true that Cordonator received a letter from Legacy subject. `requestId`,`windowId=0`,`tabId="tab-209"` and `signal: expect.any(AbortSignal)`.

- [ ] **Step 2: Write prepare failure/abort/guest Failed test for return**

Add three new `it`:

```ts
it("When prepare fails, it returns backend_unavailable and does not call Page.captureScreenshot", async () => {
  const { spy } = registerGuest(210);
  const coordinator = {
    prepare: vi.fn(async () => {
      throw new Error("surface unavailable");
    }),
  };
  const mgr = new BrowserGuestManager(
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    coordinator,
  );
  mgr.attachGuest("tab-210", 210);
  await expect(mgr.execute("tab-210", { method: "screenshot" })).resolves.toMatchObject({
    ok: false,
    error: { code: "backend_unavailable", sideEffect: "none" },
  });
  expect(spy.cdpCalls.some((call) => call.method === "Page.captureScreenshot")).toBe(false);
});

it("abort returns canceled during prepare, and the coordinator receives the same signal", async () => {
  registerGuest(211);
  let observedSignal: AbortSignal | undefined;
  const coordinator = {
    prepare: vi.fn(
      ({ signal }: { signal: AbortSignal }) =>
        new Promise<never>((_resolve, reject) => {
          observedSignal = signal;
          signal.addEventListener("abort", () => reject(new Error("cancelled")), { once: true });
        }),
    ),
  };
  const mgr = new BrowserGuestManager(
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    coordinator,
  );
  mgr.attachGuest("tab-211", 211);
  const controller = new AbortController();
  const pending = mgr.execute("tab-211", { method: "screenshot" }, controller.signal);
  await vi.waitFor(() => expect(observedSignal).toBeDefined());
  controller.abort();
  await expect(pending).resolves.toMatchObject({
    ok: false,
    error: { code: "cancelled", sideEffect: "none" },
  });
});
```

The test is on `prepare` Restart when sending `attachGuest(tabId, newId)` And resolve the old case; Expecting old `release` Once, and neither of them will. `Page.captureScreenshot`.

- [ ] **Step 3: Run manager screenshot tests, confirm that no call has been made**

Run:

```powershell
pnpm exec vitest run packages/desktop/test/browserGuestManager.test.ts -t "screenshot|prepare"
```

Expected: New Test FAIL missing in order `prepare`- or constructor does not accept coordonator.

- [ ] **Step 4: Wrap screenshot backend into life cycle**

Yes. `browserGuestManager.ts` Import interface, to `GuestWebContents` Increase `id`, and add a private method:

```ts
private async executeScreenshotWithPreparedSurface(
  context: InternalExecutionContext,
  tab: ManagedTab,
  guest: GuestWebContents,
  command: BrowserCommand,
  running: RunningRequest,
  startedAt: number,
): Promise<BrowserCommandResult> {
  let lease: BrowserScreenshotSurfaceLease | undefined;
  try {
    if (!this.screenshotSurfaceCoordinator) {
      throw new Error("browser screenshot surface coordinator is unavailable");
    }
    const viewport = await this.readTabViewport(tab);
    lease = await this.screenshotSurfaceCoordinator.prepare({
      requestId: context.requestId,
      windowId: context.windowId,
      workspaceKey: context.workspaceKey,
      sessionId: context.sessionId,
      browserId: context.browserId,
      browserGeneration: context.browserGeneration,
      tabId: tab.tabId,
      webContentsId: guest.id,
      viewport,
      signal: running.controller.signal,
    });
    if (
      running.controller.signal.aborted ||
      tab.guest !== guest ||
      guest.isDestroyed() ||
      lease.webContentsId !== guest.id
    ) {
      throw new Error("browser guest changed while preparing screenshot surface");
    }
    running.dispatched = true;
    return await executeBrowserCommandOnView(this.toControlledView(guest), command, {
      signal: running.controller.signal,
    });
  } catch (error) {
    const cancelled = running.controller.signal.aborted;
    return {
      ok: false,
      error: {
        code: cancelled ? "cancelled" : "backend_unavailable",
        message: cancelled
          ? "browser screenshot surface preparation cancelled"
          : error instanceof Error
            ? error.message
            : String(error),
        sideEffect: "none",
      },
      elapsedMs: Date.now() - startedAt,
    };
  } finally {
    lease?.release();
  }
}
```

Bugfix comment above this method, specifying: `display:none` Electron keeps the old company surface, CDP The new view will level the old surface and must wait for the renderer before the capture ACK- Can't cut the bottom with a picture.

In the original screenshot branch:

```ts
const execution = screenshotCommand
  ? this.executeScreenshotWithPreparedSurface(context, tab, guest, command, running, startedAt)
  : executeBrowserCommandOnView(this.toControlledView(guest), command, {
      signal: running.controller.signal,
    });
if (!screenshotCommand) running.dispatched = true;
```

`inFlightScreenshots` Continue tracking this contains prepare+ CDP +real `execution` outer layer `raceBackendExecution` It must not be deleted in advance at cancel.

- [ ] \*\*Step 5: Update Existing screenshot/backpressure Test

Saves the bottom of the existing visible screenshots and the offset in-flight"test injection:

```ts
function createReadyScreenshotSurfaceCoordinator() {
  return {
    prepare: vi.fn(async (input: { webContentsId: number; viewport: BrowserViewportSize }) => ({
      webContentsId: input.webContentsId,
      viewport: input.viewport,
      release: vi.fn(),
    })),
  };
}
```

Backpressure test additional assertion: after first outer Bottom `Page.captureScreenshot` Resolve; releasing; The second capture is still rejected; Third recovery after late settle.

- [ ] **Step 6: Create and inject real co-ordinates in desktopmain**

Yes. `packages/desktop/src/main/index.ts` It's... `BrowserGuestManager` \_Other Organiser

```ts
const browserScreenshotSurfaceCoordinator = new DesktopBrowserScreenshotSurfaceCoordinator({
  sendPrepare: (windowId, payload) => {
    const win = BrowserWindow.fromId(windowId);
    if (!win || win.isDestroyed()) return false;
    win.webContents.send(PlatformChannels.BrowserViewScreenshotSurfacePrepare, payload);
    return true;
  },
  sendRelease: (windowId, payload) => {
    const win = BrowserWindow.fromId(windowId);
    if (!win || win.isDestroyed()) return;
    win.webContents.send(PlatformChannels.BrowserViewScreenshotSurfaceRelease, payload);
  },
  log: (message) => logger.debug(message),
});
```

As `BrowserGuestManager` Seventh parameter is imported. Yes. `registerPlatformIpcHandlers` \_Other Organiser

```ts
reportBrowserScreenshotSurfaceReady: (windowId, senderWebContentsId, payload) =>
  browserScreenshotSurfaceCoordinator.handleReady({
    windowId,
    senderWebContentsId,
    payload,
  }),
```

Access to existing life cycle exits destroyed in windows `handleWindowDestroyed(win.id)`; Call at applicationQuit UTC `dispose()`, for which no new second window life cycle listening is allowed.

- [ ] **Step 7: Runmanager, IPC And execuator returns**

Run:

```powershell
pnpm exec vitest run packages/desktop/test/browserGuestManager.test.ts packages/desktop/test/browserScreenshotSurfaceCoordinator.test.ts packages/desktop/test/desktopBrowserViewIpc.test.ts packages/desktop/test/browserCommandExecutor.test.ts
```

Expected: All PASS; There's one thing I can do. fullPage, elementScreenshot and in-flight I don't think so.

- [ ] **Step 8: Submit Main Gatebar**

```powershell
git add packages/desktop/src/main/browserView/browserGuestManager.ts packages/desktop/src/main/index.ts packages/desktop/test/browserGuestManager.test.ts
git commit -m "fix(browser-use): gate screenshots on compositor readiness"
```

---

### Task 4: Renderer Backstage capture player and stabilization frame ACK

**Files:**

- Create: `packages/ui/src/browser-use/BrowserUseSidePaneContent.tsx`
- Create: `packages/ui/src/browser-use/useBrowserScreenshotSurfaceRequest.ts`
- Create: `packages/ui/src/browser-use/useBrowserScreenshotSurfaceReady.ts`
- Create: `packages/ui/test/BrowserUseSidePaneContent.test.ts`
- Modify: `packages/ui/src/app-shell/AnimatedSidePanePanel.tsx:910-1160`
- Modify: `packages/ui/src/browser-use/UnifiedBrowserView.tsx:1-70`
- Modify: `packages/ui/src/browser-use/UnifiedBrowserView.tsx:560-640`
- Modify: `packages/ui/test/UnifiedBrowserView.test.ts`

**Interfaces:**

- Consumes: Task 1 of prepare/release payload; Existing `BrowserUseSidePaneTab`,`UnifiedBrowserView`, Radix `TabsContent`.
- Produces:

```ts
export interface BrowserUseSidePaneContentProps {
  tab: BrowserUseSidePaneTab;
  isPanelVisible: boolean;
  isSelected: boolean;
  screenshotSurfaceRequest: BrowserViewScreenshotSurfacePreparePayload | null;
  initialUrl?: string;
  workspacePath: string;
  workspaceIdentity?: string;
  onUrlChange(url: string): void;
  onPageMetadataChange(metadata: BrowserSidePaneMetadata): void;
}
```

`UnifiedBrowserView` Add:

```ts
screenshotSurfaceRequest?: BrowserViewScreenshotSurfacePreparePayload | null;
```

`useBrowserScreenshotSurfaceRequest`:

```ts
export function useBrowserScreenshotSurfaceRequest(
  tabs: readonly WorkspaceSidePaneTab[],
): BrowserViewScreenshotSurfacePreparePayload | null;
```

`useBrowserScreenshotSurfaceReady`:

```ts
export function useBrowserScreenshotSurfaceReady(options: {
  request: BrowserViewScreenshotSurfacePreparePayload | null;
  webview: ElectronWebviewTag | null;
}): void;
```

- [ ] **Step 1: Write capture-layer Failed component test for state**

Create `packages/ui/test/BrowserUseSidePaneContent.test.ts`(`@vitest-environment jsdom`♪ With ♪ `createElement` Not JSX).mock `usePlatform`,`UnifiedBrowserView`, Save prepare/release Listeners, then:

```ts
it("Inactive browser-use prepare enters the underlying capture layer, but does not change the active tab or focus", () => {
  const userInput = document.createElement("input");
  document.body.append(userInput);
  userInput.focus();
  const browserUseTab: BrowserUseSidePaneTab = {
    id: "browser-use:tab-1",
    type: "browser-use",
    ownerTaskId: "sess-1",
    workspaceKey: "workspace-1",
    sessionId: "sess-1",
    tabId: "tab-1",
    browserId: "browser-1",
    browserGeneration: 2,
  };
  const view = render(
    createElement(
      Tabs,
      { value: "active-tab" },
      createElement(TabsContent, { value: "active-tab" }, "active"),
      createElement(BrowserUseSidePaneContent, {
        tab: browserUseTab,
        isPanelVisible: true,
        isSelected: false,
        screenshotSurfaceRequest: preparePayload,
        workspacePath: "C:\\repo",
        onUrlChange: vi.fn(),
        onPageMetadataChange: vi.fn(),
      }),
    ),
  );

  const content = view.container.querySelector(
    '[data-browser-screenshot-surface-state="preparing"]',
  );
  expect(content).not.toBeNull();
  expect(content).toHaveClass("absolute", "inset-0", "pointer-events-none");
  expect(content).not.toHaveClass("hidden");
  expect(content).toHaveAttribute("inert");
  expect(content).toHaveAttribute("aria-hidden", "true");
  expect(document.activeElement).toBe(userInput);
  expect(view.container.querySelector('[data-state="active"]')).toHaveTextContent("active");

  view.rerender(
    createElement(
      Tabs,
      { value: "active-tab" },
      createElement(TabsContent, { value: "active-tab" }, "active"),
      createElement(BrowserUseSidePaneContent, {
        tab: browserUseTab,
        isPanelVisible: true,
        isSelected: false,
        screenshotSurfaceRequest: null,
        workspacePath: "C:\\repo",
        onUrlChange: vi.fn(),
        onPageMetadataChange: vi.fn(),
      }),
    ),
  );
  expect(view.container.querySelector('[data-browser-use-tab-id="tab-1"]')).toHaveClass("hidden");
});
```

Overwrite with the same file with the book habitat `useBrowserScreenshotSurfaceRequest`: workspace/session/browser/ generation/tab Return on any match `null`; The old reQuest request cannot clear the new reQuest; Not to be covered when different listing is still active; The current conversation is still taking place at the root level when there is no visible tab.

- [ ] **Step 2: Writing Stable Frames and Guest id Door Ban Failed Test**

Yes. `packages/ui/test/UnifiedBrowserView.test.ts` # The choisted platform plus:

```ts
const screenshotSurfaceReady = vi.fn();
browserViewScreenshotSurfaceReady: screenshotSurfaceReady,
```

Use manual propulsion RAF Que, make usbview:

```ts
Object.defineProperties(el, {
  offsetWidth: { configurable: true, value: 1274 },
  offsetHeight: { configurable: true, value: 720 },
});
vi.spyOn(el, "getBoundingClientRect").mockReturnValue({
  x: 0,
  y: 0,
  top: 0,
  left: 0,
  right: 1274,
  bottom: 720,
  width: 1274,
  height: 720,
  toJSON: () => ({}),
});
```

Add test:

```ts
it("The background surface will be ready after two consecutive stable frames and return the current guest id", () => {
  const request = createScreenshotSurfaceRequest({ webContentsId: 42 });
  render(createViewElement("tab-1", "sess-1", undefined, false, undefined, request));
  const webview = stubWebview(screen.getByTestId(TID_BROWSER_WEBVIEW));
  fireDomReady(webview);
  FakeResizeObserver.instances.at(-1)?.emit(1274, 720);

  flushOneAnimationFrame();
  expect(h.screenshotSurfaceReady).not.toHaveBeenCalled();
  flushOneAnimationFrame();
  expect(h.screenshotSurfaceReady).toHaveBeenCalledWith({
    ...request,
    viewport: { width: 1274, height: 720 },
  });
});
```

Three more cases: `getWebContentsId() !== request.webContentsId` No, ready; First frame. `1274×719` Second frame `1274×720` (a) The continued waiting period for the next set of stabilization frames; Cancel%1 after clearing/ unmounting RAF.

- [ ] **Step 3: Run two UI tests to confirm that component/book does not exist**

Run:

```powershell
pnpm exec vitest run packages/ui/test/BrowserUseSidePaneContent.test.ts packages/ui/test/UnifiedBrowserView.test.ts
```

Expected: FAIL, include `Cannot find module '@/browser-use/BrowserUseSidePaneContent.js'` Or new. prop/ready Not in force.

- [ ] \*\*Step 4: Stabilizing frame

Create `packages/ui/src/browser-use/useBrowserScreenshotSurfaceReady.ts`. Size reading must be compatible with nature and already active transport:

```ts
function roundViewport(width: number, height: number): BrowserViewportSize | null {
  const viewport = { width: Math.round(width), height: Math.round(height) };
  return viewport.width > 0 && viewport.height > 0 ? viewport : null;
}

function withinOnePixel(left: BrowserViewportSize, right: BrowserViewportSize): boolean {
  return Math.abs(left.width - right.width) <= 1 && Math.abs(left.height - right.height) <= 1;
}

function readSurfaceViewport(
  webview: ElectronWebviewTag,
  expected: BrowserViewportSize,
): BrowserViewportSize | null {
  const rect = webview.getBoundingClientRect();
  const transformed = roundViewport(rect.width, rect.height);
  const layout = roundViewport(webview.offsetWidth, webview.offsetHeight);
  if (transformed && withinOnePixel(transformed, expected)) return transformed;
  if (layout && withinOnePixel(layout, expected)) return layout;
  return transformed ?? layout;
}
```

effect process fixed to:

```ts
useEffect(() => {
  if (!request || !webview) return;
  if (safeWebviewCall(() => webview.getWebContentsId(), 0) !== request.webContentsId) return;

  let disposed = false;
  let firstFrame: BrowserViewportSize | null = null;
  let rafId = 0;
  const verify = () => {
    rafId = window.requestAnimationFrame(() => {
      const current = readSurfaceViewport(webview, request.viewport);
      if (!current || !withinOnePixel(current, request.viewport)) return;
      if (!firstFrame || !withinOnePixel(firstFrame, current)) {
        firstFrame = current;
        verify();
        return;
      }
      if (disposed) return;
      platform.browserViewScreenshotSurfaceReady?.({ ...request, viewport: current });
    });
  };
  const observer = new ResizeObserver(() => {
    firstFrame = null;
    window.cancelAnimationFrame(rafId);
    verify();
  });
  observer.observe(webview);
  verify();
  return () => {
    disposed = true;
    observer.disconnect();
    window.cancelAnimationFrame(rafId);
  };
}, [platform, request, webview]);
```

Finally. `safeWebviewCall` As visible import, and with `logger.debug` Records mismatch/ready; Ban Record URL. The above-mentioned retrogression must remain active at mismatch, followed by resize that can be re-triggered, not limitless RAF Spin.

- [ ] **Step 5: Complete the sidebar root layer scope state machine**

Create `packages/ui/src/browser-use/useBrowserScreenshotSurfaceRequest.ts`:

```ts
export function findScreenshotSurfaceTab(
  tabs: readonly WorkspaceSidePaneTab[],
  payload: BrowserViewScreenshotSurfacePreparePayload,
): BrowserUseSidePaneTab | undefined {
  return tabs.find(
    (tab): tab is BrowserUseSidePaneTab => tab.type === "browser-use" && matchesTab(tab, payload),
  );
}

function matchesTab(
  tab: BrowserUseSidePaneTab,
  payload: BrowserViewScreenshotSurfacePreparePayload,
): boolean {
  return (
    tab.workspaceKey === payload.workspaceKey &&
    tab.sessionId === payload.sessionId &&
    tab.browserId === payload.browserId &&
    tab.browserGeneration === payload.browserGeneration &&
    tab.tabId === payload.tabId
  );
}
```

Hook Usage `usePlatform()` Subscriptions prepare/release, and save the current request with a local state. Prepare `findScreenshotSurfaceTab(tabs, payload)` set when hit; If it's different, `requestId` Preparing to keep the old list and debug recording conflicts. If you want to be a full scope, please match and `requestId` The same is the only way to clear it.

Create `BrowserUseSidePaneContent.tsx`. Component does not subscribe IPC, only the sidebar root matches `screenshotSurfaceRequest` And render:

```tsx
<TabsContent
  value={tab.id}
  forceMount
  aria-hidden={!isSelected}
  inert={!isSelected ? true : undefined}
  data-browser-use-tab-id={tab.tabId}
  data-browser-screenshot-surface-state={screenshotSurfaceRequest ? "preparing" : undefined}
  className={cn(
    "h-full min-h-0 bg-background",
    isSelected
      ? "relative z-10 flex"
      : screenshotSurfaceRequest
        ? "pointer-events-none absolute inset-0 z-0 flex overflow-hidden"
        : "hidden",
  )}
>
  <UnifiedBrowserView
    browserKey={tab.tabId}
    isVisible={isPanelVisible && isSelected}
    screenshotSurfaceRequest={screenshotSurfaceRequest}
    initialUrl={initialUrl}
    workspacePath={workspacePath}
    workspaceIdentity={workspaceIdentity}
    sessionId={tab.sessionId}
    browserUseOperationUntil={tab.browserUseOperationUntil}
    browserResizeBaselineVersion={tab.browserUseResizeBaselineVersion}
    onUrlChange={onUrlChange}
    onPageMetadataChange={onPageMetadataChange}
  />
</TabsContent>
```

- [ ] \*\*Step 6: Replace the sidebar with visible

Yes. `AnimatedSidePanePanel.tsx` It's... `tabs`/`visibleTabs` Later on called:

```ts
const screenshotSurfaceRequest = useBrowserScreenshotSurfaceRequest(tabs);
const screenshotSurfaceTab = screenshotSurfaceRequest
  ? findScreenshotSurfaceTab(tabs, screenshotSurfaceRequest)
  : undefined;
```

So the condition for "the current conversation without a visible tab to hide Tabs" was:

```tsx
<div
  className={cn(
    "h-full min-h-0",
    visibleTabs.length === 0 && !screenshotSurfaceRequest && "hidden",
  )}
>
```

Here's the A. browser-use Tab can still complete the backstage synthesis when B does not have the visible tab, but `visibleActiveTabId` Keeps an empty string, which does not activate the A to B.

Jean. `Tabs` Maintain:

```tsx
className = "relative h-full gap-0";
```

Take it. `TabsList` After all the contents are included:

```tsx
<div className="relative min-h-0 flex-1 isolate">{sidePaneTabContents}</div>
```

of which `sidePaneTabContents` By Current `AnimatedSidePanePanel.tsx:1017-1160` It's... `tabs.map` Full expression extraction. Map callback:

```tsx
if (tab.type === "browser-use") {
  return (
    <BrowserUseSidePaneContent
      key={tab.id}
      tab={tab}
      isPanelVisible={isVisible}
      isSelected={tab.id === visibleActiveTabId}
      screenshotSurfaceRequest={
        screenshotSurfaceTab?.id === tab.id ? screenshotSurfaceRequest : null
      }
      initialUrl={browserRestoreUrls[tab.id]}
      workspacePath={workspaceAbsPath}
      workspaceIdentity={workspaceIdentity}
      onUrlChange={(url) => onBrowserUrlChange(tab.id, url)}
      onPageMetadataChange={(metadata) => onBrowserPageMetadataChange(tab.id, metadata)}
    />
  );
}
```

Then go straight back to the original generic `TabsContent` Switch, and remove the unreachable browser-use branch; The other tab branch maintains the original code and does not introduce a second registry or a new rendering abstract.

Not browser-use `TabsContent` Uniting as:

```tsx
className = "relative z-10 h-full min-h-0 data-[state=inactive]:hidden";
```

`tab.type === "browser-use"` In the general `TabsContent` Aside from the early branch, rendering. `BrowserUseSidePaneContent`; Just... `screenshotSurfaceTab?.id === tab.id` It's only time. `screenshotSurfaceRequest` In or out. `null`. Deletes the original generic switch browser-use branch. of activities `z-10 bg-background` The Capture player must be covered and new transparency or animation is prohibited.

- [ ] **Step 7: Let Unified BrownerView resume only layout when it's ready**

Yes. `UnifiedBrowserView` Call:

```ts
useBrowserScreenshotSurfaceReady({
  request: screenshotSurfaceRequest ?? null,
  webview,
});
const shouldComposeSurface = Boolean(screenshotSurfaceRequest);
```

Amend the root node to read as follows:

```tsx
<div
  aria-hidden={!isVisible}
  className={cn(
    isVisible || shouldComposeSurface ? "flex" : "hidden",
    "h-full min-h-0 w-full min-w-0 flex-col overflow-hidden bg-background",
  )}
>
```

`isVisible` It's still everything. active/report/focus/(a) The sole source of operational syntax; `shouldComposeSurface` It only affects the layout, not the distribution. `reportBrowserGuest(true)`, element picker, toolbar focus or side-pane active state.

Insert Chinese bug comment next to this root, annotations `display:none` ♪ Keeps the old Electron surface, temporary ♪ `flex` The only way to synthesize is for the cross-sections to be synthesized. `inert + pointer-events-none + aria-hidden` Promise.

- [ ] **Step 8: Run the UI component and sidebar regression test**

Run:

```powershell
pnpm exec vitest run packages/ui/test/BrowserUseSidePaneContent.test.ts packages/ui/test/UnifiedBrowserView.test.ts packages/ui/test/animatedSidePanePanelLayout.test.ts packages/ui/test/workspaceSidePane.test.ts packages/ui/test/sidePaneToggleEmptyState.test.ts
```

Expected: All PASS; There are now crash reports, positive reports, backstage monts, dialogue-to-no focus claims that remain valid.

- [ ] **Step 9: Submit record player**

```powershell
git add packages/ui/src/browser-use/BrowserUseSidePaneContent.tsx packages/ui/src/browser-use/useBrowserScreenshotSurfaceRequest.ts packages/ui/src/browser-use/useBrowserScreenshotSurfaceReady.ts packages/ui/src/app-shell/AnimatedSidePanePanel.tsx packages/ui/src/browser-use/UnifiedBrowserView.tsx packages/ui/test/BrowserUseSidePaneContent.test.ts packages/ui/test/UnifiedBrowserView.test.ts
git commit -m "fix(browser-use): compose inactive tabs before screenshots"
```

---

### Task 5: Real Electron compositor returns to smoke

**Files:**

- Create: `packages/desktop/scripts/browser-screenshot-surface-smoke.mjs`
- Modify: `packages/desktop/package.json:8-30`

**Interfaces:**

- Consumes: Electron 41 `app`,`BrowserWindow`,`<webview>`, guest `webContents.debugger`,`nativeImage`.
- Produces: package script `test:browser-screenshot-surface-smoke`; Stdout on success only:

```json
{ "width": 1274, "height": 720, "periodicRepeat": false, "corners": "distinct" }
```

- [ ] **Step 1: Create a real Electron smoke script**

`packages/desktop/scripts/browser-screenshot-surface-smoke.mjs` It is necessary to:

1. Create Enabled `webviewTag` Tests `BrowserWindow`, window content area is: `1274 × 720`; Window `showInactive()` Participate in real copositor synthesis without focus and can be placed on the edge of the test screen and not used `show: false` (b) Surrounding the actual synthesis;
2. host HTML Include one before `800 × 450` Displayed `<webview>` And an opacity cover;
3. guest HTML Use four fixed `96 × 96` sentinel: upper left red, upper right green, lower left blue, lower right yellow, background is gradientd to ensure `x+800/y+450` It is impossible to legally equalize;
4. guest `dom-ready` Wait for a frame to form. `800 × 450` History;
5. Put Webview in `position:absolute; inset:0; z-index:0; width:1274px; height:720px; pointer-events:none` ..capture player, active cover `z-index:1`;
6. Waiting for two consecutive times. `requestAnimationFrame` Confirmed. `getBoundingClientRect()` Yes. `1274 × 720`;
7. Yes, enforcement `Page.captureScreenshot({format:"png",fromSurface:true})`;
8. Use it. `nativeImage.createFromBuffer` Authentication PNG Size and Four Point. RGBA; Sample by pixel `(x,y)` and `(x+800,y)`,`(x,y+450)` (a) Can not produce a high proportion equal;
9. `finally` detach debugger, destroy window,`app.quit()`.

Periodic testing has been fixed to:

```js
function periodicMatchRatio(bitmap, width, height, stride, dx, dy) {
  let compared = 0;
  let equal = 0;
  for (let y = 0; y + dy < height; y += stride) {
    for (let x = 0; x + dx < width; x += stride) {
      const a = (y * width + x) * 4;
      const b = ((y + dy) * width + x + dx) * 4;
      compared += 1;
      if (
        bitmap[a] === bitmap[b] &&
        bitmap[a + 1] === bitmap[b + 1] &&
        bitmap[a + 2] === bitmap[b + 2]
      ) {
        equal += 1;
      }
    }
  }
  return compared === 0 ? 0 : equal / compared;
}
```

Separate testing `(dx=800,dy=0)` and `(dx=0,dy=450)`, any radio `>= 0.95` That's failure.

- [ ] **Step 2: Add Visible Smoke Command**

Yes. `packages/desktop/package.json` \_Other Organiser

```json
"test:browser-screenshot-surface-smoke": "electron scripts/browser-screenshot-surface-smoke.mjs"
```

This script should not be hung to default `test:unit` Because it needs to be real GUI/compositor.

- [ ] **Step 3: Run real Electron smoke**

Run:

```powershell
pnpm --filter @pixcode/desktop test:browser-screenshot-surface-smoke
```

Expected:

```text
{"width":1274,"height":720,"periodicRepeat":false,"corners":"distinct"}
```

Windows 125%, 150%, 160% shows scaling at least two slots to duplicate; Each output is the same, the process exit code is 0, and the user ' s current sidebar focus is not used for long periods of time by the test window.

- [ ] **Step 4: Submission of authentic synthetic evidence**

```powershell
git add packages/desktop/scripts/browser-screenshot-surface-smoke.mjs packages/desktop/package.json
git commit -m "test(browser-use): cover background screenshot compositor"
```

---

### Task 6: Recheck while running the full link, static door lock and final submission

**Files:**

- Modify only if evidence requires: files already listed in Tasks 1-5
- Verify: `docs/superpowers/specs/2026-07-23-browser-background-screenshot-surface-design.md`
- Verify: `docs/testing/browser-use-coverage-matrix.md`

**Interfaces:**

- Consumes: The complete realization of Tasks 1-5 and the smoke command.
- Produces: Time-based evidence for user scenes, full warehouse typecheck/lint, clean and auditable final chain.

- [ ] **Step 1: Execute against original failure dimensions PixCode Run-time check**

Starts the current desktop development build:

```powershell
pnpm dev:desktop:prod
```

Open the local four-angle sentinel page using the built-in browser so that browser-use Tab Last Visible Size `800 × 450`; Cut to the other sidebar tab, move the sidebar contents to `1274 × 720`, launch the same tab-screenshot. Through existing Browner API Returned PNG Authentication:

```text
PNG width=1274
PNG height=720
horizontal periodic match at dx=800 < 0.95
vertical periodic match at dy=450 < 0.95
current side-pane active tab unchanged
document.activeElement unchanged
```

The order of the debug log must be:

```text
prepare -> renderer ready -> Page.captureScreenshot -> release
```

No pictures should appear in the log base64, page body or complete URL.

- [ ] **Step 2: Validation failure doorbar**

Keep your target. browser-use Tab inactive, temporarily stopping renderer ready in DevTools, executing a visible screenshot. It is anticipated that:

```text
Return to backend_unavailable/timeout structured failure after 3000ms
Number of calls to Page.captureScreenshot is 0
release is only sent once
The current sidebar tab, focus, and web page scroll position remain unchanged.
```

Reactivation of ready should be successful again; No remaining pending request or permanent capture player.

- [ ] **Step 3: Run the Focused test collection**

Run:

```powershell
pnpm exec vitest run packages/desktop/test/preloadDisposer.test.ts packages/desktop/test/desktopBrowserViewIpc.test.ts packages/desktop/test/browserScreenshotSurfaceCoordinator.test.ts packages/desktop/test/browserGuestManager.test.ts packages/desktop/test/browserCommandExecutor.test.ts packages/ui/test/BrowserUseSidePaneContent.test.ts packages/ui/test/UnifiedBrowserView.test.ts packages/ui/test/animatedSidePanePanelLayout.test.ts packages/ui/test/workspaceSidePane.test.ts packages/ui/test/sidePaneToggleEmptyState.test.ts
```

Expected: All PASS No new examples, unhand description, no react `act(...)` Warning.

- [ ] **Step 4: Execute warehouse mandatory static door ban**

Run:

```powershell
pnpm typecheck
pnpm lint
```

Expected: Both orders exited by 0.

- [ ] **Step 5: Audit diff and boundary**

Run:

```powershell
git diff --check
git status --short
git log --oneline -8
```

Expected:

- `git diff --check` No output;
- The work tree does not contain documents not submitted for this task;
- I'm not sure I'm going to be able to do that, but I'm going to be able to do it, but I'm going to do it.
- No change `packages/shared/src/pixcode-protocol/index.ts` It's not like you're a writer, but you're a writer.

- [ ] **Step 6: If the re-examination results in the necessary minor repairs, submitted separately**

(a) Implementation only when the running time evidence proves that an amendment is required; First. `git diff --name-only` Copy this task by task actual filename to `git add`, for example, if only the calibration and its tests are modified:

```powershell
git add packages/desktop/src/main/browserView/browserScreenshotSurfaceCoordinator.ts packages/desktop/test/browserScreenshotSurfaceCoordinator.test.ts
git commit -m "fix(browser-use): finalize background screenshot surface"
```

Run Step 3, Step 4 again before submitting; Prohibits the bringing of simultaneous tasks or changes already made by the user into the committee.

---

## Completion Evidence

The statement of post-completion delivery must include:

- Gene: inactivated `display:none` This is why he is still holding the old company. CDP Press the new view to flatten old surface.
- Restoration of the border: owner renderer capture-layer ACK; No switch to tab, no map/stamp, no change of conversion fact.
- Automation: Focused Vitest, Real Electron `1274 × 720` Four horns, sentinel, `800/450` Periodic testing.
- Static door ban:`pnpm typecheck`,`pnpm lint`.
- Multi-end description: desktop continuous main link only adds instantaneously IPC; Mobile replayable continues to read successful permanence images without introducing a new recovery status.
- Platforms/deliverables not fully validated DPI The remaining risks (if any) must be clearly identified and not "all platforms that are compatible" in general terms.
