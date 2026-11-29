import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type WebRemoteControlStatus } from "@pixcode/shared";
import {
  DEFAULT_WORKSPACE,
  getE2EAppDataPaths,
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import { reloadElectronSessionSafely } from "#e2e/helpers/e2e-electron-reload";

async function remoteStatus() {
  const serialized = await browser.execute(async () => {
    const bridge = (
      window as Window & { pixcode?: { getWebRemoteControlStatus(): Promise<{ status: string }> } }
    ).pixcode;
    if (!bridge) throw new Error("Missing preload remote-control interface");
    // WebDriver treats the error field of the returned object as a protocol error; it restores the true state on the test end after serialization.
    return JSON.stringify(await bridge.getWebRemoteControlStatus());
  });
  return JSON.parse(serialized) as WebRemoteControlStatus;
}

async function onlineDevices(origin: string) {
  const response = await fetch(`${origin}/api/v1/remote/device`, {
    headers: { Authorization: "Bearer mock-token" },
  });
  const devices = (await response.json()).data as Array<{ device_sid: string; online: boolean }>;
  return devices.filter((device) => device.online).map((device) => device.device_sid);
}

async function lastEnabledContext() {
  const { appDataDir } = getE2EAppDataPaths();
  const settings = JSON.parse(await readFile(join(appDataDir, "setting.json"), "utf8"));
  return settings.webRemoteControlLastEnabledContext as { workspacePath: string } | undefined;
}

async function waitForRemoteTrigger() {
  let trigger: WebdriverIO.Element | undefined;
  await browser.waitUntil(
    async () => {
      if (await $('[data-testid="onboarding-page"]').isDisplayed()) await browser.keys("Escape");
      for (const candidate of await $$(
        // zh-CN locale copy: the aria-label matcher accepts the localized zh-CN text.
        'button[aria-label="Mobile remote control"], button[aria-label="移动端远程控制"]',
      )) {
        if (await candidate.isDisplayed()) {
          trigger = candidate;
          return true;
        }
      }
      return false;
    },
    { timeout: 60_000, timeoutMsg: "Remote-control entry did not appear" },
  );
  return trigger!;
}

describe("Automatically restore remote control after desktop restarts", () => {
  it("AUTH-09: The device connection is still restored when the last enabled target is not in the window, and the device remains closed after the user stops and restarts", async function () {
    this.timeout(180_000);
    const origin = process.env.PIXCODE_E2E_REMOTE_AUTH_GATE_URL;
    const artifacts = process.env.PIXCODE_E2E_ARTIFACT_DIR;
    if (!origin || !artifacts) throw new Error("Missing remote-control startup-restore fixture");

    // fixture writes the last enabled target as unopened PixCodeProject-previous; the window only restores PixCodeProject.
    await waitForRemoteTrigger();
    await browser.waitUntil(async () => (await remoteStatus()).status === "running", {
      timeout: 40_000,
      timeoutMsg:
        "Remote control was not restored automatically when the last enabled target was not in the window",
    });
    const restored = await remoteStatus();
    expect(restored.workspacePath).toBe(DEFAULT_WORKSPACE);
    expect(restored.initialTaskId).toBeUndefined();
    await browser.waitUntil(async () => (await onlineDevices(origin)).length === 1, {
      timeout: 10_000,
      timeoutMsg: "No online device on the relay after automatic restore",
    });
    await browser.waitUntil(
      async () => (await lastEnabledContext())?.workspacePath === DEFAULT_WORKSPACE,
      {
        timeout: 10_000,
        timeoutMsg: "The last enabled target was not updated after a successful automatic restore",
      },
    );

    await (await waitForRemoteTrigger()).click();
    const stop = $('[data-testid="web-remote-control-connection-card"] button');
    await stop.waitForEnabled({ timeout: 10_000 });
    await stop.click();
    await browser.waitUntil(async () => (await remoteStatus()).status === "idle", {
      timeout: 10_000,
    });
    await browser.waitUntil(async () => (await onlineDevices(origin)).length === 0, {
      timeout: 10_000,
    });
    expect(await lastEnabledContext()).toBeUndefined();
    await browser.keys("Escape");

    await reloadElectronSessionSafely(browser);
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 60_000);
    await waitForRemoteTrigger();
    // The recovery judgment is completed during window synchronization; observe for a while to confirm that there is no late automatic startup.
    await browser.pause(3000);
    const afterRestart = await remoteStatus();
    expect(afterRestart.status).toBe("idle");
    expect(await onlineDevices(origin)).toEqual([]);

    await writeFile(
      join(artifacts, "remote-startup-restore.json"),
      JSON.stringify(
        {
          restored: {
            status: restored.status,
            workspacePath: restored.workspacePath,
            initialTaskId: restored.initialTaskId ?? null,
          },
          afterRestart: { status: afterRestart.status },
        },
        null,
        2,
      ),
    );
  });
});
