import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { WorkspaceHookTrustRecord } from "@pixcode/contracts";
import { createFileWorkspaceHookTrustStore } from "../src/storage/workspace-hook-trust-store.js";

/**
 * Lock ownership and stale recycling (CR-02 return).
 *
 * Bug background: The lock only relies on the fixed .lock path + mtime. The lock content is empty and unconditional when released.
 * Unlink, stale recycling only depends on age. Two hazard chains:
 * 1. Lock-holding process A is resumed after being suspended by system sleep/debugging for more than staleLockMs, and its finally
 *    Unconditional unlink will delete the lock of "new holder B after recycling", and the third writer C can
 *    Enter the critical section concurrently with B.
 * 2. mtime cannot distinguish between "holder death" and "holder paused or slow" - if A is just slow, B will
 *    Inadvertent recycling, A/B is based on different old snapshots read-modify-write, the committed revoke may
 *    Restored by old grant snapshot.
 *
 * Repair contract:
 * 1. Write the lock content into {pid, token}; reread and verify the token before releasing it. Locks that are not your own will never be deleted.
 * 2. Do a pid survival check before stale recycling: if the holding process is still alive, it will not be recycled (wait for it to release itself);
 *    It cannot be resolved (old version of null lock) or the pid is dead before it is recycled.
 */

const roots: string[] = [];
const DIGEST_A = "a".repeat(64);
const DEAD_PID = 999_999_999; // Far beyond the typical pid upper limit, the probability that the process does not exist approaches 1

async function root(): Promise<string> {
  const value = await mkdtemp(join(tmpdir(), "pixcode-hook-store-lock-"));
  roots.push(value);
  return value;
}

function record(workspaceIdentity: string, digest: string): WorkspaceHookTrustRecord {
  return {
    workspaceIdentity,
    hookDeclarationDigest: digest,
    digestAlgorithm: "sha256",
    decision: "trusted",
    grantedAt: "2026-08-06T00:00:00.000Z",
    eventAtGrant: "SessionStart",
    displayCommandAtGrant: "echo trusted",
    sourcePathAtGrant: ".pixcode/config.json",
    sourceDiscoveryOrderAtGrant: 0,
    matcherAtGrant: "startup",
    matcherIndexAtGrant: 0,
    hookIndexAtGrant: 0,
  };
}

function deferred<T = void>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

async function ageLockBeyond(lockPath: string, staleLockMs: number): Promise<void> {
  const staleTime = new Date(Date.now() - staleLockMs * 12);
  await utimes(lockPath, staleTime, staleTime);
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((value) => rm(value, { recursive: true, force: true })));
});

describe("FileWorkspaceHookTrustStore lock ownership（CR-02）", () => {
  it("Contract 3a (CR-01): pid survives but startup time is inconsistent (PID reuse) → overage lock must be recycled", async () => {
    const dir = await root();
    const filePath = join(dir, "workspace-hook-trust-v1.json");
    const lockPath = `${filePath}.lock`;

    // Use a real living external process to simulate "pid being reused to unrelated processes": the pid of the lock record
    // Currently alive (the child process), but the startTime in the lock belongs to the original instance that has long since died.
    const sleeper = spawn(process.execPath, ["-e", "setInterval(() => {}, 60000)"], {
      stdio: "ignore",
    });
    try {
      const reusedStartTime = Date.now() - 86_400_000;
      await writeFile(
        lockPath,
        `${JSON.stringify({ pid: sleeper.pid, startTime: reusedStartTime, token: "dead-original" })}\n`,
        "utf8",
      );
      await ageLockBeyond(lockPath, 5_000);

      // Inject identity probe: reports the real startup time of the current instance for this pid (different from the lock).
      const storeB = createFileWorkspaceHookTrustStore({
        filePath,
        staleLockMs: 5_000,
        lockTimeoutMs: 5_000,
        probeProcessStartTime: async () => Date.now() - 1_000,
      });
      await storeB.grant([record("/ws/owner-b", DIGEST_A)]);

      const loaded = await storeB.load();
      expect(loaded.status).toBe("ok");
      await expect(stat(lockPath)).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      sleeper.kill();
      await new Promise((resolve) => {
        sleeper.once("exit", resolve);
        setTimeout(resolve, 2_000);
      });
    }
  });

  it("Contract 4: Failed to write owner metadata → No empty locks and handles remain", async () => {
    const dir = await root();
    const filePath = join(dir, "workspace-hook-trust-v1.json");
    const lockPath = `${filePath}.lock`;

    const store = createFileWorkspaceHookTrustStore({
      filePath,
      writeLockOwnerMetadata: async () => {
        throw new Error("disk full while writing lock metadata");
      },
    });
    await expect(store.grant([record("/ws/owner-b", DIGEST_A)])).rejects.toThrow(/disk full/);
    // Key: After open("wx") succeeds but fails to write metadata, you must clean up the empty lock you just created.
    // Otherwise the next writer will read an unresolved unowned lock.
    await expect(stat(lockPath)).rejects.toMatchObject({ code: "ENOENT" });

    // After cleaning, subsequent mutations can proceed normally.
    const retry = createFileWorkspaceHookTrustStore({ filePath });
    await retry.grant([record("/ws/owner-b", DIGEST_A)]);
    const loaded = await retry.load();
    expect(loaded.status).toBe("ok");
  });

  it("Contract 1: The old owner restored after being recycled shall not delete the new owner's lock", async () => {
    const dir = await root();
    const filePath = join(dir, "workspace-hook-trust-v1.json");
    const lockPath = `${filePath}.lock`;

    // A holds the lock and is paused in the critical section (before rename).
    const writerAHold = deferred<void>();
    const releaseWriterA = deferred<void>();
    const storeA = createFileWorkspaceHookTrustStore({
      filePath,
      beforeRename: async () => {
        writerAHold.resolve();
        await releaseWriterA.promise;
      },
    });
    const grantA = storeA.grant([record("/ws/owner-a", DIGEST_A)]);
    await writerAHold.promise;

    // Simulate that A's lock has been reclaimed by stale and B has established a new lock (different pid + token):
    // Directly overwrite the holding information of B in the lock file.
    const lockOfB = `${JSON.stringify({ pid: DEAD_PID, token: "owner-b-token" })}\n`;
    await writeFile(lockPath, lockOfB, "utf8");

    // Release A: Its finally must not remove B's lock.
    releaseWriterA.resolve();
    await grantA;

    const lockContent = await readFile(lockPath, "utf8");
    expect(lockContent).toBe(lockOfB);
  });

  it("Contract 2a: Locks that are overage but hold the process alive must not be reclaimed (suspended ≠ death)", async () => {
    const dir = await root();
    const filePath = join(dir, "workspace-hook-trust-v1.json");
    const lockPath = `${filePath}.lock`;

    // Handwrite a "alive but overage" lock: pid = this process (alive).
    await writeFile(
      lockPath,
      `${JSON.stringify({ pid: process.pid, token: "slow-but-alive" })}\n`,
      "utf8",
    );
    await ageLockBeyond(lockPath, 5_000);

    // Another writer must not be able to get the lock within lockTimeoutMs (livelock is not reclaimed).
    const storeB = createFileWorkspaceHookTrustStore({
      filePath,
      staleLockMs: 5_000,
      lockTimeoutMs: 300,
    });
    await expect(storeB.grant([record("/ws/owner-b", DIGEST_A)])).rejects.toThrow(
      /Timed out acquiring/,
    );
    // The lock is left as is.
    expect(await readFile(lockPath, "utf8")).toContain("slow-but-alive");
  });

  it("Contract 2b: The overage lock held by the process that has died will be recycled normally, and the mutation will not be stuck.", async () => {
    const dir = await root();
    const filePath = join(dir, "workspace-hook-trust-v1.json");
    const lockPath = `${filePath}.lock`;

    // Handwriting a "dead and over-aged" lock (remnants of a crash).
    await writeFile(
      lockPath,
      `${JSON.stringify({ pid: DEAD_PID, token: "dead-owner" })}\n`,
      "utf8",
    );
    await ageLockBeyond(lockPath, 5_000);

    const storeB = createFileWorkspaceHookTrustStore({
      filePath,
      staleLockMs: 5_000,
      lockTimeoutMs: 5_000,
    });
    await storeB.grant([record("/ws/owner-b", DIGEST_A)]);

    const loaded = await storeB.load();
    expect(loaded.status).toBe("ok");
    await expect(stat(lockPath)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("Contract 2c: The old version’s empty lock (no pid can be checked) will still be recycled as unowned after it expires, and the upgrade will not be stuck.", async () => {
    const dir = await root();
    const filePath = join(dir, "workspace-hook-trust-v1.json");
    const lockPath = `${filePath}.lock`;

    await writeFile(lockPath, "", "utf8");
    await ageLockBeyond(lockPath, 5_000);

    const store = createFileWorkspaceHookTrustStore({
      filePath,
      staleLockMs: 5_000,
      lockTimeoutMs: 5_000,
    });
    await store.grant([record("/ws/upgraded", DIGEST_A)]);
    await expect(stat(lockPath)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("Concurrent grant/revoke multiple writers: revoked records must not be restored by old grant snapshots", async () => {
    const dir = await root();
    const filePath = join(dir, "workspace-hook-trust-v1.json");

    const seed = createFileWorkspaceHookTrustStore({ filePath });
    await seed.grant([record("/ws/victim", DIGEST_A)]);

    const writers = ["/ws/w1", "/ws/w2", "/ws/w3"].map((identity, index) =>
      createFileWorkspaceHookTrustStore({
        filePath,
        staleLockMs: 1,
        lockTimeoutMs: 10_000,
      }).grant([record(identity, `${String(index + 1).repeat(64)}`)]),
    );
    const revoker = createFileWorkspaceHookTrustStore({
      filePath,
      staleLockMs: 1,
      lockTimeoutMs: 10_000,
    }).revoke({ workspaceIdentity: "/ws/victim" });

    await Promise.all([...writers, revoker]);

    const final = await createFileWorkspaceHookTrustStore({ filePath }).load();
    expect(final.status).toBe("ok");
    if (final.status !== "ok") return;
    expect(final.records.some((item) => item.workspaceIdentity === "/ws/victim")).toBe(false);
    expect(final.records).toHaveLength(3);
  });
});
