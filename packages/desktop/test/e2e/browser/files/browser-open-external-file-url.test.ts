import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  TID_BROWSER_ADDRESS_INPUT,
  TID_BROWSER_MORE_BUTTON,
  TID_BROWSER_OPEN_EXTERNAL_ITEM,
  TID_BROWSER_REFRESH_BUTTON,
} from "@pixcode/shared/test-ids";
import { clickTestIdByWebDriver } from "#e2e/helpers/desktop-app";
import { openFirstBrowserTab } from "#e2e/helpers/browser-side-pane";
import { prepareConversationE2E } from "#e2e/helpers/conversation-session";

type ElectronMock = Awaited<ReturnType<typeof browser.electron.mock>>;

describe('The built-in browser "Open in default browser" diverts local file URLs', () => {
  let tempDir: string;
  let fileUrl: string;
  let shellOpenExternal: ElectronMock;
  let shellOpenPath: ElectronMock;

  before(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "pixcode-e2e-file-url-"));
    // Non-ASCII path fixture: the test verifies file URL decoding with CJK and spaces (not locale copy).
    const assetDir = join(tempDir, "04 素材");
    await mkdir(assetDir);
    await writeFile(
      join(assetDir, "页面.html"),
      "<!doctype html><html><body><h1>Local preview page</h1></body></html>",
      "utf8",
    );
    fileUrl = pathToFileURL(join(assetDir, "页面.html")).href;
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await rm(tempDir, { recursive: true, force: true });
  });

  it("File URLs with Chinese and space paths are opened with the decoded local path via shell.openPath", async function () {
    this.timeout(240_000);
    shellOpenExternal = await browser.electron.mock("shell", "openExternal");
    await shellOpenExternal.mockResolvedValue(undefined);
    shellOpenPath = await browser.electron.mock("shell", "openPath");
    await shellOpenPath.mockResolvedValue("");

    await prepareConversationE2E({ skipProvider: true });
    await openFirstBrowserTab();

    const addressInput = await $(`[data-testid="${TID_BROWSER_ADDRESS_INPUT}"]`);
    await addressInput.setValue(fileUrl);
    await browser.keys("Enter");

    await waitForBrowserReady();

    await clickTestIdByWebDriver(TID_BROWSER_MORE_BUTTON);
    await clickTestIdByWebDriver(TID_BROWSER_OPEN_EXTERNAL_ITEM);

    await browser.waitUntil(
      async () => {
        try {
          await expect(shellOpenPath).toHaveBeenCalledWith(
            expect.stringContaining(join("04 素材", "页面.html")),
          );
          return true;
        } catch {
          return false;
        }
      },
      {
        timeout: 15_000,
        timeoutMsg: "File URL did not open the local path through shell.openPath",
      },
    );
    await expect(shellOpenPath).not.toHaveBeenCalledWith(expect.stringContaining("%"));
    await expect(shellOpenExternal).not.toHaveBeenCalled();
  });
});

async function waitForBrowserReady(): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute((refreshTestId: string) => {
        const refresh = document.querySelector<HTMLButtonElement>(
          `[data-testid="${refreshTestId}"]`,
        );
        return (
          !!refresh &&
          !refresh.disabled &&
          refresh.getAttribute("aria-disabled") !== "true" &&
          refresh.getAttribute("data-disabled") !== "true"
        );
      }, TID_BROWSER_REFRESH_BUTTON),
    { timeout: 30_000, timeoutMsg: "Built-in browser did not finish loading the local file URL" },
  );
}
