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

// Real SSH verification (native Docker runner --systemd) for A4 (ZCT-2112854001415753728): when daemon runs as OS user service
// Delete ~/.pixcode/server and reinstall. The lock, control socket and ingress-token of the old Supervisor disappear with the old directory;
// it can no longer be ready write new with old port root. The connection must be pulled up new Supervisor and read token, cannot report `cat: …ingress-token`.
const MARKER = "E2E_REMOTE_SERVER_ROOT_REPLACED_SSH";
const DEV: RemoteAccount = { user: "dev", home: "/home/dev" };
const SERVER_ROOT = '"$HOME/.pixcode/server"';
const SERVER_BIN = '"$HOME/.pixcode/server/bin/pixcode"';
// The Core heartbeat cycle is 10 seconds; wait 1.5 cycles and the old implementation will have written the old snapshot to the new root.
const AFTER_HEARTBEAT_MS = 15_000;
const desktopRoot = process.cwd();
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/remote-server-root-replaced-ssh",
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

/** The unit status of the current server root; the unit name is the same as when registered (hash by root path, unchanged after reinstallation). */
async function readUnit(container: string): Promise<Record<string, string>> {
  const output = await devShell(
    container,
    "systemctl --user show 'in.uthakkan.pixcode.server.*.service' -p Id -p ActiveState -p MainPID -p NRestarts",
  );
  return Object.fromEntries(
    output
      .trim()
      .split("\n")
      .filter((line) => line.includes("="))
      .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
  );
}

async function readRunEntries(container: string): Promise<string[]> {
  return (await devShell(container, `ls -A ${SERVER_ROOT}/run 2>/dev/null || true`))
    .trim()
    .split("\n")
    .filter(Boolean)
    .sort();
}

describe(`${MARKER}: reconnect after the server root is deleted and reinstalled`, () => {
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(
      resolve(artifactDir, "server-root-replaced-ssh.json"),
      JSON.stringify(facts, null, 2),
    );
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Delete and reinstall the server root while the A4 OS service is running: the old Supervisor exits, connects to pull up the new instance and goes online", async function () {
    this.timeout(15 * 60_000);
    const config = readSSHRuntimeConfig(MARKER);
    const container = readRemoteDockerContainer(MARKER);
    const appVersion = (
      JSON.parse(readFileSync(resolve(desktopRoot, "../../package.json"), "utf8")) as {
        version: string;
      }
    ).version;
    await prepareV4ConversationE2E({ skipProvider: true });

    // Prerequisite: E-SVC target, daemon is held by OS user service, otherwise the scenario degenerates into detached.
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
    const unitBefore = await readUnit(container);
    facts.before = { served, files: before, unit: unitBefore };
    expect(served).toMatchObject({ state: "ready", serviceRegistered: true });
    expect(unitBefore.ActiveState).toBe("active");
    const oldSupervisorPid = Number(unitBefore.MainPID);
    const oldCorePid = before.status?.pid as number;
    expect(oldSupervisorPid).toBeGreaterThan(0);
    expect(await isRemotePidAlive(container, DEV, oldCorePid)).toBe(true);

    // Trigger: Delete the server root while the daemon is running, and then reinstall according to the same archive (reinstallation will create an empty run/), and the daemon will not be started.
    await devShell(container, `rm -rf ${SERVER_ROOT}`);
    await installRemoteServerArchive(container, DEV, { desktopRoot, appVersion });
    await new Promise<void>((done) => setTimeout(done, AFTER_HEARTBEAT_MS));
    const replaced = {
      runEntries: await readRunEntries(container),
      files: await readRemoteDaemonFiles(container, DEV),
      unit: await readUnit(container),
      oldSupervisorAlive: await isRemotePidAlive(container, DEV, oldSupervisorPid),
      oldCoreAlive: await isRemotePidAlive(container, DEV, oldCorePid),
    };
    facts.replaced = replaced;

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
      runEntries: await readRunEntries(container),
      files: await readRemoteDaemonFiles(container, DEV),
      unit: await readUnit(container),
      tokenReadable: (
        await devShell(container, `test -s ${SERVER_ROOT}/run/ingress-token && echo yes || echo no`)
      ).trim(),
    };
    facts.afterConnect = afterConnect;
    if (connectError) throw connectError;

    expect(facts.flow).toBe("directory");
    // The old Supervisor and the old Core that lost the server root have exited and the old snapshot has not been written to the new root.
    expect(replaced.oldSupervisorAlive).toBe(false);
    expect(replaced.oldCoreAlive).toBe(false);
    expect(replaced.files.status?.pid ?? null).not.toBe(oldCorePid);
    // The connection pulls up a new OS service instance: the lock, token, and snapshot belong to the same new daemon.
    expect(afterConnect.unit.ActiveState).toBe("active");
    expect(Number(afterConnect.unit.MainPID)).not.toBe(oldSupervisorPid);
    expect(afterConnect.files.lock?.pid).toBe(Number(afterConnect.unit.MainPID));
    expect(afterConnect.files.status).toMatchObject({ state: "ready", serviceRegistered: true });
    expect(afterConnect.files.status?.pid).not.toBe(oldCorePid);
    expect(await isRemotePidAlive(container, DEV, afterConnect.files.status?.pid as number)).toBe(
      true,
    );
    expect(afterConnect.tokenReadable).toBe("yes");
  });
});
