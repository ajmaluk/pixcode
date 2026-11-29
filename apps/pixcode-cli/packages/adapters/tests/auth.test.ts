import { fork } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SHARED_PIXCODE_CREDENTIAL_KEYS,
  createSharedPixCodeCredentialStore,
  loadSharedPixCodeCredential,
  resolveSharedPixCodeCredentialsPath,
} from "../src/auth/index.js";

const TEST_ENV = {
  PIXCODE_CREDENTIAL_SECRET: "test-secret",
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("shared PixCode credentials", () => {
  it("clears shared PixCode session keys in one mutation", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-auth-clear-session-"));
    const store = createSharedPixCodeCredentialStore({ baseDir: dir, env: TEST_ENV });
    try {
      await store.saveMany({
        [SHARED_PIXCODE_CREDENTIAL_KEYS.activeProvider]: "supabase",
        [SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseAccessToken]: "login",
        [SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseRefreshToken]: "refresh",
        [SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseUserInfo]: JSON.stringify({ id: "user-1" }),
        [SHARED_PIXCODE_CREDENTIAL_KEYS.pixcodeJwtToken]: "jwt",
        "bot:independent": "keep",
      });
      await store.updateMany(
        Object.fromEntries(
          Object.values(SHARED_PIXCODE_CREDENTIAL_KEYS).map((key) => [key, null]),
        ),
      );
      const remaining = await store.loadMany(Object.values(SHARED_PIXCODE_CREDENTIAL_KEYS));
      for (const value of Object.values(remaining)) {
        expect(value).toBeNull();
      }
      expect(await store.load("bot:independent")).toBe("keep");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("replaces a previous session when committing a new PixCode session", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-auth-replace-session-"));
    const store = createSharedPixCodeCredentialStore({ baseDir: dir, env: TEST_ENV });
    try {
      await store.saveMany({
        "oauth:active_provider": "legacy",
        "oauth:legacy:access_token": "old-token",
        [SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseRefreshToken]: "old-refresh",
      });
      await store.updateMany({
        "oauth:legacy:access_token": null,
        [SHARED_PIXCODE_CREDENTIAL_KEYS.activeProvider]: "supabase",
        [SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseAccessToken]: "new-token",
        [SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseRefreshToken]: null,
        [SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseUserInfo]: JSON.stringify({ id: "new-user" }),
        [SHARED_PIXCODE_CREDENTIAL_KEYS.pixcodeJwtToken]: "new-jwt",
      });
      expect(await store.load("oauth:legacy:access_token")).toBeNull();
      expect(await store.load(SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseRefreshToken)).toBeNull();
      expect(await store.load(SHARED_PIXCODE_CREDENTIAL_KEYS.activeProvider)).toBe("supabase");
      expect(await store.load(SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseAccessToken)).toBe("new-token");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("rejects an old snapshot after the same account logs in again with identical tokens", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-auth-repeat-"));
    const store = createSharedPixCodeCredentialStore({ baseDir: dir, env: TEST_ENV });
    const login = {
      accessToken: "same-token",
      jwtToken: "same-jwt",
      user: { user_id: "same-user" },
    };
    try {
      const saveLogin = () =>
        store.saveMany({
          [SHARED_PIXCODE_CREDENTIAL_KEYS.activeProvider]: "supabase",
          [SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseAccessToken]: login.accessToken,
          [SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseUserInfo]: JSON.stringify(login.user),
          [SHARED_PIXCODE_CREDENTIAL_KEYS.pixcodeJwtToken]: login.jwtToken,
        });
      await saveLogin();
      const expected = await store.loadOAuthSessionSnapshot();
      await saveLogin();
      expect(await store.updateMany({ pixcodejwttoken: null }, { expected })).toBe(false);
      expect(await store.load("pixcodejwttoken")).toBe("same-jwt");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("does not decrypt inactive provider leftovers when reading the active session", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-auth-inactive-broken-"));
    const store = createSharedPixCodeCredentialStore({ baseDir: dir, env: TEST_ENV });
    try {
      await store.saveMany({
        "oauth:active_provider": "supabase",
        pixcodejwttoken: "valid-jwt",
        "oauth:supabase:access_token": "valid-token",
      });
      const raw = JSON.parse(await readFile(store.filePath, "utf8"));
      raw["oauth:legacy:access_token"] = "enc:v1:broken-unused-token";
      await writeFile(store.filePath, JSON.stringify(raw));
      const snapshot = await store.loadOAuthSessionSnapshot();
      expect(snapshot["oauth:active_provider"]).toBe("supabase");
      expect(snapshot["oauth:legacy:access_token"]).toBeUndefined();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("rejects a stale whole-session update without deleting unchanged sibling fields", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-auth-group-cas-"));
    const store = createSharedPixCodeCredentialStore({ baseDir: dir, env: TEST_ENV });
    try {
      await store.saveMany({
        "oauth:active_provider": "supabase",
        pixcodejwttoken: "old",
        "oauth:supabase:user_info": "same-user",
      });
      const expected = await store.loadMany([
        "oauth:active_provider",
        "pixcodejwttoken",
        "oauth:supabase:user_info",
        "oauth:supabase:refresh_token",
      ]);
      await store.save("pixcodejwttoken", "new");
      expect(
        await store.updateMany(
          { "oauth:active_provider": null, pixcodejwttoken: null, "oauth:supabase:user_info": null },
          { expected },
        ),
      ).toBe(false);
      expect(await store.loadMany(Object.keys(expected))).toEqual({
        ...expected,
        pixcodejwttoken: "new",
      });
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("clears a previous account and stale refresh token when committing a PixCode login", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-auth-switch-"));
    const store = createSharedPixCodeCredentialStore({ baseDir: dir, env: TEST_ENV });
    try {
      await store.saveMany({
        "oauth:active_provider": "legacy",
        "oauth:legacy:access_token": "old-account",
        [SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseRefreshToken]: "old-refresh",
        "bot:independent": "keep",
      });
      await store.updateMany({
        "oauth:legacy:access_token": null,
        [SHARED_PIXCODE_CREDENTIAL_KEYS.activeProvider]: "supabase",
        [SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseAccessToken]: "new-account",
        [SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseRefreshToken]: null,
        [SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseUserInfo]: JSON.stringify({ id: "new-user" }),
        [SHARED_PIXCODE_CREDENTIAL_KEYS.pixcodeJwtToken]: "new-jwt",
      });
      expect(await store.load("oauth:legacy:access_token")).toBeNull();
      expect(await store.load(SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseRefreshToken)).toBeNull();
      expect(await store.load("bot:independent")).toBe("keep");
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("does not clear the active PixCode JWT when removing inactive legacy credentials", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-auth-inactive-clear-"));
    const store = createSharedPixCodeCredentialStore({ baseDir: dir, env: TEST_ENV });
    try {
      await store.saveMany({
        "oauth:active_provider": "supabase",
        pixcodejwttoken: "pixcode-jwt",
        "oauth:legacy:access_token": "old-legacy",
      });
      await store.updateMany({ "oauth:legacy:access_token": null });
      expect(await store.load("oauth:active_provider")).toBe("supabase");
      expect(await store.load("pixcodejwttoken")).toBe("pixcode-jwt");
      expect(await store.load("oauth:legacy:access_token")).toBeNull();
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("stores PixCode login credentials with encrypted keys", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-auth-"));

    try {
      const store = createSharedPixCodeCredentialStore({
        baseDir: dir,
        env: TEST_ENV,
      });

      await store.saveMany({
        [SHARED_PIXCODE_CREDENTIAL_KEYS.activeProvider]: "supabase",
        [SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseAccessToken]: "pixcode-access-token",
        [SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseUserInfo]: JSON.stringify({
          email: "alice@example.com",
          id: "u_1",
          name: "Alice",
        }),
        [SHARED_PIXCODE_CREDENTIAL_KEYS.pixcodeJwtToken]: "pixcode-jwt-token",
      });

      const raw = JSON.parse(await readFile(store.filePath, "utf-8")) as Record<string, string>;
      expect(store.filePath).toBe(join(dir, ".pixcode", "v2", "credentials.json"));
      expect(raw[SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseAccessToken]?.startsWith("enc:v2:")).toBe(true);
      expect(await store.load(SHARED_PIXCODE_CREDENTIAL_KEYS.activeProvider)).toBe("supabase");
      expect(await store.load(SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseAccessToken)).toBe(
        "pixcode-access-token",
      );
      expect(await store.load(SHARED_PIXCODE_CREDENTIAL_KEYS.pixcodeJwtToken)).toBe("pixcode-jwt-token");
      expect(
        await loadSharedPixCodeCredential(SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseAccessToken, {
          baseDir: dir,
          env: TEST_ENV,
        }),
      ).toBe("pixcode-access-token");
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("reads legacy plaintext credential values", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-auth-"));
    const credentialsDir = join(dir, ".pixcode", "v2");
    const credentialsPath = join(credentialsDir, "credentials.json");

    try {
      await mkdir(credentialsDir, { recursive: true });
      await writeFile(
        credentialsPath,
        JSON.stringify({
          [SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseAccessToken]: "legacy-token",
        }),
      );

      const store = createSharedPixCodeCredentialStore({
        baseDir: dir,
        env: TEST_ENV,
      });

      expect(await store.load(SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseAccessToken)).toBe("legacy-token");
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("preserves every key across concurrent read-modify-write mutations", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-auth-concurrent-"));
    const store = createSharedPixCodeCredentialStore({
      baseDir: dir,
      env: TEST_ENV,
    });
    const entries = Array.from({ length: 40 }, (_, index) => [`key-${index}`, `value-${index}`]);

    try {
      await Promise.all(entries.map(([key, value]) => store.save(key!, value!)));

      await Promise.all(
        entries.map(async ([key, value]) => {
          await expect(store.load(key!)).resolves.toBe(value);
        }),
      );
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("deletes a credential only when its expected plaintext value is still current", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-auth-compare-delete-"));
    const store = createSharedPixCodeCredentialStore({
      baseDir: dir,
      env: TEST_ENV,
    });

    try {
      await store.save("oauth:snapshot", "snapshot-a");

      await expect(store.deleteIfValue("oauth:snapshot", "stale-snapshot")).resolves.toBe(false);
      await expect(store.load("oauth:snapshot")).resolves.toBe("snapshot-a");
      await expect(store.deleteIfValue("oauth:snapshot", "snapshot-a")).resolves.toBe(true);
      await expect(store.load("oauth:snapshot")).resolves.toBeNull();
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("publishes a replacement credential and removes legacy keys in one mutation", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-auth-replace-"));
    const store = createSharedPixCodeCredentialStore({
      baseDir: dir,
      env: TEST_ENV,
    });

    try {
      await store.save("oauth:legacy-client", "client-a");
      await store.save("oauth:legacy-tokens", "tokens-a");

      await store.saveReplacing("oauth:canonical", "pair-a", [
        "oauth:legacy-client",
        "oauth:legacy-tokens",
      ]);

      await expect(store.load("oauth:canonical")).resolves.toBe("pair-a");
      await expect(store.load("oauth:legacy-client")).resolves.toBeNull();
      await expect(store.load("oauth:legacy-tokens")).resolves.toBeNull();
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("preserves every key across independent Node processes", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-auth-processes-"));
    const credentialsPath = join(dir, "credentials.json");
    const processCount = 4;
    const keysPerProcess = 8;

    try {
      await runConcurrentCredentialWorkers(credentialsPath, processCount, keysPerProcess);
      const store = createSharedPixCodeCredentialStore({
        env: TEST_ENV,
        filePath: credentialsPath,
      });
      await Promise.all(
        Array.from({ length: processCount }, (_, processIndex) =>
          Array.from({ length: keysPerProcess }, async (_, keyIndex) => {
            await expect(store.load(`worker-${processIndex}:key-${keyIndex}`)).resolves.toBe(
              `value-${processIndex}-${keyIndex}`,
            );
          }),
        ).flat(),
      );
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  }, 15_000);

  it("backs up corrupt JSON and refuses to overwrite it", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-auth-corrupt-"));
    const credentialsPath = join(dir, "credentials.json");
    const store = createSharedPixCodeCredentialStore({
      env: TEST_ENV,
      filePath: credentialsPath,
    });

    try {
      await writeFile(credentialsPath, "{not-json", {
        encoding: "utf-8",
        mode: 0o644,
      });

      await Promise.all(
        Array.from({ length: 8 }, () =>
          expect(store.load("safe-key")).rejects.toThrow("Shared PixCode credentials are corrupt"),
        ),
      );
      await expect(store.save("safe-key", "safe-value")).rejects.toThrow(
        "Shared PixCode credentials are corrupt",
      );
      await expect(readFile(credentialsPath, "utf-8")).resolves.toBe("{not-json");
      const backups = (await readdir(dir)).filter((file) =>
        /^credentials\.json\.corrupt-.*\.bak$/.test(file),
      );
      expect(backups).toHaveLength(1);
      await expect(readFile(join(dir, backups[0]!), "utf-8")).resolves.toBe("{not-json");
      if (process.platform !== "win32") {
        expect((await stat(join(dir, backups[0]!))).mode & 0o777).toBe(0o600);
      }
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("deduplicates corrupt credential backups across independent Node processes", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-auth-corrupt-processes-"));
    const credentialsPath = join(dir, "credentials.json");

    try {
      await writeFile(credentialsPath, "{not-json", "utf-8");
      await runConcurrentCredentialWorkers(credentialsPath, 6, 0, "read-corrupt");

      const backups = (await readdir(dir)).filter((file) =>
        /^credentials\.json\.corrupt-.*\.bak$/.test(file),
      );
      expect(backups).toHaveLength(1);
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });
});

// ZCT-2120452663971209216: When Desktop fixes the shared library as the system library source, the Source Server Core
// Use your own credential store instead, and let the Agent it pulls up read and write the same file via PIXCODE_CREDENTIALS_FILE.
describe("shared PixCode credentials path", () => {
  const credentialsFileEnv = "PIXCODE_CREDENTIALS_FILE";

  it("uses the host-assigned credentials file before the data base dir", () => {
    const assigned = join(tmpdir(), "pixcode-server-root", "credentials", "credentials.json");
    expect(
      resolveSharedPixCodeCredentialsPath({
        env: { [credentialsFileEnv]: assigned, PIXCODE_DATA_BASE_DIR: join(tmpdir(), "other") },
      }),
    ).toBe(assigned);
  });

  it("keeps explicit caller paths ahead of the host-assigned file", () => {
    const assigned = join(tmpdir(), "assigned", "credentials.json");
    const baseDir = join(tmpdir(), "explicit-base");
    const filePath = join(tmpdir(), "explicit", "credentials.json");
    const env = { [credentialsFileEnv]: assigned };
    expect(resolveSharedPixCodeCredentialsPath({ baseDir, env })).toBe(
      join(baseDir, ".pixcode", "v2", "credentials.json"),
    );
    expect(resolveSharedPixCodeCredentialsPath({ baseDir, env, filePath })).toBe(filePath);
  });

  it("treats an empty host-assigned file as unset", () => {
    const dataBaseDir = join(tmpdir(), "pixcode-data-base");
    expect(
      resolveSharedPixCodeCredentialsPath({
        env: { [credentialsFileEnv]: "  ", PIXCODE_DATA_BASE_DIR: dataBaseDir },
      }),
    ).toBe(join(dataBaseDir, ".pixcode", "v2", "credentials.json"));
  });

  it("rejects a relative host-assigned file instead of resolving it against cwd", () => {
    const env = { [credentialsFileEnv]: join("relative", "credentials.json") };
    expect(() => resolveSharedPixCodeCredentialsPath({ env })).toThrow(credentialsFileEnv);
    expect(() => createSharedPixCodeCredentialStore({ env })).toThrow(credentialsFileEnv);
  });

  it("reads and writes only the host-assigned file", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-auth-assigned-file-"));
    const assigned = join(dir, "server", "credentials", "credentials.json");
    const dataBaseDir = join(dir, "home");
    const env = { ...TEST_ENV, [credentialsFileEnv]: assigned, PIXCODE_DATA_BASE_DIR: dataBaseDir };
    try {
      await mkdir(join(dir, "server", "credentials"), { recursive: true });
      const store = createSharedPixCodeCredentialStore({ env });
      expect(store.filePath).toBe(assigned);
      await store.save("pixcodejwttoken", "server-owned-token");

      expect(await createSharedPixCodeCredentialStore({ env }).load("pixcodejwttoken")).toBe(
        "server-owned-token",
      );
      expect(JSON.parse(await readFile(assigned, "utf-8"))).toHaveProperty("pixcodejwttoken");
      await expect(
        stat(join(dataBaseDir, ".pixcode", "v2", "credentials.json")),
      ).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });
});

async function runConcurrentCredentialWorkers(
  filePath: string,
  processCount: number,
  keysPerProcess: number,
  operation: "save" | "read-corrupt" = "save",
): Promise<void> {
  const workerUrl = new URL("./fixtures/shared-credentials-concurrent-process.ts", import.meta.url);
  const children = Array.from({ length: processCount }, (_, processIndex) =>
    fork(workerUrl, {
      env: { ...process.env, NODE_NO_WARNINGS: "1" },
      execArgv: ["--import", "tsx"],
      stdio: ["ignore", "ignore", "inherit", "ipc"],
    }),
  );

  try {
    await Promise.all(
      children.map(
        (child) =>
          new Promise<void>((resolve, reject) => {
            child.once("error", reject);
            child.once("exit", (code) =>
              reject(new Error(`credential child exited early: ${code}`)),
            );
            child.on("message", (message: { type?: unknown }) => {
              if (message.type === "ready") resolve();
            });
          }),
      ),
    );

    const results = children.map(
      (child) =>
        new Promise<void>((resolve, reject) => {
          child.once("error", reject);
          child.once("exit", (code) => {
            if (code !== 0) reject(new Error(`credential child exited with code ${code}`));
          });
          child.on("message", (message: { error?: unknown; type?: unknown }) => {
            if (message.type === "done") resolve();
            if (message.type === "error") reject(new Error(String(message.error)));
          });
        }),
    );

    children.forEach((child, processIndex) => {
      child.send({
        filePath,
        keysPerProcess,
        operation,
        processIndex,
        type: "start",
      });
    });
    await Promise.all(results);
  } finally {
    for (const child of children) {
      if (child.connected) child.disconnect();
      child.kill();
    }
  }
}
