import { createServer, type Server } from "node:http";
import {
  TID_BROWSER_ADDRESS_INPUT,
  TID_BROWSER_REFRESH_BUTTON,
  TID_BROWSER_WEBVIEW,
} from "@pixcode/shared/test-ids";
import { clickTestIdByWebDriver } from "#e2e/helpers/desktop-app";
import { openFirstBrowserTab } from "#e2e/helpers/browser-side-pane";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

/**
 * The site permissions settings tab returns (spec: 2026-10-08 governance "Site permissions settings tab"):
 * - Address bar slider entry → Site information bubble → Permission settings → Independent settings tab
 * - After changing to allow item by item, the permissions.query in guest immediately changes to granted; after resetting, it returns to denied.
 * 2026-10-19 The user has completed manual review; the official entrance retains the same permission interaction and persistence assertion.
 */

const PERMISSION_TEST_PAGE = `<!doctype html><html><head><title>permission-settings-test</title></head><body>
<h1>permission settings test page</h1>
<script>
  window.__permissionState = async (name) => {
    const status = await navigator.permissions.query({ name });
    return status.state;
  };
</script>
</body></html>`;

async function startPermissionTestServer(): Promise<{ server: Server; origin: string }> {
  const server = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(PERMISSION_TEST_PAGE);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("permission test server did not bind a port");
  }
  return { server, origin: `http://127.0.0.1:${address.port}` };
}

describe("Site permission setting tab page: address bar entry and item-by-item modification", () => {
  let testServer: { server: Server; origin: string };

  before(async () => {
    testServer = await startPermissionTestServer();
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await new Promise<void>((resolve) => {
      testServer.server.close(() => resolve());
    });
  });

  it("The slider entrance opens the settings tab; it takes effect immediately after allowing it, and returns to the query after reset.", async function () {
    this.timeout(300_000);
    await prepareV4ConversationE2E({ skipProvider: true });
    await openFirstBrowserTab();
    await navigateTo(testServer.origin);
    // When the URL input is still focused, the slider is hidden by design; actually click on the web page to end address editing, and then use the site permissions entry.
    await clickTestIdByWebDriver(TID_BROWSER_WEBVIEW);

    // Unauthorized default denied
    expect(await runInGuest("window.__permissionState('geolocation')")).toBe("denied");

    // Address bar slider → Site information bubble → Permission settings
    await clickTestIdByWebDriver("browser-permission-trigger");
    await browser.waitUntil(
      async () =>
        await browser.execute(
          () => !!document.querySelector('[data-testid="browser-permission-popover"]'),
        ),
      { timeout: 10_000, timeoutMsg: "Site information bubble did not appear" },
    );
    await clickTestIdByWebDriver("browser-permission-open-settings");

    // The independent settings tab opens, displaying the site origin and capability directory.
    await browser.waitUntil(
      async () =>
        await browser.execute(
          () => !!document.querySelector('[data-testid="browser-site-permissions"]'),
        ),
      { timeout: 15_000, timeoutMsg: "Site permission settings tab did not appear" },
    );
    const originText = await browser.execute(
      () => document.querySelector('[data-testid="browser-site-permissions"] h1')?.textContent,
    );
    expect(originText).toBe(testServer.origin);

    // Geolocation is changed item by item to "Allow" → permissions.query in guest immediately changes to granted
    await clickTestIdByWebDriver("site-permission-setting-geolocation");
    await clickTestIdByWebDriver("site-permission-option-allow");
    await browser.waitUntil(
      async () =>
        await browser.execute(
          () => !!document.querySelector('[data-testid="browser-permission-saved"]'),
        ),
      { timeout: 10_000, timeoutMsg: "Save notice did not appear" },
    );
    await browser.waitUntil(
      async () => (await runInGuest("window.__permissionState('geolocation')")) === "granted",
      {
        timeout: 15_000,
        timeoutMsg: "permissions.query should be granted after allowing in settings",
      },
    );

    // Reset the entire site → return to each query (query is denied)
    await clickTestIdByWebDriver("browser-permission-reset");
    await browser.waitUntil(
      async () =>
        await browser.execute(
          () => !!document.querySelector('[data-testid="browser-permission-reset-done"]'),
        ),
      { timeout: 10_000, timeoutMsg: "Reset completion notice did not appear" },
    );
    await browser.waitUntil(
      async () => (await runInGuest("window.__permissionState('geolocation')")) === "denied",
      { timeout: 15_000, timeoutMsg: "permissions.query should return to denied after reset" },
    );
  });
});

async function navigateTo(origin: string): Promise<void> {
  const addressInput = await $(`[data-testid="${TID_BROWSER_ADDRESS_INPUT}"]`);
  await addressInput.setValue(origin);
  await browser.keys("Enter");
  await browser.waitUntil(
    () =>
      browser.execute((refreshTestId: string) => {
        const refresh = document.querySelector<HTMLButtonElement>(
          `[data-testid="${refreshTestId}"]`,
        );
        return !!refresh && !refresh.disabled;
      }, TID_BROWSER_REFRESH_BUTTON),
    { timeout: 30_000, timeoutMsg: `Built-in browser did not finish loading ${origin}` },
  );
  await browser.waitUntil(
    async () => (await runInGuest("document.title")) === "permission-settings-test",
    {
      timeout: 15_000,
      timeoutMsg: "Test page script did not become ready",
    },
  );
}

async function readBrowserGuestWebContentsId(): Promise<number> {
  const webContentsId = await browser.execute((testIdValue: string) => {
    const webviews = Array.from(
      document.querySelectorAll<HTMLElement & { getWebContentsId?: () => number }>(
        `[data-testid="${testIdValue}"]`,
      ),
    );
    const visible = webviews.findLast(
      (element) =>
        element.getBoundingClientRect().width > 0 && element.getBoundingClientRect().height > 0,
    );
    const webview = visible ?? webviews.at(-1);
    return webview?.getWebContentsId?.() ?? null;
  }, TID_BROWSER_WEBVIEW);
  if (typeof webContentsId !== "number") {
    throw new Error("browser guest webview is not mounted yet");
  }
  return webContentsId;
}

async function runInGuest<T>(script: string): Promise<T> {
  const webContentsId = await readBrowserGuestWebContentsId();
  return browser.electron.execute(
    async (electron, guestId: number, code: string) => {
      const guest = electron.webContents.fromId(guestId);
      if (!guest || guest.isDestroyed()) {
        throw new Error("browser guest webContents is not available");
      }
      return guest.executeJavaScript(code) as Promise<unknown>;
    },
    webContentsId,
    script,
  ) as Promise<T>;
}
