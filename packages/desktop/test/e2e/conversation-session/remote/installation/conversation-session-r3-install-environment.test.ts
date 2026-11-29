import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";
import {
  clickLastEnabledSSHDialogButton,
  fillSSHPasswordSettings,
  openSSHRemoteDialog,
  readHostProcesses,
  readRemoteTabSnapshot,
  readSSHRuntimeConfig,
  runSSHCommand,
  selectSSHRemoteDirectory,
  waitForRemoteTab,
  waitForSSHDirectoryStep,
  type SSHConnectionConfig,
  type SSHRuntimeConfig,
} from "#e2e/helpers/ssh-remote-p0";

const CASE_MARKER = "E2E_R3_INSTALL_ENVIRONMENT";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-install-environment",
);
// old-glibc-runtime requires a remote image of real glibc < 2.28 and does not inject getconf. The server queue does not have this slot.
// It can only be run on the local machine. For build and run commands, see harness/remote/README.md "Low version glibc target".
type InstallEnvironmentCase =
  | "noexec-tmp"
  | "no-tar"
  | "no-forwarding"
  | "old-glibc"
  | "old-glibc-runtime";
const SUBCASES: InstallEnvironmentCase[] = [
  "noexec-tmp",
  "no-tar",
  "no-forwarding",
  "old-glibc",
  "old-glibc-runtime",
];
const SUBCASE = (process.env.R3_INSTALL_ENV_CASE ?? "") as InstallEnvironmentCase;

async function readRemoteFacts(config: SSHConnectionConfig) {
  const facts = await runSSHCommand(
    config,
    'echo "tmp=$(mount | grep " /tmp " | head -n1)"; echo "tar=$(command -v tar || echo none)"; ' +
      'echo "forwarding=$(grep -iE "^AllowTcpForwarding" /etc/ssh/sshd_config | tail -n1)"; ' +
      'echo "current=$(test -f "$HOME/.pixcode/server/current.json" && grep -o \'"archiveSha256": *"[0-9a-f]*"\' "$HOME/.pixcode/server/current.json" || echo none)"; ' +
      'echo "staging=$(ls -d "$HOME"/.pixcode/server/staging* "$HOME"/.pixcode/server/bootstrap* 2>/dev/null | tr "\\n" ",")"; ' +
      'echo "serverRoot=$(ls -A "$HOME/.pixcode/server" 2>/dev/null | tr "\\n" ",")"; ' +
      'echo "libc=$(getconf GNU_LIBC_VERSION 2>/dev/null || echo none)"; ' +
      'echo "tmpEntries=$(ls /tmp 2>/dev/null | tr "\\n" ",")"; echo "status=$(cat "$HOME/.pixcode/server/run/status.json" 2>/dev/null | tr -d "\\n ")"',
  );
  return Object.fromEntries(
    facts.stdout
      .trim()
      .split("\n")
      .map((line) => {
        const index = line.indexOf("=");
        return [line.slice(0, index), line.slice(index + 1)];
      }),
  ) as Record<string, string>;
}

/** Follow the current project priority process to complete initial installation, directory selection and binding; only treat real wizard errors as failure results. */
async function connectUntilErrorOrReady(config: SSHRuntimeConfig): Promise<{
  errorText: string;
  connectionLog: string;
  ready: boolean;
}> {
  await openSSHRemoteDialog(CASE_MARKER);
  await fillSSHPasswordSettings(config);
  await clickLastEnabledSSHDialogButton(CASE_MARKER);
  try {
    // The original script and other wizards close by themselves, but the first successful connection will stop at the directory page, causing a successful connection to take 180 seconds.
    const phase = await waitForSSHDirectoryStep(CASE_MARKER, 180_000);
    expect(phase).toBe("directory");
    await selectSSHRemoteDirectory(config.workspacePaths[0]!, CASE_MARKER);
    const project = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedPath: config.workspacePaths[0]!,
    });
    expect(project.remoteSessionId).toBeTruthy();
    return { errorText: "", connectionLog: "", ready: true };
  } catch (error) {
    const failure = await browser.execute(() => {
      const panel = document.querySelector<HTMLElement>('[data-testid="ssh-error"]');
      if (!panel?.getClientRects().length) return null;
      return {
        errorText: panel.innerText.trim(),
        connectionLog:
          document.querySelector<HTMLElement>('[data-testid="ssh-dialog"]')?.innerText ?? "",
        ready: false,
      };
    });
    if (!failure) throw error;
    return failure;
  }
}

describe(`${CASE_MARKER}: installation and connection in restricted remote environments (${SUBCASE})`, () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it(`R3A-BLD-09/CON-06 ${SUBCASE}`, async function () {
    this.timeout(20 * 60_000);
    if (!SUBCASES.includes(SUBCASE)) {
      throw new Error(`${CASE_MARKER}: R3_INSTALL_ENV_CASE must be one of ${SUBCASES.join("|")}`);
    }
    const config = readSSHRuntimeConfig(CASE_MARKER);
    const before = await readRemoteFacts(config);
    expect(before.current).toBe("none");
    await prepareV4ConversationE2E({ skipProvider: true });
    await browser.execute(() => {
      const state = window as Window & {
        __installEnvironmentLogs?: Array<{ message: string; level: string }>;
        pixcode?: {
          onRemoteConnectionLog: (
            callback: (entry: { message: string; level: string }) => void,
          ) => () => void;
        };
      };
      state.__installEnvironmentLogs = [];
      if (!state.pixcode) throw new Error("Missing desktop platform");
      state.pixcode.onRemoteConnectionLog(({ message, level }) =>
        state.__installEnvironmentLogs!.push({ message, level }),
      );
    });
    const initialHosts = await readHostProcesses();
    expect(initialHosts).toHaveLength(1);

    const outcome = await connectUntilErrorOrReady(config);
    const connectionLogs = await browser.execute(
      () =>
        (
          window as Window & {
            __installEnvironmentLogs?: Array<{ message: string; level: string }>;
          }
        ).__installEnvironmentLogs ?? [],
    );
    const after = await readRemoteFacts(config);
    const hosts = await readHostProcesses();
    await mkdir(artifactDir, { recursive: true });
    await writeFile(
      resolve(artifactDir, `${SUBCASE}.json`),
      JSON.stringify({ subcase: SUBCASE, before, outcome, connectionLogs, after, hosts }, null, 2),
    );
    expect(hosts).toEqual(initialHosts);
    expect(outcome.errorText).not.toContain(config.password);

    if (SUBCASE === "noexec-tmp") {
      // /tmp is restricted noexec tmpfs: archive and bootstrap must fall in the Server root private staging, the installation will succeed as usual.
      expect(before.tmp).toContain("noexec");
      if (!outcome.ready)
        throw new Error(`${CASE_MARKER}: noexec-tmp installation failed: ${outcome.errorText}`);
      expect(after.current).toMatch(/archiveSha256/u);
      expect(after.status).toContain('"state":"ready"');
      expect(after.tmpEntries).not.toContain("pixcode-server");
      return;
    }
    if (SUBCASE === "no-tar") {
      // If tar is missing, preflight should fail early before uploading: 74MB is not uploaded, staging is not left, and current is not written.
      expect(before.tar).toBe("none");
      expect(outcome.ready).toBe(false);
      // The main panel gives a breakdown of the environment by current contract, and the original reason for the missing tool is in the expanded connection log.
      expect(outcome.errorText).toMatch(/环境|environment/iu);
      expect(outcome.connectionLog.toLowerCase()).toContain("tar");
      expect(outcome.connectionLog).not.toMatch(/Uploading|上传/u);
      expect(after.current).toBe("none");
      return;
    }
    if (SUBCASE === "old-glibc") {
      // Injecting only low versions of getconf reports that the real runtime still works: warnings must not block first install, handshake, and project binding.
      expect(before.libc).toBe("glibc 2.17");
      expect(connectionLogs).toContainEqual(
        expect.objectContaining({
          level: "warn",
          message: expect.stringMatching(/glibc 2\.17.*glibc 2\.28.*may fail.*Continuing/u),
        }),
      );
      expect(outcome.errorText).toBe("");
      expect(outcome.ready).toBe(true);
      expect(after.current).toMatch(/archiveSha256/u);
      expect(after.status).toContain('"state":"ready"');
      return;
    }
    if (SUBCASE === "old-glibc-runtime") {
      // Real lower version of glibc: The dynamic link of the package Node failed in the update command after decompression, and the installation failed according to the original error channel.
      // ZCT-2115996335380615168: The connection log must obscure the path but preserve missing symbols given by the dynamic linker.
      expect(before.libc).toMatch(/^glibc 2\.(?:1\d|2[0-7])$/u);
      expect(outcome.ready).toBe(false);
      expect(connectionLogs).toContainEqual(
        expect.objectContaining({
          level: "warn",
          message: expect.stringMatching(/glibc 2\.\d+.*glibc 2\.28.*may fail.*Continuing/u),
        }),
      );
      const errorLogs = connectionLogs.filter((entry) => entry.level === "error");
      expect(errorLogs.map((entry) => entry.message).join("\n")).toMatch(
        /\[redacted-path\]: version `GLIBC_2\.28' not found \(required by \[redacted-path\]\)/u,
      );
      for (const entry of connectionLogs) {
        expect(entry.message).not.toMatch(/\/home\/dev|\.bootstrap-/u);
      }
      expect(after.current).toBe("none");
      return;
    }
    // The main spec and Transport Adapter explicitly support fallback to proxy-stdio after direct-tcpip is disabled.
    // Any non-null errors do not count as a pass; installation, handshake, directory RPC, and project binding must all prove successful.
    expect((before.forwarding ?? "").toLowerCase()).toContain("allowtcpforwarding no");
    expect(outcome.errorText).toBe("");
    expect(outcome.ready).toBe(true);
    expect(after.current).toMatch(/archiveSha256/u);
    expect(after.status).toContain('"state":"ready"');
    expect(
      (await readRemoteTabSnapshot(undefined, config.workspacePaths[0])).remoteSessionId,
    ).toBeTruthy();
  });
});
