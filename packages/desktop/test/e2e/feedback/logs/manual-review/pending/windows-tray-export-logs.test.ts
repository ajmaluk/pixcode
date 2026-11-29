import type { Locale } from "@pixcode/shared";
import { readFile } from "node:fs/promises";
import type { Menu } from "electron";
import { readSettings, waitForDefaultWorkspaceReady } from "#e2e/helpers/desktop-app";
import { skipOccupationOnboardingIfPresent } from "#e2e/helpers/occupation-onboarding";

type TrayCapture = {
  menu?: Menu;
  restore: () => void;
};
type TrayTestGlobal = typeof globalThis & { __trayExportCapture?: TrayCapture };
type DesktopBridge = {
  pixcode: { setApplicationLocale: (locale: Locale) => Promise<void> };
};

describe("Windows tray export log", () => {
  it("The Chinese and English trays no longer display clear data, export and restore the main window and generate log packages", async function () {
    if (process.platform !== "win32") this.skip();
    this.timeout(90_000);
    await skipOccupationOnboardingIfPresent();
    await waitForDefaultWorkspaceReady(30_000);
    const originalSettings = await readSettings();
    const reveal = await browser.electron.mock("shell", "showItemInFolder");
    await reveal.mockReturnValue(undefined);

    // Language updates rebuild the tray menu; keep the real setContextMenu and only capture the native Menu passed in.
    await browser.electron.execute((electron) => {
      const target = globalThis as TrayTestGlobal;
      const original = electron.Tray.prototype.setContextMenu;
      target.__trayExportCapture = {
        restore: () => {
          electron.Tray.prototype.setContextMenu = original;
        },
      };
      electron.Tray.prototype.setContextMenu = function (menu) {
        target.__trayExportCapture!.menu = menu ?? undefined;
        return original.call(this, menu);
      };
    });

    try {
      for (const [locale, label, removedLabel] of [
        ["en-US", "Export logs", "Clear all data"],
        // zh-CN locale copy: tray menu labels are asserted against the app locale.
        ["zh-CN", "导出日志", "清除所有数据"],
      ] as const) {
        await browser.execute(async (value) => {
          await (window as unknown as DesktopBridge).pixcode.setApplicationLocale(value);
        }, locale);
        const labels = await browser.electron.execute(() =>
          (globalThis as TrayTestGlobal).__trayExportCapture?.menu?.items.map((item) => item.label),
        );
        expect(labels).toContain(label);
        expect(labels).not.toContain(removedLabel);
      }

      await browser.electron.execute((electron) => {
        const item = (globalThis as TrayTestGlobal).__trayExportCapture?.menu?.items.find(
          (entry) => entry.label === "导出日志",
        );
        const window = electron.BrowserWindow.getAllWindows().find((candidate) =>
          candidate.webContents.getURL().includes("/renderer/index.html"),
        );
        if (!item || !window)
          throw new Error("Tray Export logs entry or main window was not found");
        window.hide();
        // Fires the callback directly on the actual tray MenuItem; does not replace the command dispatch or export implementation.
        item.click(item, window, {});
      });
      await browser.waitUntil(
        async () => {
          await reveal.update();
          return reveal.mock.calls.length === 1;
        },
        {
          timeout: 30_000,
          timeoutMsg: "The tray export did not produce a log bundle and request system reveal",
        },
      );
      const archivePath = String(reveal.mock.calls[0]?.[0]);
      expect(archivePath).toMatch(/pixcode-logs-[^/\\]+\.zip$/);
      expect((await readFile(archivePath)).subarray(0, 4).toString("hex")).toBe("504b0304");
      expect(
        await browser.electron.execute((electron) =>
          electron.BrowserWindow.getAllWindows().some(
            (window) =>
              window.webContents.getURL().includes("/renderer/index.html") && window.isVisible(),
          ),
        ),
      ).toBe(true);
    } finally {
      await browser.electron.execute(() => {
        const target = globalThis as TrayTestGlobal;
        target.__trayExportCapture?.restore();
        delete target.__trayExportCapture;
      });
      await reveal.mockRestore();
      await browser.execute(async (locale) => {
        await (window as unknown as DesktopBridge).pixcode.setApplicationLocale(locale);
      }, originalSettings.locale ?? "en-US");
    }
  });
});
