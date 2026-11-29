import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  TID_LOGIN_TRIGGER,
  TID_OAUTH_CANCEL,
  TID_OAUTH_LOGIN_BUTTON,
  TID_TASK_SETTINGS_BUTTON,
} from "@pixcode/shared/test-ids";
import { pinE2ELocale, seedCredentials, waitForTestIdByDom } from "#e2e/helpers/desktop-app";

async function enterWorkspace() {
  await browser.waitUntil(
    async () => {
      if (await $('[data-testid="onboarding-page"]').isDisplayed()) await browser.keys("Escape");
      return $(`[data-testid="${TID_TASK_SETTINGS_BUTTON}"]`).isExisting();
    },
    { timeout: 60_000, timeoutMsg: "Did not enter the workspace after startup" },
  );
}

async function openRemoteControlDialog(label: string) {
  // The settings button appears before the workspace is restored; you must wait for the target entrance to be visible, and cannot treat the startup intermediate state as a lack of access control.
  await browser.waitUntil(
    async () => {
      for (const trigger of await $$(`button[aria-label="${label}"]`)) {
        if (await trigger.isDisplayed()) {
          await trigger.click();
          return true;
        }
      }
      return false;
    },
    { timeout: 20_000, timeoutMsg: `Remote-control entry did not appear: ${label}` },
  );
}

describe("Desktop remote control login access control", () => {
  it("AUTH-08: Only the login portal is displayed when not logged in, and there is no HTTP or WS connection for the four theme language combinations", async function () {
    this.timeout(180_000);
    const baseUrl = process.env.PIXCODE_E2E_REMOTE_AUTH_GATE_URL;
    const artifactDir = process.env.PIXCODE_E2E_ARTIFACT_DIR;
    if (!baseUrl || !artifactDir)
      throw new Error("Missing remote-control gate fixture or artifact directory");
    const endpoint = await browser.electron.execute(() => ({
      origin: process.env.PIXCODE_ENDPOINT_ORIGIN,
      relay: process.env.PIXCODE_WEB_REMOTE_CONTROL_RELAY_WS_URL,
    }));
    expect(endpoint.origin).toBe(baseUrl);
    expect(endpoint.relay).toBe(`${baseUrl.replace("http:", "ws:")}/api/v1/remote/ws2`);
    await enterWorkspace();
    for (const locale of ["zh-CN", "en-US"] as const) {
      for (const theme of ["pixcode-light", "pixcode-dark"] as const) {
        // Changing only setting.json during operation will not overwrite the browser's saved language; verify and refresh after operating in the real language.
        await pinE2ELocale(locale);
        await browser.execute((value) => localStorage.setItem("pixcode-theme", value), theme);
        await browser.refresh();
        await enterWorkspace();
        expect(
          await browser.execute(
            (value) => document.documentElement.classList.contains(`theme-${value}`),
            theme,
          ),
        ).toBe(true);
        // zh-CN locale copy: the remote-control entry labels are asserted per locale.
        const label = locale === "zh-CN" ? "移动端远程控制" : "Mobile remote control";
        await openRemoteControlDialog(label);
        await waitForTestIdByDom("web-remote-control-auth-required");
        const card = $('[data-testid="web-remote-control-auth-required"]');
        expect(await card.getText()).toContain(
          locale === "zh-CN" ? "需要先登录" : "Sign in required",
        );
        expect(await $('[data-testid="web-remote-control-login"]').getText()).toBe(
          locale === "zh-CN" ? "登录" : "Sign in",
        );
        expect(await $('[data-testid="web-remote-control-copy-link-row"]').isExisting()).toBe(
          false,
        );
        expect(await $('[data-testid="web-remote-control-scan-card"] img').isExisting()).toBe(
          false,
        );
        expect(
          await browser.execute(() => {
            const bridge = (
              window as Window & {
                pixcode?: { getWebRemoteControlStatus(): Promise<{ status: string }> };
              }
            ).pixcode;
            if (!bridge) throw new Error("Missing preload remote-control platform interface");
            return bridge.getWebRemoteControlStatus();
          }),
        ).toEqual({
          status: "auth-required",
        });
        await $('[role="dialog"]').saveScreenshot(
          join(artifactDir, `auth-required-${locale}-${theme}.png`),
        );
        await browser.keys("Escape");
      }
    }
    // The final round is still through the real remote login button to enter the existing OAuth channel panel.
    await openRemoteControlDialog("Mobile remote control");
    await $('[data-testid="web-remote-control-login"]').click();
    await waitForTestIdByDom(TID_OAUTH_LOGIN_BUTTON);
    const evidence: unknown = await (await fetch(`${baseUrl}/__e2e/status`)).json();
    expect(evidence).toEqual({ remoteHttp: 0, wsUpgrades: 0, oauthProviders: [] });
    await writeFile(
      join(artifactDir, "auth-required-network.json"),
      JSON.stringify(evidence, null, 2),
    );
  });

  it("AUTH-08: When remote control 401 retains the global user, the login button still activates the current channel OAuth and stays on the waiting page.", async function () {
    this.timeout(90_000);
    const baseUrl = process.env.PIXCODE_E2E_REMOTE_AUTH_GATE_URL;
    const artifactDir = process.env.PIXCODE_E2E_ARTIFACT_DIR;
    if (!baseUrl || !artifactDir)
      throw new Error("Missing remote-control gate fixture or artifact directory");
    const openExternal = await browser.electron.mock("shell", "openExternal");
    await openExternal.mockResolvedValue(undefined);
    try {
      await seedCredentials();
      await browser.refresh();
      await enterWorkspace();
      // The previous use case stopped on the OAuth page; restore the workspace first, and then remount the language operation entrance.
      await pinE2ELocale("en-US");
      await browser.waitUntil(
        async () =>
          (await $(`[data-testid="${TID_LOGIN_TRIGGER}"]`).getText()).includes("PixCode E2E"),
        { timeout: 20_000, timeoutMsg: "Cached OAuth user was not restored" },
      );
      await openRemoteControlDialog("Mobile remote control");
      await waitForTestIdByDom("web-remote-control-auth-required");
      expect(await $(`[data-testid="${TID_LOGIN_TRIGGER}"]`).getText()).toContain("PixCode E2E");
      const login = $('[data-testid="web-remote-control-login"]');
      await login.waitForEnabled({ timeout: 10_000 });
      await login.click();
      await waitForTestIdByDom(TID_OAUTH_CANCEL);
      await browser.waitUntil(
        async () => {
          await openExternal.update();
          return openExternal.mock.calls.length === 1;
        },
        {
          timeout: 20_000,
          timeoutMsg: "Remote-control re-login did not start browser OAuth authorization",
        },
      );
      expect(await $('[data-testid="web-remote-control-auth-required"]').isExisting()).toBe(false);
      const evidence = (await (await fetch(`${baseUrl}/__e2e/status`)).json()) as {
        remoteHttp: number;
        wsUpgrades: number;
        oauthProviders: string[];
      };
      expect(evidence.remoteHttp).toBeGreaterThan(0);
      expect(evidence.wsUpgrades).toBe(0);
      expect(evidence.oauthProviders).toEqual(["zai"]);
      expect(await $(`[data-testid="${TID_OAUTH_CANCEL}"]`).isDisplayed()).toBe(true);
      await browser.saveScreenshot(join(artifactDir, "remote-401-relogin.png"));
      await writeFile(
        join(artifactDir, "remote-401-relogin.json"),
        JSON.stringify(evidence, null, 2),
      );
    } finally {
      await browser.electron.restoreAllMocks();
    }
  });
});
