import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PlatformChannels } from "@pixcode/shared";
import { TID_BROWSER_ADDRESS_INPUT, TID_BROWSER_LOAD_ERROR } from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { openFirstBrowserTab } from "#e2e/helpers/browser-side-pane";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

declare global {
  var __browserDownloadAddressProbe:
    | {
        holdNotification: boolean;
        states: string[];
        restoreUrls: Array<string | null>;
        release(): void;
        restore(): void;
      }
    | undefined;
}

const CONTENT = "browser download address regression";
let server: Server;
let baseUrl: string;
let downloadDir: string;

describe("CR-01: Restore address bar when downloading non-commit page", () => {
  before(async () => {
    downloadDir = await mkdtemp(join(tmpdir(), "pixcode-browser-download-"));
    server = createServer((request, response) => {
      if (request.url?.startsWith("/attachment")) {
        response.writeHead(200, {
          "content-type": "application/octet-stream",
          "content-disposition": 'attachment; filename="download.txt"',
        });
        response.end(CONTENT);
        return;
      }
      response.writeHead(200, { "content-type": "text/html" });
      response.end("<title>Committed page</title><main>Original page</main>");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Download fixture did not listen on a port");
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    await browser.electron.execute(() => globalThis.__browserDownloadAddressProbe?.restore());
    await clearAppData();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await rm(downloadDir, { recursive: true, force: true });
  });

  it("Real downloads and late notifications will revert to submitted addresses and will not overwrite subsequent drafts.", async function () {
    this.timeout(120_000);
    await prepareV4ConversationE2E({ skipProvider: true });
    await openFirstBrowserTab();
    await installDownloadProbe(downloadDir);
    const addressInput = await $(`[data-testid="${TID_BROWSER_ADDRESS_INPUT}"]`);
    const cases = ["native", "late", "draft", "blank"];
    for (const [index, mode] of cases.entries()) {
      const committedUrl = mode === "blank" ? "about:blank" : `${baseUrl}/page`;
      if (index === 0 || mode === "blank") {
        await replaceAddress(committedUrl);
        await browser.keys("Enter");
      }
      await browser.waitUntil(async () => (await readGuest()).url === committedUrl, {
        timeout: 15_000,
        timeoutMsg: "Initial page was not submitted",
      });
      await browser.waitUntil(async () => !(await readGuest()).loading, { timeout: 15_000 });
      await browser.waitUntil(
        () =>
          browser.electron.execute(
            (_electron, expected) =>
              globalThis.__browserDownloadAddressProbe?.restoreUrls.at(-1) === expected,
            committedUrl === "about:blank" ? null : committedUrl,
          ),
        { timeout: 15_000, timeoutMsg: "Initial page restored URL was not reported" },
      );
      await browser.electron.execute(
        (_electron, hold) => {
          const probe = globalThis.__browserDownloadAddressProbe;
          if (!probe) throw new Error("Download probe was not installed");
          probe.holdNotification = hold;
          // Downloading does not change the submitted page, and React can merge the loading status without repeated reporting; the latest valid report is retained.
          probe.restoreUrls = probe.restoreUrls.slice(-1);
        },
        mode === "late" || mode === "draft",
      );

      const attachmentUrl = `${baseUrl}/attachment?case=${mode}`;
      await replaceAddress(attachmentUrl);
      await browser.keys("Enter");
      await browser.waitUntil(
        async () =>
          browser.electron.execute(
            (_electron, expected) =>
              globalThis.__browserDownloadAddressProbe?.states.length === expected,
            index + 1,
          ),
        { timeout: 15_000, timeoutMsg: "The attachment did not finish downloading" },
      );
      expect(await readFile(join(downloadDir, `download-${index}.txt`), "utf8")).toBe(CONTENT);
      await browser.waitUntil(async () => !(await readGuest()).loading, { timeout: 15_000 });

      const draft = `${baseUrl}/unsubmitted-draft`;
      if (mode === "late" || mode === "draft") {
        // Withhold the real IPC notification and wait until the navigation rejection is displayed before releasing it. There is no need to sleep to guess the sequence of events.
        await $(`[data-testid="${TID_BROWSER_LOAD_ERROR}"]`).waitForDisplayed();
        if (mode === "draft") await replaceAddress(draft);
        await browser.electron.execute(() => globalThis.__browserDownloadAddressProbe?.release());
      }
      await $(`[data-testid="${TID_BROWSER_LOAD_ERROR}"]`).waitForExist({ reverse: true });
      await expect(addressInput).toHaveValue(
        mode === "draft" ? draft : committedUrl === "about:blank" ? "" : committedUrl,
      );
      expect(await readGuest()).toEqual({ url: committedUrl, loading: false });
      const probe = await browser.electron.execute(() => ({
        states: globalThis.__browserDownloadAddressProbe?.states,
        restoreUrls: globalThis.__browserDownloadAddressProbe?.restoreUrls,
      }));
      expect(probe.states).toEqual(Array(index + 1).fill("completed"));
      expect(probe.restoreUrls?.length).toBeGreaterThan(0);
      expect(
        probe.restoreUrls?.every(
          (url) => url === (committedUrl === "about:blank" ? null : committedUrl),
        ),
      ).toBe(true);
    }
  });
});

async function replaceAddress(value: string) {
  const input = await $(`[data-testid="${TID_BROWSER_ADDRESS_INPUT}"]`);
  await input.click();
  await browser.keys([process.platform === "darwin" ? "Meta" : "Control", "a"]);
  await input.addValue(value);
  await expect(input).toHaveValue(value);
}

async function readGuest() {
  return browser.electron.execute((electron) => {
    const guest = electron.webContents
      .getAllWebContents()
      .find((contents) => !contents.isDestroyed() && contents.getType() === "webview");
    if (!guest) throw new Error("Missing Browser guest");
    return { url: guest.getURL(), loading: guest.isLoading() };
  });
}

async function installDownloadProbe(directory: string) {
  await browser.electron.execute(
    (electron, directory, channels) => {
      const host = electron.BrowserWindow.getAllWindows()[0]?.webContents;
      if (!host) throw new Error("Missing host window");
      const handlers = Reflect.get(electron.ipcMain, "_invokeHandlers");
      if (!(handlers instanceof Map))
        throw new Error("Electron IPC handler registry is unavailable");
      const report = handlers.get(channels.BrowserViewReportResidency);
      if (typeof report !== "function") throw new Error("Missing residency handler");
      const send = host.send;
      const session = electron.session.fromPartition("persist:pixcode-embedded-browser");
      const held: Array<() => void> = [];
      let downloadIndex = 0;
      const probe: NonNullable<typeof globalThis.__browserDownloadAddressProbe> = {
        holdNotification: false,
        states: [],
        restoreUrls: [],
        release() {
          probe.holdNotification = false;
          held.splice(0).forEach((sendNotification) => sendNotification());
        },
        restore() {
          probe.release();
          host.send = send;
          handlers.set(channels.BrowserViewReportResidency, report);
          session.removeListener("will-download", onDownload);
          delete globalThis.__browserDownloadAddressProbe;
        },
      };
      const onDownload = (_event: Electron.Event, item: Electron.DownloadItem) => {
        item.setSavePath(`${directory}/download-${downloadIndex++}.txt`);
        item.once("done", (_event, state) => probe.states.push(state));
      };
      session.on("will-download", onDownload);
      host.send = (channel, ...args) => {
        if (channel === channels.BrowserViewDownloadStarted && probe.holdNotification) {
          held.push(() => send.call(host, channel, ...args));
          return;
        }
        send.call(host, channel, ...args);
      };
      // Only the actual reports are observed and forwarded to the original handler. The recovery address is still determined by the product logic.
      handlers.set(channels.BrowserViewReportResidency, (event: unknown, payload: unknown) => {
        if (
          typeof payload === "object" &&
          payload !== null &&
          "restoreUrl" in payload &&
          (typeof payload.restoreUrl === "string" || payload.restoreUrl === null)
        ) {
          probe.restoreUrls.push(payload.restoreUrl);
        }
        return report(event, payload);
      });
      globalThis.__browserDownloadAddressProbe = probe;
    },
    directory,
    PlatformChannels,
  );
}
