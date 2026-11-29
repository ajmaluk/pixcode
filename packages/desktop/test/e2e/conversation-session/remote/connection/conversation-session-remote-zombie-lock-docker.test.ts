import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import { TID_DOCKER_CONTAINER_INPUT, TID_REMOTE_KIND_DOCKER } from "@pixcode/shared/test-ids";
import { readLastConnectRemoteError } from "#e2e/helpers/connect-remote-error-log";
import { clearAppData, clickTestIdByDom } from "#e2e/helpers/desktop-app";
import {
  execInRemoteContainer,
  readRemoteDockerContainer,
} from "#e2e/helpers/remote-docker-target";
import {
  installAndStartRemoteDaemon,
  isRemotePidAlive,
  killRemoteDaemon,
  pointStaleDaemonFilesAt,
  readRemoteDaemonFiles,
  readRemoteProcessIdentity,
  spawnZombieProcess,
  type RemoteAccount,
} from "#e2e/helpers/remote-restart-stale-daemon";
import {
  clickLastEnabledSSHDialogButton,
  openRemoteProjectSelection,
  waitForSSHDirectoryStep,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// Real Docker transport verification (native Docker runner) for R3-ISSUE-034 (ZCT-2117275161536565248): Container PID 1
// When the child process is not recycled, the Supervisor and Core become zombies after abnormal death. /proc/<pid>/stat is still there and the starttime remains unchanged.
// The residual lock points to the zombie Supervisor (with the same identity), the ready snapshot points to the zombie Core, and the kill -0 of the probe determines survival and reuses the old port;
// After the handshake fails, Desktop executes serve --daemon. The new Supervisor must judge the zombie lock as stale and take over. Enter the directory selection.
// "daemon exited before ready (code=1)" cannot be reported. The PID 1 of the runner is sshd that will recycle the child process. The use case will not recycle the child process.
// sleep is the parent process of the zombie. The field shapes of locks and snapshots are the same as those of the real zombie Supervisor/Core.
const MARKER = "E2E_REMOTE_ZOMBIE_LOCK_DOCKER";
// Desktop's Docker transport is executed as the default user of the container, and this image is root.
const ROOT: RemoteAccount = { user: "root", home: "/root" };
const desktopRoot = process.cwd();
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/remote-zombie-lock-docker",
);

async function readProcessState(container: string, pid: number): Promise<string> {
  return (
    await execInRemoteContainer(
      container,
      ["sh", "-c", `awk '{print $3}' /proc/${pid}/stat 2>/dev/null || echo gone`],
      { user: "0" },
    )
  ).stdout.trim();
}

describe(`${MARKER}: Docker connection takes over a stale lock held by a zombie`, () => {
  const facts: Record<string, unknown> = {};
  let container: string | undefined;
  let zombiePid: number | undefined;

  after(async () => {
    // End the zombie's parent process, and the zombie is transferred to PID 1 (sshd) for recycling, leaving no subsequent use cases in the same container.
    if (container && zombiePid) {
      await execInRemoteContainer(
        container,
        ["sh", "-c", `kill -9 "$(awk '{print $4}' /proc/${zombiePid}/stat)" 2>/dev/null || true`],
        { user: "0" },
      ).catch(() => undefined);
    }
    await mkdir(artifactDir, { recursive: true });
    await writeFile(
      resolve(artifactDir, "remote-zombie-lock-docker.json"),
      JSON.stringify(facts, null, 2),
    );
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("When the lock holder and the core of the snapshot are both zombies, serve --daemon takes over the residual lock and enters the directory selection", async function () {
    this.timeout(15 * 60_000);
    container = readRemoteDockerContainer(MARKER);
    const appVersion = (
      JSON.parse(readFileSync(resolve(desktopRoot, "../../package.json"), "utf8")) as {
        version: string;
      }
    ).version;
    await prepareV4ConversationE2E({ skipProvider: true });

    await installAndStartRemoteDaemon(container, ROOT, { desktopRoot, appVersion });
    const beforeKill = await readRemoteDaemonFiles(container, ROOT);
    facts.beforeKill = beforeKill;
    expect(beforeKill.status).toMatchObject({ state: "ready" });

    await killRemoteDaemon(container, ROOT);
    zombiePid = await spawnZombieProcess(container, ROOT);
    const zombieIdentity = await readRemoteProcessIdentity(container, ROOT, zombiePid);
    await pointStaleDaemonFilesAt(container, ROOT, {
      lockPid: zombiePid,
      lockIdentity: zombieIdentity,
      statusPid: zombiePid,
    });
    const staleFiles = await readRemoteDaemonFiles(container, ROOT);
    facts.zombiePid = zombiePid;
    facts.zombieIdentity = zombieIdentity;
    facts.staleFiles = staleFiles;
    expect(await readProcessState(container, zombiePid)).toBe("Z");
    expect(staleFiles.lock).toMatchObject({ pid: zombiePid, processIdentity: zombieIdentity });
    expect(staleFiles.status).toMatchObject({ state: "ready", pid: zombiePid });
    // kill -0 is also successful against zombies: probe will reuse the old port in the snapshot, and will fall back to serve --daemon only after the handshake fails.
    expect(await isRemotePidAlive(container, ROOT, zombiePid)).toBe(true);

    await openRemoteProjectSelection();
    await clickTestIdByDom(TID_REMOTE_KIND_DOCKER, {
      timeout: 30_000,
      timeoutMsg: `${MARKER}: Could not select Docker transport`,
    });
    const input = $(`[data-testid="${TID_DOCKER_CONTAINER_INPUT}"]`);
    await input.waitForDisplayed({ timeout: 30_000 });
    await input.setValue(container);
    await clickLastEnabledSSHDialogButton(MARKER);
    let connectError: unknown;
    try {
      facts.flow = await waitForSSHDirectoryStep(MARKER);
    } catch (error) {
      connectError = error;
      facts.connectError = error instanceof Error ? error.message : String(error);
      facts.rawError = await readLastConnectRemoteError();
    }
    const afterConnect = await readRemoteDaemonFiles(container, ROOT);
    facts.afterConnect = afterConnect;
    facts.zombieStateAfterConnect = await readProcessState(container, zombiePid);
    if (connectError) throw connectError;

    expect(facts.flow).toBe("directory");
    expect(afterConnect.lock?.pid).not.toBe(zombiePid);
    expect(typeof afterConnect.lock?.processIdentity).toBe("string");
    expect(await isRemotePidAlive(container, ROOT, afterConnect.lock?.pid as number)).toBe(true);
    expect(afterConnect.status).toMatchObject({ state: "ready" });
    expect(afterConnect.status?.pid).not.toBe(zombiePid);
    // The takeover only replaces the lock file and does not touch the zombie and its parent process.
    expect(facts.zombieStateAfterConnect).toBe("Z");
  });
});
