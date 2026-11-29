import { access } from "node:fs/promises";
import { DEFAULT_WORKSPACE, clearAppData, waitForWorkspaceApp } from "#e2e/helpers/desktop-app";

interface WindowInfo {
  title: string;
  visible: boolean;
  url: string;
}

describe("Desktop container headless boot demo", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Ability to launch the main window in a container virtual display and create a default workspace", async () => {
    await browser.waitUntil(
      async () => {
        try {
          await access(DEFAULT_WORKSPACE);
          return true;
        } catch {
          return false;
        }
      },
      {
        timeout: 10000,
        timeoutMsg: `Default workspace was not created automatically: ${DEFAULT_WORKSPACE}`,
      },
    );

    const windows = await browser.electron.execute((electron) => {
      return electron.BrowserWindow.getAllWindows()
        .filter((win) => !win.isDestroyed())
        .map((win) => ({
          title: win.getTitle(),
          visible: win.isVisible(),
          url: win.webContents.getURL(),
        }));
    });

    const mainWindow = (windows as WindowInfo[]).find((win) =>
      win.url.includes("/renderer/index.html"),
    );

    expect(mainWindow).toBeTruthy();
    expect(mainWindow?.title).toBe("PixCode");
    expect(mainWindow?.visible).toBe(true);

    // Reason for fix: v4 renderer URL only carries startup/resume parameters, and the workspace binding has been moved to the store.
    // Continuing to assert that the path appears in the URL will fail to start the correct container, and you should look at the real interactive workspace instead.
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
  });
});
