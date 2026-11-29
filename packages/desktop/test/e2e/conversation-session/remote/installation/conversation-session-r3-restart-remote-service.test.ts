import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseRemoteWorkspaceIdentity } from "@pixcode/shared";
import { TID_CONFIRM_DIALOG_CONFIRM, TID_SETTINGS_BACK_BUTTON } from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom } from "#e2e/helpers/desktop-app";
import { getToastMessages } from "#e2e/helpers/conversation-session-toast";
import {
  openRemoteDevicesSettings,
  waitForDeviceStatus,
} from "#e2e/helpers/remote-project-actions";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  prepareSSHLifecycle,
  readRemoteCoreIdentity,
  readTaskRowInProject,
  sendSSHFollowTurn,
  type SSHLifecycleProvider,
  type SSHLifecycleTask,
} from "#e2e/helpers/ssh-remote-lifecycle";
import { readHostProcesses, runSSHCommand, waitForRemoteTab } from "#e2e/helpers/ssh-remote-p0";

const CASE_MARKER = "E2E_R3_RESTART_REMOTE_SERVICE";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-restart-remote-service",
);

/**
 * Record every change in the device card status tag during the rendering process: "Connecting" during restarts only lasts a few seconds, and polling may be missed.
 * What is recorded is the visible status and copy on the DOM, and no internal status is read.
 */
async function startDeviceStatusRecorder(sourceId: string): Promise<void> {
  await browser.execute((id: string) => {
    const target = window as Window & {
      __rdlcStatuses?: string[];
      __rdlcObserver?: MutationObserver;
    };
    target.__rdlcObserver?.disconnect();
    const statuses: string[] = [];
    target.__rdlcStatuses = statuses;
    const record = () => {
      const tag = document.querySelector<HTMLElement>(
        `[data-source-server-card="${id}"] [data-remote-connection-status]`,
      );
      if (!tag) return;
      const entry = `${tag.getAttribute("data-remote-connection-status")}:${tag.innerText.trim()}`;
      if (statuses.at(-1) !== entry) statuses.push(entry);
    };
    record();
    target.__rdlcObserver = new MutationObserver(record);
    target.__rdlcObserver.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["data-remote-connection-status"],
    });
  }, sourceId);
}

async function stopDeviceStatusRecorder(): Promise<string[]> {
  return await browser.execute(() => {
    const target = window as Window & {
      __rdlcStatuses?: string[];
      __rdlcObserver?: MutationObserver;
    };
    target.__rdlcObserver?.disconnect();
    return target.__rdlcStatuses ?? [];
  });
}

function restartDialog() {
  return $('[role="dialog"][data-confirm-intent="source-server-restart"]');
}

describe(`${CASE_MARKER}: restart remote service from the device card`, () => {
  let provider: SSHLifecycleProvider | null = null;

  after(async () => {
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it('R3A-BLD-11 Restart the remote service from the device card "More": Supervisor and Core are updated, the device returns to connected, the session is opened and you can continue to send', async function () {
    this.timeout(30 * 60_000);
    const prepared = await prepareSSHLifecycle(CASE_MARKER);
    provider = prepared.provider;
    const { config } = prepared;
    const [workspaceA] = config.workspacePaths;
    const facts: Record<string, unknown> = {};

    const taskA: SSHLifecycleTask = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config,
      label: "A",
      provider,
      workspacePath: workspaceA,
    });
    const sourceId = parseRemoteWorkspaceIdentity(taskA.identity)?.sourceServerId;
    if (!sourceId) throw new Error(`${CASE_MARKER}: First connection is missing device identity`);
    const core0 = await readRemoteCoreIdentity(config, CASE_MARKER);
    expect(core0.state).toBe("ready");
    facts.before = core0;

    await openRemoteDevicesSettings();
    await waitForDeviceStatus(sourceId, "online", CASE_MARKER);

    // 1. "Restart remote service" before stopping is not destructive; the confirmation pop-up window is a dangerous confirmation.
    // Device-card menu labels and toast copy below are zh-CN locale text.
    await $(`[data-source-server-card="${sourceId}"] button[aria-label="更多"]`).click();
    const item = $('[role="menu"] [data-source-server-lifecycle-action="restart"]');
    await item.waitForDisplayed({
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: Missing Restart remote service`,
    });
    expect(await item.getAttribute("data-disabled")).toBeNull();
    expect(await item.getAttribute("data-variant")).not.toBe("destructive");
    const actions = await browser.execute(() =>
      Array.from(
        document.querySelectorAll('[role="menu"] [data-source-server-lifecycle-action]'),
        (element) => element.getAttribute("data-source-server-lifecycle-action"),
      ),
    );
    // RDRI-01 has added reloading between restart and stop; retains full sequence assertions and cannot treat new entries as regressions.
    expect(actions).toEqual(["restart", "reinstall", "stop"]);
    await item.click();
    await restartDialog().waitForDisplayed({ timeout: 15_000 });

    // 2. Confirm restart: The device only experiences "Connecting", and after completion returns to "Connected" with a success prompt.
    await startDeviceStatusRecorder(sourceId);
    await clickTestIdByDom(TID_CONFIRM_DIALOG_CONFIRM, { timeout: 15_000 });
    let toasts: string[] = [];
    await browser.waitUntil(
      async () => {
        toasts = await getToastMessages();
        return toasts.some(
          (message) =>
            message.includes("已重启") || message.includes("Restarted the remote service"),
        );
      },
      {
        timeout: 120_000,
        timeoutMsg: `${CASE_MARKER}: No restart-success toast; latest=${JSON.stringify(toasts)}`,
      },
    );
    await waitForDeviceStatus(sourceId, "online", CASE_MARKER, 30_000);
    const statuses = await stopDeviceStatusRecorder();
    facts.deviceStatuses = statuses;
    expect(statuses.some((entry) => entry.startsWith("connecting:"))).toBe(true);
    expect(statuses.some((entry) => /^(failed|offline):/u.test(entry))).toBe(false);
    // Restart only displays the connection: it does not display "Updating", nor does it display the automatic retry count.
    expect(statuses.some((entry) => /更新中|Updating|\d+\/\d+/u.test(entry))).toBe(false);

    // 3. The remote Supervisor and Core are both new processes and still run in detached mode; the number of Window Hosts remains unchanged.
    const core1 = await readRemoteCoreIdentity(config, CASE_MARKER);
    expect(core1.state).toBe("ready");
    expect(core1.pid).not.toBe(core0.pid);
    expect(core1.supervisorPid).not.toBe(core0.supervisorPid);
    const status1 = JSON.parse(
      (await runSSHCommand(config, 'cat "$HOME/.pixcode/server/run/status.json"')).stdout,
    ) as { serviceRegistered: boolean; crashBudget: { crashCount: number } };
    expect(status1.serviceRegistered).toBe(false);
    expect(status1.crashBudget.crashCount).toBe(0);
    facts.after = core1;
    expect(await readHostProcesses()).toEqual(prepared.initialHosts);

    // 4. The opened session hangs back to the new remote session and can continue sending.
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 15_000 });
    const reattached = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: taskA.identity,
      expectedPath: workspaceA,
      requireActive: false,
    });
    expect(reattached.remoteSessionId).not.toBe(taskA.remoteSessionId);
    facts.reattached = reattached;
    const resumed: SSHLifecycleTask = { ...taskA, remoteSessionId: reattached.remoteSessionId! };
    await readTaskRowInProject(resumed, CASE_MARKER);
    await sendSSHFollowTurn(resumed, CASE_MARKER);

    await mkdir(artifactDir, { recursive: true });
    await writeFile(
      resolve(artifactDir, "restart-remote-service.json"),
      JSON.stringify(facts, null, 2),
    );
  });
});
