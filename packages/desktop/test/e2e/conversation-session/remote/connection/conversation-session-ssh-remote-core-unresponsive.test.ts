import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { parseRemoteWorkspaceIdentity } from "@pixcode/shared";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  execInRemoteContainer,
  readRemoteDockerContainer,
  writeRemoteContainerFile,
} from "#e2e/helpers/remote-docker-target";
import {
  disconnectRemoteSource,
  reconnectRemoteProject,
} from "#e2e/helpers/remote-project-actions";
import {
  installAndStartRemoteDaemon,
  isRemotePidAlive,
  readRemoteDaemonFiles,
  type RemoteAccount,
} from "#e2e/helpers/remote-restart-stale-daemon";
import {
  connectSSHWorkspace,
  readRemoteTabSnapshot,
  readSSHRuntimeConfig,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// Real SSH verification of ZCT-2113570821476302848 (native Docker runner): after the event loop of the remote Core is filled with synchronization work,
// No heartbeat is sent, no handshake is responded, SIGTERM is invalid, the old Supervisor keeps reporting ready, and the device can only be manually killed -9.
// After the repair, Supervisor will SIGKILL and restart after crashing if it cannot receive Core messages for 6 consecutive heartbeat cycles, and Desktop can be reconnected.
// The same use case first verifies two scenarios that cannot be accidentally killed: normal idle time exceeds the judgment time, and the entire remote end is suspended and then resumed.
const MARKER = "E2E_SSH_REMOTE_CORE_UNRESPONSIVE";
const DEV: RemoteAccount = { user: "dev", home: "/home/dev" };
const PROJECT_DIR = "/home/dev/e2e-core-unresponsive-project";
const SPIN_FLAG = "/home/dev/.e2e-core-spin";
const SPIN_PID_FILE = "/home/dev/.e2e-core-spin-pid";
const SEAM_SCRIPT = "/home/dev/.e2e-core-spin.cjs";
// The judgment time is 6 × 10 seconds; both idle and suspended conditions must be significantly longer than this to prove that there will be no accidental killing.
const LONGER_THAN_LIVENESS_LIMIT_MS = 75_000;
const desktopRoot = process.cwd();
const execFileAsync = promisify(execFile);
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/ssh-remote-core-unresponsive",
);

// Only works on server-core.js. When a marked file appears, it is claimed by a Core (unlink atom) and then enters a synchronization infinite loop:
// The same as the accident, the event loop is stuck, the CPU is full, and the SIGTERM processing of the JS layer never reaches its turn. The restarted Core is no longer claimed.
const SEAM = `if (/server-core\\.js$/.test(process.argv[1] || "")) {
  const fs = require("node:fs");
  const timer = setInterval(() => {
    try {
      fs.unlinkSync(${JSON.stringify(SPIN_FLAG)});
    } catch {
      return;
    }
    clearInterval(timer);
    fs.writeFileSync(${JSON.stringify(SPIN_PID_FILE)}, String(process.pid));
    for (;;) {}
  }, 200);
  timer.unref();
}
`;

interface CoreStatus {
  state?: string;
  pid?: number | null;
  port?: number | null;
  generation?: number;
  lastExitReason?: string | null;
  crashBudget?: { crashCount?: number };
}

async function readCoreStatus(container: string): Promise<CoreStatus> {
  const { status } = await readRemoteDaemonFiles(container, DEV);
  if (!status) throw new Error(`${MARKER}: Remote has no status.json`);
  return status as CoreStatus;
}

async function sh(container: string, script: string): Promise<string> {
  return (await execInRemoteContainer(container, ["bash", "-c", script])).stdout.trim();
}

/** Whether the first line of the response can be read from Core's HTTP port within 3 seconds; any status code is considered a response. */
async function coreAnswersHttp(container: string, port: number): Promise<boolean> {
  const reply = await sh(
    container,
    `timeout 3 bash -c 'exec 3<>/dev/tcp/127.0.0.1/${port}; printf "GET /api/server-info HTTP/1.1\\r\\nHost: 127.0.0.1\\r\\nConnection: close\\r\\n\\r\\n" >&3; head -c 12 <&3' || true`,
  );
  return reply.startsWith("HTTP/");
}

/** The number of CPU clocks consumed by the process in 2 seconds (utime+stime of /proc/<pid>/stat, unit 1/CLK_TCK seconds). */
async function sampleCpuTicks(container: string, pid: number): Promise<number> {
  return Number(
    await sh(
      container,
      `a=$(awk '{print $14+$15}' /proc/${pid}/stat); sleep 2; b=$(awk '{print $14+$15}' /proc/${pid}/stat); echo $((b-a))`,
    ),
  );
}

async function readProjectConnectionState(identity: string): Promise<string | null> {
  return browser.execute(
    (workspaceIdentity) =>
      document.querySelector<HTMLElement>(
        `[data-project-workspace-identity=${JSON.stringify(workspaceIdentity)}]`,
      )?.dataset.connectionState ?? null,
    identity,
  );
}

/** "Can reconnect" from the user perspective: Disconnect first (if still online), then reconnect from the project line, and wait until the remote tab gets the session. */
async function reconnectProjectAsUser(identity: string, sourceServerId: string): Promise<string> {
  let state: string | null = null;
  await browser.waitUntil(
    async () => {
      state = await readProjectConnectionState(identity);
      return state === "online" || state === "offline" || state === "failed";
    },
    {
      timeout: 120_000,
      interval: 1_000,
      timeoutMsg: `${MARKER}: Project connection state did not stabilize`,
    },
  );
  if (state === "online") {
    await disconnectRemoteSource(sourceServerId, MARKER, { workspaceIdentities: [identity] });
  }
  await reconnectRemoteProject(identity, MARKER);
  const snapshot = await readRemoteTabSnapshot(identity, PROJECT_DIR);
  if (!snapshot.remoteSessionId)
    throw new Error(`${MARKER}: Remote tab has no session after reconnect`);
  return snapshot.remoteSessionId;
}

function sleep(ms: number): Promise<void> {
  return new Promise((done) => setTimeout(done, ms));
}

describe(`${MARKER}: automatic recovery after the remote Core event loop hangs`, () => {
  const facts: Record<string, unknown> = {};
  let container = "";
  let identity = "";
  let sourceServerId = "";

  before(async function () {
    this.timeout(10 * 60_000);
    const config = readSSHRuntimeConfig(MARKER);
    container = readRemoteDockerContainer(MARKER);
    const appVersion = (
      JSON.parse(readFileSync(resolve(desktopRoot, "../../package.json"), "utf8")) as {
        version: string;
      }
    ).version;
    await prepareV4ConversationE2E({ skipProvider: true });
    await execInRemoteContainer(container, ["mkdir", "-p", PROJECT_DIR]);
    await execInRemoteContainer(container, ["rm", "-f", SPIN_FLAG, SPIN_PID_FILE]);
    await writeRemoteContainerFile(container, SEAM_SCRIPT, SEAM);
    await installAndStartRemoteDaemon(container, DEV, {
      desktopRoot,
      appVersion,
      nodeOptions: `--require=${SEAM_SCRIPT}`,
    });
    const tab = await connectSSHWorkspace({
      config,
      caseMarker: MARKER,
      workspacePath: PROJECT_DIR,
    });
    identity = tab.workspaceIdentity!;
    sourceServerId = parseRemoteWorkspaceIdentity(identity)?.sourceServerId ?? "";
    if (!sourceServerId) throw new Error(`${MARKER}: Project identity has no sourceServerId`);
    facts.connected = await readCoreStatus(container);
  });

  after(async () => {
    await execFileAsync("docker", ["unpause", container]).catch(() => undefined);
    await mkdir(artifactDir, { recursive: true });
    await writeFile(
      resolve(artifactDir, "ssh-remote-core-unresponsive.json"),
      JSON.stringify(facts, null, 2),
    );
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("When heartbeat is idle for more than the judgment time normally, the Core will not be restarted.", async function () {
    this.timeout(5 * 60_000);
    const before = await readCoreStatus(container);
    expect(before).toMatchObject({ state: "ready" });
    await sleep(LONGER_THAN_LIVENESS_LIMIT_MS);
    const after = await readCoreStatus(container);
    facts.idle = { before, after };
    expect(after).toMatchObject({
      state: "ready",
      pid: before.pid,
      generation: before.generation,
      port: before.port,
    });
    expect(await coreAnswersHttp(container, after.port as number)).toBe(true);
  });

  it("If the entire remote end is suspended for more than the judgment time and then resumed, the Core will not be accidentally killed and the Desktop can still be connected.", async function () {
    this.timeout(8 * 60_000);
    const before = await readCoreStatus(container);
    // docker pause freezes all processes (sshd, Supervisor, Core) in the container, which is equivalent to host hibernation or VM suspension;
    // The monotonic clock advances as usual during the freeze, and the liveness check compared by clock will accidentally kill the Core after recovery.
    await execFileAsync("docker", ["pause", container]);
    await sleep(LONGER_THAN_LIVENESS_LIMIT_MS);
    await execFileAsync("docker", ["unpause", container]);
    await sleep(20_000);
    const after = await readCoreStatus(container);
    facts.paused = { before, after };
    expect(after).toMatchObject({
      state: "ready",
      pid: before.pid,
      generation: before.generation,
    });
    expect(await isRemotePidAlive(container, DEV, before.pid as number)).toBe(true);
    facts.pausedReconnectSessionId = await reconnectProjectAsUser(identity, sourceServerId);
  });

  it("The Core event loop is automatically replaced after it is stuck, and the Desktop is reconnected successfully.", async function () {
    this.timeout(10 * 60_000);
    const before = await readCoreStatus(container);
    expect(before).toMatchObject({ state: "ready" });
    const stuckPid = before.pid as number;

    // 1. Replay the accident scene: Core enters a synchronization infinite loop.
    await execInRemoteContainer(container, ["touch", SPIN_FLAG]);
    await browser.waitUntil(
      async () =>
        (await sh(container, `cat ${SPIN_PID_FILE} 2>/dev/null || true`)) === String(stuckPid),
      {
        timeout: 15_000,
        interval: 200,
        timeoutMsg: `${MARKER}: Current Core did not enter an infinite loop`,
      },
    );
    const stuckAt = Date.now();
    const cpuTicks = await sampleCpuTicks(container, stuckPid);
    const httpWhileStuck = await coreAnswersHttp(container, before.port as number);
    // SIGTERM is taken over by Core's JS processing function and will not be executed when the event loop is stuck.
    await execInRemoteContainer(container, ["kill", "-TERM", String(stuckPid)]);
    await sleep(3_000);
    const aliveAfterSigterm = await isRemotePidAlive(container, DEV, stuckPid);
    const statusWhileStuck = await readCoreStatus(container);
    facts.stuck = { stuckPid, cpuTicks, httpWhileStuck, aliveAfterSigterm, statusWhileStuck };
    expect(cpuTicks).toBeGreaterThanOrEqual(100);
    expect(httpWhileStuck).toBe(false);
    expect(aliveAfterSigterm).toBe(true);
    expect(statusWhileStuck).toMatchObject({ state: "ready", pid: stuckPid });

    // 2. Repair point: Supervisor determines that it is unresponsive, SIGKILL stuck Core and starts a new generation.
    let recovered: CoreStatus | undefined;
    await browser
      .waitUntil(
        async () => {
          const status = await readCoreStatus(container);
          if (
            status.state === "ready" &&
            typeof status.pid === "number" &&
            status.pid !== stuckPid &&
            (status.generation ?? 0) > (before.generation ?? 0)
          ) {
            recovered = status;
            return true;
          }
          return false;
        },
        { timeout: 120_000, interval: 1_000 },
      )
      .catch(() => undefined);
    facts.recovered = recovered ?? (await readCoreStatus(container));
    facts.recoveredAfterMs = Date.now() - stuckAt;
    if (!recovered) {
      throw new Error(
        `${MARKER}: Hung Core was not replaced by the Supervisor within 120 seconds; status=${JSON.stringify(facts.recovered)}`,
      );
    }
    expect(recovered.lastExitReason).toContain("core unresponsive");
    expect(recovered.crashBudget?.crashCount).toBe(1);
    expect(await isRemotePidAlive(container, DEV, stuckPid)).toBe(false);
    expect(await coreAnswersHttp(container, recovered.port as number)).toBe(true);

    // 3. Desktop side: Record whether it has been automatically restored, and then reconnect according to user operations. It must be successful.
    facts.projectStateAfterRecovery = await readProjectConnectionState(identity);
    facts.reconnectSessionId = await reconnectProjectAsUser(identity, sourceServerId);
    const final = await readCoreStatus(container);
    facts.final = final;
    expect(final).toMatchObject({ state: "ready", pid: recovered.pid });
    await browser.saveScreenshot(resolve(artifactDir, "reconnected.png"));
  });
});
