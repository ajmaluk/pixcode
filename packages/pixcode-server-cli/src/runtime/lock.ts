import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, rm } from "node:fs/promises";
import type { FileHandle } from "node:fs/promises";
import { dirname } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

interface LockOwnerRecord {
  ownerToken?: string;
  pid?: number;
  processIdentity?: string;
}

// Lock and recovery-gate tokens currently held by this process. When PID equals self, only these prove the lock was written by this process.
const heldOwnerTokens = new Set<string>();
let ownProcessIdentity: Promise<string | null | undefined> | undefined;

/** The lock held by this instance is no longer on path: `missing` means the lock file is gone, `taken` means the lock on path belongs to another owner. */
export type DataRootLockLoss = "missing" | "taken";

export type DataRootLockInspection =
  | { state: "missing" }
  | { state: "active"; pid: number }
  | { state: "stale"; pid: number }
  | { state: "invalid" }
  | { state: "unreadable"; error: unknown };

export class DataRootLock {
  private handle: FileHandle | undefined;
  private ownerToken: string | undefined;
  public constructor(private readonly path: string) {}

  public async inspect(): Promise<DataRootLockInspection> {
    let raw: string;
    try {
      raw = await readFile(this.path, "utf8");
    } catch (error: unknown) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") {
        return { state: "missing" };
      }
      return { state: "unreadable", error };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { state: "invalid" };
    }
    const record = toOwnerRecord(parsed);
    const pid = record.pid;
    if (pid === undefined) return { state: "invalid" };
    return (await isHolderAlive(record)) ? { state: "active", pid } : { state: "stale", pid };
  }

  public async acquire(): Promise<void> {
    await mkdir(dirname(this.path), { recursive: true, mode: 0o700 });
    if (await this.tryAcquireOnce()) return;
    const recoveryPath = `${this.path}.recovery`;
    for (let attempt = 0; attempt < 100; attempt++) {
      const observed = await this.readOwner(this.path);
      if (observed && (await isHolderAlive(observed.record))) {
        throw new Error("Another PixCode Server instance is already running");
      }
      const recoveryToken = await this.tryAcquireRecoveryGate(recoveryPath);
      if (!recoveryToken) {
        await new Promise<void>((resolve) => setTimeout(resolve, 5));
        continue;
      }
      try {
        const current = await this.readOwner(this.path);
        if (current && (await isHolderAlive(current.record))) {
          throw new Error("Another PixCode Server instance is already running");
        }
        if (current) {
          await this.claimStalePath(this.path, current.raw);
        }
        if (await this.tryAcquireOnce()) return;
      } finally {
        await this.releaseOwnedPath(recoveryPath, recoveryToken);
        heldOwnerTokens.delete(recoveryToken);
      }
      await new Promise<void>((resolve) => setTimeout(resolve, 5));
    }
    throw new Error("Another PixCode Server instance is already running");
  }

  /**
   * Returns the reason when the lock on path is no longer the one written by this instance: `missing` if the file is gone,
   * `taken` if replaced by another owner; null if still held. Only recognizes these two definite proofs; read errors (permission, I/O)
   * cannot determine state, so treat as still held rather than exiting the daemon on transient errors.
   */
  public async readLoss(): Promise<DataRootLockLoss | null> {
    const ownerToken = this.ownerToken;
    if (!ownerToken) return null;
    let raw: string;
    try {
      raw = await readFile(this.path, "utf8");
    } catch (error: unknown) {
      return error instanceof Error && "code" in error && error.code === "ENOENT"
        ? "missing"
        : null;
    }
    try {
      return toOwnerRecord(JSON.parse(raw)).ownerToken === ownerToken ? null : "taken";
    } catch {
      // Reading between a new owner's `wx` lock creation and its write completion yields incomplete content, which also means the path belongs to someone else.
      return "taken";
    }
  }

  public async release(): Promise<void> {
    await this.handle?.close().catch(() => undefined);
    this.handle = undefined;
    const token = this.ownerToken;
    this.ownerToken = undefined;
    if (token) {
      await this.releaseOwnedPath(this.path, token);
      heldOwnerTokens.delete(token);
    }
  }

  private async tryAcquireOnce(): Promise<boolean> {
    const ownerToken = randomUUID();
    let handle: FileHandle | undefined;
    try {
      const record = await createOwnerRecord(ownerToken);
      handle = await open(this.path, "wx", 0o600);
      heldOwnerTokens.add(ownerToken);
      await handle.writeFile(`${JSON.stringify(record)}\n`);
      this.handle = handle;
      this.ownerToken = ownerToken;
      return true;
    } catch (error: unknown) {
      if (error instanceof Error && "code" in error && error.code === "EEXIST") return false;
      await handle?.close().catch(() => undefined);
      const observed = await this.readOwner(this.path);
      if (observed?.record.ownerToken === ownerToken) {
        await this.releaseOwnedPath(this.path, ownerToken);
      }
      heldOwnerTokens.delete(ownerToken);
      throw error;
    }
  }

  private async readOwner(path: string): Promise<{
    raw: string;
    record: LockOwnerRecord;
  } | null> {
    let raw: string;
    try {
      raw = await readFile(path, "utf8");
    } catch {
      return null;
    }
    try {
      return { raw, record: toOwnerRecord(JSON.parse(raw)) };
    } catch {
      return { raw, record: {} };
    }
  }

  private async tryAcquireRecoveryGate(path: string): Promise<string | null> {
    const ownerToken = randomUUID();
    let handle: FileHandle | undefined;
    try {
      const record = await createOwnerRecord(ownerToken);
      handle = await open(path, "wx", 0o600);
      heldOwnerTokens.add(ownerToken);
      await handle.writeFile(`${JSON.stringify(record)}\n`);
      await handle.close();
      return ownerToken;
    } catch (error: unknown) {
      if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) {
        await handle?.close().catch(() => undefined);
        const observed = await this.readOwner(path);
        if (observed?.record.ownerToken === ownerToken) {
          await this.releaseOwnedPath(path, ownerToken);
        }
        heldOwnerTokens.delete(ownerToken);
        throw error;
      }
    } finally {
      await handle?.close().catch(() => undefined);
    }
    const observed = await this.readOwner(path);
    if (!observed || !(await isHolderAlive(observed.record))) {
      if (observed) await this.claimStalePath(path, observed.raw);
      return null;
    }
    return null;
  }

  private async claimStalePath(path: string, expectedRaw: string): Promise<void> {
    const quarantine = `${path}.stale-${process.pid}-${randomUUID()}`;
    try {
      await rename(path, quarantine);
    } catch (error: unknown) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return;
      throw error;
    }
    const claimedRaw = await readFile(quarantine, "utf8").catch(() => null);
    if (claimedRaw === expectedRaw) {
      await rm(quarantine, { force: true });
      return;
    }
    // Must restore if a stale observation mistakenly claimed a newcomer's lock; never delete a new owner's lock.
    await rename(quarantine, path).catch(() => undefined);
  }

  private async releaseOwnedPath(path: string, ownerToken: string): Promise<void> {
    const observed = await this.readOwner(path);
    if (observed?.record.ownerToken !== ownerToken) return;
    const quarantine = `${path}.release-${process.pid}-${randomUUID()}`;
    try {
      await rename(path, quarantine);
    } catch {
      return;
    }
    const claimed = await this.readOwner(quarantine);
    if (claimed?.record.ownerToken === ownerToken) {
      await rm(quarantine, { force: true });
      return;
    }
    await rename(quarantine, path).catch(() => undefined);
  }
}

function toOwnerRecord(parsed: unknown): LockOwnerRecord {
  if (typeof parsed !== "object" || parsed === null) return {};
  const value = parsed as { ownerToken?: unknown; pid?: unknown; processIdentity?: unknown };
  return {
    ownerToken: typeof value.ownerToken === "string" ? value.ownerToken : undefined,
    pid:
      typeof value.pid === "number" && Number.isInteger(value.pid) && value.pid > 0
        ? value.pid
        : undefined,
    processIdentity: typeof value.processIdentity === "string" ? value.processIdentity : undefined,
  };
}

async function createOwnerRecord(ownerToken: string): Promise<Record<string, unknown>> {
  ownProcessIdentity ??= readProcessIdentity(process.pid);
  const processIdentity = await ownProcessIdentity;
  return {
    pid: process.pid,
    acquiredAt: Date.now(),
    ownerToken,
    ...(processIdentity ? { processIdentity } : {}),
  };
}

// Bug reason: old logic checked liveness by PID alone (PID equals self, kill 0 succeeds, or EPERM all counted as alive).
// After a container or WSL distro restarts, all processes are gone while the lock file remains; the same startup order gives the new Supervisor
// the old PID in the lock or another process gets that PID, so the leftover lock is treated as alive and Supervisor always fails with "already running" and exits 1.
// Check liveness by verifying process identity: only a matching identity is the process that wrote the lock.
async function isHolderAlive(record: LockOwnerRecord): Promise<boolean> {
  const pid = record.pid;
  if (pid === undefined) return false;
  if (pid === process.pid) {
    return record.ownerToken !== undefined && heldOwnerTokens.has(record.ownerToken);
  }
  if (record.processIdentity !== undefined) {
    const current = await readProcessIdentity(pid);
    if (current !== undefined) return current === record.processIdentity;
  }
  // Locks written by older versions lack the identity field, or identity cannot be read on this platform, so fall back to PID check.
  // Bug reason: kill(pid, 0) also succeeds on exited but unreaped processes (zombies); in containers where PID 1 does not reap children,
  // legacy-format locks stay "held" by zombies forever. On Linux, check process state to exclude zombies before checking by PID.
  if (process.platform === "linux" && (await readProcessIdentity(pid)) === null) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    // ESRCH: process does not exist. EPERM: PID belongs to another user; lock file is 0600 so only the current user can read it,
    // meaning the lock could not have been written by another user's process and the PID was reused.
    return false;
  }
}

/**
 * Reads process identity. PIDs can be reused, process start times cannot.
 * - Linux: boot_id + starttime from /proc/<pid>/stat. Container restarts share the kernel so boot_id stays the same while starttime changes;
 *   full host reboots change boot_id, ruling out coincidental starttime matches.
 * - macOS: launch timestamp from `ps`, formatted in fixed UTC.
 * Returns null if the process does not exist, undefined if identity cannot be read.
 */
async function readProcessIdentity(pid: number): Promise<string | null | undefined> {
  if (process.platform === "linux") {
    let stat: string;
    try {
      stat = await readFile(`/proc/${pid}/stat`, "utf8");
    } catch (error: unknown) {
      return error instanceof Error && "code" in error && error.code === "ENOENT"
        ? null
        : undefined;
    }
    // The comm field may contain spaces and parentheses; counting after the last ")", state is field 3 and starttime is field 22.
    const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
    // Bug reason (ZCT-2117275161536565248): Docker container PID 1 is often `sleep infinity` or similar that does not reap children,
    // so an abnormally terminated Supervisor becomes a zombie whose /proc/<pid>/stat and starttime remain, causing identity checks to treat it as alive
    // and every new Supervisor to exit 1 until the container restarts. Zombies (Z) and dead (X) processes have released all fds, ports, and memory
    // and can no longer hold the lock, so treat them as nonexistent. Node exits the process when the main thread finishes; a live Supervisor is never in Z or X.
    if (fields[0] === "Z" || fields[0] === "X") return null;
    const startTime = fields[19];
    if (!startTime) return undefined;
    const bootId = await readFile("/proc/sys/kernel/random/boot_id", "utf8").catch(() => "");
    return `${bootId.trim()}:${startTime}`;
  }
  if (process.platform === "darwin") {
    try {
      // Bug reason: `ps` formats lstart in the calling process's timezone. When the lock writer and checker have different TZ
      // (e.g., an SSH process with TZ set vs. a launchd-spawned Supervisor, or across system timezone changes), the same process gets different identities
      // and a live lock holder is judged stale and taken over. Pin to UTC so identity depends only on process start time.
      const { stdout } = await execFileAsync("ps", ["-o", "lstart=", "-p", String(pid)], {
        env: { ...process.env, LC_ALL: "C", TZ: "UTC" },
      });
      return stdout.trim() || null;
    } catch (error: unknown) {
      // `ps` exits with code 1 when the PID is not found; when `ps` itself is unavailable, `code` is a string.
      return error instanceof Error && "code" in error && typeof error.code === "number"
        ? null
        : undefined;
    }
  }
  return undefined;
}
