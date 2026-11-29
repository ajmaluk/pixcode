import { chmod, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { once } from "node:events";
import { join } from "node:path";
import { isIsolatedE2EHomeDir } from "#e2e/helpers/e2e-runtime-paths";
import { WebSocket } from "ws";
import { acquireFileLock } from "@pixcode/shared/node";
import { type WebRemoteControlStatus } from "@pixcode/shared";
import {
  TID_CONFIRM_DIALOG_CONFIRM,
  TID_LOGIN_TRIGGER,
  TID_LOGOUT_BUTTON,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  seedSettings,
  getE2EAppDataPaths,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";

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

describe("Desktop OAuth Credential Completion Event", () => {
  it("AUTH-08: Failure to save the identity of the new device terminates the startup and cleans the device. You can manually restart after restoring the settings.", async function () {
    this.timeout(120_000);
    const origin = process.env.PIXCODE_E2E_REMOTE_AUTH_GATE_URL;
    const artifacts = process.env.PIXCODE_E2E_ARTIFACT_DIR;
    if (!origin || !artifacts) throw new Error("Missing session-events fixture");
    const openDialog = async () => {
      await browser.waitUntil(
        async () => {
          if (await $('[data-testid="onboarding-page"]').isDisplayed())
            await browser.keys("Escape");
          for (const trigger of await $$(
            // zh-CN locale copy: the aria-label matcher accepts the localized zh-CN text.
            'button[aria-label="Mobile remote control"], button[aria-label="移动端远程控制"]',
          )) {
            if (await trigger.isDisplayed()) {
              await trigger.click();
              return true;
            }
          }
          return false;
        },
        { timeout: 60_000, timeoutMsg: "Remote-control entry did not appear" },
      );
    };
    const devices = async () => {
      const response = await fetch(`${origin}/api/v1/remote/device`, {
        headers: { Authorization: "Bearer mock-token" },
      });
      return (await response.json()).data as Array<{ device_sid: string; online: boolean }>;
    };
    await browser.waitUntil(
      async () => {
        if (await $('[data-testid="onboarding-page"]').isDisplayed()) await browser.keys("Escape");
        return $(`[data-testid="${TID_LOGIN_TRIGGER}"]`).isExisting();
      },
      { timeout: 60_000 },
    );
    await browser.waitUntil(async () => (await remoteStatus()).status === "running", {
      timeout: 40_000,
    });
    await openDialog();
    const stop = $('[data-testid="web-remote-control-connection-card"] button');
    await stop.waitForEnabled({ timeout: 10_000 });
    await stop.click();
    await browser.waitUntil(async () => (await remoteStatus()).status === "idle");
    await browser.waitUntil(async () => (await devices()).every((device) => !device.online));
    for (const device of await devices()) {
      const deleted = await fetch(`${origin}/api/v1/remote/device/delete`, {
        method: "POST",
        headers: { Authorization: "Bearer mock-token", "Content-Type": "application/json" },
        body: JSON.stringify({ device_sid: device.device_sid }),
      });
      expect((await deleted.json()).code).toBe(0);
    }
    const before = await devices();
    const { appDataDir } = getE2EAppDataPaths();
    // Reason for repair: The substring `.e2e-home-` rejects the default `.e2e-home` of Windows CI and will allow mismatched directories starting with `.e2e-home-`;
    // Changed to judge by path segment, consistent with the shared isolation HOME guard.
    if (!isIsolatedE2EHomeDir(appDataDir))
      throw new Error("Settings write faults must be confined to the isolated HOME");
    const settingsFile = join(appDataDir, "setting.json");
    const settingsMode = (await stat(settingsFile)).mode & 0o777;
    const directoryMode = (await stat(appDataDir)).mode & 0o777;
    try {
      // Keep the real read of the endpoint/old SID and only disable the setup of atomic writes to ensure that the new identity save actually fails.
      await chmod(settingsFile, 0o444);
      await chmod(appDataDir, 0o555);
      await openDialog();
      await browser.waitUntil(async () => (await remoteStatus()).status === "error", {
        timeout: 5000,
        timeoutMsg: "A failed identity save did not terminate remote-control startup in time",
      });
      await browser.waitUntil(
        async () =>
          (await $('[data-testid="web-remote-control-connection-card"]').getText()).includes(
            "relay-unavailable",
          ),
        { timeout: 5000 },
      );
      expect(await $('[data-testid="web-remote-control-scan-card"] img').isExisting()).toBe(false);
      expect(await devices()).toEqual(before);
      await browser.pause(2500);
      expect(await devices()).toEqual(before);
      await browser.saveScreenshot(join(artifacts, "remote-device-save-failure.png"));
      await writeFile(
        join(artifacts, "remote-device-save-failure.json"),
        JSON.stringify({ status: await remoteStatus(), before, after: await devices() }, null, 2),
      );
    } finally {
      await chmod(appDataDir, directoryMode);
      await chmod(settingsFile, settingsMode);
      await browser.keys("Escape");
    }
    await openDialog();
    await browser.waitUntil(async () => (await remoteStatus()).status === "running", {
      timeout: 10_000,
      timeoutMsg: "Manually enabling remote control did not succeed after restoring settings",
    });
    await browser.keys("Escape");
  });

  it("AUTH-08: After logging out, the paired remote control is still closed after setting failure, and does not rely on the UI user to clear or restart", async function () {
    this.timeout(120_000);
    const origin = process.env.PIXCODE_E2E_REMOTE_AUTH_GATE_URL;
    const artifacts = process.env.PIXCODE_E2E_ARTIFACT_DIR;
    if (!origin || !artifacts) throw new Error("Missing session-events fixture");
    await browser.waitUntil(
      async () => {
        if (await $('[data-testid="onboarding-page"]').isDisplayed()) await browser.keys("Escape");
        return $(`[data-testid="${TID_LOGIN_TRIGGER}"]`).isExisting();
      },
      { timeout: 60_000, timeoutMsg: "Did not enter the signed-in workspace after startup" },
    );
    await browser.waitUntil(async () => (await remoteStatus()).status === "running", {
      timeout: 40_000,
    });
    const headers = { Authorization: "Bearer mock-token", "Content-Type": "application/json" };
    const devices = await (await fetch(`${origin}/api/v1/remote/device`, { headers })).json();
    const sid = devices.data.find((device: { online: boolean }) => device.online)?.device_sid;
    expect(typeof sid).toBe("string");
    const token = await (
      await fetch(`${origin}/api/v1/remote/token`, {
        method: "POST",
        headers,
        body: JSON.stringify({ role: "terminal" }),
      })
    ).json();
    const terminal = new WebSocket(
      `${origin.replace("http:", "ws:")}/api/v1/remote/ws2?token=${token.data.token}`,
    );
    const opened = once(terminal, "open");
    const messages: Array<{ type: string; pair_status?: string }> = [];
    terminal.on("message", (raw) => messages.push(JSON.parse(raw.toString())));
    const { appDataDir, credentialsFile } = getE2EAppDataPaths();
    const settingsFile = join(appDataDir, "setting.json");
    let releaseSettingsLock: (() => Promise<void>) | undefined;
    // E2E logs are isolated by worker; the actual directory is obtained from Main and ordinary user configuration directories cannot be read.
    const logs = await browser.electron.execute(() => process.env.PIXCODE_E2E_RUNTIME_LOG_DIR);
    if (!logs) throw new Error("Missing worker runtime log directory");
    const readRuntimeLog = async () => {
      const names = (await readdir(logs)).filter((name) => name.endsWith(".log")).sort();
      return (await Promise.all(names.map((name) => readFile(join(logs, name), "utf8")))).join(
        "\n",
      );
    };
    const relaunch = await browser.electron.mock("app", "relaunch");
    await relaunch.mockResolvedValue(undefined);
    const quit = await browser.electron.mock("app", "quit");
    await quit.mockResolvedValue(undefined);
    try {
      await opened;
      terminal.send(JSON.stringify({ type: "auth_init", device_sid: sid }));
      await browser.waitUntil(
        async () =>
          messages.some(
            (message) => message.type === "auth_ack" && message.pair_status === "matched",
          ),
        { timeout: 10_000 },
      );
      await $(`[data-testid="${TID_LOGIN_TRIGGER}"]`).click();
      await $(`[data-testid="${TID_LOGOUT_BUTTON}"]`).click();
      const confirm = $(`[data-testid="${TID_CONFIRM_DIALOG_CONFIRM}"]`);
      await confirm.waitForDisplayed();
      // The settings will be read before logging out; changing the file to a directory will fail before oauth.logout, and the credential event will not be covered.
      // Only occupies the settings write lock, retaining valid text and independent credential locks, allowing failures to occur in settings writes after credential cleanup.
      const logBeforeFailure = await readRuntimeLog();
      releaseSettingsLock = await acquireFileLock(settingsFile, [25, 50, 100], 100, 8_000);
      await confirm.click();
      await browser.waitUntil(
        async () => {
          const credentials = JSON.parse(await readFile(credentialsFile, "utf8"));
          return !("pixcodejwttoken" in credentials);
        },
        { timeout: 15_000 },
      );
      await browser.waitUntil(async () => (await remoteStatus()).status === "auth-required", {
        timeout: 10_000,
      });
      await browser.waitUntil(async () => terminal.readyState === WebSocket.CLOSED, {
        timeout: 10_000,
      });
      // When waiting for the actual write rejection to the log, you cannot regard "still waiting for the write lock" as evidence of failure and release the lock in advance.
      await browser.waitUntil(
        async () =>
          (await readRuntimeLog()).slice(logBeforeFailure.length).includes("setting.update FAIL"),
        {
          timeout: 15_000,
          timeoutMsg: "No settings write-lock failure was observed after credential cleanup",
        },
      );
      await relaunch.update();
      await quit.update();
      expect(relaunch.mock.calls.length).toBe(0);
      expect(quit.mock.calls.length).toBe(0);
      expect(await $(`[data-testid="${TID_LOGIN_TRIGGER}"]`).getText()).toContain("PixCode E2E");
      await writeFile(
        join(artifacts, "remote-logout-settings-failure.json"),
        JSON.stringify(
          {
            credentialCleared: true,
            settingsWriteRejected: true,
            status: await remoteStatus(),
            terminalClosed: true,
            relaunchCalls: relaunch.mock.calls.length,
          },
          null,
          2,
        ),
      );
    } finally {
      terminal.terminate();
      await releaseSettingsLock?.();
      await browser.electron.restoreAllMocks();
    }
  });
  it("AUTH-CN-REMOTE: The identity of the Chinese district owner can be paired, the connection will not be disconnected, and the connection will be closed after exiting", async function () {
    this.timeout(90_000);
    const origin = process.env.PIXCODE_E2E_REMOTE_AUTH_GATE_URL;
    if (!origin) throw new Error("Missing session-events fixture");
    const { credentialsFile } = getE2EAppDataPaths();
    await writeFile(
      credentialsFile,
      JSON.stringify({
        "oauth:active_provider": "zai_cn",
        "oauth:session_revision": "cn-remote-before-profile",
        "oauth:zai_cn:access_token": "cn-upstream-not-relay",
        "oauth:zai_cn:user_info": JSON.stringify({
          user_id: "pixcode-e2e-user",
          name: "PixCode E2E",
        }),
        "oauth:linked_account-provider": JSON.stringify({
          userId: "pixcode-e2e-user",
          customerId: "associated-customer",
          accessToken: "linked-before",
        }),
        pixcodejwttoken: "mock-token",
      }),
      "utf8",
    );
    await seedSettings({
      webRemoteControlLastEnabledContext: { workspacePath: DEFAULT_WORKSPACE },
    });
    await browser.reloadSession();
    await browser.waitUntil(async () => (await remoteStatus()).status === "running", {
      timeout: 15_000,
      timeoutMsg: "The China-region primary identity did not start remote control",
    });
    const headers = { Authorization: "Bearer mock-token", "Content-Type": "application/json" };
    const devices = async () =>
      (await (await fetch(`${origin}/api/v1/remote/device`, { headers })).json()).data as Array<{
        device_sid: string;
        online: boolean;
      }>;
    const sid = (await devices()).find((device) => device.online)?.device_sid;
    expect(typeof sid).toBe("string");
    const issued = await (
      await fetch(`${origin}/api/v1/remote/token`, {
        method: "POST",
        headers,
        body: JSON.stringify({ role: "terminal" }),
      })
    ).json();
    const terminal = new WebSocket(
      `${origin.replace("http:", "ws:")}/api/v1/remote/ws2?token=${issued.data.token}`,
    );
    const messages: Array<{ type: string; pair_status?: string }> = [];
    terminal.on("message", (raw) => messages.push(JSON.parse(raw.toString())));
    try {
      await once(terminal, "open");
      terminal.send(JSON.stringify({ type: "auth_init", device_sid: sid }));
      await browser.waitUntil(
        async () =>
          messages.some(
            (message) => message.type === "auth_ack" && message.pair_status === "matched",
          ),
        { timeout: 10_000 },
      );
      await browser.waitUntil(async () => (await remoteStatus()).status === "active", {
        timeout: 10_000,
      });
      await waitForTestIdByDom(TID_LOGIN_TRIGGER);
      await browser.execute((id) => {
        const element = document.querySelector(`[data-testid="${id}"]`)!;
        let fiber = (element as any)[
          Object.keys(element).find((key) => key.startsWith("__reactFiber"))!
        ];
        while (fiber) {
          const value = fiber.memoizedProps?.value;
          const services = value?.oauthService ? value : fiber.memoizedProps?.services;
          if (services?.oauthService) {
            (window as any).__cnRemoteServices = services;
            return;
          }
          fiber = fiber.return;
        }
        throw new Error("Missing OAuth accessor");
      }, TID_LOGIN_TRIGGER);
      await fetch(`${origin}/__e2e/linked-profile`, { method: "POST" });
      const availability = await browser.execute(async () =>
        (window as any).__cnRemoteServices.oauthService.refreshAccountProfile(),
      );
      expect(availability.loginProvider).toBe("zai_cn");
      expect(availability.sessionRevision).not.toBe("cn-remote-before-profile");
      expect((await remoteStatus()).status).toBe("active");
      expect(terminal.readyState).toBe(WebSocket.OPEN);
      expect((await devices()).find((device) => device.online)?.device_sid).toBe(sid);
      await browser.execute(async () =>
        (window as any).__cnRemoteServices.oauthService.logoutAll(),
      );
      await browser.waitUntil(async () => (await remoteStatus()).status === "auth-required", {
        timeout: 10_000,
      });
      await browser.waitUntil(async () => terminal.readyState === WebSocket.CLOSED, {
        timeout: 10_000,
      });
    } finally {
      terminal.terminate();
      await browser.execute(() => {
        delete (window as any).__cnRemoteServices;
      });
    }
  });
});
