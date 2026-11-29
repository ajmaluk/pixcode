import { mkdir, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseRemoteWorkspaceIdentity } from "@pixcode/shared";
import { TID_SSH_DIALOG, TID_SSH_ERROR } from "@pixcode/shared/test-ids";
import {
  countRemoteWorkspaceUnresponsiveFailures,
  readConnectRemoteFailures,
} from "#e2e/helpers/connect-remote-error-log";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import {
  execInRemoteContainer,
  readRemoteDockerContainer,
  writeRemoteContainerFile,
} from "#e2e/helpers/remote-docker-target";
import {
  disconnectRemoteSource,
  requestRemoteProjectConnection,
} from "#e2e/helpers/remote-project-actions";
import { installAndStartRemoteDaemon } from "#e2e/helpers/remote-restart-stale-daemon";
import {
  clickLastEnabledSSHDialogButton,
  connectSSHWorkspace,
  fillSSHPasswordSettings,
  openSSHRemoteDialog,
  openSSHSourceDirectory,
  readSSHRuntimeConfig,
  selectSSHRemoteDirectory,
  waitForRemoteTab,
  waitForSSHDirectoryStep,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// Real SSH verification (native Docker runner) of ZCT-2113660144497782784: Remote reading of project directory is stuck, and each stuck call is actually occupied
// A libuv thread of Core (Node has 4 by default, and file calls cannot be canceled). Before the repair, the thread pool was full after retrying the stuck project several times, and all the problems on the same device
// File operations no longer return: other projects cannot be opened, the sidebar is always "connecting", and new tasks keep spinning. After the repair, calls that did not return the same path were reused.
// Check the home directory for 30 seconds and press "Inaccessible" to return; other projects can be opened as usual, and stuck projects can be reopened after remote recovery.
const MARKER = "E2E_REMOTE_WORKSPACE_FOLDER_THREAD_EXHAUSTION_SSH";
const HANG_DIR = "/home/dev/e2e-exhaust-hang";
const OK_DIR = "/home/dev/e2e-exhaust-ok";
const LATE_DIR = "/home/dev/e2e-exhaust-late";
const HANG_FLAG = "/home/dev/.e2e-exhaust-hang-on";
const HANG_FIFO = "/home/dev/.e2e-exhaust-hang.fifo";
const SEAM_SCRIPT = "/home/dev/.e2e-exhaust-seam.cjs";
const HUNG_ATTEMPTS = 4;
const DEADLINE_MS = 30_000;
const desktopRoot = process.cwd();
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ??
    ".e2e-artifacts/remote-workspace-folder-thread-exhaustion-ssh",
);

// When the marked file exists, Core checks the readdir of HANG_DIR/. (admission detection) and the stat of HANG_DIR (home directory check) first.
// The FIFO on the write side calls open(): This will actually block a thread in the libuv thread pool, which is consistent with the remote end waiting for authorization and the network disk not responding.
// On recovery, the test opens the FIFO write side, releases the pending call, and then performs the real file call. Only affects the server-core process.
const SEAM = `if (/server-core\\.js$/.test(process.argv[1] || "")) {
  const fs = require("node:fs");
  const fsp = require("node:fs/promises");
  const flag = ${JSON.stringify(HANG_FLAG)};
  const fifo = ${JSON.stringify(HANG_FIFO)};
  const gate = (name, matches) => {
    const original = fsp[name];
    fsp[name] = function (path, ...rest) {
      if (matches(String(path)) && fs.existsSync(flag)) {
        return fsp.open(fifo, "r").then(async (handle) => {
          await handle.close();
          return original.call(this, path, ...rest);
        });
      }
      return original.call(this, path, ...rest);
    };
  };
  gate("readdir", (path) => path === ${JSON.stringify(`${HANG_DIR}/.`)});
  gate("stat", (path) => path === ${JSON.stringify(HANG_DIR)});
  require("node:module").syncBuiltinESMExports();
}
`;

/** Wait until this connection ends with "Directory No Response": New connections and retries on existing connections take different paths, and are judged based on the increase in the number of failures. */
async function waitForUnresponsiveFailure(before: number, label: string): Promise<void> {
  await browser.waitUntil(async () => (await countRemoteWorkspaceUnresponsiveFailures()) > before, {
    timeout: DEADLINE_MS + 45_000,
    interval: 500,
    timeoutMsg: `${MARKER}: ${label} did not end with an unresponsive directory`,
  });
}

async function clickDialogRetry(): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute((errorTestId) => {
        const button = Array.from(
          document.querySelectorAll<HTMLButtonElement>(`[data-testid="${errorTestId}"] button`),
        ).find((item) => /^(重试|Retry)$/u.test(item.innerText.trim()) && !item.disabled);
        button?.click();
        return Boolean(button);
      }, TID_SSH_ERROR),
    { timeout: 30_000, timeoutMsg: `${MARKER}: Error block has no enabled retry button` },
  );
}

async function closeDialog(): Promise<void> {
  const dialog = $(`[data-testid="${TID_SSH_DIALOG}"]`);
  if (!(await dialog.isDisplayed())) return;
  await browser.keys("Escape");
  await dialog.waitForDisplayed({ reverse: true, timeout: 15_000 });
}

/** Add an item to the same device: Enter the directory selection from the registered device when the wizard is closed. */
async function addProjectOnSameDevice(
  config: ReturnType<typeof readSSHRuntimeConfig>,
  workspacePath: string,
) {
  await openSSHRemoteDialog(MARKER);
  await fillSSHPasswordSettings(config);
  await clickLastEnabledSSHDialogButton(MARKER);
  if ((await waitForSSHDirectoryStep(MARKER)) === "closed")
    await openSSHSourceDirectory(config, MARKER);
  await selectSSHRemoteDirectory(workspacePath, MARKER);
  return waitForRemoteTab({ caseMarker: MARKER, expectedPath: workspacePath });
}

function projectRowSelector(identity: string): string {
  return `[data-project-workspace-identity=${JSON.stringify(identity)}]`;
}

async function readProjectRow(identity: string) {
  return browser.execute((selector) => {
    const row = document.querySelector<HTMLElement>(selector);
    return {
      exists: Boolean(row),
      primaryRootStatus: row?.dataset.primaryRootStatus ?? null,
      connectionState: row?.dataset.connectionState ?? null,
      statusLabel:
        row?.querySelector<HTMLElement>('[data-testid="project-status-label"]')?.innerText.trim() ??
        null,
      createTaskDisabled:
        row?.querySelector<HTMLButtonElement>('[data-testid="virtual-project-create-task"]')
          ?.disabled ?? null,
    };
  }, projectRowSelector(identity));
}

async function releaseHungCalls(container: string): Promise<void> {
  await execInRemoteContainer(container, ["rm", "-f", HANG_FLAG]);
  // Open the writing end and release all open() calls blocked on the reading end; when there is no reading end, timeout ends the writing end waiting.
  await execInRemoteContainer(container, [
    "sh",
    "-c",
    `for i in $(seq 1 40); do timeout 0.2 sh -c ': > ${HANG_FIFO}' 2>/dev/null; done; true`,
  ]);
}

describe(`${MARKER}: a stuck remote directory must not exhaust the Core thread pool`, () => {
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(
      resolve(artifactDir, "workspace-folder-thread-exhaustion.json"),
      JSON.stringify(facts, null, 2),
    );
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("After repeatedly retrying the stuck project, other projects on the same device can be opened as usual, and the sidebar is marked as inaccessible. It can be reopened after recovery.", async function () {
    this.timeout(25 * 60_000);
    const config = readSSHRuntimeConfig(MARKER);
    const container = readRemoteDockerContainer(MARKER);
    const appVersion = (
      JSON.parse(readFileSync(resolve(desktopRoot, "../../package.json"), "utf8")) as {
        version: string;
      }
    ).version;
    await prepareV4ConversationE2E({ skipProvider: true });
    await execInRemoteContainer(container, ["mkdir", "-p", HANG_DIR, OK_DIR]);
    await execInRemoteContainer(container, [
      "sh",
      "-c",
      `rm -f ${HANG_FIFO} && mkfifo ${HANG_FIFO}`,
    ]);
    await writeRemoteContainerFile(container, SEAM_SCRIPT, SEAM);
    await installAndStartRemoteDaemon(
      container,
      { user: "dev", home: "/home/dev" },
      { desktopRoot, appVersion, nodeOptions: `--require=${SEAM_SCRIPT}` },
    );

    // 1. Seam is not enabled: Two projects are built on the same device; the stuck project is last opened and remains the current tab.
    const ok = await connectSSHWorkspace({ config, caseMarker: MARKER, workspacePath: OK_DIR });
    const hung = await addProjectOnSameDevice(config, HANG_DIR);
    const hungIdentity = hung.workspaceIdentity!;
    const okIdentity = ok.workspaceIdentity!;
    const sourceServerId = parseRemoteWorkspaceIdentity(hungIdentity)?.sourceServerId;
    if (!sourceServerId) throw new Error(`${MARKER}: Project identity has no sourceServerId`);
    expect(parseRemoteWorkspaceIdentity(okIdentity)?.sourceServerId).toBe(sourceServerId);
    await disconnectRemoteSource(sourceServerId, MARKER, {
      workspaceIdentities: [hungIdentity, okIdentity],
    });

    // 2. After enabling seam, open the stuck project repeatedly: no response will be reported after 30 seconds each time, and the device will remain online.
    //    The first time is to connect from the project row; after that, enter the original wizard from the banner of the project tab and try again, which is consistent with the user's repeated clicks.
    await execInRemoteContainer(container, ["touch", HANG_FLAG]);
    const attempts: number[] = [];
    for (let attempt = 1; attempt <= HUNG_ATTEMPTS; attempt++) {
      const before = await countRemoteWorkspaceUnresponsiveFailures();
      const startedAt = Date.now();
      if (attempt === 1) {
        await requestRemoteProjectConnection(hungIdentity, MARKER);
      } else {
        if (!(await $(`[data-testid="${TID_SSH_DIALOG}"]`).isDisplayed())) {
          // The banner belongs to the current tab (stuck project); "Reconnect" hands the failed project to the wizard, and Retry in the wizard reads the project directory.
          const banner = $('[data-testid="remote-conversation-banner"]');
          await banner.waitForDisplayed({
            timeout: 30_000,
            timeoutMsg: `${MARKER}: No disconnect banner appeared`,
          });
          await banner
            .$('.//button[normalize-space(.)="重新连接" or normalize-space(.)="Reconnect"]')
            .click();
          await $(`[data-testid="${TID_SSH_DIALOG}"]`).waitForDisplayed({ timeout: 30_000 });
        }
        await clickDialogRetry();
      }
      await waitForUnresponsiveFailure(before, `stuck project connection attempt ${attempt}`);
      attempts.push(Date.now() - startedAt);
    }
    // Press R8 every time to end at the deadline instead of failing immediately or hanging forever.
    facts.hungAttemptElapsedMs = attempts;
    expect(attempts.every((elapsedMs) => elapsedMs >= DEADLINE_MS - 1_000)).toBe(true);
    await browser.saveScreenshot(resolve(artifactDir, "hung-attempts.png"));
    await closeDialog();

    // 3. Adding new projects to the same device: the directory selector reads the directory and the project admission is completed as usual.
    //    Before repair: The thread pool is full of stuck calls, reading the directory will no longer return, and new projects cannot be opened.
    await execInRemoteContainer(container, ["mkdir", "-p", LATE_DIR]);
    const lateFailuresBefore = (await readConnectRemoteFailures()).length;
    const lateUnresponsiveBefore = await countRemoteWorkspaceUnresponsiveFailures();
    try {
      const late = await addProjectOnSameDevice(config, LATE_DIR);
      facts.lateProject = {
        workspaceIdentity: late.workspaceIdentity,
        remoteSessionId: late.remoteSessionId,
      };
    } finally {
      facts.lateFailures = (await readConnectRemoteFailures()).slice(lateFailuresBefore);
      facts.lateUnresponsive =
        (await countRemoteWorkspaceUnresponsiveFailures()) - lateUnresponsiveBefore;
      await browser.saveScreenshot(resolve(artifactDir, "late-project.png"));
    }
    expect(facts.lateFailures).toEqual([]);
    expect(facts.lateUnresponsive).toBe(0);

    // 4. The sidebar is no longer always "Connecting": stuck projects are marked as inaccessible and new creation is disabled, while other projects are available normally.
    let rows:
      | {
          hung: Awaited<ReturnType<typeof readProjectRow>>;
          ok: Awaited<ReturnType<typeof readProjectRow>>;
        }
      | undefined;
    try {
      await browser.waitUntil(
        async () => {
          rows = { hung: await readProjectRow(hungIdentity), ok: await readProjectRow(okIdentity) };
          return (
            rows.hung.primaryRootStatus === "unavailable" &&
            rows.hung.createTaskDisabled === true &&
            rows.ok.primaryRootStatus === "available" &&
            rows.ok.statusLabel === null
          );
        },
        { timeout: DEADLINE_MS + 45_000, interval: 1000 },
      );
    } finally {
      facts.sidebarRows = rows ?? null;
    }
    await browser.saveScreenshot(resolve(artifactDir, "sidebar-unavailable.png"));

    // 5. Remote recovery: Release pending calls; the sidebar is re-read when the user switches back to the window (focus refresh), and stuck items can be restored.
    //    You can enter the project by creating a new task in the sidebar (prepareSession, review of the home directory, and project admission are all completed).
    await releaseHungCalls(container);
    await browser.waitUntil(
      async () => {
        await browser.execute(() => window.dispatchEvent(new Event("focus")));
        return (await readProjectRow(hungIdentity)).primaryRootStatus === "available";
      },
      {
        timeout: 60_000,
        interval: 2000,
        timeoutMsg: `${MARKER}: Main directory was still unavailable after recovery`,
      },
    );
    await startDraftFromProject(HANG_DIR, { workspaceIdentity: hungIdentity });
    const restored = await waitForRemoteTab({
      caseMarker: MARKER,
      expectedIdentity: hungIdentity,
      expectedPath: HANG_DIR,
      timeoutMs: 120_000,
    });
    facts.hungRestored = { remoteSessionId: restored.remoteSessionId };
    expect(restored.remoteSessionId).toBeTruthy();
    await browser.saveScreenshot(resolve(artifactDir, "restored.png"));
  });
});
