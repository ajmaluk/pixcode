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
  driveRemoteCrashLoop,
  installAndStartRemoteDaemon,
  isRemoteSystemdTarget,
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

// Real SSH verification (native Docker runner) for R3-ISSUE-031/R3-ISSUE-035: Core killed continuously after ready, Supervisor exhausted
// The crash budget enters crash-loop-stopped and still holds locks and control. serve --daemon does not reuse it, and the new Supervisor fails to acquire the lock;
// The status snapshot is earlier than this startup, and the past errors only have the original sentence. The fixed error must bring out the existing Supervisor state reported by control.
// Whether automatic recovery should be stopped and how the UI is mapped still need to be decided by the product according to R3-ISSUE-031. This use case only asserts the failure information.
const MARKER = "E2E_SSH_REMOTE_CRASH_LOOP_DETAIL";
const DEV: RemoteAccount = { user: "dev", home: "/home/dev" };
const desktopRoot = process.cwd();
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/ssh-remote-crash-loop-detail",
);

describe(`${MARKER}: connection error includes the current Supervisor state when crash-loop-stopped`, () => {
  const facts: Record<string, unknown> = {};
  let container: string | undefined;

  after(async () => {
    // Stop the crash-loop-stopped Supervisor and release the lock. Subsequent use cases in the same container can start the daemon normally.
    if (container) {
      await execInRemoteContainer(
        container,
        [
          "env",
          `HOME=${DEV.home}`,
          "sh",
          "-c",
          '"$HOME/.pixcode/server/bin/pixcode" stop --wait --server-root "$HOME/.pixcode/server" --json',
        ],
        { user: DEV.user },
      ).catch(() => undefined);
    }
    await mkdir(artifactDir, { recursive: true });
    await writeFile(
      resolve(artifactDir, "ssh-remote-crash-loop-detail.json"),
      JSON.stringify(facts, null, 2),
    );
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("When an existing Supervisor is crash-loop-stopped, the connection failure message contains its status", async function () {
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
    const crashLoop = await driveRemoteCrashLoop(container, DEV);
    facts.crashLoopStatus = crashLoop;
    expect(crashLoop).toMatchObject({ state: "crash-loop-stopped", pid: null });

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

    expect(connectError).toBeDefined();
    expect(rawError).toContain(
      "running supervisor: state=crash-loop-stopped, last exit: core exited",
    );
    // The new Supervisor is blocked from the lock by the crash-loop-stopped instance, and the summary of the lock acquisition failure is also brought out.
    expect(rawError).toContain("supervisor: Another PixCode Server instance is already running");
    if (serviceMode) {
      expect(rawError).toMatch(/^Timed out waiting for Server ready \(/);
      expect(failure?.code).toBe("remote-connection-timeout");
    } else {
      expect(rawError).toMatch(
        /^PixCode Server daemon exited before ready \(code=1 signal=none\) \(/,
      );
      expect(failure?.code).toBe("remote-connection-unknown");
    }
    // Only diagnostic details added: crash-loop-stopped instances remain intact and are not stopped or replaced by the connection process.
    expect((facts.remoteFiles as { status?: { state?: string } }).status?.state).toBe(
      "crash-loop-stopped",
    );
  });
});
