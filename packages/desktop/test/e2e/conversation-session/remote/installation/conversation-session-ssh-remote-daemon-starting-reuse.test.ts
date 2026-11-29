import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { clearAppData } from "#e2e/helpers/desktop-app";
import type { E2ENetworkCaptureArtifact } from "#e2e/helpers/network-capture-proxy";
import {
  execInRemoteContainer,
  readRemoteContainerFile,
  readRemoteDockerContainer,
  writeRemoteContainerFile,
} from "#e2e/helpers/remote-docker-target";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  prepareSSHLifecycle,
  type SSHLifecycleProvider,
} from "#e2e/helpers/ssh-remote-lifecycle";

// 3.16.2 Real SSH verification for remote regression (native Docker runner):
// - R4: The remote Supervisor is starting when Desktop is connected, and serve --daemon must wait until ready and return with the port.
//   Cannot return port:null with exit 0 (Desktop will report "did not report a valid ingress port").
// - R9: For the agent pulled up by the remote Source Server, the model request header must report the App version, not the CLI package version.
// When R3_DAEMON_STARTING_WINDOW=0, the starting window is skipped and only the version header is verified (for pre-repair control).
const MARKER = "E2E_SSH_DAEMON_STARTING_REUSE";
const STARTING_WINDOW_ENABLED = process.env.R3_DAEMON_STARTING_WINDOW !== "0";
// How long Core blocks synchronously during the require phase. be shorter than the Supervisor’s first 15-second ready budget,
// It needs to be longer until Desktop's probe and serve --daemon fall within the starting window.
const SLOW_CORE_MS = 8_000;
const SERVER_ROOT = "/home/dev/.pixcode/server";
const SLOW_CORE_SCRIPT = "/home/dev/.e2e-slow-core.cjs";
const SAMPLER_SCRIPT = "/home/dev/.e2e-daemon-sampler.sh";
const SAMPLER_LOG = "/tmp/e2e-daemon-samples.log";
const desktopRoot = process.cwd();
const repoRoot = resolve(desktopRoot, "../..");
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/ssh-daemon-starting-reuse",
);
const execFileAsync = promisify(execFile);

function readPackageVersion(path: string): string {
  return (JSON.parse(readFileSync(path, "utf8")) as { version: string }).version;
}

async function docker(args: string[]): Promise<void> {
  await execFileAsync("docker", args, { maxBuffer: 16 * 1024 * 1024 });
}

async function shInContainer(container: string, script: string): Promise<string> {
  return (await execInRemoteContainer(container, ["sh", "-c", script])).stdout;
}

/** Use the same archive that Desktop will install to preinstall the remote end so that the connection goes directly to ensureDaemon. */
async function preinstallRemoteRelease(container: string, appVersion: string): Promise<void> {
  const machine = (await shInContainer(container, "uname -m")).trim();
  const target = machine === "aarch64" ? "linux-arm64" : "linux-x64";
  const archive = resolve(
    desktopRoot,
    "mock-cdn/releases",
    appVersion,
    `pixcode-server-${target}.tar.gz`,
  );
  await docker(["cp", archive, `${container}:/tmp/e2e-pixcode-server.tar.gz`]);
  await execInRemoteContainer(container, ["chown", "dev:dev", "/tmp/e2e-pixcode-server.tar.gz"], {
    user: "0",
  });
  await shInContainer(
    container,
    [
      "set -eu",
      'b="$HOME/.pixcode/server/.e2e-bootstrap"',
      'rm -rf "$b"',
      'mkdir -p "$b"',
      'tar -xzf /tmp/e2e-pixcode-server.tar.gz -C "$b" --strip-components=1',
      '"$b/bin/pixcode" update --from-archive /tmp/e2e-pixcode-server.tar.gz --server-root "$HOME/.pixcode/server" --json',
      // update will pull up the daemon; after it is stopped, this use case will create a starting window as needed.
      '"$HOME/.pixcode/server/bin/pixcode" stop --wait --server-root "$HOME/.pixcode/server" --json',
      'rm -rf "$b" /tmp/e2e-pixcode-server.tar.gz',
    ].join("; "),
  );
}

interface DaemonSnapshot {
  lockPid: number | null;
  state: string | null;
}

async function readDaemonSnapshot(container: string): Promise<DaemonSnapshot> {
  const read = async (path: string): Promise<Record<string, unknown> | null> => {
    try {
      return JSON.parse(await readRemoteContainerFile(container, path)) as Record<string, unknown>;
    } catch {
      return null;
    }
  };
  const status = await read(`${SERVER_ROOT}/run/status.json`);
  const lock = await read(`${SERVER_ROOT}/run/server.lock`);
  return {
    lockPid: typeof lock?.pid === "number" ? lock.pid : null,
    state: typeof status?.state === "string" ? status.state : null,
  };
}

/** Start a Core slow-start daemon in the background and wait until it stops at starting. Returns the pid of this Supervisor. */
async function startDaemonInStartingWindow(container: string): Promise<number> {
  await writeRemoteContainerFile(
    container,
    SLOW_CORE_SCRIPT,
    `if (/server-core\\.js$/.test(process.argv[1] || "")) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ${SLOW_CORE_MS});\n`,
  );
  // Sampler: Record status status every 100 ms, and the number of serve --daemon --json processes executed by Desktop via SSH.
  await writeRemoteContainerFile(
    container,
    SAMPLER_SCRIPT,
    [
      `end=$(( $(date +%s) + 60 ))`,
      `while [ "$(date +%s)" -lt "$end" ]; do`,
      `  s=$(sed -n 's/.*"state"[[:space:]]*:[[:space:]]*"\\([a-z-]*\\)".*/\\1/p' ${SERVER_ROOT}/run/status.json 2>/dev/null | head -n 1)`,
      `  n=$(ps -eo args | grep -c '[s]erve --daemon --json')`,
      `  echo "$(date +%s%3N) state=$s serveJson=$n" >> ${SAMPLER_LOG}`,
      `  sleep 0.1`,
      `done`,
      "",
    ].join("\n"),
  );
  await docker(["exec", "-d", "--user", "dev", container, "sh", SAMPLER_SCRIPT]);
  // The background daemon does not have --json, so the sampler only counts the serve --daemon --json initiated by Desktop.
  await docker([
    "exec",
    "-d",
    "--user",
    "dev",
    "--env",
    "HOME=/home/dev",
    "--env",
    `NODE_OPTIONS=--require=${SLOW_CORE_SCRIPT}`,
    container,
    "sh",
    "-c",
    `"$HOME/.pixcode/server/bin/pixcode" serve --daemon --server-root "$HOME/.pixcode/server" > /tmp/e2e-background-serve.log 2>&1`,
  ]);
  let snapshot: DaemonSnapshot = { lockPid: null, state: null };
  await browser.waitUntil(
    async () => {
      snapshot = await readDaemonSnapshot(container);
      return snapshot.state === "starting" && snapshot.lockPid !== null;
    },
    {
      timeout: 10_000,
      interval: 100,
      timeoutMsg: `${MARKER}: Background daemon did not enter starting (${JSON.stringify(snapshot)})`,
    },
  );
  return snapshot.lockPid!;
}

describe(`${MARKER}: connecting while the remote daemon is starting and the remote agent version header`, () => {
  let provider: SSHLifecycleProvider | null = null;
  const facts: Record<string, unknown> = { startingWindow: STARTING_WINDOW_ENABLED };

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(
      resolve(artifactDir, "daemon-starting-reuse.json"),
      JSON.stringify(facts, null, 2),
    );
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("R4 reuses the starting Supervisor and waits until ready before connecting; R9 remote model requests the App version", async function () {
    this.timeout(15 * 60_000);
    const appVersion = readPackageVersion(resolve(repoRoot, "package.json"));
    const cliVersion = readPackageVersion(resolve(repoRoot, "apps/pixcode-cli/package.json"));
    facts.appVersion = appVersion;
    facts.cliVersion = cliVersion;
    const prepared = await prepareSSHLifecycle(MARKER, { tunnelUsername: "tunnel" });
    provider = prepared.provider;
    const container = readRemoteDockerContainer(MARKER);

    let startingSupervisorPid: number | null = null;
    if (STARTING_WINDOW_ENABLED) {
      await preinstallRemoteRelease(container, appVersion);
      startingSupervisorPid = await startDaemonInStartingWindow(container);
      facts.startingSupervisorPid = startingSupervisorPid;
    }

    let connectError: unknown;
    try {
      await connectSSHWorkspaceAndSendFirstTurn({
        caseMarker: MARKER,
        config: prepared.config,
        provider: prepared.provider,
        label: "A",
        workspacePath: prepared.config.workspacePaths[0],
      });
    } catch (error) {
      connectError = error;
      facts.connectError = error instanceof Error ? error.message : String(error);
    } finally {
      if (STARTING_WINDOW_ENABLED) {
        facts.samples = (await shInContainer(container, `cat ${SAMPLER_LOG} 2>/dev/null || true`))
          .split("\n")
          .filter(Boolean);
        facts.backgroundServe = await shInContainer(
          container,
          "cat /tmp/e2e-background-serve.log 2>/dev/null || true",
        );
        facts.daemonAfterConnect = await readDaemonSnapshot(container);
      }
    }
    if (connectError) throw connectError;

    if (STARTING_WINDOW_ENABLED) {
      const samples = facts.samples as string[];
      // Desktop's serve --daemon --json must appear during starting, otherwise the R4 path will not be covered this time.
      expect(samples.some((line) => /state=starting serveJson=[1-9]/u.test(line))).toBe(true);
      // After the connection is successful, it is still the same Supervisor: Desktop reuses it without reinstalling or starting a new instance.
      expect(facts.daemonAfterConnect).toMatchObject({
        lockPid: startingSupervisorPid,
        state: "ready",
      });
    }

    const capturePath = process.env.E2E_PROVIDER_CAPTURE_PATH?.trim();
    if (!capturePath) throw new Error(`${MARKER}: E2E_PROVIDER_CAPTURE_PATH is not configured`);
    const capture = JSON.parse(await readFile(capturePath, "utf8")) as E2ENetworkCaptureArtifact;
    // The remote agent runs in a Linux container, and X-Platform distinguishes between remote and local model requests.
    const remoteRequests = capture.records
      .filter((record) => record.path.includes("/chat/completions"))
      .filter((record) => record.requestHeaders["x-platform"]?.startsWith("linux-"))
      .map((record) => ({
        platform: record.requestHeaders["x-platform"],
        userAgent: record.requestHeaders["user-agent"],
        appVersion: record.requestHeaders["x-pixcode-app-version"],
      }));
    facts.remoteRequests = remoteRequests;
    expect(remoteRequests.length).toBeGreaterThan(0);
    for (const request of remoteRequests) {
      // The AI ​​SDK appends the ai-sdk/runtime fragment after the product ID; asserts that the first product ID is the App version.
      expect(request.userAgent?.split(" ")[0]).toBe(`PixCode/${appVersion}`);
      expect(request.appVersion).toBe(appVersion);
    }
  });
});
