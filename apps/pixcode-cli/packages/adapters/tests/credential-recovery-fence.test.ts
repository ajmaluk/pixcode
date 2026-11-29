import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import * as fileSystem from "node:fs/promises";
import { fork } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import {
  acquireFileLock,
  captureCredentialFileGuard,
  withCredentialFileRead,
  withFileLock,
} from "@pixcode/shared/node";
import { createSharedPixCodeCredentialStore } from "../src/auth/shared-credentials.js";

vi.mock("node:fs/promises", async (original) => {
  const actual = await original<typeof import("node:fs/promises")>();
  return { ...actual, readFile: vi.fn(actual.readFile), mkdir: vi.fn(actual.mkdir) };
});

it("Normal reading does not wait for another process's write lock", async () => {
  const root = await mkdtemp(join(tmpdir(), "credential-read-lock-"));
  const file = join(root, "credentials.json");
  const store = createSharedPixCodeCredentialStore({ filePath: file });
  await store.save("healthy", "value");
  const unlock = await acquireFileLock(file, [], 0, 10000);
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const timedOut = new Promise<never>((_resolve, reject) => {
      timeout = setTimeout(() => reject(new Error("read waited for writer lock")), 1000);
    });
    expect(await Promise.race([store.load("healthy"), timedOut])).toBe("value");
  } finally {
    clearTimeout(timeout);
    await unlock();
    await rm(root, { recursive: true, force: true });
  }
});

it("When restoring an advanced generation but not yet replacing it, the damaged original cannot be read as a valid credential.", async () => {
  const root = await mkdtemp(join(tmpdir(), "credential-admission-"));
  const file = join(root, "credentials.json");
  await writeFile(file, '{"unfinished":');
  const unlock = await acquireFileLock(file, [], 0, 10000);
  try {
    await writeFile(`${file}.recovery-generation`, "new");
    const store = createSharedPixCodeCredentialStore({ filePath: file });
    await expect(store.load("old")).rejects.toThrow();
    await writeFile(file, "{}");
    expect(await store.load("old")).toBeNull();
  } finally {
    await unlock();
    await rm(root, { recursive: true, force: true });
  }
});

it("Illegal UTF-8 container cannot return valid fields or is overwritten by writeback", async () => {
  const root = await mkdtemp(join(tmpdir(), "credential-utf8-"));
  const file = join(root, "credentials.json");
  const store = createSharedPixCodeCredentialStore({ filePath: file });
  try {
    await store.save("ok", "valid-value");
    const valid = await readFile(file);
    const invalid = Buffer.concat([
      Buffer.from('{"k'),
      Buffer.from([0xff]),
      Buffer.from('":"v",'),
      valid.subarray(1),
    ]);
    await writeFile(file, invalid);
    await writeFile(`${file}.recovery-generation`, "new");
    await expect(store.load("ok")).rejects.toThrow("credentials are corrupt");
    await expect(store.save("other", "new-value")).rejects.toThrow("credentials are corrupt");
    expect(await readFile(file)).toEqual(invalid);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("The process started before recovery cannot regain the writing qualification of the new library after the network returns.", async () => {
  const root = await mkdtemp(join(tmpdir(), "credential-flow-"));
  const file = join(root, "credentials.json");
  try {
    await writeFile(file, "{}");
    const guard = await captureCredentialFileGuard(file);
    await writeFile(`${file}.recovery-generation`, "new-flow-generation");
    const store = createSharedPixCodeCredentialStore({ filePath: file });
    await expect(guard(async () => store.save("old-flow", "old-value"))).rejects.toThrow(
      "Credential store changed",
    );
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual({});
    await store.save("new-flow", "new-value");
    expect(await store.load("new-flow")).toBe("new-value");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("Old reads obtained by another process are also invalid after recovery", async () => {
  const root = await mkdtemp(join(tmpdir(), "credential-recovery-process-"));
  const file = join(root, "credentials.json");
  await writeFile(file, '{"old":"value"}');
  const child = fork(
    fileURLToPath(new URL("./fixtures/credential-recovery-reader.ts", import.meta.url)),
    [file],
    {
      execArgv: ["--import", "tsx"],
      silent: true,
    },
  );
  try {
    expect((await once(child, "message"))[0]).toEqual({ type: "admitted" });
    await withFileLock(file, async () => {
      await writeFile(`${file}.recovery-generation`, "new-process-generation");
      await writeFile(file, "{}");
    });
    const response = once(child, "message");
    child.send("release");
    expect((await response)[0]).toEqual({ type: "failed", code: "PIXCODE_CREDENTIAL_STORE_CHANGED" });
  } finally {
    child.kill();
    await rm(root, { recursive: true, force: true });
  }
}, 15000);

it("After restoring the generation change, the old reading results that have been obtained cannot be returned.", async () => {
  const root = await mkdtemp(join(tmpdir(), "credential-recovery-"));
  const file = join(root, "credentials.json");
  let release!: () => void;
  let entered!: () => void;
  const ready = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  try {
    await writeFile(file, '{"old":"value"}');
    const read = withCredentialFileRead(file, async () => {
      const value = await readFile(file, "utf8");
      entered();
      await hold;
      return value;
    });
    const rejected = expect(read).rejects.toThrow("Credential store changed");
    await ready;
    await withFileLock(file, async () => {
      await writeFile(`${file}.recovery-generation`, "new-generation");
      await writeFile(file, "{}");
    });
    release();
    await rejected;
  } finally {
    release?.();
    await rm(root, { recursive: true, force: true });
  }
});

it("The restored concurrent CLI saves and continues in-lock merging without losing independent keys.", async () => {
  const root = await mkdtemp(join(tmpdir(), "credential-recovery-"));
  const file = join(root, "credentials.json");
  try {
    await writeFile(file, "{}");
    await writeFile(`${file}.recovery-generation`, "recovered");
    const store = createSharedPixCodeCredentialStore({ filePath: file });
    await Promise.all([store.save("first", "one"), store.save("second", "two")]);
    expect(await store.loadMany(["first", "second"])).toEqual({ first: "one", second: "two" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("After confirming recovery, CLI saves that have been received but have not yet taken the file lock must fail", async () => {
  const root = await mkdtemp(join(tmpdir(), "credential-recovery-"));
  const file = join(root, "credentials.json");
  const generationFile = `${file}.recovery-generation`;
  const actualRead = (await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises"))
    .readFile;
  let release!: () => void;
  let admitted!: () => void;
  const ready = new Promise<void>((resolve) => {
    admitted = resolve;
  });
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  let first = true;
  const spy = vi.mocked(fileSystem.readFile).mockImplementation((async (
    ...args: Parameters<typeof actualRead>
  ) => {
    const value = await actualRead(...args);
    if (args[0] === generationFile && first) {
      first = false;
      admitted();
      await hold;
    }
    return value;
  }) as typeof actualRead);
  try {
    await writeFile(file, "{}");
    await writeFile(generationFile, "old");
    const store = createSharedPixCodeCredentialStore({ filePath: file });
    const save = store.save("late", "must-not-return");
    const rejected = expect(save).rejects.toThrow("Credential store changed");
    await ready;
    await withFileLock(file, async () => {
      await writeFile(generationFile, "new");
      await writeFile(file, "{}");
    });
    release();
    await rejected;
    expect(JSON.parse(await actualRead(file, "utf8"))).toEqual({});
  } finally {
    release?.();
    spy.mockRestore();
    await rm(root, { recursive: true, force: true });
  }
});

// Reason for the bug: The recovery generation (AsyncLocalStorage scope) received before encryption has overwritten the change notification after submission.
// Background tasks started in monitoring (such as account refresh chain) always carry the old generation; when a recovery or reset occurs later, the
// Read and write are misjudged as "storage changed". The notification must be outside the generation scope, and the background task will be received according to the current generation.
it.each([
  ["save", (store: ReturnType<typeof createSharedPixCodeCredentialStore>) => store.save("k", "v1")],
  [
    "saveReplacing",
    (store: ReturnType<typeof createSharedPixCodeCredentialStore>) =>
      store.saveReplacing("k", "v1", ["legacy"]),
  ],
])("The change listener of %s does not inherit the recovery generation of this request", async (_name, write) => {
  const root = await mkdtemp(join(tmpdir(), "credential-listener-scope-"));
  const file = join(root, "credentials.json");
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  try {
    await writeFile(file, "{}");
    const store = createSharedPixCodeCredentialStore({ filePath: file });
    let background: Promise<unknown> | undefined;
    const dispose = store.onDidChange!(() => {
      background ??= gate.then(async () => {
        await store.save("later", "after-recovery");
        return store.load("later");
      });
    });
    await write(store);
    dispose();
    await withFileLock(file, async () => {
      await writeFile(`${file}.recovery-generation`, "recovered-after-save");
    });
    release();
    expect(await background).toBe("after-recovery");
  } finally {
    release?.();
    await rm(root, { recursive: true, force: true });
  }
});
