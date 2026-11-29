import { mkdir, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { readLastConnectRemoteError } from "#e2e/helpers/connect-remote-error-log";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  execInRemoteContainer,
  readRemoteDockerContainer,
} from "#e2e/helpers/remote-docker-target";
import {
  installRemoteServerArchive,
  isRemotePidAlive,
  readRemoteDaemonFiles,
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

// Real SSH verification when two hosts share home (native Docker runner --systemd): register another user service in the same container,
// Start the Supervisor with an independent user + PID namespace to simulate "another host" - it cannot see the local process and will judge the local lock to be alive.
// stale and take over (mechanism of Issue 04). The party being taken over must exit with 0, the service manager does not restart it; when exiting with 1, both sides
// Restart=on-failure will take turns to restart and take over each other, stopping the Core in each round.
const MARKER = "E2E_REMOTE_SHARED_ROOT_PEER_HOST_SSH";
const DEV: RemoteAccount = { user: "dev", home: "/home/dev" };
const SERVER_ROOT = '"$HOME/.pixcode/server"';
const SERVER_BIN = '"$HOME/.pixcode/server/bin/pixcode"';
const PEER_UNIT = "pixcode-peer-host.service";
// with products unit same ExecStart and Restart=on-failure, only one more layer of namespace.unit Write to share home of ~/.config,
// It is the same location that the user manager of another host under the real shared home reads.
const PEER_UNIT_CONTENT = [
  "[Unit]",
  "Description=PixCode Server on a peer host sharing this home",
  "[Service]",
  `ExecStart=/usr/bin/unshare --user --map-root-user --pid --fork --kill-child --mount-proc ${DEV.home}/.pixcode/server/bin/pixcode serve --supervisor --service-entry --server-root ${DEV.home}/.pixcode/server`,
  "Restart=on-failure",
  "",
].join("\n");
// Core heartbeat period is 10 seconds. The takeover party finds that the lock has changed owner during the next heartbeat; the old implementation that exited with 1 will be
// Immediately restart and in turn take over, at least one more round within 30 seconds.
const OBSERVE_MS = 30_000;
const desktopRoot = process.cwd();
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/remote-shared-root-peer-host-ssh",
);

/** Executed as dev, bus with user manager, equivalent to systemctl --user in an SSH session. */
async function devShell(container: string, script: string): Promise<string> {
  return (
    await execInRemoteContainer(
      container,
      ["env", `HOME=${DEV.home}`, "XDG_RUNTIME_DIR=/run/user/1000", "sh", "-c", script],
      { user: DEV.user },
    )
  ).stdout;
}

/** Read by exact unit name; wildcards only match active units, and exited inactive units cannot be read. */
async function readUnit(container: string, unit: string): Promise<Record<string, string>> {
  const output = await devShell(
    container,
    `systemctl --user show '${unit}' -p Id -p ActiveState -p MainPID -p NRestarts -p Result -p ExecMainStatus -p ExecMainExitTimestampMonotonic`,
  );
  return Object.fromEntries(
    output
      .trim()
      .split("\n")
      .filter((line) => line.includes("="))
      .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
  );
}

async function readLockOwnerToken(container: string): Promise<unknown> {
  return (await readRemoteDaemonFiles(container, DEV)).lock?.ownerToken;
}

describe(`${MARKER}: another host sharing home takes over the lock without restarting each other`, () => {
  const facts: Record<string, unknown> = {};
  let container: string | undefined;

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(
      resolve(artifactDir, "shared-root-peer-host-ssh.json"),
      JSON.stringify(facts, null, 2),
    );
    // The Supervisor in the namespace is PID 1 and does not handle SIGTERM; it closes with SIGKILL directly, and the container is subsequently deleted by the runner.
    if (container) {
      await devShell(
        container,
        `systemctl --user kill -s KILL ${PEER_UNIT} 2>/dev/null; systemctl --user stop ${PEER_UNIT} 2>/dev/null; true`,
      ).catch(() => undefined);
    }
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Another host takes over the lock: the local Supervisor exits with 0 and is not restarted, the other host keeps running, and the SSH connection is online", async function () {
    this.timeout(15 * 60_000);
    const config = readSSHRuntimeConfig(MARKER);
    container = readRemoteDockerContainer(MARKER);
    const appVersion = (
      JSON.parse(readFileSync(resolve(desktopRoot, "../../package.json"), "utf8")) as {
        version: string;
      }
    ).version;
    await prepareV4ConversationE2E({ skipProvider: true });

    // Prerequisite: E-SVC target, native daemon held by OS user service.
    await installRemoteServerArchive(container, DEV, { desktopRoot, appVersion });
    const served = JSON.parse(
      (
        await devShell(
          container,
          `${SERVER_BIN} serve --daemon --server-root ${SERVER_ROOT} --json`,
        )
      )
        .trim()
        .split("\n")
        .at(-1) ?? "{}",
    ) as Record<string, unknown>;
    const before = await readRemoteDaemonFiles(container, DEV);
    const localBefore = await readUnit(container, "in.uthakkan.pixcode.server.*.service");
    const localUnit = localBefore.Id ?? "";
    facts.before = { served, files: before, localUnit: localBefore };
    expect(served).toMatchObject({ state: "ready", serviceRegistered: true });
    expect(localBefore.ActiveState).toBe("active");
    expect(localUnit).toMatch(/^in\.uthakkan\.pixcode\.server\..+\.service$/);
    const localSupervisorPid = Number(localBefore.MainPID);
    const localCorePid = before.status?.pid as number;
    expect(await isRemotePidAlive(container, DEV, localCorePid)).toBe(true);

    // Trigger: The user manager of another host starts the service of the same server root and takes over the active lock of the local machine.
    await devShell(
      container,
      [
        "set -eu",
        "mkdir -p ~/.config/systemd/user",
        `cat > ~/.config/systemd/user/${PEER_UNIT} <<'EOF'\n${PEER_UNIT_CONTENT}EOF`,
        "systemctl --user daemon-reload",
        `systemctl --user start ${PEER_UNIT}`,
      ].join("\n"),
    );
    const takeoverDeadline = Date.now() + 15_000;
    let peerOwnerToken = await readLockOwnerToken(container);
    while (peerOwnerToken === before.lock?.ownerToken && Date.now() < takeoverDeadline) {
      await new Promise<void>((done) => setTimeout(done, 200));
      peerOwnerToken = await readLockOwnerToken(container);
    }
    facts.takeover = { peerOwnerToken, peerUnit: await readUnit(container, PEER_UNIT) };
    expect(peerOwnerToken).toBeDefined();
    expect(peerOwnerToken).not.toBe(before.lock?.ownerToken);

    await new Promise<void>((done) => setTimeout(done, OBSERVE_MS));
    const observed = {
      localUnit: await readUnit(container, localUnit),
      peerUnit: await readUnit(container, PEER_UNIT),
      lockOwnerToken: await readLockOwnerToken(container),
      localSupervisorAlive: await isRemotePidAlive(container, DEV, localSupervisorPid),
      localCoreAlive: await isRemotePidAlive(container, DEV, localCorePid),
      localStepDownLog: (
        await devShell(
          container,
          `journalctl --user -u '${localUnit}' --no-pager 2>/dev/null | grep 'data-root lock' | tail -n 1 || true`,
        )
      ).trim(),
    };
    facts.observed = observed;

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
    const afterConnect = {
      files: await readRemoteDaemonFiles(container, DEV),
      localUnit: await readUnit(container, localUnit),
      peerUnit: await readUnit(container, PEER_UNIT),
      tokenReadable: (
        await devShell(container, `test -s ${SERVER_ROOT}/run/ingress-token && echo yes || echo no`)
      ).trim(),
    };
    facts.afterConnect = afterConnect;

    // The local Supervisor that was taken over stopped Core and exited with 0, and the service manager did not restart it. If the exit timestamp is non-0, it means that the
    // This time the exit leaves the state in place, rather than the default value after unit is reloaded.
    expect(observed.localSupervisorAlive).toBe(false);
    expect(observed.localCoreAlive).toBe(false);
    expect(observed.localUnit).toMatchObject({
      ActiveState: "inactive",
      Result: "success",
      ExecMainStatus: "0",
      NRestarts: "0",
    });
    expect(Number(observed.localUnit.ExecMainExitTimestampMonotonic)).toBeGreaterThan(0);
    // The takeover party has always held the lock and has not been taken over in turn.
    expect(observed.peerUnit).toMatchObject({ ActiveState: "active", NRestarts: "0" });
    expect(observed.lockOwnerToken).toBe(peerOwnerToken);
    if (connectError) throw connectError;
    expect(facts.flow).toBe("directory");
    expect(afterConnect.files.lock?.ownerToken).toBe(peerOwnerToken);
    expect(afterConnect.files.status).toMatchObject({ state: "ready" });
    expect(afterConnect.peerUnit).toMatchObject({ ActiveState: "active", NRestarts: "0" });
    expect(afterConnect.tokenReadable).toBe("yes");
  });
});
