import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { execInRemoteContainer } from "#e2e/helpers/remote-docker-target";

// Real verification of R7 remote environment restart (native Docker runner): After the container is restarted, all processes are gone, and the processes under run/
// server.lock and status.json remain on the disk, and the PID is reassigned from the small number. The use case points the PID in the residual file to
// A surviving process with the same user reproduces "the old PID is reused" and then connects from the Desktop.

const execFileAsync = promisify(execFile);

/** Remote account: SSH use case to log in to dev, Docker transport is executed as the container's default user root. */
export interface RemoteAccount {
  user: string;
  home: string;
}

export interface RemoteDaemonFiles {
  lock: Record<string, unknown> | null;
  status: Record<string, unknown> | null;
}

async function shAs(container: string, account: RemoteAccount, script: string): Promise<string> {
  return (
    await execInRemoteContainer(container, ["env", `HOME=${account.home}`, "sh", "-c", script], {
      user: account.user,
    })
  ).stdout;
}

/** Use the same archive that Desktop will install to preinstall the remote end and start the daemon so that the connection directly enters ensureDaemon. */
export async function installAndStartRemoteDaemon(
  container: string,
  account: RemoteAccount,
  options: {
    desktopRoot: string;
    appVersion: string;
    /** Inject NODE_OPTIONS into the remote Supervisor/Core to test the seam; the daemon pulled up by update will be stopped first. */
    nodeOptions?: string;
  },
): Promise<void> {
  await installRemoteServerArchive(container, account, options);
  await shAs(
    container,
    account,
    [
      "set -eu",
      ...(options.nodeOptions
        ? [
            `"$HOME/.pixcode/server/bin/pixcode" stop --wait --server-root "$HOME/.pixcode/server" --json >/dev/null`,
          ]
        : []),
      // Direct preinstallation bypasses Desktop's ensureDaemon; failure to prepare the key will cause Core to exit before entering the scenario to be tested.
      // Reuse the production startup entry to create a private credential key, and you cannot write any test keys or bypass security checks.
      `${options.nodeOptions ? `NODE_OPTIONS='${options.nodeOptions}' ` : ""}PIXCODE_SERVER_SKIP_SERVICE_REGISTRATION=1 "$HOME/.pixcode/server/bin/pixcode" serve --daemon --prepare-credentials --server-root "$HOME/.pixcode/server" --json >/dev/null`,
    ].join("; "),
  );
}

/** Use Desktop to install the same archive to the remote `~/.pixcode/server` without starting the daemon. */
export async function installRemoteServerArchive(
  container: string,
  account: RemoteAccount,
  options: { desktopRoot: string; appVersion: string },
): Promise<void> {
  const machine = (await shAs(container, account, "uname -m")).trim();
  const target = machine === "aarch64" ? "linux-arm64" : "linux-x64";
  const archive = resolve(
    options.desktopRoot,
    "mock-cdn/releases",
    options.appVersion,
    `pixcode-server-${target}.tar.gz`,
  );
  const remoteArchive = `/tmp/e2e-pixcode-server-${account.user}.tar.gz`;
  await execFileAsync("docker", ["cp", archive, `${container}:${remoteArchive}`], {
    maxBuffer: 16 * 1024 * 1024,
  });
  await execInRemoteContainer(container, ["chown", `${account.user}:`, remoteArchive], {
    user: "0",
  });
  await shAs(
    container,
    account,
    [
      "set -eu",
      'b="$HOME/.pixcode/server/.e2e-bootstrap"',
      'rm -rf "$b"',
      'mkdir -p "$b"',
      `tar -xzf ${remoteArchive} -C "$b" --strip-components=1`,
      // The WSL/Docker daemon does not register OS services, which is consistent with the Desktop Docker transport.
      // Installation-only callers will also start the user service directly; as with production update, first prepare the credential store.
      `PIXCODE_SERVER_SKIP_SERVICE_REGISTRATION=1 "$b/bin/pixcode" update --from-archive ${remoteArchive} --prepare-credentials --server-root "$HOME/.pixcode/server" --json >/dev/null`,
      `rm -rf "$b" ${remoteArchive}`,
    ].join("; "),
  );
}

export async function readRemoteDaemonFiles(
  container: string,
  account: RemoteAccount,
): Promise<RemoteDaemonFiles> {
  const read = async (name: string): Promise<Record<string, unknown> | null> => {
    try {
      return JSON.parse(
        await shAs(container, account, `cat "$HOME/.pixcode/server/run/${name}"`),
      ) as Record<string, unknown>;
    } catch {
      return null;
    }
  };
  return { lock: await read("server.lock"), status: await read("status.json") };
}

/** docker restart: All remote processes are terminated and the file system is retained; wait for sshd to restart. */
export async function restartRemoteContainer(container: string): Promise<void> {
  await execFileAsync("docker", ["restart", "--time", "1", container]);
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const sshd = await execInRemoteContainer(container, ["pgrep", "-x", "sshd"], { user: "0" })
      .then(() => true)
      .catch(() => false);
    if (sshd) return;
    await new Promise<void>((done) => setTimeout(done, 200));
  }
  throw new Error(`Container ${container} did not run sshd within 30s after restart`);
}

/** Start an idle process with the same user, which means "the old PID is reused by other processes with the same user". Returns its PID. */
export async function spawnPidReuseHolder(
  container: string,
  account: RemoteAccount,
): Promise<number> {
  // Each account uses a different length of time so that pgrep can uniquely locate it.
  const seconds = account.user === "dev" ? 3601 : 3602;
  await execFileAsync("docker", [
    "exec",
    "--detach",
    "--user",
    account.user,
    container,
    "sleep",
    String(seconds),
  ]);
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const pid = Number(
      (await shAs(container, account, `pgrep -n -f '^sleep ${seconds}$' || true`)).trim(),
    );
    if (Number.isInteger(pid) && pid > 0) return pid;
    await new Promise<void>((done) => setTimeout(done, 100));
  }
  throw new Error(`Could not find sleep ${seconds} in container ${container}`);
}

/**
 * Change the PID in the residual lock to holderPid. When statusPid is holderPid, the status.json snapshot is still ready and
 * If the PID is alive, the probe will reuse the old port (#14–#16); if it is a dead PID, the probe determines that it is not ready and directly serve --daemon (#13).
 * When lockIdentity is given, the processIdentity of the lock is rewritten at the same time, so that the lock holder is determined to be the same process according to the process identity.
 */
export async function pointStaleDaemonFilesAt(
  container: string,
  account: RemoteAccount,
  pids: { lockPid: number; statusPid: number; lockIdentity?: string },
): Promise<void> {
  const replacePid = (file: string, pid: number) =>
    `sed -i -E '0,/"pid"[[:space:]]*:[[:space:]]*[0-9]+/s//"pid":${pid}/' "$HOME/.pixcode/server/run/${file}"`;
  await shAs(
    container,
    account,
    [
      "set -eu",
      replacePid("server.lock", pids.lockPid),
      replacePid("status.json", pids.statusPid),
      ...(pids.lockIdentity
        ? [
            `sed -i -E 's/"processIdentity":"[^"]*"/"processIdentity":"${pids.lockIdentity}"/' "$HOME/.pixcode/server/run/server.lock"`,
          ]
        : []),
    ].join("; "),
  );
}

/** kill -9 The Supervisor in the lock and the Core in the snapshot simulate abnormal death; return after both of them no longer exist. */
export async function killRemoteDaemon(container: string, account: RemoteAccount): Promise<void> {
  const files = await readRemoteDaemonFiles(container, account);
  const pids = [files.lock?.pid, files.status?.pid].filter(
    (pid): pid is number => typeof pid === "number" && pid > 0,
  );
  if (pids.length === 0)
    throw new Error(`Container ${container} has no daemon process to terminate`);
  await shAs(container, account, `kill -9 ${pids.join(" ")} 2>/dev/null || true`);
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const alive = await Promise.all(pids.map((pid) => isRemotePidAlive(container, account, pid)));
    if (alive.every((value) => !value)) return;
    await new Promise<void>((done) => setTimeout(done, 100));
  }
  throw new Error(
    `Daemon processes ${pids.join(",")} in container ${container} did not exit within 10s`,
  );
}

/**
 * Creates an exited but not recycled process (zombie) and returns its PID. The parent process exec becomes a sleep that does not recycle the child process.
 * It is the same as the state after Supervisor/Core dies in a container with PID 1 that does not recycle child processes (ZCT-2117275161536565248).
 */
export async function spawnZombieProcess(
  container: string,
  account: RemoteAccount,
): Promise<number> {
  const seconds = account.user === "dev" ? 3603 : 3604;
  await execFileAsync("docker", [
    "exec",
    "--detach",
    "--user",
    account.user,
    container,
    "sh",
    "-c",
    `sleep 0.5 & exec sleep ${seconds}`,
  ]);
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const zombie = Number(
      (
        await shAs(
          container,
          account,
          // When the child process has not exited, the last judgment in the loop is false; explicitly exit 0 and leave it to the outer polling layer to try again.
          `p=$(pgrep -n -f '^sleep ${seconds}$' || true); [ -n "$p" ] || exit 0; for c in $(pgrep -P "$p" || true); do [ "$(awk '{print $3}' /proc/$c/stat 2>/dev/null)" = Z ] && echo "$c"; done; exit 0`,
        )
      ).trim(),
    );
    if (Number.isInteger(zombie) && zombie > 0) return zombie;
    await new Promise<void>((done) => setTimeout(done, 100));
  }
  throw new Error(`No zombie process appeared in container ${container} within 10s`);
}

/** Read the process identity according to the Linux rules of lock.ts: boot_id plus starttime of /proc/<pid>/stat. */
export async function readRemoteProcessIdentity(
  container: string,
  account: RemoteAccount,
  pid: number,
): Promise<string> {
  // comm may contain spaces; like lock.ts, counting from the last ")", starttime is the 20th field after that.
  return (
    await shAs(
      container,
      account,
      `printf '%s:%s' "$(cat /proc/sys/kernel/random/boot_id)" "$(awk '{ s = $0; sub(/.*\\) /, "", s); split(s, f, " "); print f[20] }' /proc/${pid}/stat)"`,
    )
  ).trim();
}

/** When the remote end uses systemd as PID 1 (`run-local-docker.mjs --systemd`), the SSH connection uses the OS service startup mode. */
export async function isRemoteSystemdTarget(container: string): Promise<boolean> {
  return await execInRemoteContainer(container, ["test", "-d", "/run/systemd/system"], {
    user: "0",
  })
    .then(() => true)
    .catch(() => false);
}

/**
 * After ready, kill -9 Core continuously until the Supervisor exhausts the crash budget and enters crash-loop-stopped (R3-ISSUE-031).
 * Wait for a new Core to come up each time before terminating it, so that each Terminal counts towards the crash budget. Return the final status.json.
 */
export async function driveRemoteCrashLoop(
  container: string,
  account: RemoteAccount,
): Promise<Record<string, unknown> | null> {
  const deadline = Date.now() + 120_000;
  let lastKilled: number | undefined;
  while (Date.now() < deadline) {
    const { status } = await readRemoteDaemonFiles(container, account);
    if (status?.state === "crash-loop-stopped") return status;
    const pid = status?.pid;
    if (status?.state === "ready" && typeof pid === "number" && pid !== lastKilled) {
      await shAs(container, account, `kill -9 ${pid} 2>/dev/null || true`);
      lastKilled = pid;
    }
    await new Promise<void>((done) => setTimeout(done, 200));
  }
  throw new Error(`Container ${container} did not reach crash-loop-stopped within 120s`);
}

export async function isRemotePidAlive(
  container: string,
  account: RemoteAccount,
  pid: number,
): Promise<boolean> {
  return (await shAs(container, account, `kill -0 ${pid} 2>/dev/null && echo alive || echo dead`))
    .trim()
    .startsWith("alive");
}
