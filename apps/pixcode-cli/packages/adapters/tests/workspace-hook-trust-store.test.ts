import { chmod, mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceHookTrustRecord } from "@pixcode/contracts";
import {
  createFileWorkspaceHookTrustStore,
  resolveWorkspaceHookTrustStorePath,
} from "../src/storage/workspace-hook-trust-store.js";

const roots: string[] = [];
const DIGEST_A = "a".repeat(64);
const DIGEST_B = "b".repeat(64);

async function root(): Promise<string> {
  const value = await mkdtemp(join(tmpdir(), "pixcode-workspace-hook-store-"));
  roots.push(value);
  return value;
}

function record(
  workspaceIdentity: string,
  digest: string,
  grantedAt = "2026-08-06T00:00:00.000Z",
): WorkspaceHookTrustRecord {
  return {
    workspaceIdentity,
    hookDeclarationDigest: digest,
    digestAlgorithm: "sha256",
    decision: "trusted",
    grantedAt,
    eventAtGrant: "SessionStart",
    displayCommandAtGrant: "echo trusted",
    sourcePathAtGrant: ".pixcode/config.json",
    sourceDiscoveryOrderAtGrant: 0,
    matcherAtGrant: "startup",
    matcherIndexAtGrant: 0,
    hookIndexAtGrant: 0,
  };
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((value) => rm(value, { recursive: true, force: true })));
});

describe("FileWorkspaceHookTrustStore", () => {
  it("Only use user config storage.dir, project/env storage override is not accepted", async () => {
    const home = await root();
    const custom = join(home, "trusted-user-storage");
    await mkdir(join(home, ".pixcode", "cli"), { recursive: true });
    await writeFile(
      join(home, ".pixcode", "cli", "config.json"),
      JSON.stringify({ storage: { dir: custom } }),
      "utf8",
    );
    await expect(resolveWorkspaceHookTrustStorePath({ homeDir: home })).resolves.toBe(
      join(custom, "security", "workspace-hook-trust-v1.json"),
    );
  });

  it("selected/all grant single atomic commit, file and directory permissions remain user-only", async () => {
    const base = await root();
    const path = join(base, "security", "workspace-hook-trust-v1.json");
    const store = createFileWorkspaceHookTrustStore({ filePath: path });
    await store.grant([record("workspace:a", DIGEST_A), record("workspace:a", DIGEST_B)]);

    const loaded = await store.load();
    expect(loaded.status).toBe("ok");
    expect(loaded.records).toHaveLength(2);
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    expect((await stat(join(base, "security"))).mode & 0o777).toBe(0o700);
    expect((await readdir(join(base, "security"))).filter((name) => name.endsWith(".tmp"))).toEqual(
      [],
    );
  });

  it("Concurrent grant holds lock and rereads without losing any in-process mutation", async () => {
    const base = await root();
    const path = join(base, "security", "workspace-hook-trust-v1.json");
    const first = createFileWorkspaceHookTrustStore({ filePath: path });
    const second = createFileWorkspaceHookTrustStore({ filePath: path });

    await Promise.all([
      first.grant([record("workspace:a", DIGEST_A)]),
      second.grant([record("workspace:b", DIGEST_B)]),
    ]);
    const loaded = await first.load();
    expect(loaded.records.map((item) => item.workspaceIdentity).sort()).toEqual([
      "workspace:a",
      "workspace:b",
    ]);
  });

  it("If the rename fails, the original store will be retained and temp/lock will be cleared.", async () => {
    const base = await root();
    const path = join(base, "security", "workspace-hook-trust-v1.json");
    const healthy = createFileWorkspaceHookTrustStore({ filePath: path });
    await healthy.grant([record("workspace:a", DIGEST_A)]);
    const failing = createFileWorkspaceHookTrustStore({
      filePath: path,
      beforeRename() {
        throw new Error("injected before rename");
      },
    });
    await expect(failing.grant([record("workspace:b", DIGEST_B)])).rejects.toThrow(
      "injected before rename",
    );
    await expect(healthy.load()).resolves.toMatchObject({
      status: "ok",
      records: [{ workspaceIdentity: "workspace:a" }],
    });
    expect(await readdir(join(base, "security"))).toEqual(["workspace-hook-trust-v1.json"]);
  });

  it("After the damaged file is backed up and failed closed, a new explicit grant will create a clean store.", async () => {
    const base = await root();
    const path = join(base, "security", "workspace-hook-trust-v1.json");
    await mkdir(join(base, "security"), { recursive: true });
    await chmod(join(base, "security"), 0o700);
    await writeFile(path, "{broken", { encoding: "utf8", mode: 0o600 });
    const store = createFileWorkspaceHookTrustStore({
      filePath: path,
      now: () => 1_786_060_800_000,
    });

    const corrupt = await store.load();
    expect(corrupt).toMatchObject({ status: "corrupt", records: [] });
    expect(corrupt.recoveredCorruptPath).toContain(".corrupt-1786060800000");
    await expect(readFile(corrupt.recoveredCorruptPath!, "utf8")).resolves.toBe("{broken");

    await store.grant([record("workspace:a", DIGEST_A)]);
    await expect(store.load()).resolves.toMatchObject({
      status: "ok",
      records: [
        {
          workspaceIdentity: "workspace:a",
        },
      ],
    });
  });

  it("revoke and GC are executed atomically, retaining the current digest and newly created records", async () => {
    const base = await root();
    const path = join(base, "security", "workspace-hook-trust-v1.json");
    const store = createFileWorkspaceHookTrustStore({ filePath: path });
    await store.grant([
      record("workspace:a", DIGEST_A, "2025-01-01T00:00:00.000Z"),
      record("workspace:a", DIGEST_B, "2026-08-06T00:00:00.000Z"),
    ]);
    await store.revoke({ workspaceIdentity: "workspace:a", hookDeclarationDigests: [DIGEST_A] });
    await store.compact({
      current: [{ workspaceIdentity: "workspace:a", hookDeclarationDigest: DIGEST_B }],
      maxAgeMs: 1,
      maxRecords: 1,
      now: Date.parse("2026-08-06T01:00:00.000Z"),
    });
    const loaded = await store.load();
    expect(loaded.records.map((item) => item.hookDeclarationDigest)).toEqual([DIGEST_B]);
  });

  it("revoke rejects the empty digest array, undefined still means revoking all records in the workspace", async () => {
    const base = await root();
    const path = join(base, "security", "workspace-hook-trust-v1.json");
    const store = createFileWorkspaceHookTrustStore({ filePath: path });
    await store.grant([record("workspace:a", DIGEST_A), record("workspace:a", DIGEST_B)]);

    await expect(
      store.revoke({ workspaceIdentity: "workspace:a", hookDeclarationDigests: [] }),
    ).rejects.toThrow("hookDeclarationDigests must be undefined or non-empty");
    await expect(store.load()).resolves.toMatchObject({ status: "ok", records: expect.any(Array) });
    expect((await store.load()).records).toHaveLength(2);

    await store.revoke({ workspaceIdentity: "workspace:a" });
    expect((await store.load()).records).toHaveLength(0);
  });

  it("Windows temporarily occupied causing rename EPERM to retry with bounded delay", async () => {
    const base = await root();
    const path = join(base, "security", "workspace-hook-trust-v1.json");
    const renameFile = vi
      .fn<typeof rename>()
      .mockRejectedValueOnce(Object.assign(new Error("temporarily busy"), { code: "EPERM" }))
      .mockImplementation(rename);
    const store = createFileWorkspaceHookTrustStore({
      filePath: path,
      renameFile,
      renameRetryDelaysMs: [0],
    });

    await store.grant([record("workspace:a", DIGEST_A)]);

    expect(renameFile).toHaveBeenCalledTimes(2);
    await expect(store.load()).resolves.toMatchObject({
      status: "ok",
      records: [{ hookDeclarationDigest: DIGEST_A }],
    });
  });
});
