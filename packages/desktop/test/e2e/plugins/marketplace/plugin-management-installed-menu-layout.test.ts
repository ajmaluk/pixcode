import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { clearAppData, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";
import {
  capturePluginManualReview,
  openPluginManagementSettings,
  requirePluginManualReview,
  restartPluginLifecycleApp,
  selectPluginSettingsScope,
  waitForPluginControl,
} from "#e2e/helpers/plugin-management-lifecycle";

// The built-in plug-in is installed by default. You only need to explicitly enable it in the Workspace configuration to get enabledSource=workspace.
// Let the "Restore User Default" operation appear on the details page without relying on additional Marketplace fixtures.
const BUILTIN_ID = "skill-creator@pixcode-plugins-official";
const MENU_LAYOUT_TIMEOUT_MS = 240000;
// zh-CN locale copy: menu label matchers accept the localized zh-CN text.
const RESTORE_USER_DEFAULT_PATTERN = /恢复 User 默认|Restore User default/u;

interface MenuItemLayout {
  text: string;
  textLineCount: number;
  height: number;
}

describe("PLM-LC-017 Installed list inline menu layout E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Under Workspace coverage, the switch is displayed, the menu only contains uninstall and remains a single line", async function () {
    this.timeout(MENU_LAYOUT_TIMEOUT_MS);
    requirePluginManualReview();

    await seedWorkspacePluginOverride();
    // Agent reads the configuration when the workspace is opened; first writes the file and then restarts, ensuring that the list contains the workspace ownership.
    await restartPluginLifecycleApp();
    await openPluginManagementSettings();
    await selectPluginSettingsScope("workspace");
    await waitForPluginControl("plugin-settings-plugin-row", { pluginId: BUILTIN_ID }, 60000);
    await browser.waitUntil(
      () =>
        browser.execute((pluginId) => {
          const row = Array.from(
            document.querySelectorAll<HTMLElement>('[data-testid="plugin-settings-plugin-row"]'),
          ).find((candidate) => candidate.dataset.pluginId === pluginId);
          return (
            Boolean(
              row?.querySelector(
                '[data-testid="plugin-settings-enabled-switch"][data-state="checked"]',
              ),
            ) && !row?.querySelector("[data-settings-scope]")
          );
        }, BUILTIN_ID),
      {
        timeout: 30000,
        timeoutMsg:
          "Installed list did not show the enable switch or still shows the config-source label",
      },
    );

    await browser.execute((pluginId) => {
      const row = Array.from(
        document.querySelectorAll<HTMLElement>('[data-testid="plugin-settings-plugin-row"]'),
      ).find((candidate) => candidate.dataset.pluginId === pluginId);
      const trigger = row?.querySelector<HTMLElement>('button[aria-haspopup="menu"]');
      if (!trigger) throw new Error("Installed list row has no '...' menu trigger");
      // The row of built-in plug-ins is located below the list. You must first scroll to the center of the viewport and manually review the screenshot to see the row and the expanded menu at the same time.
      row?.scrollIntoView({ block: "center" });
      // Radix DropdownMenu toggles open on pointerdown; click alone will not open the menu.
      trigger.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse" }),
      );
    }, BUILTIN_ID);
    await browser.waitUntil(
      () =>
        browser.execute(
          () =>
            document.querySelectorAll(
              '[data-slot="dropdown-menu-content"][data-state="open"] [role="menuitem"]',
            ).length === 1,
        ),
      { timeout: 15000, timeoutMsg: "The inline '...' menu did not expand" },
    );

    const items = await browser.execute((): MenuItemLayout[] => {
      const content = document.querySelector<HTMLElement>(
        '[data-slot="dropdown-menu-content"][data-state="open"]',
      );
      if (!content) return [];
      return Array.from(content.querySelectorAll<HTMLElement>('[role="menuitem"]')).map((item) => {
        // Only the line boxes of text nodes are counted: the menu item is a flex line, and the text node will become an anonymous flex item.
        // Range returns multiple non-empty rects when wrapping.
        let textLineCount = 0;
        for (const node of Array.from(item.childNodes)) {
          if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          textLineCount += Array.from(range.getClientRects()).filter(
            (rect) => rect.width > 0 && rect.height > 0,
          ).length;
        }
        return {
          text: item.innerText.trim(),
          textLineCount,
          height: item.getBoundingClientRect().height,
        };
      });
    });
    await capturePluginManualReview("PLM-LC-017", "installed-row-menu-workspace-override");

    const restoreItem = items.find((item) => RESTORE_USER_DEFAULT_PATTERN.test(item.text));
    expect(restoreItem).toBeUndefined();
    expect(items).toHaveLength(1);
    expect(items[0]?.text).toMatch(/卸载|Uninstall/u);
    const wrapped = items.filter((item) => item.textLineCount !== 1);
    if (wrapped.length > 0) {
      throw new Error(`Menu item wraps：${JSON.stringify(wrapped)}`);
    }
    // All menu items have the same height, which further eliminates the possibility of wrapping a line to raise a certain line.
    const heights = new Set(items.map((item) => Math.round(item.height)));
    if (heights.size !== 1) {
      throw new Error(`Menu item heights are inconsistent：${JSON.stringify(items)}`);
    }
  });
});

async function seedWorkspacePluginOverride(): Promise<void> {
  const { workspace } = getE2EAppDataPaths();
  const configPath = join(workspace, ".pixcode", "config.json");
  await mkdir(join(workspace, ".pixcode"), { recursive: true });
  const existing = existsSync(configPath)
    ? (JSON.parse(await readFile(configPath, "utf8")) as Record<string, unknown>)
    : {};
  const plugins = isRecord(existing.plugins) ? existing.plugins : {};
  const enabledPlugins = isRecord(plugins.enabledPlugins) ? plugins.enabledPlugins : {};
  await writeFile(
    configPath,
    JSON.stringify(
      {
        ...existing,
        plugins: { ...plugins, enabledPlugins: { ...enabledPlugins, [BUILTIN_ID]: true } },
      },
      null,
      2,
    ),
    "utf8",
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
