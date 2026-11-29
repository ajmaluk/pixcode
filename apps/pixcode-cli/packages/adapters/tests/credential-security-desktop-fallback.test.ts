import { mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  createLegacyCredentialCipher,
  createSystemCredentialCipher,
  enablePrivateFileKeyFallback,
  prepareServerCredentialStorage,
  type CredentialKeyStore,
  type CredentialStoreResetEvent,
} from "@pixcode/shared/credential-security";
import { createSharedPixCodeCredentialStore } from "../src/auth/shared-credentials.js";

// The rollback switch is at the process level: this file runs independently (vitest is isolated by file), simulating Desktop Main that turns on rollback
// (Same for macOS, Windows, Linux). Default behavior when not enabled (Server/standalone CLI) is determined by
// credential-security.test.ts override.
const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});
let fallbacks = 0;
let lastFallbackReason: unknown;
let enabled = false;
const resets: CredentialStoreResetEvent[] = [];
const resetWaiters: Array<(event: CredentialStoreResetEvent) => void> = [];
beforeAll(() => {
  enabled = enablePrivateFileKeyFallback({
    onFallback: (diagnostic) => {
      fallbacks++;
      lastFallbackReason = diagnostic;
    },
    onReset: (event) => {
      resets.push(event);
      resetWaiters.shift()?.(event);
    },
  });
});
// Automatic reset is performed in the background; the test waits in notification order without using a timer to guess the completion time.
function nextReset(): Promise<CredentialStoreResetEvent> {
  return new Promise((resolve) => resetWaiters.push(resolve));
}

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), "pixcode-desktop-key-fallback-"));
  dirs.push(dir);
  return {
    dir,
    file: join(dir, "credentials.json"),
    secretFile: join(dir, "credential-secret"),
    sourceFile: join(dir, "credential-source"),
  };
}
type Fixture = Awaited<ReturnType<typeof setup>>;
// Each injected KeyStore instance has an independent key cache, equivalent to a new process.
function unavailableKeyStore(error: unknown = new Error("Secret Service is not available")) {
  const calls = { get: 0, set: 0 };
  return {
    calls,
    keyStore: {
      get: async (): Promise<string | null> => {
        calls.get++;
        throw error;
      },
      set: async () => {
        calls.set++;
        throw error;
      },
    } satisfies CredentialKeyStore,
  };
}
function workingKeyStore(initial: string | null = null) {
  let saved = initial;
  return {
    keyStore: {
      get: async () => saved,
      set: async (value: string) => {
        saved = value;
      },
    } satisfies CredentialKeyStore,
  };
}
// The same system library entry is shared by multiple "processes": each time process() returns a new KeyStore instance (independent key cache).
function sharedKeychain() {
  let saved: string | null = null;
  return {
    remove: () => {
      saved = null;
    },
    process: (): CredentialKeyStore => ({
      get: async () => saved,
      set: async (value: string) => {
        saved = value;
      },
    }),
  };
}
const errorCode = (promise: Promise<unknown>) =>
  promise.then(
    () => "ok",
    (error: { code?: string }) => error?.code,
  );
const OS_VALUE = `enc:v2:os:${"a".repeat(24)}:x.y.z`;
const ENV_VALUE = `enc:v2:env:${"b".repeat(24)}:x.y.z`;
async function backups(fixture: Fixture, prefix: string) {
  return (await readdir(fixture.dir)).filter((name) => name.startsWith(prefix));
}

describe("Desktop private file key fallback", () => {
  it("is enabled before the first credential access", () => {
    expect(enabled).toBe(true);
  });

  it("saves a login without the OS store and reuses the private key without touching it", async () => {
    const fixture = await setup();
    const first = unavailableKeyStore();
    const store = createSharedPixCodeCredentialStore({
      filePath: fixture.file,
      cipher: createSystemCredentialCipher({ filePath: fixture.file, env: {}, ...first }),
    });
    const before = fallbacks;
    await store.save("pixcodejwttoken", "fallback-login-token");
    expect(fallbacks).toBe(before + 1);
    // When rolling back, the stage of system library failure is included to facilitate troubleshooting; the original error text is not included.
    expect(lastFallbackReason).toEqual({ stage: "read" });
    expect(JSON.parse(await readFile(fixture.file, "utf8")).pixcodejwttoken).toMatch(/^enc:v2:env:/);
    // Reason for repair: After this file was expanded from Linux-specific to full-platform, the 0600 assertion always failed on Windows (stat reported 0666).
    // Windows does not have POSIX permission bits, private files rely on the NTFS ACL of the user directory (see credential storage spec), and the same directory
    // credential-security.test.ts is consistent and only asserts permissions on non-Windows.
    if (process.platform !== "win32")
      expect((await stat(fixture.secretFile)).mode & 0o777).toBe(0o600);
    expect((await readdir(fixture.dir)).filter((name) => name.endsWith(".tmp"))).toEqual([]);
    await expect(readFile(fixture.sourceFile, "utf8")).rejects.toHaveProperty("code", "ENOENT");

    const next = unavailableKeyStore();
    const reopened = createSharedPixCodeCredentialStore({
      filePath: fixture.file,
      cipher: createSystemCredentialCipher({ filePath: fixture.file, env: {}, ...next }),
    });
    expect(await reopened.load("pixcodejwttoken")).toBe("fallback-login-token");
    expect(next.calls).toEqual({ get: 0, set: 0 });
    expect(fallbacks).toBe(before + 1);
  });

  it("migrates a legacy Desktop login after the OS prompt is dismissed, without re-authorization", async () => {
    const fixture = await setup();
    const legacy = createLegacyCredentialCipher({});
    await writeFile(
      fixture.file,
      JSON.stringify({ pixcodejwttoken: legacy.encrypt("legacy-token"), plain: "plain-value" }),
    );
    const store = createSharedPixCodeCredentialStore({
      filePath: fixture.file,
      cipher: createSystemCredentialCipher({
        filePath: fixture.file,
        env: {},
        ...unavailableKeyStore(),
      }),
    });
    expect(await store.loadMany(["pixcodejwttoken", "plain"])).toEqual({
      pixcodejwttoken: "legacy-token",
      plain: "plain-value",
    });
    const raw = JSON.parse(await readFile(fixture.file, "utf8"));
    expect(raw.pixcodejwttoken).toMatch(/^enc:v2:env:/);
    expect(raw.plain).toMatch(/^enc:v2:env:/);
  });

  it("keeps a working OS store as the key source", async () => {
    const fixture = await setup();
    const cipher = createSystemCredentialCipher({
      filePath: fixture.file,
      env: {},
      ...workingKeyStore(),
    });
    expect(await cipher.encrypt("token")).toMatch(/^enc:v2:os:/);
    expect(await readFile(fixture.sourceFile, "utf8")).toBe("os\n");
    await expect(stat(fixture.secretFile)).rejects.toHaveProperty("code", "ENOENT");
  });

  it("keeps explicit managed configuration ahead of the OS store and the fallback", async () => {
    const fixture = await setup();
    const unavailable = unavailableKeyStore();
    const cipher = createSystemCredentialCipher({
      filePath: fixture.file,
      env: { PIXCODE_CREDENTIAL_SECRET: "explicit-managed-secret-0123456789" },
      ...unavailable,
    });
    expect(await cipher.encrypt("token")).toMatch(/^enc:v2:env:/);
    await expect(stat(fixture.secretFile)).rejects.toHaveProperty("code", "ENOENT");
    expect(unavailable.calls.get).toBe(0);
  });

  it("converges concurrent first-time fallbacks on one private key", async () => {
    const fixture = await setup();
    const ciphers = Array.from({ length: 6 }, () =>
      createSystemCredentialCipher({ filePath: fixture.file, env: {}, ...unavailableKeyStore() }),
    );
    const values = await Promise.all(ciphers.map((cipher, index) => cipher.encrypt(`v${index}`)));
    expect(new Set(values.map((value) => value.split(":")[3])).size).toBe(1);
    for (const [index, value] of values.entries()) {
      expect(await ciphers[(index + 1) % ciphers.length]!.decrypt(value)).toBe(`v${index}`);
    }
  });

  it("keeps remote preparation idempotent", async () => {
    const fixture = await setup();
    await prepareServerCredentialStorage({ filePath: fixture.file, env: {} });
    const prepared = await readFile(fixture.secretFile, "utf8");
    await prepareServerCredentialStorage({ filePath: fixture.file, env: {} });
    expect(await readFile(fixture.secretFile, "utf8")).toBe(prepared);
    // Windows does not have POSIX permission bits (same reason as above) and only asserts 0600 on non-Windows.
    if (process.platform !== "win32")
      expect((await stat(fixture.secretFile)).mode & 0o777).toBe(0o600);
  });
});

describe("Desktop automatic reset of a bound credential store", () => {
  it.each([
    [
      "an OS source marker",
      "read",
      async (f: Fixture) => {
        await writeFile(f.sourceFile, "os\n");
        await writeFile(f.file, JSON.stringify({ token: OS_VALUE }));
      },
      () => unavailableKeyStore(),
    ],
    [
      "v2:os data written before the marker existed",
      "read",
      (f: Fixture) => writeFile(f.file, JSON.stringify({ token: OS_VALUE })),
      () => unavailableKeyStore(),
    ],
    [
      "v2:env data whose key file was lost",
      "managed",
      (f: Fixture) => writeFile(f.file, JSON.stringify({ token: ENV_VALUE })),
      () => unavailableKeyStore(),
    ],
  ])(
    "resets a store bound to %s after the failed request, then falls back on the next login",
    async (_name, stage, arrange, keyStoreOf) => {
      const fixture = await setup();
      await arrange(fixture);
      const original = await readFile(fixture.file);
      const generationBefore = await readFile(`${fixture.file}.recovery-generation`, "utf8").catch(
        () => "",
      );
      const cipher = createSystemCredentialCipher({
        filePath: fixture.file,
        env: {},
        ...keyStoreOf(),
      });
      const reset = nextReset();
      // The failed request itself does not switch origin: it could have come from a Host that was holding a lock on the credentials file.
      expect(await errorCode(cipher.encrypt("token"))).toBe(
        "CREDENTIAL_SECURE_STORAGE_UNAVAILABLE",
      );
      const event = await reset;
      expect(event).toMatchObject({ status: "reset", diagnostic: { stage }, clearedEntries: 1 });
      expect(JSON.parse(await readFile(fixture.file, "utf8"))).toEqual({});
      // The backup preserves the old ciphertext byte by byte and permanently retains it for later recovery.
      const [backup] = await backups(fixture, "credentials.json.key-unavailable-");
      expect(backup).toBeDefined();
      expect(event.status === "reset" && event.backupPath).toBe(join(fixture.dir, backup!));
      expect((await readFile(join(fixture.dir, backup!))).equals(original)).toBe(true);
      await expect(readFile(fixture.sourceFile, "utf8")).rejects.toHaveProperty("code", "ENOENT");
      // Promote the recovery generation and make cross-process old reading and writing obsolete.
      expect(await readFile(`${fixture.file}.recovery-generation`, "utf8")).not.toBe(
        generationBefore,
      );

      // There is no need to restart the same process: the failure cache has been cleared. Log in again to go back and clear it only once.
      const store = createSharedPixCodeCredentialStore({ filePath: fixture.file, cipher });
      await store.save("pixcodejwttoken", "after-reset");
      expect(JSON.parse(await readFile(fixture.file, "utf8")).pixcodejwttoken).toMatch(
        /^enc:v2:env:/,
      );
      const reopened = createSharedPixCodeCredentialStore({
        filePath: fixture.file,
        cipher: createSystemCredentialCipher({
          filePath: fixture.file,
          env: {},
          ...unavailableKeyStore(),
        }),
      });
      expect(await reopened.load("pixcodejwttoken")).toBe("after-reset");
      expect(await backups(fixture, "credentials.json.key-unavailable-")).toHaveLength(1);
    },
  );

  it.each([
    ["missing", null],
    ["invalid", "not-a-valid-key"],
  ])(
    "resets when the OS entry is %s and re-creates an OS key when the store works",
    async (stage, entry) => {
      const fixture = await setup();
      await writeFile(fixture.sourceFile, "os\n");
      await writeFile(fixture.file, JSON.stringify({ token: OS_VALUE }));
      const working = workingKeyStore(entry);
      const cipher = createSystemCredentialCipher({ filePath: fixture.file, env: {}, ...working });
      const reset = nextReset();
      expect(await errorCode(cipher.decrypt(OS_VALUE))).toBe(
        "CREDENTIAL_SECURE_STORAGE_UNAVAILABLE",
      );
      expect(await reset).toMatchObject({ status: "reset", diagnostic: { stage } });
      if (stage === "missing") {
        // Source reparse, not fixed to file: Rebuild system keys when system libraries are available.
        expect(await cipher.encrypt("token")).toMatch(/^enc:v2:os:/);
        expect(await readFile(fixture.sourceFile, "utf8")).toBe("os\n");
      } else {
        // Old entries are not deleted; fall back to private files if they are still illegal.
        expect(await cipher.encrypt("token")).toMatch(/^enc:v2:env:/);
      }
    },
  );

  it("moves an invalid private key file aside so the reset does not loop", async () => {
    const fixture = await setup();
    await writeFile(fixture.file, JSON.stringify({ token: ENV_VALUE }));
    // Files outside 32–4096 bytes are invalid on all platforms (Windows does not check permission bits).
    await writeFile(fixture.secretFile, "short", { mode: 0o600 });
    const cipher = createSystemCredentialCipher({
      filePath: fixture.file,
      env: {},
      ...unavailableKeyStore(),
    });
    const reset = nextReset();
    expect(await errorCode(cipher.encrypt("token"))).toBe("CREDENTIAL_SECURE_STORAGE_UNAVAILABLE");
    const event = await reset;
    expect(event).toMatchObject({ status: "reset", diagnostic: { stage: "managed" } });
    const [moved] = await backups(fixture, "credential-secret.invalid-");
    expect(await readFile(join(fixture.dir, moved!), "utf8")).toBe("short");
    expect(await cipher.encrypt("token")).toMatch(/^enc:v2:env:/);
    expect(await readFile(fixture.secretFile, "utf8")).not.toBe("short");
  });

  it("only moves an invalid private key file when no data depends on it", async () => {
    const fixture = await setup();
    await writeFile(fixture.file, JSON.stringify({ plain: "plain-value" }));
    await writeFile(fixture.secretFile, "short", { mode: 0o600 });
    const store = createSharedPixCodeCredentialStore({
      filePath: fixture.file,
      cipher: createSystemCredentialCipher({
        filePath: fixture.file,
        env: {},
        ...unavailableKeyStore(),
      }),
    });
    const reset = nextReset();
    expect(await errorCode(store.load("plain"))).toBe("CREDENTIAL_SECURE_STORAGE_UNAVAILABLE");
    expect(await reset).toMatchObject({ status: "reset", clearedEntries: 0 });
    expect(await backups(fixture, "credentials.json.key-unavailable-")).toEqual([]);
    expect(await store.load("plain")).toBe("plain-value");
  });

  it("resets once when several processes fail on the same store", async () => {
    const fixture = await setup();
    await writeFile(fixture.sourceFile, "os\n");
    await writeFile(fixture.file, JSON.stringify({ token: OS_VALUE }));
    const ciphers = Array.from({ length: 3 }, () =>
      createSystemCredentialCipher({ filePath: fixture.file, env: {}, ...unavailableKeyStore() }),
    );
    const events = Array.from({ length: 3 }, () => nextReset());
    // Initiated at the same time: the three "processes" all failed before the reset; after the reset that was completed first was unbound, the remaining reviews were no longer satisfied and gave up.
    const codes = await Promise.all(ciphers.map((cipher) => errorCode(cipher.encrypt("token"))));
    expect(codes).toEqual(Array(3).fill("CREDENTIAL_SECURE_STORAGE_UNAVAILABLE"));
    const statuses = (await Promise.all(events)).map((event) => event.status).sort();
    expect(statuses).toEqual(["reset", "skipped", "skipped"]);
    expect(await backups(fixture, "credentials.json.key-unavailable-")).toHaveLength(1);
  });

  it.each([
    [
      "the native module failed to load",
      // It is consistent with the controlled error pattern thrown by systemKeyStore when it fails to load native modules.
      Object.assign(new Error("load failed"), {
        code: "CREDENTIAL_SECURE_STORAGE_UNAVAILABLE",
        diagnostic: { stage: "load" },
      }),
      async (f: Fixture) => {
        await writeFile(f.sourceFile, "os\n");
        await writeFile(f.file, JSON.stringify({ token: OS_VALUE }));
      },
    ],
    [
      "the source marker is invalid",
      new Error("unused"),
      async (f: Fixture) => {
        await writeFile(f.sourceFile, "invalid\n");
        await writeFile(f.file, JSON.stringify({ token: OS_VALUE }));
      },
    ],
  ])("keeps the store when %s", async (_name, error, arrange) => {
    const fixture = await setup();
    await arrange(fixture);
    const original = await readFile(fixture.file);
    const before = resets.length;
    const cipher = createSystemCredentialCipher({
      filePath: fixture.file,
      env: {},
      ...unavailableKeyStore(error),
    });
    expect(await errorCode(cipher.encrypt("token"))).toBe("CREDENTIAL_SECURE_STORAGE_UNAVAILABLE");
    // A non-triggered failure will not schedule a reset; another request hits the same cache and confirms that the file remains intact.
    expect(await errorCode(cipher.encrypt("token"))).toBe("CREDENTIAL_SECURE_STORAGE_UNAVAILABLE");
    expect(resets.length).toBe(before);
    expect((await readFile(fixture.file)).equals(original)).toBe(true);
    expect(await backups(fixture, "credentials.json.key-unavailable-")).toEqual([]);
  });

  it("does not reconfigure after the process already loaded a default key", async () => {
    const fixture = await setup();
    // The illegal source flag causes the default KeyStore to fail before accessing system libraries and only registers the results of in-process loading.
    await writeFile(fixture.sourceFile, "invalid\n");
    const cipher = createSystemCredentialCipher({ filePath: fixture.file, env: {} });
    expect(await errorCode(cipher.encrypt("token"))).toBe("CREDENTIAL_SECURE_STORAGE_UNAVAILABLE");
    expect(enablePrivateFileKeyFallback()).toBe(false);
  });
});

describe("new OS ciphertext requires an OS source marker", () => {
  it("rejects a stale cached OS key writing after the store was reset", async () => {
    const fixture = await setup();
    const store = createSharedPixCodeCredentialStore({
      filePath: fixture.file,
      cipher: createSystemCredentialCipher({
        filePath: fixture.file,
        env: {},
        ...workingKeyStore(),
      }),
    });
    await store.save("first", "value");
    // Simulate the automatic reset of another process: clear the library and unbind; this process still caches the system key.
    await writeFile(fixture.file, "{}\n");
    await rm(fixture.sourceFile);
    expect(await errorCode(store.save("second", "value"))).toBe(
      "CREDENTIAL_SECURE_STORAGE_UNAVAILABLE",
    );
    expect(await readFile(fixture.file, "utf8")).toBe("{}\n");
  });

  // Review recurrence: Missing After resetting the Desktop, log in again to create a new system key and fix the os again. The old process still uses the cached
  // The old key is written, the mark check is released, the save is successful but the cold start cannot decrypt (the new login just saved will be overwritten).
  it("switches a process with a stale cached OS key to the re-created key after a reset", async () => {
    const fixture = await setup();
    const keychain = sharedKeychain();
    const storeOf = () =>
      createSharedPixCodeCredentialStore({
        filePath: fixture.file,
        cipher: createSystemCredentialCipher({
          filePath: fixture.file,
          env: {},
          keyStore: keychain.process(),
        }),
      });
    const stale = storeOf();
    await stale.save("old", "old-value");
    keychain.remove();
    const desktop = storeOf();
    const reset = nextReset();
    expect(await errorCode(desktop.load("old"))).toBe("CREDENTIAL_SECURE_STORAGE_UNAVAILABLE");
    expect(await reset).toMatchObject({ status: "reset", diagnostic: { stage: "missing" } });
    await desktop.save("new", "desktop-login");
    await stale.save("new", "stale-overwrite");
    await stale.save("later", "stale-later");
    expect(await storeOf().loadMany(["new", "later"])).toEqual({
      new: "stale-overwrite",
      later: "stale-later",
    });
  });

  // Review recurrence (Host is encrypted by Main via credential bridge): Encryption is completed before automatic reset, writing to disk is after reset, old key ciphertext
  // Overwrite new login and return success. The writing party must obtain the generation before encryption, and the write is rejected by the generation barrier within the lock.
  it("rejects a save whose ciphertext was produced before a reset", async () => {
    const fixture = await setup();
    const keychain = sharedKeychain();
    const owner = createSystemCredentialCipher({
      filePath: fixture.file,
      env: {},
      keyStore: keychain.process(),
    });
    // Simulate Credential Bridge: The key owner completes the encryption and the reply can be delivered to the writer with delay.
    let holdNextReply = false;
    let replyHeld!: () => void;
    let deliver!: () => void;
    const held = new Promise<void>((resolve) => (replyHeld = resolve));
    const delivered = new Promise<void>((resolve) => (deliver = resolve));
    const bridged = {
      ...owner,
      async encrypt(value: string) {
        const encrypted = await owner.encrypt(value);
        if (holdNextReply) {
          holdNextReply = false;
          replyHeld();
          await delivered;
        }
        return encrypted;
      },
    };
    const writer = createSharedPixCodeCredentialStore({ filePath: fixture.file, cipher: bridged });
    await writer.save("old", "old-value");
    holdNextReply = true;
    const stale = errorCode(writer.save("new", "stale-value"));
    await held;
    keychain.remove();
    const desktop = createSharedPixCodeCredentialStore({
      filePath: fixture.file,
      cipher: createSystemCredentialCipher({
        filePath: fixture.file,
        env: {},
        keyStore: keychain.process(),
      }),
    });
    const reset = nextReset();
    expect(await errorCode(desktop.load("old"))).toBe("CREDENTIAL_SECURE_STORAGE_UNAVAILABLE");
    expect(await reset).toMatchObject({ status: "reset", diagnostic: { stage: "missing" } });
    await desktop.save("new", "desktop-login");
    deliver();
    expect(await stale).toBe("PIXCODE_CREDENTIAL_STORE_CHANGED");
    expect(await desktop.load("new")).toBe("desktop-login");
    // Try again with the current key.
    await writer.save("new", "retried-value");
    expect(await desktop.load("new")).toBe("retried-value");
  });

  it("keeps existing OS ciphertext without a marker when another writer rewrites the record", async () => {
    const fixture = await setup();
    await writeFile(fixture.file, JSON.stringify({ legacy: OS_VALUE }));
    const store = createSharedPixCodeCredentialStore({
      filePath: fixture.file,
      cipher: createSystemCredentialCipher({
        filePath: fixture.file,
        env: { PIXCODE_CREDENTIAL_SECRET: "explicit-managed-secret-0123456789" },
      }),
    });
    await store.save("server", "value");
    const raw = JSON.parse(await readFile(fixture.file, "utf8"));
    expect(raw.legacy).toBe(OS_VALUE);
    expect(raw.server).toMatch(/^enc:v2:env:/);
  });

  it("allows env ciphertext in a store pinned to the OS source", async () => {
    const fixture = await setup();
    await writeFile(fixture.sourceFile, "os\n");
    const store = createSharedPixCodeCredentialStore({
      filePath: fixture.file,
      cipher: createSystemCredentialCipher({
        filePath: fixture.file,
        env: { PIXCODE_CREDENTIAL_SECRET: "explicit-managed-secret-0123456789" },
      }),
    });
    await store.save("server", "value");
    expect(await store.load("server")).toBe("value");
  });
});
