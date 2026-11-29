import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createSystemCredentialCipher,
  enablePrivateFileKeyFallback,
  type CredentialStoreResetEvent,
} from "@pixcode/shared/credential-security";
import { createSharedPixCodeCredentialStore } from "../src/auth/shared-credentials.js";

// The default path (without injecting KeyStore) will create the native entry object; replace the native module with mock.
// The fallback switch and key cache are process-level: this file runs independently (vitest is isolated by file), simulating Desktop Main.
const backend = vi.hoisted(() => ({ constructorError: null as Error | null }));
vi.mock("@napi-rs/keyring", () => ({
  AsyncEntry: class {
    constructor() {
      if (backend.constructorError) throw backend.constructorError;
    }
    async getPassword() {
      return null;
    }
    async setPassword() {}
  },
}));

const resetWaiters: Array<(event: CredentialStoreResetEvent) => void> = [];
beforeAll(() => {
  enablePrivateFileKeyFallback({ onReset: (event) => resetWaiters.shift()?.(event) });
});
const dirs: string[] = [];
afterEach(async () => {
  backend.constructorError = null;
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});
const errorOf = (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error("expected credential storage failure");
    },
    (error: { code?: string; diagnostic?: unknown }) => error,
  );

describe("Desktop reset when the native system store cannot be opened", () => {
  // Review reproduction (Linux real native module): the module can be loaded without D-Bus or Secret Service,
  // new AsyncEntry() throws an error; the error was marked as load (does not trigger a reset), and the directory bound to os can no longer be logged in.
  it("treats an entry construction failure as read, resets the bound store and falls back", async () => {
    backend.constructorError = new Error(
      "Platform failure: DBus error: org.freedesktop.secrets was not provided by any .service files",
    );
    const dir = await mkdtemp(join(tmpdir(), "pixcode-desktop-native-open-"));
    dirs.push(dir);
    const file = join(dir, "credentials.json");
    await writeFile(join(dir, "credential-source"), "os\n");
    await writeFile(file, JSON.stringify({ token: `enc:v2:os:${"a".repeat(24)}:x.y.z` }));
    const store = createSharedPixCodeCredentialStore({
      filePath: file,
      cipher: createSystemCredentialCipher({ filePath: file, env: {} }),
    });
    const reset = new Promise<CredentialStoreResetEvent>((resolve) => resetWaiters.push(resolve));

    const failure = await errorOf(store.save("pixcodejwttoken", "after-reset"));
    expect(failure).toMatchObject({
      code: "CREDENTIAL_SECURE_STORAGE_UNAVAILABLE",
      diagnostic: { stage: "read" },
    });
    expect(await reset).toMatchObject({ status: "reset", diagnostic: { stage: "read" } });

    // After the reset, the directory is not bound, and if the entry object fails to be created again, there will be a file fallback.
    await store.save("pixcodejwttoken", "after-reset");
    expect(JSON.parse(await readFile(file, "utf8")).pixcodejwttoken).toMatch(/^enc:v2:env:/);
    expect(await store.load("pixcodejwttoken")).toBe("after-reset");
  });
});
