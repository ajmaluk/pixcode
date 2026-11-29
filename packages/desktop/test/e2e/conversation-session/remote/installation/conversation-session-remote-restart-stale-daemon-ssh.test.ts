import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import { readLastConnectRemoteError } from "#e2e/helpers/connect-remote-error-log";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { readRemoteDockerContainer } from "#e2e/helpers/remote-docker-target";
import {
  installAndStartRemoteDaemon,
  isRemotePidAlive,
  pointStaleDaemonFilesAt,
  readRemoteDaemonFiles,
  restartRemoteContainer,
  spawnPidReuseHolder,
  type RemoteAccount,
} from "#e2e/helpers/remote-restart-stale-daemon";
import {
  clickLastEnabledSSHDialogButton,
  fillSSHPasswordSettings,
  openSSHRemoteDialog,
  readSSHRuntimeConfig,
  waitForSSHDirectoryStep,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// 3.16.2 Real SSH verification of remote regression R7 (#14–#16) (native Docker runner): after the remote environment is restarted,
// status.json remains the ready snapshot, and the PID in the snapshot and server.lock are reused by other processes of the same user.
// The probe reuses the old port according to the snapshot. After the handshake fails, the Desktop must fall back and execute serve --daemon once;
// The new Supervisor must determine the residual lock as stale according to the process identity and take over, the connection is successful, and the process occupying the old PID must not be touched.
const MARKER = "E2E_REMOTE_RESTART_STALE_DAEMON_SSH";
const DEV: RemoteAccount = { user: "dev", home: "/home/dev" };
const desktopRoot = process.cwd();
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/remote-restart-stale-daemon-ssh",
);

describe(`${MARKER}: reuse a stale ready snapshot after the remote restarts`, () => {
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(
      resolve(artifactDir, "restart-stale-daemon-ssh.json"),
      JSON.stringify(facts, null, 2),
    );
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("When R7 snapshots and lock PIDs are reused, the SSH connection falls back to serve --daemon and takes over the remaining locks.", async function () {
    this.timeout(15 * 60_000);
    const config = readSSHRuntimeConfig(MARKER);
    const container = readRemoteDockerContainer(MARKER);
    const appVersion = (
      JSON.parse(readFileSync(resolve(desktopRoot, "../../package.json"), "utf8")) as {
        version: string;
      }
    ).version;
    await prepareV4ConversationE2E({ skipProvider: true });

    await installAndStartRemoteDaemon(container, DEV, { desktopRoot, appVersion });
    const beforeRestart = await readRemoteDaemonFiles(container, DEV);
    facts.beforeRestart = beforeRestart;
    expect(beforeRestart.status).toMatchObject({ state: "ready" });

    await restartRemoteContainer(container);
    const holderPid = await spawnPidReuseHolder(container, DEV);
    await pointStaleDaemonFilesAt(container, DEV, { lockPid: holderPid, statusPid: holderPid });
    const staleFiles = await readRemoteDaemonFiles(container, DEV);
    facts.holderPid = holderPid;
    facts.staleFiles = staleFiles;
    // The prerequisite for probe reuse is that the snapshot is ready and the PID in the snapshot is alive.
    expect(staleFiles.status).toMatchObject({ state: "ready", pid: holderPid });
    expect(staleFiles.lock).toMatchObject({ pid: holderPid });

    await openSSHRemoteDialog(MARKER);
    await fillSSHPasswordSettings(config);
    await clickLastEnabledSSHDialogButton(MARKER);
    let connectError: unknown;
    try {
      facts.flow = await waitForSSHDirectoryStep(MARKER);
    } catch (error) {
      connectError = error;
      facts.connectError = error instanceof Error ? error.message : String(error);
      facts.rawError = await readLastConnectRemoteError();
    }
    const afterConnect = await readRemoteDaemonFiles(container, DEV);
    facts.afterConnect = afterConnect;
    facts.holderAliveAfterConnect = await isRemotePidAlive(container, DEV, holderPid);
    if (connectError) throw connectError;

    expect(facts.flow).toBe("directory");
    // The new Supervisor takes over the residual lock: the lock is changed to a new PID with process identity, and the Core is changed to a new port.
    expect(afterConnect.lock?.pid).not.toBe(holderPid);
    expect(typeof afterConnect.lock?.processIdentity).toBe("string");
    expect(await isRemotePidAlive(container, DEV, afterConnect.lock?.pid as number)).toBe(true);
    expect(afterConnect.status).toMatchObject({ state: "ready" });
    expect(afterConnect.status?.port).not.toBe(staleFiles.status?.port);
    // Unrelated processes occupying the old PID cannot be accidentally killed.
    expect(facts.holderAliveAfterConnect).toBe(true);
  });
});
