import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { type WebRemoteControlStatus } from "@pixcode/shared";
import { TID_V4_COMPOSER_INPUT, TID_V4_SESSION_PANE, testId } from "@pixcode/shared/test-ids";
import { readSettings } from "#e2e/helpers/desktop-app";
import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";
import { openMobilePairingPage, seedMobileFixtureLogin } from "#e2e/helpers/mobile-pairing";
import {
  bringRemoteDeviceOnline,
  readRemoteDockerContainer,
  takeRemoteDeviceOffline,
} from "#e2e/helpers/remote-docker-target";
import { waitForRendererAfterColdRestart } from "#e2e/helpers/ssh-remote-lifecycle";
import {
  connectSSHWorkspace,
  prepareSSHConnectionPage,
  readRemoteTabSnapshot,
  readSSHRuntimeConfig,
} from "#e2e/helpers/ssh-remote-p0";

const CASE_MARKER = "E2E_R3_MOBILE_STARTUP_RESTORE";
const artifactDir = resolve(process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-startup");
const CHROME =
  process.env.R3_MOBILE_CHROME?.trim() ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const MOBILE_VIEWPORT = { width: 390, height: 844 };

async function remoteStatus() {
  const serialized = await browser.execute(async () => {
    const bridge = (
      window as Window & { pixcode?: { getWebRemoteControlStatus(): Promise<{ status: string }> } }
    ).pixcode;
    if (!bridge) throw new Error("Missing preload remote-control API");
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

describe(`${CASE_MARKER}: last remote-control target was an SSH project and the remote is offline on restart`, () => {
  it("AUTH-09-R: Restore the device connection when the remote end is offline. The mobile phone can be paired. After the remote end is restored, the mobile phone enters the project and the desktop pop-up window retains the original connection.", async function () {
    this.timeout(15 * 60_000);
    const origin = process.env.PIXCODE_E2E_REMOTE_AUTH_GATE_URL;
    if (!origin) throw new Error(`${CASE_MARKER}: Missing loopback relay fixture`);
    const container = readRemoteDockerContainer(CASE_MARKER);
    const config = readSSHRuntimeConfig(CASE_MARKER);
    const workspacePath = config.workspacePaths[0];
    const facts: Record<string, unknown> = {};
    await mkdir(artifactDir, { recursive: true });

    // 1. Connect to the SSH project, open the remote control pop-up window in the project, and make it the last enabled target.
    await prepareSSHConnectionPage(CASE_MARKER);
    const connected = await connectSSHWorkspace({ caseMarker: CASE_MARKER, config, workspacePath });
    const identity = connected.workspaceIdentity;
    if (!identity) throw new Error(`${CASE_MARKER}: SSH project is missing workspaceIdentity`);
    const projectId = await $(`[data-project-workspace-identity="${identity}"]`).getAttribute(
      "data-project-id",
    );
    if (!projectId) throw new Error(`${CASE_MARKER}: SSH project is missing projectId`);
    // Remote-control and onboarding labels below are zh-CN locale copy.
    const trigger = $('button[aria-label="移动端远程控制"]');
    await trigger.waitForClickable({ timeout: 30_000 });
    await trigger.click();
    await browser.waitUntil(
      async () => {
        const status = await remoteStatus();
        return status.status === "running" && status.workspaceIdentity === identity;
      },
      {
        timeout: 60_000,
        timeoutMsg: `${CASE_MARKER}: Enabling remote control on the SSH project failed`,
      },
    );
    await browser.keys("Escape");
    await browser.waitUntil(
      async () => {
        const settings = await readSettings();
        const lastActive = settings.lastActiveWorkspace as { workspaceIdentity?: string } | null;
        return (
          settings.webRemoteControlLastEnabledContext?.workspaceIdentity === identity &&
          lastActive?.workspaceIdentity === identity
        );
      },
      {
        timeout: 15_000,
        timeoutMsg: `${CASE_MARKER}: Last-enabled target or active project was not written to the SSH project`,
      },
    );

    // 2. Restart after the remote end goes offline: The window will only restore the disconnected SSH project, and the reconnection will fail to start.
    await takeRemoteDeviceOffline(container);
    let mobileBrowser: { close(): Promise<void> } | null = null;
    try {
      await reloadElectronSessionPreservingBrowserProfile(browser);
      await waitForRendererAfterColdRestart(CASE_MARKER);

      // 3. Repair point: The device connection must be restored even if the remote end is not connected. The initial target is still the last SSH project.
      await browser.waitUntil(async () => (await remoteStatus()).status === "running", {
        timeout: 60_000,
        timeoutMsg: `${CASE_MARKER}: Remote control was not automatically restored on restart while the remote was offline`,
      });
      const restored = await remoteStatus();
      expect(restored.workspaceIdentity).toBe(identity);
      expect(restored.remoteSessionId).toBeUndefined();
      expect((await readRemoteTabSnapshot(identity)).remoteSessionId).toBeNull();
      await browser.waitUntil(async () => (await onlineDevices(origin)).length === 1, {
        timeout: 10_000,
        timeoutMsg: `${CASE_MARKER}: No online device was present on the relay after automatic recovery`,
      });
      facts.restored = {
        status: restored.status,
        workspaceIdentityMatches: restored.workspaceIdentity === identity,
        remoteSessionId: restored.remoteSessionId ?? null,
      };

      // 4. Pair the phone with the restored link. There is no bridgeable workspace, the phone enters home-only, and offline SSH projects are listed.
      const pairUrl = restored.connectUrl;
      if (!pairUrl?.startsWith("http"))
        throw new Error(`${CASE_MARKER}: No pairing link after recovery`);
      const { chromium } = await import("playwright-core");
      const launched = await chromium.launch({ headless: true, executablePath: CHROME });
      mobileBrowser = launched;
      const context = await launched.newContext({
        viewport: MOBILE_VIEWPORT,
        isMobile: true,
        hasTouch: true,
        locale: "zh-CN",
      });
      await seedMobileFixtureLogin(context);
      const mobile = await context.newPage();
      const workspaceRow = mobile.locator(`[data-home-only-workspace="${identity}"]`);
      await openMobilePairingPage(mobile, pairUrl, {
        artifactDir,
        caseMarker: CASE_MARKER,
        phase: "offline-remote-pairing",
        readySelector: `[data-home-only-workspace="${identity}"]`,
      });
      await browser.waitUntil(async () => Boolean((await remoteStatus()).mobileConnected), {
        timeout: 60_000,
        timeoutMsg: `${CASE_MARKER}: Desktop did not see the phone connect`,
      });
      // When the synthetic account enters for the first time, the session migration guide will pop up; it has nothing to do with this use case, and you can cancel it before operating the home page.
      const dismissMigration = async () => {
        const cancel = mobile.getByTestId("onboarding-wizard-cancel");
        if (await cancel.isVisible()) {
          await cancel.click();
          await mobile.getByTestId("onboarding-migration-dialog").waitFor({ state: "hidden" });
        }
      };
      await dismissMigration();
      // The offline line has the "·Connect" action; after being bridged, the action disappears and the line is no longer disabled.
      expect(await workspaceRow.textContent()).toContain(" · ");
      await mobile.screenshot({
        path: resolve(artifactDir, "mobile-offline-remote-home.png"),
        fullPage: true,
        animations: "disabled",
      });

      // 5. Remote recovery; click the offline line on your mobile phone and hand it over to the desktop to reconnect, then click the same line to enter the project and create a new draft.
      await bringRemoteDeviceOnline(container, { host: config.host, port: config.port });
      await workspaceRow.click();
      await browser.waitUntil(
        async () => Boolean((await readRemoteTabSnapshot(identity)).remoteSessionId),
        {
          timeout: 120_000,
          timeoutMsg: `${CASE_MARKER}: Reconnect triggered by mobile did not restore the SSH project`,
        },
      );
      await mobile.waitForFunction(
        (key: string) => {
          const row = document.querySelector<HTMLButtonElement>(
            `[data-home-only-workspace=${JSON.stringify(key)}]`,
          );
          return Boolean(row && !row.disabled && !row.textContent?.includes(" · "));
        },
        identity,
        { timeout: 60_000 },
      );
      await workspaceRow.click();
      // After opening the workspace, the phone may directly display the draft of the workspace, or it may display the project list first; both places must enter the same draft.
      const projectCard = mobile.locator(`[data-project-id="${projectId}"]`);
      const composer = mobile.getByTestId(TID_V4_COMPOSER_INPUT).first();
      const pane = mobile.getByTestId(testId(TID_V4_SESSION_PANE, "workspace-main"));
      const onboarding = mobile.getByTestId("onboarding-page");
      try {
        await composer.or(projectCard).or(onboarding).first().waitFor({ timeout: 60_000 });
        // After switching to the remote Host and re-rooting, the isolated account will see the career guidance again; follow the three-step skip of the pairing helper.
        if (await onboarding.isVisible()) {
          for (const step of [1, 2, 3]) {
            await onboarding
              .locator('li[aria-current="step"]')
              .filter({ hasText: `${step}.` })
              .waitFor();
            await onboarding.getByRole("button", { name: /^(跳过|Skip)$/u }).click();
          }
          // The boot will close automatically after the preference is saved; click Exit when it is still visible, consistent with the judgment of the pairing helper.
          await mobile.waitForFunction(() => {
            const page = document.querySelector('[data-testid="onboarding-page"]');
            return (
              !page ||
              Array.from(page.querySelectorAll("button")).some(
                (button) =>
                  /^(开始使用|Get started)$/u.test(button.textContent?.trim() ?? "") &&
                  !button.disabled,
              )
            );
          });
          if (await onboarding.isVisible())
            await onboarding.getByRole("button", { name: /退出引导|Exit onboarding/u }).click();
          await onboarding.waitFor({ state: "hidden", timeout: 30_000 });
          facts.onboardingAfterSwitch = true;
        }
        await composer.or(projectCard).first().waitFor({ timeout: 60_000 });
        await dismissMigration();
        const landing = (await composer.isVisible()) ? "composer" : "project-list";
        if (landing === "project-list")
          await projectCard.getByTestId("virtual-project-create-task").click();
        await composer.waitFor({ timeout: 60_000 });
        expect(await pane.getAttribute("data-session-id")).toBe("draft");
        facts.mobileLanding = landing;
      } catch (error) {
        facts.mobileFailure = {
          url: new URL(mobile.url()).pathname,
          testIds: await mobile.evaluate(() =>
            [
              ...new Set(
                [...document.querySelectorAll("[data-testid]")].map((e) =>
                  e.getAttribute("data-testid"),
                ),
              ),
            ].slice(0, 80),
          ),
          mobilePage: await mobile.evaluate(
            () =>
              document.querySelector("[data-mobile-page]")?.getAttribute("data-mobile-page") ??
              null,
          ),
        };
        await mobile
          .screenshot({
            path: resolve(artifactDir, "mobile-enter-remote-failure.png"),
            fullPage: true,
          })
          .catch(() => undefined);
        throw error;
      }
      const afterReconnect = await remoteStatus();
      // Same device connection: The mobile phone cannot be used to enter the project by restarting the remote control.
      expect(afterReconnect.sessionId).toBe(restored.sessionId);
      expect(afterReconnect.mobileConnected).toBe(true);
      await mobile.screenshot({
        path: resolve(artifactDir, "mobile-reconnected-remote-draft.png"),
        fullPage: true,
        animations: "disabled",
      });
      facts.afterReconnect = {
        sameDeviceSession: afterReconnect.sessionId === restored.sessionId,
        mobileConnected: afterReconnect.mobileConnected,
        mobilePane: "draft",
      };
      await context.close();

      // 6. After the mobile phone is disconnected, open the remote control pop-up window in the SSH project: the remote control starts as an unconnected target, and the remote end is connected later.
      // The pop-up window must also be judged as the same session, and the device relay cannot be restarted. Restarting will replace the runtime with a new one and lose the location reported by the mobile phone.
      await browser.waitUntil(async () => (await remoteStatus()).mobileConnected === false, {
        timeout: 60_000,
        timeoutMsg: `${CASE_MARKER}: Desktop still showed the phone as connected after the phone was closed`,
      });
      const tab = await readRemoteTabSnapshot(identity);
      expect(tab.activeWorkspaceIdentity).toBe(identity);
      if (!tab.remoteSessionId)
        throw new Error(`${CASE_MARKER}: SSH tab is missing remoteSessionId`);
      // After a cold restart, the old element reference becomes invalid and the entry is queried again.
      const reopenTrigger = $('button[aria-label="移动端远程控制"]');
      await reopenTrigger.waitForClickable({ timeout: 30_000 });
      await reopenTrigger.click();
      const stop = $('[data-testid="web-remote-control-connection-card"] button');
      // The stop button is available after the pop-up window completes status synchronization (reuse or restart will wait for the result).
      await stop.waitForEnabled({ timeout: 60_000 });
      const afterDialog = await remoteStatus();
      await browser.keys("Escape");
      facts.dialogAfterReconnect = {
        sameDeviceSession: afterDialog.sessionId === restored.sessionId,
        keptMobileViewState: afterDialog.mobileViewState?.activeWorkspaceKey === identity,
        remoteSessionIdMatchesTab: afterDialog.remoteSessionId === tab.remoteSessionId,
      };
      expect(afterDialog.sessionId).toBe(restored.sessionId);
      expect(afterDialog.mobileViewState?.activeWorkspaceKey).toBe(identity);
      expect(afterDialog.remoteSessionId).toBe(tab.remoteSessionId);
    } finally {
      await mobileBrowser?.close().catch(() => undefined);
      await bringRemoteDeviceOnline(container, { host: config.host, port: config.port }).catch(
        () => undefined,
      );
      await writeFile(
        resolve(artifactDir, "remote-startup-restore-ssh.json"),
        JSON.stringify(facts, null, 2),
      );
    }
  });
});
