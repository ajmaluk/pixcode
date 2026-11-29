import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseRemoteWorkspaceIdentity } from "@pixcode/shared";
import { TID_CONFIRM_DIALOG_CONFIRM, TID_SETTINGS_BACK_BUTTON } from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom } from "#e2e/helpers/desktop-app";
import { getToastMessages } from "#e2e/helpers/conversation-session-toast";
import {
  connectRemoteSourceFromSettings,
  openRemoteDevicesSettings,
  waitForDeviceStatus,
} from "#e2e/helpers/remote-project-actions";
import {
  connectSSHWorkspace,
  readHostProcesses,
  readSSHRuntimeConfig,
  runSSHCommand,
  waitForSSHDirectoryStep,
  type SSHConnectionConfig,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_R3_STOP_REMOTE_SERVICE";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-stop-remote-service",
);
// The online retry gear of the connection manager is 2/4/8 seconds; wait for a while to cover a complete automatic retry cycle.
const AUTOMATIC_RETRY_CYCLE_MS = 2_000 + 4_000 + 8_000 + 6_000;

interface RemoteDaemonSnapshot {
  /** Number of Supervisor/Core processes still alive on the remote end (matched by command line, excluding probing the shell itself). */
  alive: number;
  supervisorPid: number | null;
  corePid: number | null;
  state: string | null;
}

async function readRemoteDaemon(config: SSHConnectionConfig): Promise<RemoteDaemonSnapshot> {
  const result = await runSSHCommand(
    config,
    [
      // pgrep -f will match the shell itself carrying the pattern string; use glob brackets to cut off literal matches.
      'n=0; for d in /proc/[0-9]*; do c=$(tr "\\0" " " < "$d/cmdline" 2>/dev/null) || continue; case "$c" in *runtime/server-cor[e].js*|*"serve --superviso"[r]*) n=$((n+1));; esac; done; echo "alive=$n"',
      'echo "lock=$(cat "$HOME/.pixcode/server/run/server.lock" 2>/dev/null | tr -d "\\n")"',
      'echo "status=$(cat "$HOME/.pixcode/server/run/status.json" 2>/dev/null | tr -d "\\n")"',
    ].join("; "),
  );
  const line = (key: string) =>
    result.stdout
      .split("\n")
      .find((value) => value.startsWith(`${key}=`))
      ?.slice(key.length + 1)
      .trim() ?? "";
  const parse = (value: string): Record<string, unknown> | null => {
    try {
      return value ? (JSON.parse(value) as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  };
  const lock = parse(line("lock"));
  const status = parse(line("status"));
  return {
    alive: Number.parseInt(line("alive"), 10),
    supervisorPid: typeof lock?.pid === "number" ? lock.pid : null,
    corePid: typeof status?.pid === "number" ? status.pid : null,
    state: typeof status?.state === "string" ? status.state : null,
  };
}

/**
 * The number of current user SSH sessions that are still alive on the remote end except this detection: Each SSH connection corresponds to a user-mode sshd (or sshd-session) process.
 * The probe itself is `$PPID`. runSSHCommand creates and closes a connection each time and is not counted in subsequent readings.
 */
async function countOtherSSHSessions(config: SSHConnectionConfig): Promise<number> {
  const result = await runSSHCommand(
    config,
    'me=$(id -u); n=0; for d in /proc/[0-9]*; do [ "${d#/proc/}" = "$PPID" ] && continue; [ "$(stat -c %u "$d" 2>/dev/null)" = "$me" ] || continue; case "$(cat "$d/comm" 2>/dev/null)" in sshd|sshd-session) n=$((n+1));; esac; done; echo "sessions=$n"',
  );
  const match = /sessions=(\d+)/u.exec(result.stdout);
  if (!match)
    throw new Error(
      `${CASE_MARKER}: Failed to read the remote SSH session count: ${result.stdout}`,
    );
  return Number.parseInt(match[1]!, 10);
}

/**
 * Directly execute the same `running-tasks --json` as the Host on the remote end as a comparison evidence to confirm the task list segment of the pop-up window.
 * Supervisor only knows the inventory from the Core heartbeat (once every 10 seconds), and outputs `null` before the first heartbeat after the Core is ready.
 */
async function readRemoteRunningTasksOutput(config: SSHConnectionConfig): Promise<string> {
  const result = await runSSHCommand(
    config,
    '"$HOME/.pixcode/server/bin/pixcode" running-tasks --json --server-root "$HOME/.pixcode/server"',
  );
  return `exit=${result.code} ${result.stdout.trim()}`;
}

async function openStopMenuItem(sourceId: string) {
  // Device-card menu labels and toast copy below are zh-CN locale text.
  await $(`[data-source-server-card="${sourceId}"] button[aria-label="更多"]`).click();
  const item = $('[role="menu"] [data-source-server-lifecycle-action="stop"]');
  await item.waitForDisplayed({
    timeout: 15_000,
    timeoutMsg: `${CASE_MARKER}: Missing Stop remote service`,
  });
  return item;
}

async function setTheme(theme: "light" | "dark"): Promise<void> {
  await browser.execute((color) => {
    (
      window as Window & { __testActions?: { setTheme(theme: string): void } }
    ).__testActions?.setTheme(color);
  }, theme);
  await browser.executeAsync((done) =>
    requestAnimationFrame(() => requestAnimationFrame(() => done())),
  );
}

/** Screenshots of dark and light themes for manual review of the legibility of destructive menu items and confirmation pop-ups; return to light color after completion. */
async function captureThemeScreenshots(name: string): Promise<void> {
  const root = process.env.PIXCODE_E2E_ARTIFACT_DIR?.trim();
  if (!root) return;
  const dir = resolve(root, "r3-stop-remote-service");
  await mkdir(dir, { recursive: true });
  for (const theme of ["light", "dark"] as const) {
    await setTheme(theme);
    await browser.saveScreenshot(resolve(dir, `${name}-${theme}.png`));
  }
  await setTheme("light");
}

function stopDialog() {
  return $('[role="dialog"][data-confirm-intent="source-server-stop"]');
}

async function setWindowSize(size: readonly [number, number]): Promise<void> {
  await browser.electron.execute((electron, [width, height]) => {
    electron.BrowserWindow.getAllWindows()
      .find((window) => !window.isDestroyed())
      ?.setSize(width, height);
  }, size);
  await browser.executeAsync((done) =>
    requestAnimationFrame(() => requestAnimationFrame(() => done())),
  );
}

interface ConfirmOverflowProbe {
  overflowY: string;
  /** If the content in the description area is higher than the visual height, vertical scrolling will occur. */
  scrollable: boolean;
  /** Long paths cannot spread the description area horizontally. */
  horizontalOverflow: boolean;
  /** The confirmation button remains in the viewport when the description area is scrolled. */
  footerInViewport: boolean;
}

/**
 * RDLC #05: The confirmation pop-up window is screenshotted under the dark and light theme × wide/narrow window (minimum window 480×640), so that the manual review task list can be read.
 * The real list is usually very short. Under a narrow window, a synthetic long list is added to the description area (only used for layout detection and removed after taking a screenshot).
 * Assert that the description area scrolls vertically, that long paths do not overflow horizontally, that the button is still within the viewport, and that it can be scrolled by taking a screenshot for review.
 */
async function probeConfirmDialogLayouts(): Promise<ConfirmOverflowProbe> {
  const root = process.env.PIXCODE_E2E_ARTIFACT_DIR?.trim();
  const dir = root ? resolve(root, "r3-stop-remote-service") : undefined;
  if (dir) await mkdir(dir, { recursive: true });
  const capture = async (name: string) => {
    for (const theme of ["light", "dark"] as const) {
      await setTheme(theme);
      if (dir) await browser.saveScreenshot(resolve(dir, `${name}-${theme}.png`));
    }
  };
  const original = await browser.electron.execute((electron) => {
    const size = electron.BrowserWindow.getAllWindows()
      .find((window) => !window.isDestroyed())
      ?.getSize();
    return size ? ([size[0]!, size[1]!] as const) : null;
  });
  if (!original) throw new Error(`${CASE_MARKER}: Failed to read the window size`);
  try {
    await capture("confirm-wide");
    await setWindowSize([480, 640]);
    await capture("confirm-narrow");
    const probe = await browser.execute((confirmTestId) => {
      const dialog = document.querySelector(
        '[role="dialog"][data-confirm-intent="source-server-stop"]',
      );
      const description = dialog?.querySelector<HTMLElement>('[data-slot="dialog-description"]');
      const confirm = dialog?.querySelector<HTMLElement>(`[data-testid="${confirmTestId}"]`);
      if (!description || !confirm) return null;
      const synthetic = document.createElement("span");
      synthetic.setAttribute("data-e2e-synthetic-task-list", "");
      synthetic.textContent = `\n${Array.from(
        { length: 40 },
        (_, index) =>
          `synthetic-session-${index} — /home/dev/projects/a-very-long-workspace-directory-name-without-spaces-${index}`,
      ).join("\n")}`;
      description.append(synthetic);
      return {
        overflowY: getComputedStyle(description).overflowY,
        scrollable: description.scrollHeight > description.clientHeight,
        horizontalOverflow: description.scrollWidth > description.clientWidth,
        footerInViewport: confirm.getBoundingClientRect().bottom <= window.innerHeight,
      };
    }, TID_CONFIRM_DIALOG_CONFIRM);
    if (!probe)
      throw new Error(
        `${CASE_MARKER}: Confirmation dialog is missing the description or confirm button`,
      );
    await capture("confirm-narrow-long-list");
    await browser.execute(() => {
      document.querySelector("[data-e2e-synthetic-task-list]")?.remove();
    });
    return probe;
  } finally {
    await setWindowSize(original);
    await setTheme("light");
  }
}

describe(`${CASE_MARKER}: stop remote service from the device card`, () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it('R3A-BLD-10 Stop the remote service from the device card "More": the process exits, remains unconnected and is not automatically pulled up, and can be restored by reconnecting', async function () {
    this.timeout(15 * 60_000);
    const config = readSSHRuntimeConfig(CASE_MARKER);
    await prepareV4ConversationE2E({ skipProvider: true });
    const hosts = await readHostProcesses();
    const [workspacePath] = config.workspacePaths;
    const facts: Record<string, unknown> = {};
    // The native runner creates a new dedicated container each time; the baseline only excludes sessions opened by the developer himself.
    const sshSessionsBaseline = await countOtherSSHSessions(config);
    facts.sshSessionsBaseline = sshSessionsBaseline;

    const project = await connectSSHWorkspace({ config, caseMarker: CASE_MARKER, workspacePath });
    const sourceId = parseRemoteWorkspaceIdentity(project.workspaceIdentity!)?.sourceServerId;
    if (!sourceId) throw new Error(`${CASE_MARKER}: First connection is missing device identity`);
    const running = await readRemoteDaemon(config);
    expect(running.state).toBe("ready");
    expect(running.alive).toBeGreaterThanOrEqual(2);
    facts.running = running;
    // The machine holds the session while online, proving that the "Return to Baseline after Stop" reading below is not a null assertion.
    const sshSessionsOnline = await countOtherSSHSessions(config);
    expect(sshSessionsOnline).toBeGreaterThan(sshSessionsBaseline);
    facts.sshSessionsOnline = sshSessionsOnline;

    await openRemoteDevicesSettings();
    await waitForDeviceStatus(sourceId, "online", CASE_MARKER);

    // 1. The focus of danger confirmation is canceled by default and is not executed when pressing Enter: the remote service remains running and the device is still online.
    const item = await openStopMenuItem(sourceId);
    expect(await item.getAttribute("data-disabled")).toBeNull();
    expect(await item.getAttribute("data-variant")).toBe("destructive");
    facts.remoteRunningTasksBeforeFirstConfirm = await readRemoteRunningTasksOutput(config);
    await item.click();
    await stopDialog().waitForDisplayed({ timeout: 15_000 });
    // RDLC #05: Read the running tasks first and then confirm. The description includes an interruption description and a task list segment (the remote end that has just started may not have reported the list yet.
    // At this time, the display device is not provided), the impact of other computers, and the next startup prompt when only stop and start automatic reconnection is turned on (default).
    const confirmText = await stopDialog().getText();
    expect(confirmText).toMatch(/中断此设备上所有运行中的任务|interrupts all running tasks/u);
    expect(confirmText).toMatch(
      /此设备当前没有运行中的任务|设备未提供任务清单|No tasks are running|didn't provide a task list/u,
    );
    expect(confirmText).toMatch(/其他电脑上的 PixCode|PixCode on another computer/u);
    expect(confirmText).toMatch(
      /下次打开 PixCode 时会重新启动远端服务|next time you open PixCode/u,
    );
    facts.confirmText = confirmText;
    const focused = await browser.execute(() => document.activeElement?.textContent ?? "");
    expect(["取消", "Cancel"].some((label) => focused.includes(label))).toBe(true);
    await browser.keys("Enter");
    await stopDialog().waitForDisplayed({ reverse: true, timeout: 15_000 });
    await waitForDeviceStatus(sourceId, "online", CASE_MARKER);
    expect((await readRemoteDaemon(config)).supervisorPid).toBe(running.supervisorPid);

    // 2. Confirm the stop: Supervisor and Core exit, the lock is released, and the device shows that it is not connected.
    // First wait for the remote end to report the list (output [] after the first Core heartbeat), and then open the confirmation: at this time, the task list segment must be "No running tasks".
    // Prove that the device card read the real list, rather than treating the read failure as a result.
    let remoteRunningTasks = "";
    await browser.waitUntil(
      async () => {
        remoteRunningTasks = await readRemoteRunningTasksOutput(config);
        return remoteRunningTasks === "exit=0 []";
      },
      {
        timeout: 60_000,
        interval: 2_000,
        timeoutMsg: `${CASE_MARKER}: Remote did not report its running-task list; latest=${remoteRunningTasks}`,
      },
    );
    const confirmItem = await openStopMenuItem(sourceId);
    await captureThemeScreenshots("menu");
    await confirmItem.click();
    await stopDialog().waitForDisplayed({ timeout: 15_000 });
    const reportedConfirmText = await stopDialog().getText();
    expect(reportedConfirmText).toMatch(/此设备当前没有运行中的任务|No tasks are running/u);
    expect(reportedConfirmText).not.toMatch(/设备未提供任务清单|didn't provide a task list/u);
    facts.reportedConfirmText = reportedConfirmText;
    const overflowProbe = await probeConfirmDialogLayouts();
    expect(overflowProbe).toEqual({
      overflowY: "auto",
      scrollable: true,
      horizontalOverflow: false,
      footerInViewport: true,
    });
    facts.confirmOverflowProbe = overflowProbe;
    await clickTestIdByDom(TID_CONFIRM_DIALOG_CONFIRM, { timeout: 15_000 });
    // The host disconnects first and then performs remote stop: the device card becomes unconnected earlier than the stop is completed, and the completion is subject to the success prompt.
    await waitForDeviceStatus(sourceId, "offline", CASE_MARKER, 90_000);
    let toasts: string[] = [];
    await browser.waitUntil(
      async () => {
        toasts = await getToastMessages();
        return toasts.some(
          (message) => message.includes("已停止") || message.includes("Stopped the remote service"),
        );
      },
      {
        timeout: 60_000,
        timeoutMsg: `${CASE_MARKER}: No stop-success toast; latest=${JSON.stringify(toasts)}`,
      },
    );
    const stopped = await readRemoteDaemon(config);
    expect(stopped.alive).toBe(0);
    expect(stopped.supervisorPid).toBeNull();
    expect(stopped.state).toBe("stopped");
    facts.stopped = stopped;
    // After stopping, the machine is no longer connected to the device: all SSH sessions used by the disconnect and stop commands are released, leaving only the baseline.
    // There is a slight delay when sshd exits, waiting for the reading to return to the baseline; after the timeout, expect will report the last reading.
    let sshSessionsAfterStop = -1;
    await browser
      .waitUntil(
        async () => {
          sshSessionsAfterStop = await countOtherSSHSessions(config);
          return sshSessionsAfterStop === sshSessionsBaseline;
        },
        { timeout: 15_000, interval: 1_000 },
      )
      .catch(() => undefined);
    expect(sshSessionsAfterStop).toBe(sshSessionsBaseline);
    facts.sshSessionsAfterStop = sshSessionsAfterStop;

    // 3. Wait for an automatic retry cycle: the machine will not restart the remote service, and the device is still not connected.
    await browser.pause(AUTOMATIC_RETRY_CYCLE_MS);
    const afterRetryCycle = await readRemoteDaemon(config);
    expect(afterRetryCycle.alive).toBe(0);
    expect(afterRetryCycle.supervisorPid).toBeNull();
    await waitForDeviceStatus(sourceId, "offline", CASE_MARKER, 5_000);
    facts.afterRetryCycle = afterRetryCycle;

    // 4. Click "Connect" again to start the remote service as usual: the new Supervisor/Core is ready and the device returns to connected.
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 15_000 });
    await connectRemoteSourceFromSettings(sourceId, CASE_MARKER);
    await waitForDeviceStatus(sourceId, "online", CASE_MARKER, 120_000);
    // The settings page connection remains in device management (RDUX-27); wait until the wizard is actually closed to avoid late navigation affecting subsequent assertions.
    expect(await waitForSSHDirectoryStep(CASE_MARKER)).toBe("closed");
    const restarted = await readRemoteDaemon(config);
    expect(restarted.state).toBe("ready");
    expect(restarted.alive).toBeGreaterThanOrEqual(2);
    expect(restarted.supervisorPid).not.toBe(running.supervisorPid);
    expect(restarted.corePid).not.toBe(running.corePid);
    facts.restarted = restarted;
    expect(await readHostProcesses()).toEqual(hosts);

    await mkdir(artifactDir, { recursive: true });
    await writeFile(
      resolve(artifactDir, "stop-remote-service.json"),
      JSON.stringify(facts, null, 2),
    );
  });
});
