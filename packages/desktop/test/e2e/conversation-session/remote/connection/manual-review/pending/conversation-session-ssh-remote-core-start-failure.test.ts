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

// 3.16.2 Real SSH verification of remote timeout tickets (native Docker runner): When the remote Core fails to start, the connection error is only
// "Timed out waiting for Server ready" / "exited before ready", the reason reported by Core itself was discarded, and the work order
// There's no way to tell why Core won't get up. After fixing the connection error must bring up the fatal cause of the Core.
// Injection method: pre-install release and stop daemon, then replace ~/.pixcode/v2 with a non-writable directory of dev, when Core starts
// Materialized built-in Provider configuration failed (EACCES) and exited.
const MARKER = "E2E_SSH_REMOTE_CORE_START_FAILURE";
const DEV: RemoteAccount = { user: "dev", home: "/home/dev" };
const CONFIG_ROOT = `${DEV.home}/.pixcode/v2`;
const desktopRoot = process.cwd();
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/ssh-remote-core-start-failure",
);

async function runAsRoot(container: string, script: string): Promise<void> {
  await execInRemoteContainer(container, ["sh", "-c", script], { user: "0" });
}

describe(`${MARKER}: connection error exposes the cause when the remote Core fails to start`, () => {
  const facts: Record<string, unknown> = {};
  let container: string | undefined;

  after(async () => {
    // Restore the owner of the configuration root to avoid affecting subsequent use cases of the same container.
    if (container) {
      await runAsRoot(container, `chown -R ${DEV.user}:${DEV.user} ${CONFIG_ROOT}`).catch(
        () => undefined,
      );
    }
    await mkdir(artifactDir, { recursive: true });
    await writeFile(
      resolve(artifactDir, "ssh-remote-core-start-failure.json"),
      JSON.stringify(facts, null, 2),
    );
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("When Core exits because the configuration root is not writable, the connection failure message contains the EACCES reason of Core", async function () {
    this.timeout(10 * 60_000);
    const config = readSSHRuntimeConfig(MARKER);
    container = readRemoteDockerContainer(MARKER);
    const appVersion = (
      JSON.parse(readFileSync(resolve(desktopRoot, "../../package.json"), "utf8")) as {
        version: string;
      }
    ).version;
    await prepareV4ConversationE2E({ skipProvider: true });

    await installAndStartRemoteDaemon(container, DEV, { desktopRoot, appVersion });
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
    );
    await runAsRoot(
      container,
      `rm -rf ${CONFIG_ROOT} && mkdir -p ${CONFIG_ROOT} && chown root:root ${CONFIG_ROOT} && chmod 755 ${CONFIG_ROOT}`,
    );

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
    const rawError = failure?.message ?? null;
    facts.failure = failure;
    facts.remoteFiles = await readRemoteDaemonFiles(container, DEV);

    // The configuration root is not writable and the connection must fail; in addition to the original first sentence, the failure message must also bring out the reason reported by Core.
    expect(connectError).toBeDefined();
    expect(rawError ?? "").toMatch(
      /Timed out waiting for Server ready|PixCode Server daemon exited before ready/,
    );
    expect(rawError ?? "").toContain("last exit: core exited code=1");
    expect(rawError ?? "").toMatch(/EACCES|permission denied/i);
    // The added reason is for display only: the error category is still determined according to the original sentence, and cannot be changed to "no remote write permission" due to permission denied.
    expect(failure?.code).toBe(
      (rawError ?? "").startsWith("Timed out")
        ? "remote-connection-timeout"
        : "remote-connection-unknown",
    );
  });
});
