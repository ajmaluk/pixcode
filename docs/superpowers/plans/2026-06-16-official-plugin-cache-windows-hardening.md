# Windows official plug-in cache hardening implementation plan

> **To the agent executing the plan:** Must use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to execute on a task-by-task basis. Steps use checkbox (`- [ ]`) syntax to track progress.

**Goal:** Fix the issue where `ENOTEMPTY` / `EPERM` leaves `0.1.0.tmp-*` when the built-in official plug-in seed/cache is replaced on Windows, and is loaded as the real version by the plug-in discovery process.

**Architecture:** Split the repair into two layers: the bootstrap seed writer is responsible for bounded retries, stale working directory cleanup, seed lock and manifest atomic write retries; the adapter plug-in discovery side is responsible for ignoring the working directory in the official plug-in cache to ensure that historical residues will not contaminate plug-in loading. Bootstrap and adapters belong to different packages and do not import each other across packages to implement auxiliary modules; bootstrap puts the file system retry auxiliary module, and adapters puts the minimum scanning filtering logic.

**Technology stack:** TypeScript, Node.js `fs` synchronization API, Vitest, `@pixcode/bootstrap` official plugin seed, `@pixcode/adapters` plugin discovery.

---

## Background and root causes

Confirmed failed links:

- `seedBundledOfficialPlugins()` of `apps/pixcode-cli/packages/bootstrap/src/app/bundled-plugins.ts` will first write the official plug-in to `${targetRoot}.tmp-${process.pid}-${Date.now()}`, and then delete the official version directory through `replaceSeedRoot()` and `renameSync(tmp, targetRoot)`.
- Currently `replaceSeedRoot()` only treats `EEXIST` / `ENOTEMPTY` as limited competition retries, and `rmSync(targetRoot)` and `rmSync(temporaryRoot)` in catch do not have unified bounded retry/backoff. File handles, MCP subprocesses, and Defender/EDR scans on Windows can all cause directory deletion or rename to temporarily fail.
- `writeTextFileAtomically()` of `apps/pixcode-cli/packages/bootstrap/src/app/official-plugin-runtime.ts` overwrites `.pixcode-plugin/plugin.json` with bare `renameSync`, and official plugins with MCP server are more likely to encounter Windows manifest handle competition.
- `scanOfficialCache()` of `apps/pixcode-cli/packages/adapters/src/plugins/index.ts` will treat all directories under `cache/pixcode-plugins-official/<plugin>/` as version candidates, without filtering `0.1.0.tmp-*` or `0.1.0.seed-lock`.

Repair criteria:

- It is no longer possible to directly leave a large amount of tmp and fail to start due to temporary Windows file system competition.
- `0.1.0.tmp-*` that already exists on the machine cannot enter the plug-in discovery process.
- Desktop continuous / Web remote replayable links should not be affected; this time only the agent bootstrap/adapters file system and plug-in discovery process will be changed, and the app/remote/session/task realtime protocol will not be changed.

## File structure

- Added: `apps/pixcode-cli/packages/bootstrap/src/app/official-plugin-cache-fs.ts`
  - Official plug-in cache file system auxiliary module dedicated to bootstrap.
  - Responsible for temporary Windows error recognition, sync retry/backoff, directory deletion, rename, manifest atomic write, stale tmp/lock cleanup, seed lock.
- Modified: `apps/pixcode-cli/packages/bootstrap/src/app/bundled-plugins.ts`
  - Replace bare `rmSync` / `renameSync` in `replaceSeedRoot()` with helper modules.
  - Clean up stale working directories before seeding, and serialize replacements of the same plugin version with a version-level seed lock.
  - Recheck `isSeedCurrent()` after acquiring the lock to avoid repeated seeds while concurrent processes are waiting.
- Modified: `apps/pixcode-cli/packages/bootstrap/src/app/official-plugin-runtime.ts`
  - Rewrite `.pixcode-plugin/plugin.json` using the helper module's `writeTextFileAtomicallyWithRetry()`.
- Modify: `apps/pixcode-cli/packages/adapters/src/plugins/index.ts`
  - `scanOfficialCache()` filters the official plug-in cache working directory to avoid treating `*.tmp-*` / `*.seed-lock` as the plug-in version directory.
- New test: `apps/pixcode-cli/packages/bootstrap/tests/official-plugin-cache-fs.test.ts`
  - Single test retry/backoff, temporary error judgment, stale working directory cleanup, stale seed lock takeover.
- Modify test: `apps/pixcode-cli/packages/bootstrap/tests/plugins.test.ts`
  - Added official plug-in seed to clean up the old `0.1.0.tmp-*` and still drop the regression test of the official version.
- Modify test: `apps/pixcode-cli/packages/adapters/tests/plugins.test.ts`
  - Add a regression test that ignores the official plug-in cache tmp/lock working directory in the plug-in discovery process.
- New documentation: `docs/official-plugin-cache-windows-hardening.md`
  - Record the cause of this bug, fix strategy and Windows verification boundaries to meet bugfix track requirements.

---

### Task 1: First lock the adapter and discover the tmp/lock pollution regression of the process

**document:**

- Modified: `apps/pixcode-cli/packages/adapters/tests/plugins.test.ts`
- Modify: `apps/pixcode-cli/packages/adapters/src/plugins/index.ts`

- [ ] **Step 1: Write failing tests demonstrating that `.tmp-*` and `.seed-lock` currently pollute plugin discovery**

Append within `describe("NodePluginAdapter", () => { ... })` in `apps/pixcode-cli/packages/adapters/tests/plugins.test.ts`:

```ts
it("ignores official cache work directories left by interrupted seed attempts", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pixcode-plugin-official-cache-workdirs-"));
  const storageRoot = join(dir, "plugins");
  const cacheRoot = join(storageRoot, "cache", "pixcode-plugins-official", "document-skills");
  const temporaryVersionRoot = join(cacheRoot, "0.1.0.tmp-1234-1700000000000");
  const lockRoot = join(cacheRoot, "0.1.0.seed-lock");

  try {
    await writePluginManifest(temporaryVersionRoot, {
      name: "document-skills",
      skills: "skills",
      version: "0.1.0",
    });
    await mkdir(join(temporaryVersionRoot, "skills", "docx"), { recursive: true });
    await writeFile(join(temporaryVersionRoot, "skills", "docx", "SKILL.md"), "# docx");
    await mkdir(lockRoot, { recursive: true });

    const outcome = await createNodePluginAdapter({ storageRoot }).discoverPlugins({
      config: {
        dirs: [],
        enabled: true,
        enabledPlugins: {},
        options: {},
      },
      env: {},
      storageRoot,
      workingDirectory: dir,
    });

    expect(outcome.plugins).toEqual([]);
    expect(outcome.skillRoots).toEqual([]);
    expect(outcome.diagnostics).toEqual([]);
  } finally {
    await rm(dir, { force: true, recursive: true });
  }
});
```

- [ ] **Step 2: Run the test and confirm it fails first**

run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/adapters exec vitest run tests/plugins.test.ts
```

Expected (before implementation): FAIL. The point of failure should be `outcome.plugins` containing `document-skills@pixcode-plugins-official`, or diagnostics containing an error that the lock directory is missing a manifest.

- [ ] **Step 3: Filter the working directory on the scanning side of the discovery process**

Modify `apps/pixcode-cli/packages/adapters/src/plugins/index.ts`.

Add helper above `scanOfficialCache()`:

```ts
function isOfficialCacheWorkDirectoryName(name: string): boolean {
  return name.includes(".tmp-") || name.endsWith(".seed-lock");
}
```

Change the inner loop of `scanOfficialCache()` to:

```ts
for (const versionEntry of readdirSync(pluginDir, { withFileTypes: true })) {
  // Bugfix: Windows official plugin seed may remain 0.1.0.tmp-* or after failure
  // 0.1.0.seed-lock; discovery must ignore these working directories to avoid loading unfinished replacements as real versions.
  if (isOfficialCacheWorkDirectoryName(versionEntry.name)) continue;
  if (versionEntry.isDirectory()) roots.push(join(pluginDir, versionEntry.name));
}
```

- [ ] **Step 4: Run the adapter test and confirm it passes**

run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/adapters exec vitest run tests/plugins.test.ts
```

Expectation (after implementation): Pass (PASS), new tests will no longer discover plug-ins from the tmp/lock directory.

---

### Task 2: Bootstrap adds official plug-in cache file system auxiliary module

**document:**

- Added: `apps/pixcode-cli/packages/bootstrap/src/app/official-plugin-cache-fs.ts`
- Added: `apps/pixcode-cli/packages/bootstrap/tests/official-plugin-cache-fs.test.ts`

- [ ] **Step 1: Write failure tests for auxiliary modules**

Create `apps/pixcode-cli/packages/bootstrap/tests/official-plugin-cache-fs.test.ts`:

```ts
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  cleanupStaleOfficialPluginWorkDirectories,
  isTransientOfficialPluginCacheFsError,
  retryOfficialPluginCacheFs,
  withOfficialPluginSeedLock,
} from "../src/app/official-plugin-cache-fs.js";

describe("official plugin cache fs helpers", () => {
  it("classifies Windows directory replacement errors as transient", () => {
    for (const code of ["ENOTEMPTY", "EPERM", "EBUSY", "EEXIST"]) {
      expect(isTransientOfficialPluginCacheFsError(Object.assign(new Error(code), { code }))).toBe(
        true,
      );
    }
    expect(
      isTransientOfficialPluginCacheFsError(
        Object.assign(new Error("missing"), {
          code: "ENOENT",
        }),
      ),
    ).toBe(false);
  });

  it("retries transient file-system errors with bounded attempts", () => {
    let attempts = 0;
    const result = retryOfficialPluginCacheFs(
      () => {
        attempts += 1;
        if (attempts < 3) {
          throw Object.assign(new Error("busy"), { code: "EPERM" });
        }
        return "ok";
      },
      { attempts: 4, delayMs: 0 },
    );

    expect(result).toBe("ok");
    expect(attempts).toBe(3);
  });

  it("removes stale official plugin tmp and lock directories but keeps active tmp", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-official-plugin-cache-fs-"));
    const pluginDir = join(dir, "document-skills");
    const staleTmp = join(pluginDir, "0.1.0.tmp-111-1700000000000");
    const freshTmp = join(pluginDir, "0.1.0.tmp-222-1700000001000");
    const staleLock = join(pluginDir, "0.1.0.seed-lock");
    const oldDate = new Date(Date.now() - 10 * 60_000);

    try {
      await mkdir(staleTmp, { recursive: true });
      await mkdir(freshTmp, { recursive: true });
      await mkdir(staleLock, { recursive: true });
      await writeFile(join(staleTmp, "marker.txt"), "stale");
      await writeFile(join(freshTmp, "marker.txt"), "fresh");
      await utimes(staleTmp, oldDate, oldDate);
      await utimes(staleLock, oldDate, oldDate);

      cleanupStaleOfficialPluginWorkDirectories(pluginDir, "0.1.0", {
        minimumAgeMs: 60_000,
        nowMs: Date.now(),
      });

      expect(existsSync(staleTmp)).toBe(false);
      expect(existsSync(staleLock)).toBe(false);
      expect(existsSync(freshTmp)).toBe(true);
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("takes over a stale seed lock and releases it after the action", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-official-plugin-seed-lock-"));
    const targetRoot = join(dir, "document-skills", "0.1.0");
    const lockRoot = `${targetRoot}.seed-lock`;
    const oldDate = new Date(Date.now() - 10 * 60_000);

    try {
      await mkdir(lockRoot, { recursive: true });
      await utimes(lockRoot, oldDate, oldDate);

      let ran = false;
      withOfficialPluginSeedLock(
        targetRoot,
        () => {
          ran = true;
        },
        { attempts: 2, staleLockAgeMs: 60_000, delayMs: 0 },
      );

      expect(ran).toBe(true);
      expect(existsSync(lockRoot)).toBe(false);
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });
});
```

- [ ] **Step 2: Run the new test and confirm it fails first**

run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/bootstrap exec vitest run tests/official-plugin-cache-fs.test.ts
```

Expected (pre-implementation): FAIL because `../src/app/official-plugin-cache-fs.js` does not exist yet.

- [ ] **Step 3: Create auxiliary module implementation**

Create `apps/pixcode-cli/packages/bootstrap/src/app/official-plugin-cache-fs.ts`:

```ts
import { mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

const TRANSIENT_OFFICIAL_PLUGIN_CACHE_ERROR_CODES = new Set([
  "EBUSY",
  "EEXIST",
  "ENOTEMPTY",
  "EPERM",
]);

const DEFAULT_RETRY_ATTEMPTS = 6;
const DEFAULT_RETRY_DELAY_MS = 50;
const DEFAULT_STALE_WORK_DIRECTORY_AGE_MS = 5 * 60_000;
const DEFAULT_STALE_LOCK_AGE_MS = 5 * 60_000;

interface RetryOptions {
  attempts?: number;
  delayMs?: number;
}

interface CleanupOptions {
  minimumAgeMs?: number;
  nowMs?: number;
}

interface SeedLockOptions extends RetryOptions {
  staleLockAgeMs?: number;
}

export function isTransientOfficialPluginCacheFsError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const code = String((error as NodeJS.ErrnoException).code ?? "");
  return TRANSIENT_OFFICIAL_PLUGIN_CACHE_ERROR_CODES.has(code);
}

export function retryOfficialPluginCacheFs<T>(operation: () => T, options: RetryOptions = {}): T {
  const attempts = options.attempts ?? DEFAULT_RETRY_ATTEMPTS;
  const delayMs = options.delayMs ?? DEFAULT_RETRY_DELAY_MS;
  let lastError: unknown;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return operation();
    } catch (error) {
      lastError = error;
      if (!isTransientOfficialPluginCacheFsError(error) || attempt === attempts - 1) {
        throw error;
      }
      sleepSync(delayMs * (attempt + 1));
    }
  }

  throw lastError;
}

export function removeOfficialPluginCacheDirectory(path: string): void {
  retryOfficialPluginCacheFs(() => {
    rmSync(path, {
      force: true,
      maxRetries: 3,
      recursive: true,
      retryDelay: DEFAULT_RETRY_DELAY_MS,
    });
  });
}

export function renameOfficialPluginCacheDirectory(from: string, to: string): void {
  retryOfficialPluginCacheFs(() => renameSync(from, to));
}

export function writeTextFileAtomicallyWithRetry(filePath: string, contents: string): void {
  const temporaryPath = join(
    dirname(filePath),
    `.tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`,
  );
  try {
    writeFileSync(temporaryPath, contents);
    retryOfficialPluginCacheFs(() => renameSync(temporaryPath, filePath));
  } catch (error) {
    rmSync(temporaryPath, { force: true });
    throw error;
  }
}

export function cleanupStaleOfficialPluginWorkDirectories(
  pluginDirectory: string,
  version: string,
  options: CleanupOptions = {},
): void {
  const nowMs = options.nowMs ?? Date.now();
  const minimumAgeMs = options.minimumAgeMs ?? DEFAULT_STALE_WORK_DIRECTORY_AGE_MS;

  let entries: ReturnType<typeof readdirSync>;
  try {
    entries = readdirSync(pluginDirectory, { withFileTypes: true });
  } catch (error) {
    if (isNotFoundError(error)) return;
    throw error;
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (!isOfficialPluginWorkDirectoryName(entry.name, version)) continue;

    const entryPath = join(pluginDirectory, entry.name);
    let ageMs = 0;
    try {
      ageMs = nowMs - statSync(entryPath).mtimeMs;
    } catch (error) {
      if (isNotFoundError(error)) continue;
      throw error;
    }
    if (ageMs < minimumAgeMs) continue;
    removeOfficialPluginCacheDirectory(entryPath);
  }
}

export function withOfficialPluginSeedLock<T>(
  targetRoot: string,
  action: () => T,
  options: SeedLockOptions = {},
): T {
  const lockRoot = `${targetRoot}.seed-lock`;
  const attempts = options.attempts ?? DEFAULT_RETRY_ATTEMPTS;
  const delayMs = options.delayMs ?? DEFAULT_RETRY_DELAY_MS;
  const staleLockAgeMs = options.staleLockAgeMs ?? DEFAULT_STALE_LOCK_AGE_MS;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      mkdirSync(dirname(lockRoot), { recursive: true });
      mkdirSync(lockRoot);
      try {
        writeFileSync(
          join(lockRoot, "owner.json"),
          JSON.stringify({ createdAt: new Date().toISOString(), pid: process.pid }, null, 2),
        );
        return action();
      } finally {
        removeOfficialPluginCacheDirectory(lockRoot);
      }
    } catch (error) {
      if (!isAlreadyExistsError(error) || attempt === attempts - 1) throw error;
      cleanupStaleOfficialPluginWorkDirectories(dirname(targetRoot), basename(targetRoot), {
        minimumAgeMs: staleLockAgeMs,
      });
      sleepSync(delayMs * (attempt + 1));
    }
  }

  return action();
}

function isOfficialPluginWorkDirectoryName(name: string, version: string): boolean {
  return name.startsWith(`${version}.tmp-`) || name === `${version}.seed-lock`;
}

function isAlreadyExistsError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    String((error as NodeJS.ErrnoException).code) === "EEXIST"
  );
}

function isNotFoundError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    String((error as NodeJS.ErrnoException).code) === "ENOENT"
  );
}

function sleepSync(ms: number): void {
  if (ms <= 0) return;
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}
```

- [ ] **Step 4: Run the auxiliary module test and confirm that it passes**

run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/bootstrap exec vitest run tests/official-plugin-cache-fs.test.ts
```

Expectation (after implementation): Passed (PASS), all 4 auxiliary module tests passed.

---

### Task 3: Add lock, clean up stale directories and retry on the writing side of Bootstrap seed

**document:**

- Modified: `apps/pixcode-cli/packages/bootstrap/src/app/bundled-plugins.ts`
- Modification: `apps/pixcode-cli/packages/bootstrap/tests/plugins.test.ts`

- [ ] **Step 1: Write stale tmp to clean up regression tests**

Add `utimes` to the top import of `apps/pixcode-cli/packages/bootstrap/tests/plugins.test.ts`:

```ts
import { mkdir, mkdtemp, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
```

Append inside `describe("PixCode plugins", () => { ... })`:

```ts
it("cleans stale official plugin seed work directories before reseeding", async () => {
  const root = await mkdtemp(join(tmpdir(), "pixcode-bootstrap-stale-plugin-tmp-"));
  const entryRoot = join(root, "resources", "glm");
  const pluginStorageRoot = join(root, "plugins");
  const staleTmpRoot = join(
    pluginStorageRoot,
    "cache",
    "pixcode-plugins-official",
    "document-skills",
    "0.1.0.tmp-1234-1700000000000",
  );
  const targetRoot = join(pluginStorageRoot, OFFICIAL_DOCUMENT_SKILLS_PLUGIN_CACHE_PATH);
  const originalEntrypoint = process.argv[1];
  const oldDate = new Date(Date.now() - 10 * 60_000);

  try {
    await writeTestFile(join(entryRoot, "pixcode.cjs"), "");
    await writePackagedPluginFixture(entryRoot, "document-skills-plugin", "document-skills");
    await writeTestFile(join(staleTmpRoot, ".pixcode-plugin", "plugin.json"), "{}");
    await utimes(staleTmpRoot, oldDate, oldDate);

    process.argv[1] = join(entryRoot, "pixcode.cjs");
    resolveOfficialPluginRoots({ storageRoot: pluginStorageRoot });

    expect(existsSync(staleTmpRoot)).toBe(false);
    expect(existsSync(join(targetRoot, ".pixcode-plugin", "plugin.json"))).toBe(true);
    expect(existsSync(join(targetRoot, "skills", "demo", "SKILL.md"))).toBe(true);
  } finally {
    process.argv[1] = originalEntrypoint;
    await rm(root, { force: true, recursive: true });
  }
});
```

- [ ] **Step 2: Run the bootstrap plugins test and confirm that the new test fails first**

run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/bootstrap exec vitest run tests/plugins.test.ts
```

Expected (before implementation): FAIL. The point of failure should be that the stale tmp still exists.

- [ ] **Step 3: Modify `bundled-plugins.ts` imports**

In `apps/pixcode-cli/packages/bootstrap/src/app/bundled-plugins.ts`:

Removed `renameSync` and `rmSync` from `node:fs` import, keeping other uses.

Add `basename` from `node:path` import:

```ts
import { basename, dirname, join, resolve, sep } from "node:path";
```

Added helper import:

```ts
import {
  cleanupStaleOfficialPluginWorkDirectories,
  removeOfficialPluginCacheDirectory,
  renameOfficialPluginCacheDirectory,
  withOfficialPluginSeedLock,
} from "./official-plugin-cache-fs.js";
```

- [ ] **Step 4: Add version-level lock and lock to the seed process and then perform a second current check**

Change the main body of generating tmp and writing files in `for (const plugin of source.plugins) { ... }` to the following form:

```ts
for (const plugin of source.plugins) {
  const targetRoot = officialPluginCacheRoot(input.storageRoot, plugin.definition);
  if (isSeedReady(targetRoot, plugin)) continue;

  withOfficialPluginSeedLock(targetRoot, () => {
    cleanupStaleOfficialPluginWorkDirectories(dirname(targetRoot), basename(targetRoot));
    if (isSeedReady(targetRoot, plugin)) return;

    const temporaryRoot = `${targetRoot}.tmp-${process.pid}-${Date.now()}`;
    removeOfficialPluginCacheDirectory(temporaryRoot);
    mkdirSync(temporaryRoot, { recursive: true });

    try {
      for (const file of plugin.files) {
        const bytes = readSeedFileBytes(source, plugin, file);
        if (hashBytes(bytes) !== file.sha256) {
          throw new Error(
            `Bundled plugin asset hash mismatch: ${plugin.definition.name}/${file.path}`,
          );
        }
        const outputPath = join(temporaryRoot, ...file.path.split("/"));
        mkdirSync(dirname(outputPath), { recursive: true });
        writeFileSync(outputPath, bytes);
        chmodSync(outputPath, modeForSeedFile(file.path, file.mode));
      }

      writeFileSync(
        join(temporaryRoot, SEED_MARKER_FILE),
        JSON.stringify(seedMarker(source, plugin), null, 2),
      );
      replaceSeedRoot(temporaryRoot, targetRoot, plugin);
      writeOfficialPluginRuntimeManifest({
        pluginName: plugin.definition.name,
        rootPath: targetRoot,
      });
    } catch (error) {
      // Bugfix: After seed replacement fails on Windows, the tmp directory itself may also be used by Defender/EDR or child processes
      // Short-term occupation; use bounded retry to clean up here to avoid 0.1.0.tmp-* contaminating discovery in subsequent startups.
      removeOfficialPluginCacheDirectory(temporaryRoot);
      throw error;
    }
  });
}
```

Added `isSeedReady()` to replace the inline manifest rewrite judgment at the top of the original loop:

```ts
function isSeedReady(targetRoot: string, plugin: OfficialPluginSeedPluginSource): boolean {
  if (!isSeedCurrent(targetRoot, plugin)) return false;
  return tryWriteOfficialPluginRuntimeManifest({
    pluginName: plugin.definition.name,
    rootPath: targetRoot,
  });
}
```

- [ ] **Step 5: Modify `replaceSeedRoot()` to use retry helper**

Replace `replaceSeedRoot()` with:

```ts
function replaceSeedRoot(
  temporaryRoot: string,
  targetRoot: string,
  plugin: OfficialPluginSeedPluginSource,
): void {
  for (let attempt = 0; attempt < 3; attempt++) {
    removeOfficialPluginCacheDirectory(targetRoot);
    mkdirSync(dirname(targetRoot), { recursive: true });
    try {
      renameOfficialPluginCacheDirectory(temporaryRoot, targetRoot);
      return;
    } catch (error) {
      if (!isDirectoryReplaceRace(error) || attempt === 2) throw error;
      if (isSeedCurrent(targetRoot, plugin)) {
        removeOfficialPluginCacheDirectory(temporaryRoot);
        return;
      }
    }
  }
}
```

Expand the error code of `isDirectoryReplaceRace()` to:

```ts
["EBUSY", "EEXIST", "ENOTEMPTY", "EPERM"].includes(String((error as NodeJS.ErrnoException).code));
```

- [ ] **Step 6: Run the bootstrap plugins test and confirm it passes**

run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/bootstrap exec vitest run tests/plugins.test.ts
```

Expected (after implementation): PASS, stale tmp cleanup regression and existing official plug-in seed behavior all pass.

---

### Task 4: Runtime manifest rewrite using atomic write with retry

**document:**

- Modified: `apps/pixcode-cli/packages/bootstrap/src/app/official-plugin-runtime.ts`
- Modification: `apps/pixcode-cli/packages/bootstrap/tests/official-plugin-cache-fs.test.ts`

- [ ] **Step 1: Add coverage testing to atomic text write**

Add in `apps/pixcode-cli/packages/bootstrap/tests/official-plugin-cache-fs.test.ts` import:

```ts
  readFile,
```

Add from helper import:

```ts
  writeTextFileAtomicallyWithRetry,
```

Additional testing:

```ts
it("writes text files atomically without leaving temporary files on success", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pixcode-official-plugin-atomic-write-"));
  const filePath = join(dir, "plugin.json");

  try {
    writeTextFileAtomicallyWithRetry(filePath, '{"name":"document-skills"}\n');

    expect(await readFile(filePath, "utf8")).toBe('{"name":"document-skills"}\n');
    const entries = await import("node:fs/promises").then(({ readdir }) => readdir(dir));
    expect(entries.filter((entry) => entry.startsWith(".tmp-"))).toEqual([]);
  } finally {
    await rm(dir, { force: true, recursive: true });
  }
});
```

- [ ] **Step 2: Run auxiliary module tests**

run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/bootstrap exec vitest run tests/official-plugin-cache-fs.test.ts
```

Expected: PASS.

- [ ] **Step 3: Modify runtime manifest atomic write implementation**

In `apps/pixcode-cli/packages/bootstrap/src/app/official-plugin-runtime.ts`:

Remove `renameSync` and `writeFileSync` imports, leaving only:

```ts
import { readFileSync } from "node:fs";
```

Added helper import:

```ts
import { writeTextFileAtomicallyWithRetry } from "./official-plugin-cache-fs.js";
```

Delete `writeTextFileAtomically()` at the end of the file and change the call point:

```ts
writeTextFileAtomically(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
```

Replace with:

```ts
writeTextFileAtomicallyWithRetry(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
```

- [ ] **Step 4: Run bootstrap plugins to test to confirm runtime rewrite is not returning**

run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/bootstrap exec vitest run tests/plugins.test.ts
```

Expectation: Pass (PASS), iOS/Android MCP server args still point to `dist/mcp/server.js` under the official plugin cache.

---

### Task 5: Document bugfix

**document:**

- Added: `docs/official-plugin-cache-windows-hardening.md`

- [ ] **Step 1: Write bugfix track document**

Create `docs/official-plugin-cache-windows-hardening.md`:

```md
# Windows official plug-in cache reinforcement

## background

When the Windows desktop is started, the built-in official plug-in will be seeded to:

`~/.pixcode/cli/plugins/cache/pixcode-plugins-official/<plugin>/<version>/`

The incident log shows a large number of `0.1.0.tmp-*` remnants near `document-skills@0.1.0`, along with `ENOTEMPTY` and `EPERM` rename failures.

## Root cause

The seed process first writes `${version}.tmp-<pid>-<time>`, then deletes the official version directory and rename tmp to the official directory. Directory deletion/rename on Windows may be interrupted by ephemeral file handles from running processes, MCP child processes, Defender or EDR. The old implementation lacked unified bounded retries for `rmSync`, `renameSync` and tmp cleanup after failure, thus leaving the full tmp directory behind.

The second layer of the problem is that the plug-in discovery process scans all directories under the official plug-in cache. The historical `0.1.0.tmp-*` will be regarded as the real version directory, causing the startup to continue loading the error candidate.

## Fix

- bootstrap seed uses version-level seed lock to prevent multiple processes from replacing the same official plug-in cache at the same time.
- Clean up old enough `${version}.tmp-*` and `${version}.seed-lock` before seeding.
- The `rm`, `rename`, and manifest atomic writes cached by the official plug-in are uniformly bounded retry/backoff, covering `ENOTEMPTY`, `EPERM`, `EBUSY`, and `EEXIST`.
- The plugin discovery process explicitly ignores `${version}.tmp-*` and `${version}.seed-lock` working directories to prevent historical remnants from contaminating plugin candidates.

## verify

- `pnpm --dir apps/pixcode-cli --filter @pixcode/adapters exec vitest run tests/plugins.test.ts`
- `pnpm --dir apps/pixcode-cli --filter @pixcode/bootstrap exec vitest run tests/official-plugin-cache-fs.test.ts`
- `pnpm --dir apps/pixcode-cli --filter @pixcode/bootstrap exec vitest run tests/plugins.test.ts`
- `pnpm typecheck`
- `pnpm lint`

## Influence area

This fix only involves the caching file system logic of the bootstrap/adapters official plug-in on the agent side. It does not change the app/main/host process responsibilities, the PixCode protocol, or the task realtime semantics of desktop continuous and Web remote replayable.
```

- [ ] **Step 2: Check that the documentation does not document the plan as a commitment**

run:

```bash
PLACEHOLDER_PATTERN='T[B]D|TO[D]O|implement[ ]later|fill[ ]in[ ]details|to be[filled]|after[fill]'
rg -n "$PLACEHOLDER_PATTERN" docs/official-plugin-cache-windows-hardening.md
```

Expected: No output.

---

### Task 6: Complete verification and submission

**document:**

- Verify all files modified by tasks 1-5.

- [ ] **Step 1: Run adapter directed test**

run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/adapters exec vitest run tests/plugins.test.ts
```

Expected: PASS.

- [ ] **Step 2: Run bootstrap helper module tests**

run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/bootstrap exec vitest run tests/official-plugin-cache-fs.test.ts
```

Expected: PASS.

- [ ] **Step 3: Run bootstrap plugin test**

run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/bootstrap exec vitest run tests/plugins.test.ts
```

Expected: PASS.

- [ ] **Step 4: Run warehouse mandatory verification**

run:

```bash
pnpm typecheck
```

Expected: PASS.

run:

```bash
pnpm lint
```

Expected: PASS.

- [ ] **Step 5: Check that the diff contains only the files listed in this plan**

run:

```bash
git diff -- apps/pixcode-cli/packages/bootstrap/src/app/bundled-plugins.ts apps/pixcode-cli/packages/bootstrap/src/app/official-plugin-runtime.ts apps/pixcode-cli/packages/bootstrap/src/app/official-plugin-cache-fs.ts apps/pixcode-cli/packages/bootstrap/tests/official-plugin-cache-fs.test.ts apps/pixcode-cli/packages/bootstrap/tests/plugins.test.ts apps/pixcode-cli/packages/adapters/src/plugins/index.ts apps/pixcode-cli/packages/adapters/tests/plugins.test.ts docs/official-plugin-cache-windows-hardening.md
```

Expectation: The diff only contains changes related to Windows official plug-in cache hardening.

- [ ] **Step 6: Submit Conventional Commit**

run:

```bash
git add apps/pixcode-cli/packages/bootstrap/src/app/bundled-plugins.ts apps/pixcode-cli/packages/bootstrap/src/app/official-plugin-runtime.ts apps/pixcode-cli/packages/bootstrap/src/app/official-plugin-cache-fs.ts apps/pixcode-cli/packages/bootstrap/tests/official-plugin-cache-fs.test.ts apps/pixcode-cli/packages/bootstrap/tests/plugins.test.ts apps/pixcode-cli/packages/adapters/src/plugins/index.ts apps/pixcode-cli/packages/adapters/tests/plugins.test.ts docs/official-plugin-cache-windows-hardening.md
git commit -m "fix(cli): harden official plugin cache replacement on Windows"
```

Expectation: commit is created successfully; if there are irrelevant staged files in the workspace, use pathspec commit instead to submit only the above files.

---

## Self-test

- Requirements coverage: Planned to cover seed write-side retries, runtime manifest atomic writes, stale tmp cleanup, seed lock, discovery process tmp/lock filtering, testing, documentation and enforcement `pnpm typecheck` / `pnpm lint`.
- Placeholder scanning: Placeholder mark strings prohibited by the plan skill are not retained in the document.
- Type consistency: The helper name is consistent in the test, bootstrap seed, and runtime manifest; the adapter filter is independent in the adapters package and does not import bootstrap implementation across packages.
