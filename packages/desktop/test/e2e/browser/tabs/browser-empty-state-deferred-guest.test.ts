import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { TID_BROWSER_ADDRESS_INPUT, TID_BROWSER_WEBVIEW } from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { openFirstBrowserTab } from "#e2e/helpers/browser-side-pane";
import { prepareConversationE2E } from "#e2e/helpers/conversation-session";

let fixtureServer: Server | null = null;
let fixtureUrl = "";
let pendingResponse: ServerResponse | null = null;

describe("BCP-226: human Browser null state delayed creation of guest (formal)", () => {
  before(async () => {
    fixtureServer = createFixtureServer();
    fixtureUrl = `${await listen(fixtureServer)}/ready`;
  });

  after(async () => {
    pendingResponse?.destroy();
    pendingResponse = null;
    await closeServer(fixtureServer);
    fixtureServer = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Empty tabs and address drafts do not create a guest. After pressing Enter, a single guest is created and the navigation is completed.", async function () {
    this.timeout(90_000);
    await prepareConversationE2E({ skipProvider: true });
    await openFirstBrowserTab();

    await waitForEmptyHumanTab();
    expect(await readGuestSnapshot()).toEqual({ domGuests: 0, mainGuests: 0 });

    const addressInput = await $(`[data-testid="${TID_BROWSER_ADDRESS_INPUT}"]`);
    await addressInput.waitForDisplayed({ timeout: 15_000 });
    const pendingUrl = new URL("/pending", fixtureUrl).href;
    await addressInput.setValue(pendingUrl);

    // Bug regression: Address draft is not a confirmed navigation and cannot be exposed or created in advance about:blank guest.
    await waitForEmptyHumanTab();
    expect(await readGuestSnapshot()).toEqual({ domGuests: 0, mainGuests: 0 });

    await addressInput.click();
    await browser.keys("Enter");

    await browser.waitUntil(
      async () => {
        const snapshot = await readGuestSnapshot();
        return snapshot.domGuests === 1 && snapshot.mainGuests === 1;
      },
      {
        timeout: 20_000,
        timeoutMsg: "Confirming navigation did not create exactly one Browser guest",
      },
    );
    try {
      // The real response is temporarily withheld, so that the window where bootstrap has ended and the target page has not yet been submitted can be observed repeatedly without relying on sleep.
      await browser.waitUntil(() => pendingResponse !== null, {
        timeout: 15_000,
        timeoutMsg: "First navigation did not reach the controlled server",
      });
      expect(await readMainGuestUrls()).toEqual(["about:blank"]);
      expect(await addressInput.getValue()).toBe(pendingUrl);
    } finally {
      pendingResponse?.writeHead(302, { location: "/ready" });
      pendingResponse?.end();
      pendingResponse = null;
    }
    await browser.waitUntil(
      async () => (await readMainGuestUrls()).some((url) => url === fixtureUrl),
      {
        timeout: 30_000,
        timeoutMsg: "The new guest did not consume the pending address-bar navigation URL",
      },
    );
    expect(await readGuestSnapshot()).toEqual({ domGuests: 1, mainGuests: 1 });
    await expect(addressInput).toHaveValue(fixtureUrl);

    // The initial blank page is not backfilled, and all about:blank navigation cannot be ignored.
    await browser.electron.execute((electron) => {
      const guest = electron.webContents
        .getAllWebContents()
        .find((contents) => !contents.isDestroyed() && contents.getType() === "webview");
      if (!guest) throw new Error("Missing Browser guest");
      return guest.executeJavaScript("document.getElementById('blank-link').click()");
    });
    await browser.waitUntil(async () => (await readMainGuestUrls()).includes("about:blank"), {
      timeout: 15_000,
      timeoutMsg: "Explicit blank-page navigation was not submitted",
    });
    await expect(addressInput).toHaveValue("");
  });
});

async function waitForEmptyHumanTab(): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute((webviewTestId) => {
        const bodyText = document.body?.innerText ?? "";
        // zh-CN locale copy: the empty-state matcher accepts the localized zh-CN text.
        const hasEmptyCopy =
          bodyText.includes("Paste or type a URL to open a page.") ||
          bodyText.includes("粘贴或输入 URL 以打开网页。");
        const hasSpinner = Boolean(document.querySelector("svg.lucide-loader-circle.animate-spin"));
        const hasWebview = Boolean(document.querySelector(`[data-testid="${webviewTestId}"]`));
        return hasEmptyCopy && !hasSpinner && !hasWebview;
      }, TID_BROWSER_WEBVIEW),
    {
      timeout: 15_000,
      timeoutMsg: "The human empty tab did not keep the Globe empty state without a webview",
    },
  );
}

async function readGuestSnapshot(): Promise<{ domGuests: number; mainGuests: number }> {
  const domGuests = await browser.execute(
    (webviewTestId) => document.querySelectorAll(`[data-testid="${webviewTestId}"]`).length,
    TID_BROWSER_WEBVIEW,
  );
  const mainGuests = await browser.electron.execute(
    (electron) =>
      electron.webContents
        .getAllWebContents()
        .filter((contents) => !contents.isDestroyed() && contents.getType() === "webview").length,
  );
  return { domGuests, mainGuests };
}

async function readMainGuestUrls(): Promise<string[]> {
  return browser.electron.execute((electron) =>
    electron.webContents
      .getAllWebContents()
      .filter((contents) => !contents.isDestroyed() && contents.getType() === "webview")
      .map((contents) => contents.getURL()),
  ) as unknown as Promise<string[]>;
}

function createFixtureServer(): Server {
  return createServer((request, response) => {
    if (request.url === "/pending") {
      pendingResponse = response;
      return;
    }
    response.setHeader("content-type", "text/html; charset=utf-8");
    response.end(
      '<!doctype html><html><head><title>BCP-226</title></head><body><main data-e2e-marker="BCP226_READY">ready</main><a id="blank-link" href="about:blank">Blank</a></body></html>',
    );
  });
}

async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  const address = server.address() as AddressInfo | null;
  if (!address) throw new Error("BCP-226 fixture server did not bind a port");
  return `http://127.0.0.1:${address.port}`;
}

async function closeServer(server: Server | null): Promise<void> {
  if (!server?.listening) return;
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}
