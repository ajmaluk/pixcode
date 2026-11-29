import {
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import { clickTestIdByDom, readSettings, waitForTestIdByDom } from "./desktop-app.js";
import {
  readRemoteTabSnapshot,
  waitForRemoteTab,
  waitForSSHDirectoryStep,
} from "./ssh-remote-p0.js";
import { selectTaskOrganizeMode } from "./workspace-agent-warmup.js";

/** After the project is tiled, the device disconnection belongs to the settings page; find the line according to the authoritative Source, and do not use the first device for operation. */
export async function disconnectRemoteSource(
  sourceId: string,
  caseMarker: string,
  options: { workspaceIdentities?: readonly string[] } = {},
): Promise<void> {
  await clickRemoteSourceAction(sourceId, caseMarker, "disconnect");
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 15_000 });
  // zh-CN locale copy: the organize-mode labels accept the localized zh-CN text.
  await selectTaskOrganizeMode(["项目", "Project"]);
  const identities = options.workspaceIdentities;
  if (identities?.length) {
    // Root cause: The historical projection of the old case settings and other settings became failed, and the new project was offline and still waited for 30 seconds.
    // The current connection display returns to the Source/project directory, according to the actual project line such as the specified identity, and the retirement projection is not read to determine readiness.
    let latest: Array<{ identity: string; status: string | null }> = [];
    try {
      await browser.waitUntil(
        async () => {
          latest = await browser.execute(
            (identities) =>
              identities.map((identity) => ({
                identity,
                status:
                  document.querySelector<HTMLElement>(
                    `[data-project-workspace-identity=${JSON.stringify(identity)}]`,
                  )?.dataset.connectionState ?? null,
              })),
            identities,
          );
          return latest.every((project) => project.status === "offline");
        },
        { timeout: 30_000, timeoutMsg: `${caseMarker}: Target project is not offline` },
      );
    } catch (cause) {
      throw new Error(
        `${caseMarker}: Target project is not offline；latest=${JSON.stringify(latest)}`,
        { cause },
      );
    }
  }
}

export async function connectRemoteSourceFromSettings(
  sourceId: string,
  caseMarker: string,
): Promise<void> {
  await clickRemoteSourceAction(sourceId, caseMarker, "connect");
}

/** Open the remote device partition of the settings page; only switch partitions when the settings page is open, and no longer click on the global entrance blocked by settings. */
export async function openRemoteDevicesSettings(): Promise<void> {
  if (!(await $(`[data-testid="${TID_SETTINGS_PAGE}"]`).isDisplayed())) {
    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 15_000 });
    await waitForTestIdByDom(TID_SETTINGS_PAGE, { timeout: 15_000 });
  }
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "remoteDevices"), { timeout: 15_000 });
}

/** Wait for the specified device card in the settings page to display the target connection status label (`data-remote-connection-status`). */
export async function waitForDeviceStatus(
  sourceId: string,
  status: string,
  caseMarker: string,
  timeout = 60_000,
): Promise<void> {
  await $(
    `[data-source-server-card="${sourceId}"] [data-remote-connection-status="${status}"]`,
  ).waitForDisplayed({ timeout, timeoutMsg: `${caseMarker}: Device card did not enter ${status}` });
}

function remoteDeviceCardSelector(sourceId: string): string {
  return `[data-source-server-card=${JSON.stringify(sourceId)}]`;
}

/** RDUX-13: The device is collapsed into a row by default, with connections, projects, logs and banners in the expanded area; it will not be switched repeatedly when expanded. */
export async function expandRemoteDeviceRow(sourceId: string, caseMarker: string): Promise<void> {
  const card = remoteDeviceCardSelector(sourceId);
  const toggle = $(`${card} [data-source-server-toggle]`);
  await toggle.waitForDisplayed({
    timeout: 30_000,
    timeoutMsg: `${caseMarker}: Could not find device row ${sourceId}`,
  });
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await $(`${card} [data-device-details]`).waitForDisplayed({
    timeout: 10_000,
    timeoutMsg: `${caseMarker}: Device row ${sourceId} did not expand`,
  });
}

/**
 * RDUX-13: Edit disconnects from connected devices in the device row "More" menu. The menu is rendered in the Portal and is owned by the trigger button.
 * Determined by the device line; the menu item copy may have a description (the disconnected item resident task continues to prompt), and is matched by prefix.
 */
export async function selectRemoteDeviceMenuItem(
  sourceId: string,
  labels: readonly string[],
  caseMarker: string,
): Promise<void> {
  const trigger = `${remoteDeviceCardSelector(sourceId)} [data-device-row-actions] button[aria-haspopup="menu"]`;
  await browser.waitUntil(
    async () => {
      await $(trigger).click();
      const selected = await browser.execute((allowedLabels) => {
        const item = Array.from(
          document.querySelectorAll<HTMLElement>('[role="menu"] [role="menuitem"]'),
        ).find(
          (candidate) =>
            !candidate.hasAttribute("data-disabled") &&
            allowedLabels.some((label) => candidate.textContent?.trim().startsWith(label)),
        );
        item?.click();
        return Boolean(item);
      }, labels);
      if (!selected) await browser.keys("Escape");
      return selected;
    },
    {
      timeout: 30_000,
      interval: 500,
      timeoutMsg: `${caseMarker}: The More menu for device ${sourceId} has none of ${labels.join("/")}`,
    },
  );
}

/**
 * RDUX-13: When the background connection stops waiting for the user (waiting for input, completed, failed or canceled), the folded row of the device it belongs to displays "Needs Processing",
 * The progress block is in the expanded area. Expand only lines with this hint: when the hint is missing, the progress block remains hidden and the caller's wait fails and exposes a regression.
 */
export async function expandRemoteDeviceRowsNeedingAttention(): Promise<number> {
  return browser.execute(() => {
    let expanded = 0;
    for (const row of document.querySelectorAll<HTMLElement>("[data-source-server-row]")) {
      const toggle = row.querySelector<HTMLElement>(
        '[data-source-server-toggle][aria-expanded="false"]',
      );
      if (!toggle || !row.querySelector('[data-remote-connection-status="pending"]')) continue;
      toggle.click();
      expanded += 1;
    }
    return expanded;
  });
}

/** RDUX-13 Targeting: Expand only the target device row, with focus on its device name button, and with constant highlighting. */
export async function waitForRemoteDeviceLocated(
  sourceId: string,
  caseMarker: string,
  timeout = 15_000,
): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute((card) => {
        const section = document.querySelector(card);
        const toggle = section?.querySelector("[data-source-server-toggle]");
        return (
          Boolean(toggle) &&
          document.activeElement === toggle &&
          toggle?.getAttribute("aria-expanded") === "true" &&
          section?.hasAttribute("data-highlighted") === true
        );
      }, remoteDeviceCardSelector(sourceId)),
    { timeout, timeoutMsg: `${caseMarker}: Settings page did not locate device ${sourceId}` },
  );
}

async function clickRemoteSourceAction(
  sourceId: string,
  caseMarker: string,
  action: "connect" | "disconnect",
): Promise<void> {
  const settings = await readSettings();
  const source = settings.sourceServers?.find((item) => item.sourceServerId === sourceId);
  if (!source) throw new Error(`${caseMarker}: Could not find source ${sourceId}`);
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 15_000 });
  await waitForTestIdByDom(TID_SETTINGS_PAGE, { timeout: 15_000 });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "remoteDevices"), { timeout: 15_000 });
  if (action === "disconnect") {
    await selectRemoteDeviceMenuItem(sourceId, ["断开", "Disconnect"], caseMarker);
    return;
  }
  // Locates the device row by authoritative sourceServerId; the connection is the primary in-row operation when processing is required.
  await browser.waitUntil(
    () =>
      browser.execute((card) => {
        const button = Array.from(
          document.querySelectorAll<HTMLButtonElement>(`${card} [data-device-row-actions] button`),
        ).find(
          (item) =>
            item.getClientRects().length &&
            !item.disabled &&
            ["连接", "Connect"].includes(item.innerText.trim()),
        );
        button?.click();
        return Boolean(button);
      }, remoteDeviceCardSelector(sourceId)),
    {
      timeout: 30_000,
      interval: 200,
      timeoutMsg: `${caseMarker}: Target device has no usable connect entry`,
    },
  );
}

/** Click on an existing project to retain the original directory intent; no re-entering the line, nor creating a remote project-less chat. */
export async function reconnectRemoteProject(identity: string, caseMarker: string): Promise<void> {
  const before = await readRemoteTabSnapshot(identity);
  if (!before.workspacePath)
    throw new Error(`${caseMarker}: Could not find the preserved project path`);
  await requestRemoteProjectConnection(identity, caseMarker);
  await waitForSSHDirectoryStep(caseMarker);
  await waitForRemoteTab({
    caseMarker,
    expectedIdentity: identity,
    expectedPath: before.workspacePath,
  });
}

/** Failure/upgrade use cases need to observe the connection intermediate state, and the caller decides when to release the barrier. */
export async function requestRemoteProjectConnection(
  identity: string,
  caseMarker: string,
  options: { retryFailure?: boolean } = {},
): Promise<void> {
  await selectTaskOrganizeMode(["项目", "Project"]);
  const row = $(`[data-project-workspace-identity=${JSON.stringify(identity)}]`);
  await row.waitForDisplayed({
    timeout: 30_000,
    timeoutMsg: `${caseMarker}: Project entry was not preserved`,
  });
  await row.moveTo();
  await row.$('[data-testid="virtual-project-menu"]').click();
  await $('[data-testid="virtual-project-connect"]').click();
  if (!options.retryFailure) return;
  // For failed projects, the original fault is displayed first, and then the user clicks on the original wizard to try again; simply opening the page cannot be counted as a recovery operation.
  await browser.waitUntil(
    async () => {
      if ((await readRemoteTabSnapshot(identity)).remoteSessionId) return true;
      return browser.execute(() => {
        const button = Array.from(
          document.querySelectorAll<HTMLButtonElement>('[data-testid="ssh-dialog"] button'),
        ).find(
          (item) =>
            /^(重试|重新连接|Retry|Reconnect)$/iu.test(item.innerText.trim()) && !item.disabled,
        );
        button?.click();
        return Boolean(button);
      });
    },
    { timeout: 30_000, timeoutMsg: `${caseMarker}: In-place recovery has no usable retry entry` },
  );
}
