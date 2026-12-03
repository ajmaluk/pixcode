import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { normalizeRemoteConnectionError } from "@pixcode/shared";
import {
  SSH_KNOWN_HOST_KEYS_FILE_NAME,
  buildSSHHostKeyIdentity,
  computeSSHHostKeyFingerprint,
  createSSHHostKeyVerifier,
  normalizeSSHConnectError,
  verifySSHHostKey,
} from "../src/remote/sshAuth.js";

const tempDirs: string[] = [];

async function createStorePath(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "pixcode-ssh-host-key-"));
  tempDirs.push(dir);
  return join(dir, "v2", SSH_KNOWN_HOST_KEYS_FILE_NAME);
}

function createVerifyRecorder(): {
  permitted: boolean[];
  verify: (permitted: boolean) => void;
} {
  const permitted: boolean[] = [];
  return { permitted, verify: (value) => permitted.push(value) };
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("SSH host key fingerprint and identity", () => {
  it("uses the OpenSSH SHA-256 fingerprint format and distinguishes different keys", () => {
    const first = computeSSHHostKeyFingerprint(Buffer.from("ssh-ed25519 first host key"));
    const second = computeSSHHostKeyFingerprint(Buffer.from("ssh-ed25519 second host key"));

    expect(first).toMatch(/^SHA256:[A-Za-z0-9+/]+$/u);
    expect(first).not.toContain("=");
    expect(first).not.toBe(second);
  });

  it("normalizes host case and the default port while preserving username case", () => {
    expect(buildSSHHostKeyIdentity({ host: " Example.COM ", username: "Alice" })).toBe(
      buildSSHHostKeyIdentity({ host: "example.com", port: 22, username: "Alice" }),
    );
    expect(buildSSHHostKeyIdentity({ host: "example.com", username: "alice" })).not.toBe(
      buildSSHHostKeyIdentity({ host: "example.com", username: "Alice" }),
    );
  });
});

describe("SSH host key trust store", () => {
  it("accepts and persists a first-use key with mode 0600", async () => {
    const filePath = await createStorePath();
    const hostKey = Buffer.from("ssh-ed25519 first-use key");
    const expectedFingerprint = computeSSHHostKeyFingerprint(hostKey);

    const result = await verifySSHHostKey({
      filePath,
      host: "Example.com",
      port: 2222,
      username: "alice",
      hostKey,
    });

    expect(result).toEqual({
      status: "trusted",
      firstUse: true,
      fingerprint: expectedFingerprint,
    });

    const raw = await readFile(filePath, "utf8");
    const parsed = JSON.parse(raw) as {
      version: number;
      hosts: Record<string, { fingerprint: string }>;
    };
    expect(parsed.version).toBe(1);
    expect(
      parsed.hosts[buildSSHHostKeyIdentity({ host: "example.com", port: 2222, username: "alice" })],
    ).toEqual({ fingerprint: expectedFingerprint });

    if (process.platform !== "win32") {
      expect((await stat(filePath)).mode & 0o777).toBe(0o600);
    }
    // Atomic write leaves no staging file behind.
    expect((await readdir(dirname(filePath))).filter((name) => name.endsWith(".tmp"))).toEqual([]);
  });

  it("reuses a matching key without creating new trust and still rejects a changed key", async () => {
    const filePath = await createStorePath();
    const firstKey = Buffer.from("ssh-ed25519 original key");
    const changedKey = Buffer.from("ssh-ed25519 replacement key");
    const target = { filePath, host: "example.com", username: "alice" };

    const first = await verifySSHHostKey({ ...target, hostKey: firstKey });
    const second = await verifySSHHostKey({ ...target, hostKey: firstKey });
    const changed = await verifySSHHostKey({ ...target, hostKey: changedKey });

    expect(first).toMatchObject({ status: "trusted", firstUse: true });
    expect(second).toMatchObject({ status: "trusted", firstUse: false });
    expect(changed).toEqual({
      status: "changed",
      fingerprint: computeSSHHostKeyFingerprint(changedKey),
      expectedFingerprint: computeSSHHostKeyFingerprint(firstKey),
    });

    const persisted = JSON.parse(await readFile(filePath, "utf8")) as {
      hosts: Record<string, { fingerprint: string }>;
    };
    expect(
      persisted.hosts[buildSSHHostKeyIdentity({ host: "example.com", username: "alice" })],
    ).toEqual({ fingerprint: computeSSHHostKeyFingerprint(firstKey) });
  });

  it("serializes concurrent first-use writes into one consistent record", async () => {
    const filePath = await createStorePath();
    const hostKey = Buffer.from("ssh-ed25519 concurrent key");
    const target = { filePath, host: "example.com", username: "alice", hostKey };

    const [first, second] = await Promise.all([verifySSHHostKey(target), verifySSHHostKey(target)]);

    expect([first.status, second.status]).toEqual(["trusted", "trusted"]);
    expect([first.firstUse, second.firstUse].sort()).toEqual([false, true]);

    const persisted = JSON.parse(await readFile(filePath, "utf8")) as {
      hosts: Record<string, { fingerprint: string }>;
    };
    expect(
      persisted.hosts[buildSSHHostKeyIdentity({ host: "example.com", username: "alice" })],
    ).toEqual({ fingerprint: computeSSHHostKeyFingerprint(hostKey) });
  });

  it("fails closed on a malformed store instead of silently trusting the host", async () => {
    const filePath = await createStorePath();
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, "{not valid json", { mode: 0o600 });

    await expect(
      verifySSHHostKey({
        filePath,
        host: "example.com",
        username: "alice",
        hostKey: Buffer.from("ssh-ed25519 key"),
      }),
    ).rejects.toThrow(/known-host-key store is invalid/u);

    expect(await readFile(filePath, "utf8")).toBe("{not valid json");
  });
});

describe("SSH host key verifier integration", () => {
  it("accepts first use, then rejects a changed key and reports the public code", async () => {
    const filePath = await createStorePath();
    const firstKey = Buffer.from("ssh-ed25519 verifier first key");
    const changedKey = Buffer.from("ssh-ed25519 verifier changed key");
    const failures: Error[] = [];
    const verifier = createSSHHostKeyVerifier({
      filePath,
      host: "example.com",
      username: "alice",
      onFailure: (error) => failures.push(error),
    });

    const first = createVerifyRecorder();
    verifier(firstKey, first.verify);
    await expect.poll(() => first.permitted).toEqual([true]);

    const second = createVerifyRecorder();
    verifier(changedKey, second.verify);
    await expect.poll(() => second.permitted).toEqual([false]);

    expect(failures).toHaveLength(1);
    expect((failures[0] as Error & { code?: string }).code).toBe("remote-host-key-changed");
    expect(normalizeRemoteConnectionError(failures[0]).code).toBe("remote-host-key-changed");
  });

  it("returns the remembered failure instead of ssh2's generic host-denied error", () => {
    const failure = Object.assign(
      new Error("SSH host key verification failed for example.com:22"),
      { code: "remote-host-key-changed" as const },
    );

    const normalized = normalizeSSHConnectError(
      Object.assign(new Error("Host denied (verification failed)"), { level: "handshake" }),
      { hostKeyVerificationFailure: failure },
    );

    expect(normalized).toBe(failure);
  });

  it("rejects with the public code when ssh2 only reports a generic host-denied error", () => {
    const normalized = normalizeRemoteConnectionError(
      new Error("Host denied (verification failed)"),
    );

    expect(normalized.code).toBe("remote-host-key-changed");
  });
});
