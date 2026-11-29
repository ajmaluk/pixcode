import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  readSettings,
  seedSettings,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";
import {
  execInRemoteContainer,
  readRemoteDockerContainer,
} from "#e2e/helpers/remote-docker-target";
import {
  clickLastEnabledSSHDialogButton,
  fillSSHPasswordSettings,
  openRemoteConnectionSelection,
  readSSHRuntimeConfig,
  waitForSSHDirectoryStep,
} from "#e2e/helpers/ssh-remote-p0";
import { waitForRendererAfterColdRestart } from "#e2e/helpers/ssh-remote-lifecycle";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// 3.16.2 Real SSH verification of ticket ZCT-2112827425880723456 (native Docker runner):
// 10 seconds budget for automatic reconnection of a single device at startup; SSH times out and cancels when banner has been received and authentication has not been completed, ssh2 does not send an error,
// The connection never ends, the device is always "connecting", and subsequent manual connections are also waiting for this attempt, and the only option is to restart the app.
// Injection method: Add a 50-second pam_exec delay at the front of the PAM authentication stack of remote sshd (banner is sent as usual,
// Password authentication slows down and is still shorter than the 60-second handshake timeout) before cold-starting the app. Before the repair, the device remained "connecting" until sshd ended.
// It disconnects automatically after PAM (about 50 seconds in the container; the work order field connection is not disconnected for more than 25 minutes).
const MARKER = "E2E_SSH_STARTUP_RECONNECT_SLOW_AUTH";
const SLOW_AUTH_LINE = "auth optional pam_exec.so quiet /bin/sleep 50";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/ssh-remote-startup-reconnect-slow-auth",
);

async function readCardStatus(sourceServerId: string): Promise<string | null> {
  return browser.execute(
    (id) =>
      document
        .querySelector(`[data-source-server-card="${id}"] [data-remote-connection-status]`)
        ?.getAttribute("data-remote-connection-status") ?? null,
    sourceServerId,
  );
}

/** Record the device card status changes until the conditions are met; bring out the complete timeline when timeout occurs (timeoutMsg is evaluated before waiting). */
async function recordCardStatusUntil(
  sourceServerId: string,
  done: (status: string | null) => boolean,
  timeout: number,
  description: string,
): Promise<Array<{ atMs: number; status: string | null }>> {
  const startedAt = Date.now();
  const timeline: Array<{ atMs: number; status: string | null }> = [];
  try {
    await browser.waitUntil(
      async () => {
        const status = await readCardStatus(sourceServerId);
        if (timeline.length === 0 || timeline.at(-1)!.status !== status)
          timeline.push({ atMs: Date.now() - startedAt, status });
        return done(status);
      },
      { timeout, interval: 500 },
    );
  } catch {
    throw new Error(`${MARKER}: ${description}; state timeline ${JSON.stringify(timeline)}`);
  }
  return timeline;
}

async function openRemoteDevicesSettings(): Promise<void> {
  if (!(await $(`[data-testid="${TID_SETTINGS_PAGE}"]`).isDisplayed())) {
    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 30_000 });
  }
  await waitForTestIdByDom(TID_SETTINGS_PAGE, { timeout: 30_000 });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "remoteDevices"), { timeout: 30_000 });
}

describe(`${MARKER}: startup reconnect encounters slow authentication`, () => {
  const facts: Record<string, unknown> = {};
  let container: string | undefined;

  after(async () => {
    if (container) {
      await execInRemoteContainer(
        container,
        ["sh", "-c", `sed -i '\\|${SLOW_AUTH_LINE}|d' /etc/pam.d/sshd`],
        { user: "0" },
      ).catch(() => undefined);
    }
    await mkdir(artifactDir, { recursive: true });
    await writeFile(
      resolve(artifactDir, "ssh-remote-startup-reconnect-slow-auth.json"),
      JSON.stringify(facts, null, 2),
    );
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("SRSA-01 After the startup timeout, the device enters failure instead of always connecting; try to create a new connection manually and go online.", async function () {
    this.timeout(15 * 60_000);
    const config = readSSHRuntimeConfig(MARKER);
    container = readRemoteDockerContainer(MARKER);
    await prepareV4ConversationE2E({ skipProvider: true });

    // 1) Connect to the device normally and make it a candidate for "online in the last 7 days" to initiate reconnection.
    await openRemoteConnectionSelection();
    await fillSSHPasswordSettings(config);
    await clickLastEnabledSSHDialogButton(MARKER);
    await waitForSSHDirectoryStep(MARKER, undefined, { allowBoundaryAcknowledgement: true });
    const source = (await readSettings()).sourceServers?.[0];
    if (!source) throw new Error(`${MARKER}: First connection did not register a Source`);
    const sourceServerId = source.sourceServerId;

    // 2) Remote password authentication slows down (>10 seconds startup budget, <60 seconds handshake timeout), and then cold starts the app.
    await execInRemoteContainer(
      container,
      ["sh", "-c", `sed -i '1i ${SLOW_AUTH_LINE}' /etc/pam.d/sshd`],
      { user: "0" },
    );
    await reloadElectronSessionPreservingBrowserProfile(browser, {
      afterElectronProcessExit: async () => {
        await seedSettings({ remoteStartupAutoReconnectEnabled: true });
      },
    });
    const restartedAt = Date.now();
    await waitForRendererAfterColdRestart(MARKER);
    await openRemoteDevicesSettings();

    // 3) After the 10-second timeout of initiating reconnection, the device must leave "connected" soon: 10-second budget + cold start overhead from restart,
    //    Leave a 25 second cap. Stop at connecting until sshd disconnects itself before fixing.
    const timeline = await recordCardStatusUntil(
      sourceServerId,
      (status) => Boolean(status && status !== "connecting"),
      Math.max(1_000, restartedAt + 25_000 - Date.now()),
      "Device is still 'connecting' after the startup reconnect timed out",
    );
    facts.startupTimeline = timeline;
    expect(timeline.at(-1)!.status).toBe("failed");

    // 4) Manual connection after removing the delay: a new attempt must be made and brought online, and you cannot wait for the old startup attempt.
    await execInRemoteContainer(
      container,
      ["sh", "-c", `sed -i '\\|${SLOW_AUTH_LINE}|d' /etc/pam.d/sshd`],
      { user: "0" },
    );
    const clicked = await browser.execute((id) => {
      const card = document.querySelector(`[data-source-server-card="${id}"]`);
      const button = Array.from(card?.querySelectorAll<HTMLButtonElement>("button") ?? []).find(
        (item) =>
          item.getClientRects().length > 0 &&
          !item.disabled &&
          ["重试", "连接", "重新连接"].includes(item.textContent?.trim() ?? ""),
      );
      button?.click();
      return button?.textContent?.trim() ?? null;
    }, sourceServerId);
    facts.manualAction = clicked;
    if (!clicked) throw new Error(`${MARKER}: Device card has no usable connection entry`);
    const manualTimeline = await recordCardStatusUntil(
      sourceServerId,
      (status) => status === "online",
      90_000,
      "Manual connection did not come online",
    );
    facts.manualTimeline = manualTimeline;
  });
});
