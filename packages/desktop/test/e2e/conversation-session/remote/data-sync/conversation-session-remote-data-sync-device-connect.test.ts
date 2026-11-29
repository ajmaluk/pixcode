import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_SSH_HOST_INPUT,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  waitForTestIdByDom,
  setCurrentElectronRendererContentSize,
} from "#e2e/helpers/desktop-app";
import {
  bringRemoteDeviceOnline,
  readRemoteDockerContainer,
  takeRemoteDeviceOffline,
} from "#e2e/helpers/remote-docker-target";
import {
  clickLastEnabledSSHDialogButton,
  fillSSHPasswordSettings,
  prepareSSHConnectionPage,
  readSSHRuntimeConfig,
  waitForSSHDirectoryStep,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// DSYNC-05: Device status and connection on the data synchronization page (docs/remote/data-sync.md "Device list and device synchronization status").
// The remote end is a real Linux container provided by the local Docker runner (or server queue); use docker stop/start for offline/recovery, and the port remains unchanged.
const CASE_MARKER = "E2E_DSYNC_05_DEVICE_CONNECT";

interface DeviceRowState {
  count: number;
  sourceServerId: string | null;
  state: string | null;
  status: string;
  connection: string;
  actionVariant: string | null;
  actionIcon: string;
  action: string;
  actionDisabled: boolean;
  text: string;
}

async function readDeviceRow(): Promise<DeviceRowState> {
  return await browser.execute(() => {
    const rows = document.querySelectorAll<HTMLElement>(
      '[data-testid="remote-sync-device-list"] [data-source-server-id]',
    );
    const row = rows[0];
    const action = row?.querySelector<HTMLButtonElement>(
      '[data-testid="remote-sync-device-action"]',
    );
    return {
      count: rows.length,
      sourceServerId: row?.dataset.sourceServerId ?? null,
      state: row?.dataset.deviceState ?? null,
      status:
        row?.querySelector('[data-testid="remote-sync-device-status"]')?.textContent?.trim() ?? "",
      connection:
        row?.querySelector('[data-testid="remote-sync-device-connection"]')?.textContent?.trim() ??
        "",
      actionVariant: action?.getAttribute("data-variant") ?? null,
      actionIcon: action?.querySelector("svg")?.getAttribute("class") ?? "",
      action: action?.textContent?.trim() ?? "",
      actionDisabled: action?.disabled ?? true,
      text: row?.textContent ?? "",
    };
  });
}

async function waitForDeviceState(state: string, timeoutMsg: string, timeout = 60_000) {
  let last: DeviceRowState | undefined;
  await browser.waitUntil(
    async () => {
      last = await readDeviceRow();
      return last.state === state;
    },
    {
      timeout,
      interval: 500,
      timeoutMsg: `${CASE_MARKER}: ${timeoutMsg} (latest state ${JSON.stringify(last)})`,
    },
  );
  return last!;
}

/** The data synchronization page is still in the foreground and has not been connected to the "Remote Device" page. */
async function expectOnDataSyncPage(): Promise<void> {
  await waitForTestIdByDom(TID_SETTINGS_PAGE, { timeout: 30_000 });
  await waitForTestIdByDom("remote-sync-section", {
    timeout: 30_000,
    timeoutMsg: `${CASE_MARKER}: Did not return to the data sync page after the connection completed`,
  });
  expect(await $$("[data-source-server-card]").length).toBe(0);
}

/** Dark and light themes × Screenshots of the device list in Chinese and English for manual review to see whether the status points are identifiable under the two themes. */
async function captureDeviceListScreenshots(label: string): Promise<void> {
  const artifactDir = process.env.PIXCODE_E2E_ARTIFACT_DIR?.trim();
  if (!artifactDir) return;
  const dir = resolve(artifactDir, "dsync-05");
  await mkdir(dir, { recursive: true });
  const apply = async (locale: string, theme: string) =>
    await browser.execute(
      (language, color) => {
        const actions = (
          window as Window & {
            __testActions?: { setLocale(locale: string): void; setTheme(theme: string): void };
          }
        ).__testActions;
        actions?.setLocale(language);
        actions?.setTheme(color);
      },
      locale,
      theme,
    );
  for (const locale of ["zh-CN", "en-US"]) {
    for (const theme of ["light", "dark"]) {
      await apply(locale, theme);
      await browser.executeAsync((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      );
      for (const width of [1200, 480]) {
        await setCurrentElectronRendererContentSize(width, 800);
        await browser.executeAsync((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done())),
        );
        const fits = await browser.execute(() => {
          const list = document.querySelector('[data-testid="remote-sync-device-list"]');
          const row = list?.querySelector<HTMLElement>("[data-source-server-id]");
          return Boolean(row && row.scrollWidth <= row.clientWidth);
        });
        expect(fits).toBe(true);
        await browser.saveScreenshot(join(dir, `${label}-${locale}-${theme}-${width}.png`));
      }
    }
  }
  await apply("zh-CN", "light");
  await setCurrentElectronRendererContentSize(1200, 800);
}

describe(`${CASE_MARKER}: data sync page device state and connection`, () => {
  let container: string | undefined;
  let target: { host: string; port: number } | undefined;

  after(async () => {
    // Restore the container when the use case fails to avoid affecting subsequent specs of the same runner.
    if (container && target) {
      await bringRemoteDeviceOnline(container, target).catch(() => undefined);
    }
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it('DSYNC-05-01/02 After connecting to the device in an empty state, the data synchronization page remains; the device is offline and displays "Not Connected". After recovery, click "Connect" to complete the connection and return to the data synchronization page and open a pop-up window.', async function () {
    this.timeout(20 * 60_000);
    const config = readSSHRuntimeConfig(CASE_MARKER);
    container = readRemoteDockerContainer(CASE_MARKER);
    target = { host: config.host, port: config.port };

    await prepareSSHConnectionPage(CASE_MARKER);
    await prepareV4ConversationE2E({ skipProvider: true });

    // Settings → Data and Statistics → Data Synchronization: Displays empty status and "Connect to remote device" when there is no device.
    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 30_000 });
    await waitForTestIdByDom(TID_SETTINGS_PAGE, { timeout: 30_000 });
    await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "dataSync"), {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Settings page has no data sync section`,
    });
    await waitForTestIdByDom("remote-sync-empty", {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Data sync page had no empty state when no device existed`,
    });

    // DSYNC-05-01: The empty status button opens the connection wizard in device management mode. After success, it stays on the data synchronization page and the new device appears in the list.
    await clickTestIdByDom("remote-sync-empty-connect");
    await waitForTestIdByDom(TID_SSH_HOST_INPUT, {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Empty state did not open the add-device form`,
    });
    await fillSSHPasswordSettings(config);
    await clickLastEnabledSSHDialogButton(CASE_MARKER);
    expect(await waitForSSHDirectoryStep(CASE_MARKER)).toBe("closed");
    await expectOnDataSyncPage();
    const added = await waitForDeviceState(
      "synced",
      "New device did not appear in the list as online",
    );
    expect(added.count).toBe(1);
    expect(added.text).toContain("SSH");
    // Device status copy below is zh-CN locale text; this suite asserts the zh-CN UI.
    expect(added.status).toBe("尚未同步");
    expect(added.action).toBe("同步配置");
    expect(added.connection).toBe("已连接");
    expect(added.actionVariant).toBe("default");
    expect(added.actionIcon).toContain("lucide-upload");
    expect(await $('[data-testid="remote-sync-dialog"]').isExisting()).toBe(false);

    // DSYNC-05-02: After the device is offline, the line changes to gray dots "Not Connected" + "Connected"; the status is only taken from the management snapshot.
    await takeRemoteDeviceOffline(container);
    const offline = await waitForDeviceState(
      "disconnected",
      "Device row did not become 'Disconnected' after the device went offline",
      5 * 60_000,
    );
    expect(offline.status).toBe("未连接");
    expect(offline.action).toBe("连接");
    expect(offline.actionDisabled).toBe(false);
    expect(offline.connection).toBe("未连接");
    expect(offline.actionVariant).toBe("outline");
    expect(offline.actionIcon).toContain("lucide-plug");
    await captureDeviceListScreenshots("disconnected");

    await bringRemoteDeviceOnline(container, target);
    // After recovery, the device remains "Not Connected" until the user clicks "Connect".
    expect((await readDeviceRow()).state).toBe("disconnected");

    await clickTestIdByDom("remote-sync-device-action");
    expect(await waitForSSHDirectoryStep(CASE_MARKER)).toBe("closed");
    await expectOnDataSyncPage();
    const reconnected = await waitForDeviceState(
      "synced",
      "Device row did not become 'Synced' after the connection completed",
    );
    expect(reconnected.sourceServerId).toBe(added.sourceServerId);
    expect(reconnected.action).toBe("同步配置");
    expect(reconnected.connection).toBe("已连接");
    expect(await $('[data-testid="remote-sync-dialog"]').isExisting()).toBe(false);
    await captureDeviceListScreenshots("synced");

    // After connecting, you can directly open the synchronization pop-up window of the device.
    await clickTestIdByDom("remote-sync-device-action");
    await waitForTestIdByDom("remote-sync-dialog", { timeout: 30_000 });
    await waitForTestIdByDom("remote-sync-overview-skills", {
      timeout: 60_000,
      timeoutMsg: `${CASE_MARKER}: Sync dialog did not load the overview`,
    });
    expect(await $('[data-testid="remote-sync-offline"]').isExisting()).toBe(false);
  });
});
