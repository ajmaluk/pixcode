import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  clearAppData,
  getE2EAppDataPaths,
  waitForDefaultWorkspaceReady,
} from "#e2e/helpers/desktop-app";

describe("Desktop main window size persistence E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Save the size after dragging and adjusting without relying on close/quit writing.", async function () {
    this.timeout(60_000);

    await waitForDefaultWorkspaceReady(30_000);
    const paths = getE2EAppDataPaths();
    const targetSize = await browser.electron.execute((electron) => {
      // Background E2E does not guarantee OS focus; position it according to the main renderer to avoid getFocusedWindow returning null.
      const win = electron.BrowserWindow.getAllWindows().find((window) =>
        /\/renderer\/index\.html(?:[?#]|$)/u.test(window.webContents.getURL()),
      );
      if (!win || win.isDestroyed()) throw new Error("Electron main window was not found");
      win.blur();
      const current = win.getNormalBounds();
      const requested = { width: current.width + 80, height: current.height + 40 };
      // Currently Electron's WebDriver window/rect command does not support Browser.getWindowForTarget.
      // Directly call the native API to trigger the resize event consistent with user dragging.
      win.setSize(requested.width, requested.height);
      const applied = win.getNormalBounds();
      return { width: applied.width, height: applied.height };
    });

    await browser.waitUntil(
      async () => {
        const settings = await readSettings(paths.appDataDir);
        const size = settings.desktopWindowSize;
        return (
          size?.width === targetSize.width &&
          size.height === targetSize.height &&
          size.maximized === false
        );
      },
      {
        timeout: 15_000,
        timeoutMsg: "Window size was not written to setting.json after resize debounce",
      },
    );

    expect(await pathExists(`${join(paths.appDataDir, "setting.json")}.lock`)).toBe(false);
  });
});

async function readSettings(appDataDir: string): Promise<{
  desktopWindowSize?: { width?: number; height?: number; maximized?: boolean };
}> {
  try {
    return JSON.parse(await readFile(join(appDataDir, "setting.json"), "utf-8")) as {
      desktopWindowSize?: { width?: number; height?: number; maximized?: boolean };
    };
  } catch {
    return {};
  }
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}
