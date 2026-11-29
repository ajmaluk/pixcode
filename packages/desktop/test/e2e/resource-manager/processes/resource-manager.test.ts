import { join } from "node:path";
import { DEFAULT_WORKSPACE, clearAppData, waitForWorkspaceApp } from "#e2e/helpers/desktop-app";
import {
  activateResourceManagerTab,
  closeResourceManagerWindow,
  countAgentProcessRows,
  isMainRendererUrl,
  isResourceManagerUrl,
  openResourceManager,
  openResourceManagerFromHelpMenu,
  readResourceUsageSnapshot,
  switchToElectronRendererTarget,
  waitForResourceManagerReady,
} from "#e2e/helpers/resource-manager";

describe("Explorer", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Open the Explorer window from the question mark help menu in the upper right corner", async function () {
    // Reason: Windows/Linux does not have a native menu bar, and the self-drawn title bar arrow menu has also been offline.
    // The question mark menu is the only resource manager entry for these two platforms and must be equally accessible as the native Help menu.
    this.timeout(60_000);
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30_000);

    await openResourceManagerFromHelpMenu();
    await switchToElectronRendererTarget(isResourceManagerUrl);
    await waitForResourceManagerReady();
    await expect($('[data-testid="resource-manager-cpu-app"]')).toBeDisplayed();

    await switchToElectronRendererTarget(isMainRendererUrl);
    await closeResourceManagerWindow();
  });

  it("After opening it from the Help menu, four types of groupings are displayed. The Agent process will get the real memory after Host sampling.", async function () {
    this.timeout(120_000);
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30_000);

    await openResourceManager();
    await switchToElectronRendererTarget(isResourceManagerUrl);
    await waitForResourceManagerReady();

    // Default CPU tab: Four types of groups are fixed (empty groups are also displayed), and the CPU indicator card has two readings: PixCode / whole machine.
    for (const category of ["base", "task", "builtin-plugin", "community-plugin"]) {
      await expect($(`[data-testid="resource-manager-group-${category}"]`)).toBeDisplayed();
    }
    await expect($('[data-testid="resource-manager-cpu-app"]')).toBeDisplayed();
    expect(await $('[data-testid="resource-manager-memory-system"]').isExisting()).toBe(false);
    // Switch to the memory tab: switch to the memory indicator card, the grouping is still there; then switch back to the CPU to continue subsequent assertions.
    await activateResourceManagerTab("memory");
    await expect($('[data-testid="resource-manager-memory-system"]')).toBeDisplayed();
    await expect($('[data-testid="resource-manager-group-base"]')).toBeDisplayed();
    await expect($('[data-testid="resource-manager-group-task"]')).toBeDisplayed();
    await activateResourceManagerTab("cpu");
    await expect($('[data-testid="resource-manager-cpu-app"]')).toBeDisplayed();

    // Just clearing the renderer timer is not enough: Main must reject queries while the page is being stored to avoid legacy calls from continuing to drive Host.
    await activateResourceManagerTab("storage");
    await browser.waitUntil(
      async () =>
        browser.execute(async () => {
          try {
            await (
              window as unknown as { resourceManager: { getSnapshot: () => Promise<unknown> } }
            ).resourceManager.getSnapshot();
            return false;
          } catch (error) {
            return String(error).includes("Resource sampling is inactive");
          }
        }),
      { timeout: 5_000, interval: 100, timeoutMsg: "Storage page still allows process queries" },
    );
    await activateResourceManagerTab("cpu");
    await waitForResourceManagerReady();

    // The default workspace has at least one local Agent; after Host-side sampling is implemented, the line must have real RSS.
    await browser.waitUntil(async () => (await countAgentProcessRows()) >= 1, {
      timeout: 60_000,
      interval: 1_000,
      timeoutMsg: "Agent process did not appear in Resource Manager",
    });
    await browser.waitUntil(
      async () => {
        const snapshot = await readResourceUsageSnapshot();
        const agent = snapshot?.processes.find((process) =>
          process.name.startsWith("pixcode-agent-"),
        );
        return Boolean(agent && agent.sampled && agent.memoryBytes > 0);
      },
      {
        timeout: 30_000,
        interval: 1_000,
        timeoutMsg: "Agent process row did not receive memory metrics sampled by the Host",
      },
    );

    const snapshot = await readResourceUsageSnapshot();
    expect(snapshot).not.toBeNull();
    expect(snapshot!.processes.some((process) => process.name === "pixcode-main")).toBe(true);
    expect(snapshot!.processes.some((process) => process.name.startsWith("pixcode-host-"))).toBe(
      true,
    );
    // The CPU of all process lines is the caliber of the entire machine, and the sum cannot exceed 100%.
    expect(snapshot!.app.cpuPercent).toBeLessThanOrEqual(100);
    expect(snapshot!.app.memoryBytes).toBeGreaterThan(0);

    // The UI line has the same origin as the snapshot: the Agent line can be found in the DOM.
    const rowNames = await browser.execute(() =>
      Array.from(
        document.querySelectorAll<HTMLElement>('[data-testid="resource-manager-process-row"]'),
      ).map((element) => element.dataset.processName ?? ""),
    );
    expect(rowNames.some((name) => name.startsWith("pixcode-agent-"))).toBe(true);

    const preferences = await browser.execute(() => ({
      theme: localStorage.getItem("pixcode-theme"),
      locale: localStorage.getItem("pixcode-locale-preference"),
    }));
    try {
      for (const theme of ["pixcode-light", "pixcode-dark"]) {
        for (const [width, locale, title] of [
          // zh-CN locale copy: the tab label is asserted against the zh-CN locale.
          [640, "zh-CN", "任务进程"],
          [1200, "en-US", "Task processes"],
        ] as const) {
          await browser.electron.execute((electron, nextWidth) => {
            const window = electron.BrowserWindow.getAllWindows().find((candidate) =>
              candidate.webContents.getURL().includes("resource-manager.html"),
            );
            window?.setSize(nextWidth, 700);
          }, width);
          await browser.execute(
            (nextTheme, nextLocale) => {
              localStorage.setItem("pixcode-theme", nextTheme);
              localStorage.setItem("pixcode-locale-preference", nextLocale);
            },
            theme,
            locale,
          );
          await browser.refresh();
          await waitForResourceManagerReady();
          const taskGroup = $('[data-testid="resource-manager-group-task"]');
          await expect(taskGroup).toHaveText(expect.stringContaining(title));
          await $('[data-process-name="pixcode-main"]').waitForExist({ timeout: 10_000 });
          await browser.execute(() => {
            document
              .querySelector('[data-testid="resource-manager-group-task"]')
              ?.scrollIntoView({ block: "center", behavior: "instant" });
          });
          expect(
            await browser.execute(
              () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
            ),
          ).toBe(true);
          await browser.saveScreenshot(
            join(
              process.env.PIXCODE_E2E_ARTIFACT_DIR!,
              `resource-manager-${theme}-${locale}-${width}.png`,
            ),
          );
        }
      }
    } finally {
      await browser.execute((previous) => {
        for (const [key, value] of Object.entries({
          "pixcode-theme": previous.theme,
          "pixcode-locale-preference": previous.locale,
        })) {
          if (value === null) localStorage.removeItem(key);
          else localStorage.setItem(key, value);
        }
      }, preferences);
    }

    await switchToElectronRendererTarget(isMainRendererUrl);
  });
});
