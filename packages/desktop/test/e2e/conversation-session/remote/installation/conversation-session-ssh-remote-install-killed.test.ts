import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { readLastConnectRemoteError } from "#e2e/helpers/connect-remote-error-log";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  readRemoteContainerFile,
  readRemoteDockerContainer,
  writeRemoteContainerFile,
} from "#e2e/helpers/remote-docker-target";
import {
  clickLastEnabledSSHDialogButton,
  fillSSHPasswordSettings,
  openSSHRemoteDialog,
  readSSHRuntimeConfig,
  waitForSSHDirectoryStep,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// 3.16.2 Real SSH verification of remote regression R1 (native Docker runner): When the remote installation command is killed by a signal,
// SSH exec must report a failed exit code, and Desktop reports an installation failure; the signal exit cannot be recorded as 0.
// Then the misleading "Remote command returned no JSON result" is reported downstream.
const MARKER = "E2E_SSH_INSTALL_KILLED";
const KILLER_SCRIPT = "/home/dev/.e2e-install-killer.sh";
const KILLER_LOG = "/tmp/e2e-install-killer.log";
const NO_JSON_MESSAGE = "Remote command returned no JSON result";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/ssh-install-killed",
);
const execFileAsync = promisify(execFile);

describe(`${MARKER}: remote installation command was killed by a signal`, () => {
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "install-killed.json"), JSON.stringify(facts, null, 2));
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("When the R1 installation shell is SIGKILLed, Desktop reports an installation failure instead of no JSON result.", async function () {
    this.timeout(15 * 60_000);
    const config = readSSHRuntimeConfig(MARKER);
    const container = readRemoteDockerContainer(MARKER);
    await prepareV4ConversationE2E({ skipProvider: true });

    // Only kill the installation shell directly launched by sshd and let sshd send exit-signal to the client.
    await writeRemoteContainerFile(
      container,
      KILLER_SCRIPT,
      [
        `end=$(( $(date +%s) + 600 ))`,
        `while [ "$(date +%s)" -lt "$end" ]; do`,
        `  for p in $(pgrep -f 'update --from-archive'); do`,
        `    pp=$(ps -o ppid= -p "$p" 2>/dev/null | tr -d ' ')`,
        `    [ -n "$pp" ] || continue`,
        `    if [ "$(ps -o comm= -p "$pp" 2>/dev/null)" = "sshd" ] && ps -o args= -p "$p" | grep -q 'tar -xzf'; then`,
        `      comm=$(ps -o comm= -p "$p" 2>/dev/null)`,
        `      kill -KILL "$p" && echo "$(date +%s%3N) killed pid=$p comm=$comm" >> ${KILLER_LOG}`,
        `      exit 0`,
        `    fi`,
        `  done`,
        `  sleep 0.02`,
        `done`,
        "",
      ].join("\n"),
    );
    await execFileAsync("docker", ["exec", "-d", "--user", "dev", container, "sh", KILLER_SCRIPT]);

    await openSSHRemoteDialog(MARKER);
    await fillSSHPasswordSettings(config);
    await clickLastEnabledSSHDialogButton(MARKER);
    let connectError: unknown;
    try {
      // An installation confirmation will pop up for the new container, and the helper will automatically confirm and start uploading and remote installation.
      await waitForSSHDirectoryStep(MARKER);
    } catch (error) {
      connectError = error;
    }
    facts.connectError = connectError instanceof Error ? connectError.message : connectError;
    facts.killer = await readRemoteContainerFile(container, KILLER_LOG).catch(() => "");
    facts.rawError = await readLastConnectRemoteError();

    expect(facts.killer).toMatch(/killed pid=\d+/u);
    expect(connectError).toBeInstanceOf(Error);
    expect(facts.rawError).not.toBe(NO_JSON_MESSAGE);
    expect(facts.rawError).toMatch(/archive installation failed/u);
  });
});
