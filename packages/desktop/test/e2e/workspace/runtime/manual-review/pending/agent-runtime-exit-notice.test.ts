// After the background runtime (app-server) exits unexpectedly, a reason banner is given at the bottom of the session (docs/ui/agent-runtime-exit-notice.md).
// The reproduction method is the same as the user site: directly SIGKILL the app-server child process. Only press /proc to locate the E2E process on Linux.
// Run:PIXCODE_E2E_MANUAL_REVIEW=1 pnpm --filter @pixcode/desktop test:e2e -- \
//   --spec './test/e2e/workspace/runtime/manual-review/pending/agent-runtime-exit-notice.test.ts'
// ARE-02 borrows the playback fixture of the v4 background work case to generate a background Bash, and uses prlimit to prevent the Host from creating child processes temporarily; it needs to be set up separately
//   E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json,\
//     packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-v4-background-work.json
// ARE-02 is skipped when not set.
import { execFileSync } from "node:child_process";
import { readdir, readFile, readlink } from "node:fs/promises";
import { TID_V4_BACKGROUND_WORK_ITEM, TID_V4_RETRY_SUBSCRIBE } from "@pixcode/shared/test-ids";
import { prepareConversationE2E, sendPrompt } from "#e2e/helpers/conversation-session";
import {
  approveV4Permission,
  getV4BackgroundWorks,
  openV4ComposerRunningBackgroundWorks,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4PermissionDialog,
} from "#e2e/helpers/v4-conversation";

/**
 * The app-server process of this E2E workspace: the command line contains app-server (or has been renamed pixcode-cli), cwd is in this isolation
 * Under the workspace of HOME.
 * Not judged by the environment variable HOME: the HOME given to the agent by the Host is not necessarily the E2E HOME. plugin-workspace swim lane exclusion.
 */
async function findE2EAppServerPids(homeDir: string): Promise<number[]> {
  const pids: number[] = [];
  for (const entry of await readdir("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      const cmdline = (await readFile(`/proc/${entry}/cmdline`, "utf8")).split("\0");
      // After CLI is started, change the process title to pixcode-cli, which will overwrite cmdline; both forms must be recognized.
      if (!cmdline.includes("app-server") && !cmdline[0]?.startsWith("pixcode-cli")) continue;
      const cwd = await readlink(`/proc/${entry}/cwd`);
      if (cwd.startsWith(`${homeDir}/`) && !cwd.includes("/.pixcode/")) pids.push(Number(entry));
    } catch {
      // Process exited during scan or is unreadable: skipped.
    }
  }
  return pids;
}

async function describeAppServers(): Promise<string> {
  const rows: string[] = [];
  for (const entry of await readdir("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      const cmdline = (await readFile(`/proc/${entry}/cmdline`, "utf8")).split("\0");
      if (!cmdline.some((arg) => arg.includes("app-server"))) continue;
      const home = (await readFile(`/proc/${entry}/environ`, "utf8"))
        .split("\0")
        .find((line) => line.startsWith("HOME="));
      rows.push(`${entry} ${cmdline.slice(0, 4).join(" ")} ${home ?? ""}`);
    } catch {
      // jump over
    }
  }
  return rows.join("; ") || "none";
}

/**
 * Make the Host process temporarily unable to create child processes (RLIMIT_NPROC soft limit is pressed to 1, fork returns EAGAIN), simulating system resource exhaustion
 * Failed to re-start the runtime: If spawn fails, there will be no available, and the pane will enter a subscription error state after three automatic reconnections.
 * Only change the soft limit of this process; return to the recovery function.
 */
function blockHostSpawns(hostPid: number): () => void {
  const pid = String(hostPid);
  const [soft] = execFileSync("prlimit", [
    "--pid",
    pid,
    "--nproc",
    "--output",
    "SOFT",
    "--noheadings",
  ])
    .toString()
    .trim()
    .split(/\s+/);
  execFileSync("prlimit", ["--pid", pid, "--nproc=1:"]);
  return () => execFileSync("prlimit", ["--pid", pid, `--nproc=${soft}:`]);
}

async function readParentPid(pid: number): Promise<number> {
  const status = await readFile(`/proc/${pid}/status`, "utf8");
  const ppid = Number(status.match(/^PPid:\s+(\d+)/m)?.[1]);
  if (!Number.isInteger(ppid) || ppid <= 1)
    throw new Error(`Could not read the parent process of app-server ${pid}`);
  return ppid;
}

function readBackgroundWorkElapsed(workId: string): Promise<string | null> {
  return browser.execute(
    (selector) =>
      document.querySelector<HTMLElement>(`${selector} .tabular-nums`)?.textContent ?? null,
    `[data-testid="${TID_V4_BACKGROUND_WORK_ITEM}-${workId}"]`,
  );
}

describe("Background runtime unexpected exit prompt", () => {
  before(function () {
    if (process.platform !== "linux") this.skip();
  });

  it("ARE-01 SIGKILL app-server A general reason banner appears at the bottom of the session and can be closed.", async function () {
    this.timeout(180_000);
    const homeDir = process.env.PIXCODE_E2E_HOME_DIR;
    if (!homeDir) throw new Error("Missing PIXCODE_E2E_HOME_DIR");
    // Send a message to let the workspace confirm to pull up the runtime (the provider points to an unreachable placeholder address, it doesn't matter if the request fails this round).
    await prepareConversationE2E();
    await sendPrompt("E2E_ARE01 start the runtime");

    let pids: number[] = [];
    try {
      await browser.waitUntil(
        async () => {
          pids = await findE2EAppServerPids(homeDir);
          return pids.length > 0;
        },
        { timeout: 60_000 },
      );
    } catch {
      throw new Error(
        `The workspace did not start app-server (HOME=${homeDir})：${await describeAppServers()}`,
      );
    }
    expect(await $('[data-testid="agent-runtime-exit-banner"]').isExisting()).toBe(false);

    for (const pid of pids) process.kill(pid, "SIGKILL");

    const banner = $('[data-testid="agent-runtime-exit-banner"]');
    await banner.waitForDisplayed({
      timeout: 30_000,
      timeoutMsg: "No banner appeared after app-server was killed",
    });
    if (process.env.PIXCODE_E2E_ARE_SCREENSHOT) {
      await browser.saveScreenshot(process.env.PIXCODE_E2E_ARE_SCREENSHOT);
    }
    // Linux's SIGKILL is not a decidable out-of-memory signature and is a general-purpose signature.
    expect(await banner.getAttribute("data-exit-cause")).toBe("unknown");
    expect(await banner.getText()).toMatch(
      // zh-CN locale copy: the banner and dismiss matchers accept the localized zh-CN text.
      /后台运行时异常退出|background runtime exited unexpectedly/,
    );

    // The panel will automatically reconnect and start a new process; the banner will remain until the user closes it.
    await browser.waitUntil(async () => (await findE2EAppServerPids(homeDir)).length > 0, {
      timeout: 60_000,
      timeoutMsg: "Automatic reconnect did not start a new app-server",
    });
    for (const button of await banner.$$("button")) {
      if (/关闭|Dismiss/.test(await button.getText())) {
        await button.click();
        break;
      }
    }
    await banner.waitForDisplayed({ reverse: true, timeout: 10_000 });
  });

  it("ARE-02 When reconnection fails, the reason banner is retained with the error panel; the timing of the background Bash in the capsule is frozen and the cancellation entrance is hidden.", async function () {
    if (!process.env.E2E_PROVIDER_REPLAY_FIXTURE_PATH?.includes("v4-background-work")) this.skip();
    this.timeout(240_000);
    const homeDir = process.env.PIXCODE_E2E_HOME_DIR;
    if (!homeDir) throw new Error("Missing PIXCODE_E2E_HOME_DIR");
    await prepareV4ConversationE2E({ resetDraftBeforeProvider: true });
    await sendV4Prompt("E2E_V4_BGWORK start a background task");
    try {
      await waitForV4PermissionDialog(15_000);
      await approveV4Permission();
    } catch {
      // By default, there is no permission pop-up window when Bash is released.
    }
    // The capsule's detail rows are only rendered after expansion: from the Composer entry directly to the expanded running detail.
    await openV4ComposerRunningBackgroundWorks(60_000);
    let workId = "";
    await browser.waitUntil(
      async () => {
        workId =
          (await getV4BackgroundWorks()).find((work) => work.status === "running")?.workId ?? "";
        return workId !== "";
      },
      { timeout: 30_000, timeoutMsg: "The running background Bash did not appear in the capsule" },
    );
    const cancel = $(`[data-testid="v4-background-work-cancel-${workId}"]`);
    await cancel.waitForExist({
      timeout: 10_000,
      timeoutMsg: "A cancel entry should be available while online",
    });

    const pids = await findE2EAppServerPids(homeDir);
    if (pids.length === 0)
      throw new Error(
        `Could not find the app-server for this workspace：${await describeAppServers()}`,
      );
    const hostPid = await readParentPid(pids[0]!);
    const restoreSpawns = blockHostSpawns(hostPid);
    try {
      for (const pid of pids) process.kill(pid, "SIGKILL");
      await $(`[data-testid="${TID_V4_RETRY_SUBSCRIBE}"]`).waitForDisplayed({
        timeout: 60_000,
        timeoutMsg:
          "The pane did not enter the subscription error state when the runtime could not start",
      });
      // The three items are independent of each other. After being collected together, they are asserted together. The regression of any item can be seen independently.
      const problems: string[] = [];
      // The error panel replaces the timeline; the reason banner remains in the pane.
      const bannerShown = await $('[data-testid="agent-runtime-exit-banner"]')
        .waitForDisplayed({ timeout: 10_000 })
        .then(
          () => true,
          () => false,
        );
      if (!bannerShown) problems.push("The reason banner disappeared after reconnect failed");
      if (process.env.PIXCODE_E2E_ARE_SCREENSHOT) {
        await browser.saveScreenshot(
          process.env.PIXCODE_E2E_ARE_SCREENSHOT.replace(/(\.png)?$/, "-errored.png"),
        );
      }
      // The capsule still shows the background Bash before disconnection, but the timing is stopped and the entrance is unhidden (the target execution no longer exists).
      const before = await readBackgroundWorkElapsed(workId);
      if (before === null)
        throw new Error(
          "In the error state, the capsule does not show the timer for this background Bash",
        );
      await browser.pause(2_500);
      const after = await readBackgroundWorkElapsed(workId);
      if (after !== before)
        problems.push(`The timer kept running while offline：${before} → ${after}`);
      if (await cancel.isExisting())
        problems.push("The cancel button is still shown while offline");
      expect(problems).toEqual([]);
    } finally {
      restoreSpawns();
    }

    // After stopping the intervention, use "Reconnect" in the error panel to resume, and the banner will remain until the user closes it.
    await $(`[data-testid="${TID_V4_RETRY_SUBSCRIBE}"]`).click();
    await $(`[data-testid="${TID_V4_RETRY_SUBSCRIBE}"]`).waitForExist({
      reverse: true,
      timeout: 60_000,
      timeoutMsg: "Still stuck on the error panel after manual reconnect",
    });
    await $('[data-testid="agent-runtime-exit-banner"]').waitForDisplayed({ timeout: 10_000 });
  });
});
