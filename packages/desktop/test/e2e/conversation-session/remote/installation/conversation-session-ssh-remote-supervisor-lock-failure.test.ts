import { readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { readConnectRemoteFailures } from "#e2e/helpers/connect-remote-error-log";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  execInRemoteContainer,
  readRemoteDockerContainer,
} from "#e2e/helpers/remote-docker-target";
import {
  installAndStartRemoteDaemon,
  isRemotePidAlive,
  isRemoteSystemdTarget,
  killRemoteDaemon,
  pointStaleDaemonFilesAt,
  readRemoteDaemonFiles,
  readRemoteProcessIdentity,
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

// Real SSH verification (native Docker runner) for R3-ISSUE-035 (ZCT-2117253090228297728, etc.): Supervisor writes the first
// When the status failed, the connection error used to be "Timed out waiting for Server ready" / "exited before ready (code=1)",
// The reason is left in the remote journal or lost by stdio:ignore, and the work order cannot be located. The repaired error must bring up the Supervisor's failure summary;
// The OS service startup method (run-local-docker.mjs --systemd) also brings out the unit status.
// Injection method: end the original daemon, change the residual lock to point to a process that is alive with the user and has the same identity but does not respond to control, and the snapshot points to the dead PID.
// The new Supervisor reports "Another PixCode Server instance is already running" when removing the lock. Does not end the process.
const MARKER = "E2E_SSH_REMOTE_SUPERVISOR_LOCK_FAILURE";
const DEV: RemoteAccount = { user: "dev", home: "/home/dev" };
// It is much higher than the PID actually allocated in the container, ensuring that the Core PID in the snapshot no longer exists, and the probe directly executes serve --daemon.
const DEAD_PID = 4_000_000;
const desktopRoot = process.cwd();
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/ssh-remote-supervisor-lock-failure",
);

describe(`${MARKER}: connection error exposes the cause when the Supervisor fails before writing state`, () => {
  const facts: Record<string, unknown> = {};
  let container: string | undefined;
  let holderPid: number | undefined;

  after(async () => {
    // After the lock-holding process ends, the residual lock becomes stale, and subsequent use cases in the same container can start the daemon normally.
    if (container && holderPid) {
      await execInRemoteContainer(container, ["kill", "-9", String(holderPid)], {
        user: "0",
      }).catch(() => undefined);
    }
    await mkdir(artifactDir, { recursive: true });
    await writeFile(
      resolve(artifactDir, "ssh-remote-supervisor-lock-failure.json"),
      JSON.stringify(facts, null, 2),
    );
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("When the residual lock is held by a surviving process that does not respond to control, the connection failure message contains the Supervisor's lock acquisition failure reason.", async function () {
    this.timeout(10 * 60_000);
    const config = readSSHRuntimeConfig(MARKER);
    container = readRemoteDockerContainer(MARKER);
    const serviceMode = await isRemoteSystemdTarget(container);
    facts.serviceMode = serviceMode;
    const appVersion = (
      JSON.parse(readFileSync(resolve(desktopRoot, "../../package.json"), "utf8")) as {
        version: string;
      }
    ).version;
    await prepareV4ConversationE2E({ skipProvider: true });

    await installAndStartRemoteDaemon(container, DEV, { desktopRoot, appVersion });
    await killRemoteDaemon(container, DEV);
    holderPid = await spawnPidReuseHolder(container, DEV);
    const holderIdentity = await readRemoteProcessIdentity(container, DEV, holderPid);
    await pointStaleDaemonFilesAt(container, DEV, {
      lockPid: holderPid,
      lockIdentity: holderIdentity,
      statusPid: DEAD_PID,
    });
    facts.holderPid = holderPid;
    facts.staleFiles = await readRemoteDaemonFiles(container, DEV);

    await openSSHRemoteDialog(MARKER);
    await fillSSHPasswordSettings(config);
    await clickLastEnabledSSHDialogButton(MARKER);
    let connectError: unknown;
    try {
      facts.flow = await waitForSSHDirectoryStep(MARKER);
    } catch (error) {
      connectError = error;
      facts.connectError = error instanceof Error ? error.message : String(error);
    }
    const failure = (await readConnectRemoteFailures()).at(-1);
    const rawError = failure?.message ?? "";
    facts.failure = failure;
    facts.remoteFiles = await readRemoteDaemonFiles(container, DEV);
    facts.holderAliveAfterConnect = await isRemotePidAlive(container, DEV, holderPid);

    // The lock is held by a surviving process with the same identity, and the connection must fail; the original first sentence is retained, and the Supervisor's lock acquisition failure summary is shown in parentheses.
    expect(connectError).toBeDefined();
    expect(rawError).toContain("supervisor: Another PixCode Server instance is already running");
    if (serviceMode) {
      // OS service: Each new Supervisor exits when acquiring a lock. Systemd presses Restart=on-failure to restart until it gives up. The CLI waits until the budget is reached.
      expect(rawError).toMatch(/^Timed out waiting for Server ready \(/);
      expect(rawError).toMatch(/service: ActiveState=\S+ SubState=\S+ Result=\S+/);
      expect(failure?.code).toBe("remote-connection-timeout");
    } else {
      // detached fallback: The Supervisor of the CLI fork exits early, and the original "; check...status.json" is replaced by a failure summary.
      expect(rawError).toMatch(
        /^PixCode Server daemon exited before ready \(code=1 signal=none\) \(/,
      );
      expect(rawError).not.toContain("service:");
      expect(failure?.code).toBe("remote-connection-unknown");
    }
    // Details are for demonstration only: the lock-holding process is not terminated, nor the locks it holds are overwritten.
    expect(facts.holderAliveAfterConnect).toBe(true);
    expect((facts.remoteFiles as { lock?: { pid?: number } }).lock?.pid).toBe(holderPid);
  });
});
