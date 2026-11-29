import type { Server } from "node:http";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { openFirstBrowserTab } from "#e2e/helpers/browser-side-pane";
import {
  closeFixtureServer,
  navigateBrowser,
  startFixtureServer,
} from "#e2e/helpers/browser-design-mode";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// BU-E2E-027 (docs/browser-use/2026-11-03-browser-element-screenshot-and-live-reload-spec.md): After main frame fetching times out,
// Before the underlying capturePage ends, the same guest continues to reject new requests, and frames are not superimposed. Hidden/occluded windows may take a long time to get out of the frame.
// Here, in main, change the capturePage of the guest to "return to the original frame after 17 seconds" (piling on the test side, the product does not have a test entrance),
// Use real IPC: the first 15-second timeout returns capture_timeout; subsequent requests must be capture_in_progress,
// And the bottom layer is only called once; no frame can be fetched until the late one ends. When the bottom layer never ends (the window is always hidden/occluded),
// 2× deadline (30 seconds) from the time of initiation to force release, after which frames can be retrieved.

const FIXTURE_HTML = `<!doctype html><html><head><title>E2E capture timeout</title></head>
<body style="background:#fff"><h1>E2E_CAPTURE_TIMEOUT</h1></body></html>`;
const SLOW_CAPTURE_MS = 17_000;
/** Consistent with main's LATE_CAPTURE_RELEASE_MS (2 × 15 seconds) */
const LATE_CAPTURE_RELEASE_MS = 30_000;

let fixtureServer: Server | null = null;
let fixtureOrigin = "";

// Rename the error field in the receipt to code and then send it back: the result object with an error key will be treated as a script error by WebDriver.
type CaptureResult = { success: boolean; code?: string };

async function requestCapture(webContentsId: number): Promise<CaptureResult> {
  return (await browser.execute(async (id) => {
    const bridge = (
      window as unknown as {
        pixcode: {
          captureBrowserGuestPage(payload: {
            webContentsId: number;
          }): Promise<{ success: boolean; error?: string }>;
        };
      }
    ).pixcode;
    try {
      const result = await bridge.captureBrowserGuestPage({ webContentsId: id });
      return { success: result.success, code: result.error ?? "ok" };
    } catch (error) {
      return { success: false, code: `threw:${String(error)}` };
    }
  }, webContentsId)) as CaptureResult;
}

describe("BU-E2E-027: After the main frame fetching times out, the late fetching frames will not be superimposed before the end of the new fetching frames.", () => {
  before(async () => {
    ({ server: fixtureServer, origin: fixtureOrigin } = await startFixtureServer(
      (_request, response) => {
        response.setHeader("content-type", "text/html; charset=utf-8");
        response.end(FIXTURE_HTML);
      },
    ));
  });

  after(async () => {
    await closeFixtureServer(fixtureServer);
    fixtureServer = null;
    await clearAppData();
  });

  it("Timeout returns capture_timeout; before the bottom layer is settled, the request is capture_in_progress; the frame can be captured again after settlement.", async function () {
    this.timeout(120_000);
    await prepareV4ConversationE2E();
    await openFirstBrowserTab();
    await navigateBrowser(`${fixtureOrigin}/capture`, "E2E capture timeout", fixtureOrigin);
    const webContentsId = await fixtureGuestId();

    await stubCapture(webContentsId, SLOW_CAPTURE_MS);
    const first = await requestCapture(webContentsId);
    expect(first).toEqual({ success: false, code: "capture_timeout" });

    // The timeout only ends this wait, and the underlying frame capture is still running: the same guest must continue to reject, and the second capturePage cannot be superimposed.
    const second = await requestCapture(webContentsId);
    expect(second).toEqual({ success: false, code: "capture_in_progress" });
    expect(await readStubState()).toEqual({ calls: 1, settled: 0 });

    // Released after the late one ended. Remove the avatar, go to the native capturePage for the third time, and get the frame normally.
    await browser.waitUntil(async () => (await readStubState()).settled === 1, {
      timeout: 10_000,
      timeoutMsg: "The late capturePage did not finish",
    });
    await restoreCapture(webContentsId);
    const third = await requestCapture(webContentsId);
    expect(third).toEqual({ success: true, code: "ok" });
  });

  it("The underlying capturePage never ends: it keeps capturing_in_progress until the upper limit. If it exceeds 2× deadline, it can capture frames again after being forced to release.", async function () {
    this.timeout(120_000);
    const webContentsId = await fixtureGuestId();
    await stubCapture(webContentsId, "never");
    const startedAt = Date.now();
    const first = await requestCapture(webContentsId);
    expect(first).toEqual({ success: false, code: "capture_timeout" });
    const second = await requestCapture(webContentsId);
    expect(second).toEqual({ success: false, code: "capture_in_progress" });

    // After the avatar is removed, if there is no forced release, the guest will always be occupied due to the frame fetching that will never be resolved.
    await restoreCapture(webContentsId);
    await browser.pause(Math.max(0, startedAt + LATE_CAPTURE_RELEASE_MS + 1_000 - Date.now()));
    const third = await requestCapture(webContentsId);
    expect(third).toEqual({ success: true, code: "ok" });
    expect(await readStubState()).toEqual({ calls: 1, settled: 0 });
  });
});

async function fixtureGuestId(): Promise<number> {
  const id = (await browser.execute((origin) => {
    const view = Array.from(document.querySelectorAll("webview")).find((element) =>
      (element as unknown as { getURL(): string }).getURL().startsWith(origin),
    ) as unknown as { getWebContentsId(): number } | undefined;
    return view?.getWebContentsId() ?? null;
  }, fixtureOrigin)) as number | null;
  if (typeof id !== "number") throw new Error("Guest webContents for the test page was not found");
  return id;
}

/** Replace the capturePage of this guest in main: record the number of calls; the real frame will be returned only after delayMs, and "never" will never be settled. */
async function stubCapture(webContentsId: number, delay: number | "never"): Promise<void> {
  await browser.electron.execute(
    (electron, id, delayMs) => {
      const guest = electron.webContents.fromId(id);
      if (!guest) throw new Error("guest missing");
      const original = guest.capturePage.bind(guest);
      const state = { calls: 0, settled: 0 };
      (globalThis as { __e2eSlowCapture?: typeof state }).__e2eSlowCapture = state;
      (guest as { capturePage: () => Promise<Electron.NativeImage> }).capturePage = () => {
        state.calls += 1;
        return new Promise((resolve, reject) => {
          if (delayMs === "never") return;
          setTimeout(() => {
            original()
              .then(resolve, reject)
              .finally(() => {
                state.settled += 1;
              });
          }, delayMs);
        });
      };
    },
    webContentsId,
    delay,
  );
}

/** Remove the avatar on the instance and restore the capturePage on the prototype. */
async function restoreCapture(webContentsId: number): Promise<void> {
  await browser.electron.execute((electron, id) => {
    const guest = electron.webContents.fromId(id);
    if (guest) delete (guest as { capturePage?: unknown }).capturePage;
  }, webContentsId);
}

function readStubState(): Promise<{ calls: number; settled: number }> {
  return browser.electron.execute(
    () =>
      (globalThis as { __e2eSlowCapture?: { calls: number; settled: number } })
        .__e2eSlowCapture ?? { calls: -1, settled: -1 },
  ) as Promise<{ calls: number; settled: number }>;
}
