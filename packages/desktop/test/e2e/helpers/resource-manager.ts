import type { MenuItem } from "electron";
import { type ResourceUsageSnapshot } from "@pixcode/shared";
import {
  TID_RESOURCE_MANAGER_TAB,
  TID_WORKSPACE_HELP_MENU_RESOURCE_MANAGER,
  TID_WORKSPACE_HELP_MENU_TRIGGER,
  testId,
} from "@pixcode/shared/test-ids";
import { clickTestIdByWebDriver, dispatchMouseDownByExactTestId } from "./desktop-app.js";
import { sel } from "./selectors.js";

const RESOURCE_MANAGER_URL_MARKER = "resource-manager.html";
const MAIN_RENDERER_URL_MARKER = "/renderer/index.html";

type ResourceManagerWindow = Window & {
  resourceManager?: { getSnapshot: () => Promise<ResourceUsageSnapshot> };
};

export async function openResourceManager(): Promise<void> {
  await browser.electron.execute((electron) => {
    const findResourceManagerItem = (items: MenuItem[]): MenuItem | undefined => {
      for (const item of items) {
        // zh-CN locale copy: the menu label matcher accepts the localized zh-CN text.
        if (item.label === "资源管理器" || item.label.toLowerCase() === "resource manager") {
          return item;
        }
        const nested = item.submenu ? findResourceManagerItem(item.submenu.items) : undefined;
        if (nested) return nested;
      }
      return undefined;
    };

    const item = findResourceManagerItem(electron.Menu.getApplicationMenu()?.items ?? []);
    if (!item) throw new Error("Resource Manager was not found in the application menu");
    item.click(undefined as never, undefined, undefined as never);
  });
}

/**
 * Open Explorer from the question mark help menu in the upper right corner of the main window.
 * Windows/Linux do not have a native menu bar. This is the only entry for these two platforms; you must be in the main renderer target before calling.
 */
export async function openResourceManagerFromHelpMenu(): Promise<void> {
  // Radix DropdownMenu trigger relies on pointerdown and must follow the real WebDriver pointer chain.
  await clickTestIdByWebDriver(TID_WORKSPACE_HELP_MENU_TRIGGER);
  const item = $(sel(TID_WORKSPACE_HELP_MENU_RESOURCE_MANAGER));
  await item.waitForClickable({
    timeout: 10_000,
    timeoutMsg: "The question-mark menu has no Resource Manager item",
  });
  await item.click();
}

/** Close the resource manager window (if it exists) for multiple cases in the same spec to verify the open paths. */
export async function closeResourceManagerWindow(): Promise<void> {
  await browser.electron.execute((electron, marker) => {
    for (const window of electron.BrowserWindow.getAllWindows()) {
      if (window.webContents.getURL().includes(marker)) {
        window.close();
      }
    }
  }, RESOURCE_MANAGER_URL_MARKER);
  await browser.waitUntil(
    async () =>
      browser.electron.execute(
        (electron, marker) =>
          !electron.BrowserWindow.getAllWindows().some((window) =>
            window.webContents.getURL().includes(marker),
          ),
        RESOURCE_MANAGER_URL_MARKER,
      ),
    { timeout: 10_000, interval: 250, timeoutMsg: "Resource Manager window did not close" },
  );
}

export async function switchToElectronRendererTarget(
  predicate: (url: string) => boolean,
): Promise<void> {
  await browser.waitUntil(
    async () => {
      const puppeteer = await browser.getPuppeteer();
      const target = puppeteer.targets().find((candidate) => predicate(candidate.url()));
      const targetId = target
        ? ((target as unknown as { _targetId?: string })._targetId ?? null)
        : null;
      if (!targetId) return false;
      await browser.switchToWindow(targetId);
      (browser.electron as typeof browser.electron & { windowHandle?: string }).windowHandle =
        targetId;
      return predicate(await browser.execute(() => window.location.href));
    },
    {
      timeout: 15_000,
      interval: 250,
      timeoutMsg: "Target Electron renderer was not found",
    },
  );
}

export function isMainRendererUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.pathname.endsWith(MAIN_RENDERER_URL_MARKER) ||
      (parsed.hostname === "localhost" && !parsed.pathname.endsWith(RESOURCE_MANAGER_URL_MARKER))
    );
  } catch {
    return false;
  }
}

export function isResourceManagerUrl(url: string): boolean {
  return url.includes(RESOURCE_MANAGER_URL_MARKER);
}

/** Read a complete snapshot of the preload indicator source (same origin as the UI to avoid reading the transient DOM and hitting the React commit boundary) */
export async function readResourceUsageSnapshot(): Promise<ResourceUsageSnapshot | null> {
  return browser.execute(async () => {
    const snapshot = await (window as ResourceManagerWindow).resourceManager?.getSnapshot();
    return snapshot ?? null;
  });
}

export async function waitForResourceManagerReady(): Promise<void> {
  await browser.waitUntil(
    async () => {
      const snapshot = await readResourceUsageSnapshot();
      return Boolean(snapshot?.processes.some((process) => process.name === "pixcode-main"));
    },
    {
      timeout: 15_000,
      interval: 250,
      timeoutMsg: "Resource Manager did not load the process snapshot",
    },
  );
}

export async function waitForAgentProcessCount(
  expected: number,
  options: { workspaceNameSuffix?: string } = {},
): Promise<void> {
  await browser.waitUntil(async () => (await countAgentProcessRows(options)) === expected, {
    timeout: 30_000,
    interval: 250,
    timeoutMsg: `Agent count in Resource Manager did not converge to ${expected}`,
  });
}

export async function countAgentProcessRows(
  options: { workspaceNameSuffix?: string } = {},
): Promise<number> {
  return (await listAgentProcessIdentities(options)).length;
}

export interface AgentProcessIdentity {
  pid: number;
  name: string;
}

export async function listAgentProcessIdentities(
  options: { workspaceNameSuffix?: string } = {},
): Promise<AgentProcessIdentity[]> {
  const snapshot = await readResourceUsageSnapshot();
  if (!snapshot) return [];
  const suffix = options.workspaceNameSuffix ?? "";
  return snapshot.processes
    .filter(
      (process) =>
        process.name.startsWith("pixcode-agent-") && (!suffix || process.name.endsWith(suffix)),
    )
    .map((process) => ({ pid: process.pid, name: process.name }))
    .sort((left, right) =>
      left.name === right.name ? left.pid - right.pid : left.name.localeCompare(right.name),
    );
}

/** Host process line (`pixcode-host-*`), in ascending order by pid */
export async function listHostProcessIdentities(): Promise<AgentProcessIdentity[]> {
  const snapshot = await readResourceUsageSnapshot();
  if (!snapshot) return [];
  return snapshot.processes
    .filter((process) => process.name.startsWith("pixcode-host-"))
    .map((process) => ({ pid: process.pid, name: process.name }))
    .sort((left, right) => left.pid - right.pid);
}

/**
 * Switch the top tab of the explorer. Radix TabsTrigger is activated when mousedown, DOM click() will not switch,
 * So here dispatch mousedown and wait for data-state=active.
 */
export async function activateResourceManagerTab(
  tab: "cpu" | "memory" | "storage" | "network",
): Promise<void> {
  const tabTestId = testId(TID_RESOURCE_MANAGER_TAB, tab);
  await browser.waitUntil(
    async () => {
      await browser.execute(dispatchMouseDownByExactTestId, tabTestId);
      return browser.execute((currentTestId: string) => {
        const element = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
          (item) => item.dataset.testid === currentTestId,
        );
        return element?.getAttribute("data-state") === "active";
      }, tabTestId);
    },
    { timeout: 10_000, interval: 200, timeoutMsg: `Resource Manager tab ${tab} was not activated` },
  );
}
