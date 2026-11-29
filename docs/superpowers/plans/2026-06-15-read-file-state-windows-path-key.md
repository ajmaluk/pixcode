# Read File State Windows Path Key Repair Implementation Plan

> **To the agent executing the plan:** Must use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to execute on a task-by-task basis. Steps use checkbox (`- [ ]`) syntax to track progress.

**Goal:** Fix the issue where the same physical file on Windows has different path strings (such as `c:/repo/a.txt`, `C:\repo\a.txt`, relative path `a.txt`), causing Write/Edit after Read to still be misjudged as "without Read first".

**Architecture:** Read, Write, and Edit share the same set of normalized read-state keys, instead of each handler comparing the original path string by itself. Path canonicalization is only used for internal read-before-write/edit state identity judgment and does not change provider-visible's `filePath`, permission path, diff path or global path policy.

**Technology stack:** TypeScript, Node path API, Vitest, existing `@pixcode/core` file tool handler.

---

## File structure

- Added: `apps/pixcode-cli/packages/core/src/tool/read-file-state.ts`
  - Responsible for read-state key construction, Windows path identity normalization, and read-state lookup helpers for Read/Write/Edit shares.
- Modification: `apps/pixcode-cli/packages/core/src/tool/handlers/read.ts`
  - Replace local cache-key construct with shared helper.
- Modification: `apps/pixcode-cli/packages/core/src/tool/handlers/write.ts`
  - Replaced `entry.path !== filePath` scanning logic and local full-read key constructs with shared helpers.
- Modification: `apps/pixcode-cli/packages/core/src/tool/handlers/edit.ts`
  - Replaced `entry.path !== filePath` scanning logic and local full-read key constructs with a shared helper while retaining existing partial-read fallback behavior.
- Modification: `apps/pixcode-cli/packages/core/tests/write-tool-contract.test.ts`
  - Added Write regression test for normalized read-state key to prevent mac runner from mistesting Windows handler behavior using the current platform `node:path`.
- Modification: `apps/pixcode-cli/packages/core/tests/edit-tool-contract.test.ts`
  - Added Edit regression test for normalized read-state key to prevent mac runner from mistesting Windows handler behavior using the current platform `node:path`.
- New test: `apps/pixcode-cli/packages/core/tests/read-file-state.test.ts`
  - The key normalization logic related to the single test platform does not rely on the real Windows runner.

---

### Task 1: Add failed path-key single test

**document:**

- Added: `apps/pixcode-cli/packages/core/tests/read-file-state.test.ts`

- [ ] **Step 1: Write a failing single test for the internal path identity**

Create `apps/pixcode-cli/packages/core/tests/read-file-state.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { createReadFileStatePathKey } from "../src/tool/read-file-state.js";

describe("read file state path keys", () => {
  it("treats equivalent Windows drive-letter paths as the same read-state file", () => {
    expect(createReadFileStatePathKey("c:/pixcode-readwrite-repro/repro.txt", "win32")).toBe(
      createReadFileStatePathKey("C:\\pixcode-readwrite-repro\\repro.txt", "win32"),
    );
  });

  it("normalizes Windows extended drive prefixes before comparing read-state files", () => {
    expect(createReadFileStatePathKey("\\\\?\\c:\\Repo\\File.txt", "win32")).toBe(
      createReadFileStatePathKey("C:\\Repo\\File.txt", "win32"),
    );
  });

  it("preserves non-drive Windows device namespace paths", () => {
    expect(createReadFileStatePathKey("\\\\?\\Volume{123}\\Repo\\File.txt", "win32")).toBe(
      "\\\\?\\Volume{123}\\Repo\\File.txt",
    );
    expect(
      createReadFileStatePathKey(
        "\\\\?\\GLOBALROOT\\Device\\HarddiskVolumeShadowCopy1\\File.txt",
        "win32",
      ),
    ).toBe("\\\\?\\GLOBALROOT\\Device\\HarddiskVolumeShadowCopy1\\File.txt");
  });

  it("normalizes Windows POSIX drive aliases", () => {
    expect(createReadFileStatePathKey("/c/Repo/File.txt", "win32")).toBe(
      createReadFileStatePathKey("C:\\Repo\\File.txt", "win32"),
    );
  });

  it("does not normalize cygdrive aliases in the read-state path", () => {
    expect(createReadFileStatePathKey("/cygdrive/c/Repo/File.txt", "win32")).not.toBe(
      createReadFileStatePathKey("C:\\Repo\\File.txt", "win32"),
    );
  });

  it("keeps cygdrive alias casing strict", () => {
    expect(createReadFileStatePathKey("/Cygdrive/c/Repo/File.txt", "win32")).not.toBe(
      createReadFileStatePathKey("C:\\Repo\\File.txt", "win32"),
    );
  });

  it("does not case-fold Windows path segments without a canonical filesystem identity", () => {
    expect(createReadFileStatePathKey("C:\\Repo\\File.txt", "win32")).not.toBe(
      createReadFileStatePathKey("C:\\repo\\File.txt", "win32"),
    );
  });

  it("does not case-fold non-Windows paths", () => {
    expect(createReadFileStatePathKey("/tmp/PixCode/File.txt", "linux")).not.toBe(
      createReadFileStatePathKey("/tmp/pixcode/file.txt", "linux"),
    );
  });

  it("Unicode-normalizes paths on all platforms", () => {
    expect(createReadFileStatePathKey("/tmp/\u00e9.txt", "linux")).toBe(
      createReadFileStatePathKey("/tmp/e\u0301.txt", "linux"),
    );
  });
});
```

- [ ] **Step 2: Run the new unit test and confirm it fails first**

run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/read-file-state.test.ts
```

Expected: Failed because `../src/tool/read-file-state.js` does not exist yet.

---

### Task 2: Implement shared read-state key helper

**document:**

- Added: `apps/pixcode-cli/packages/core/src/tool/read-file-state.ts`

- [ ] **Step 1: Add a new shared helper module**

Create `apps/pixcode-cli/packages/core/src/tool/read-file-state.ts`:

```ts
// ============================================================
// Read File State Helpers
// ============================================================

import { normalize, win32 } from "node:path";
import { platform as currentPlatform } from "node:process";
import type { ReadFileStateEntry, ReadFileStateMap } from "./types.js";

type ReadFileStatePlatform = NodeJS.Platform;

export function createReadFileStatePathKey(
  filePath: string,
  platform: ReadFileStatePlatform = currentPlatform,
): string {
  return normalizeReadStatePath(filePath, platform).normalize("NFC");
}

export function createReadFileStateKey(
  filePath: string,
  offset: number | undefined,
  limit: number | undefined,
  platform: ReadFileStatePlatform = currentPlatform,
): string {
  return [
    createReadFileStatePathKey(filePath, platform),
    String(offset ?? 1),
    limit === undefined ? "" : String(limit),
  ].join("\0");
}

export function findStrictFullReadFileState(
  readFileState: ReadFileStateMap | undefined,
  filePath: string,
  platform: ReadFileStatePlatform = currentPlatform,
): ReadFileStateEntry | undefined {
  if (!readFileState) return undefined;

  const direct = readFileState.get(createReadFileStateKey(filePath, 1, undefined, platform));
  if (direct && isStrictFullReadState(direct)) return direct;

  return findReadFileStateByPath(readFileState, filePath, platform, (entry) =>
    isStrictFullReadState(entry),
  );
}

export function findEditableReadFileState(
  readFileState: ReadFileStateMap | undefined,
  filePath: string,
  platform: ReadFileStatePlatform = currentPlatform,
): ReadFileStateEntry | undefined {
  if (!readFileState) return undefined;

  const direct = readFileState.get(createReadFileStateKey(filePath, 1, undefined, platform));
  if (direct && !direct.isPartialView) return direct;

  let partialRead: ReadFileStateEntry | undefined;
  const pathKey = createReadFileStatePathKey(filePath, platform);
  for (const entry of readFileState.values()) {
    if (createReadFileStatePathKey(entry.path, platform) !== pathKey) continue;
    if (entry.isPartialView) {
      partialRead ??= entry;
      continue;
    }
    return entry;
  }
  // Bugfix: Allow partial Read of unchanged files as context for Edit;
  // Still leave it to stale guard to verify revision/mtime to avoid bypassing read-before-edit protection after file changes.
  return partialRead;
}

function findReadFileStateByPath(
  readFileState: ReadFileStateMap,
  filePath: string,
  platform: ReadFileStatePlatform,
  accepts: (entry: ReadFileStateEntry) => boolean,
): ReadFileStateEntry | undefined {
  const pathKey = createReadFileStatePathKey(filePath, platform);
  for (const entry of readFileState.values()) {
    if (createReadFileStatePathKey(entry.path, platform) !== pathKey) continue;
    if (!accepts(entry)) continue;
    return entry;
  }
  return undefined;
}

function isStrictFullReadState(entry: ReadFileStateEntry): boolean {
  if (entry.isPartialView) return false;
  if ((entry.offset ?? 1) > 1) return false;
  return entry.limit === undefined;
}

function normalizeReadStatePath(filePath: string, platform: ReadFileStatePlatform): string {
  if (platform !== "win32") return normalize(filePath);
  const driveAliasNormalized = normalizeWindowsDriveAlias(filePath);
  const prefixStripped = stripWindowsExtendedPathPrefix(win32.normalize(driveAliasNormalized));
  return canonicalizeWindowsDriveLetter(prefixStripped);
}

function normalizeWindowsDriveAlias(filePath: string): string {
  // The read-state path entry only gives the Git Bash drive letter alias /c/... to the converter.
  const driveAliasMatch = filePath.match(/^\/([A-Za-z])\//);
  if (!driveAliasMatch) return filePath;

  const drive = driveAliasMatch[1]!.toUpperCase();
  const rest = filePath.slice(2);
  return `${drive}:${rest}`.replaceAll("/", "\\");
}

function canonicalizeWindowsDriveLetter(filePath: string): string {
  return filePath.replace(/^([a-zA-Z]):/, (_, drive: string) => `${drive.toUpperCase()}:`);
}

function stripWindowsExtendedPathPrefix(filePath: string): string {
  // Only strip the extended UNC and drive path, leaving device namespaces such as Volume/GLOBALROOT.
  if (filePath.startsWith("\\\\?\\UNC\\")) return `\\\\${filePath.slice("\\\\?\\UNC\\".length)}`;
  if (filePath.startsWith("\\\\?\\") && filePath.length >= 7 && filePath[5] === ":") {
    return filePath.slice("\\\\?\\".length);
  }
  return filePath;
}
```

- [ ] **Step 2: Run path-key single test**

run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/read-file-state.test.ts
```

Expectation: Pass.

---

### Task 3: Let Read use the shared key

**document:**

- Modification: `apps/pixcode-cli/packages/core/src/tool/handlers/read.ts`

- [ ] **Step 1: Import shared key helper**

Add next to local import:

```ts
import { createReadFileStateKey } from "../read-file-state.js";
```

- [ ] **Step 2: Replace local cache-key with **

Will:

```ts
const cacheKey = createReadCacheKey(filePath, cacheOffset, limit);
```

Replace with:

```ts
const cacheKey = createReadFileStateKey(filePath, cacheOffset, limit);
```

- [ ] **Step 3: Delete local key function**

delete:

```ts
function createReadCacheKey(filePath: string, offset: number, limit: number | undefined): string {
  return [filePath, String(offset), limit === undefined ? "" : String(limit)].join("\0");
}
```

- [ ] **Step 4: Run Read adjacent test**

run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/read-file-state.test.ts tests/file-tool-port.test.ts
```

Expectation: Pass.

---

### Task 4: Add Write regression coverage

**document:**

- Modification: `apps/pixcode-cli/packages/core/tests/write-tool-contract.test.ts`

- [ ] **Step 1: Import shared key helper**

Increase:

```ts
import { createReadFileStateKey } from "../src/tool/read-file-state.js";
```

- [ ] **Step 2: Add normalized read-state key regression test**

In `describe("Write model-result harness", () => { ... })` add:

```ts
it("accepts a normalized read-state key when the stored display path differs", async () => {
  const file = join(tmpDir, "existing-normalized-key.txt");
  const fs = createMemoryFileSystem({
    [file]: "old line\n",
  });
  const revision = revisionFor(file, "old line\n");
  const readFileState: ReadFileStateMap = new Map([
    [
      createReadFileStateKey(file, 1, undefined),
      {
        path: `${tmpDir}/nested/../existing-normalized-key.txt`,
        content: "old line\n",
        offset: 1,
        limit: undefined,
        isPartialView: false,
        readAt: new Date(),
        revisionId: revision.id,
        mtimeMs: revision.mtimeMs,
        sizeBytes: revision.sizeBytes,
      },
    ],
  ]);
  const context = contextWith(fs, { readFileState });

  const result = await writeForModel(
    {
      file_path: file,
      content: "new line\n",
    },
    context,
  );

  expect(result.output).toMatchObject({
    type: "update",
    filePath: file,
    content: "new line\n",
  });
  expect(fs.files.get(file)).toBe("new line\n");
});
```

- [ ] **Step 3: Run Write test to confirm it will fail before implementation**

run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/write-tool-contract.test.ts -t "normalized read-state key"
```

Task 5 Pre-implementation expectations: Failed with error `File has not been read yet. Read it first before writing to it.`

---

### Task 5: Let Write use shared lookup

**document:**

- Modification: `apps/pixcode-cli/packages/core/src/tool/handlers/write.ts`

- [ ] **Step 1: Import sharing helper**

Increase:

```ts
import { createReadFileStateKey, findStrictFullReadFileState } from "../read-file-state.js";
```

- [ ] **Step 2: Replace local lookup**

Will:

```ts
const lastRead = findFullReadState(readFileState, filePath);
```

Replace with:

```ts
const lastRead = findStrictFullReadFileState(readFileState, filePath);
```

- [ ] **Step 3: Remove local scan helper**

Remove the entire local `findFullReadState(...)` function:

```ts
function findFullReadState(
  readFileState: ReadFileStateMap | undefined,
  filePath: string,
): ReadFileStateEntry | undefined {
  if (!readFileState) return undefined;
  for (const entry of readFileState.values()) {
    if (entry.path !== filePath) continue;
    if (entry.isPartialView) continue;
    if ((entry.offset ?? 1) > 1) continue;
    if (entry.limit !== undefined) continue;
    return entry;
  }
  return undefined;
}
```

- [ ] **Step 4: Replace the written read-state key**

Will:

```ts
readFileState.set(createFullReadCacheKey(filePath), {
```

Replace with:

```ts
readFileState.set(createReadFileStateKey(filePath, 1, undefined), {
```

- [ ] **Step 5: Remove local full-read key function**

delete:

```ts
function createFullReadCacheKey(filePath: string): string {
  return [filePath, "1", ""].join("\0");
}
```

- [ ] **Step 6: Remove unused types as needed import**

If TypeScript reports that `ReadFileStateEntry` is not used, it will:

```ts
import type { ReadFileStateEntry, ReadFileStateMap, ToolExecutionContext } from "../types.js";
```

Change to:

```ts
import type { ReadFileStateMap, ToolExecutionContext } from "../types.js";
```

- [ ] **Step 7: Run Write Verification**

run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/write-tool-contract.test.ts tests/read-file-state.test.ts
```

Expectation: Pass.

---

### Task 6: Add Edit regression coverage

**document:**

- Modification: `apps/pixcode-cli/packages/core/tests/edit-tool-contract.test.ts`

- [ ] **Step 1: Import shared key helper**

Increase:

```ts
import { createReadFileStateKey } from "../src/tool/read-file-state.js";
```

- [ ] **Step 2: Add normalized read-state key regression test**

Within the `describe` block of the Edit contract test add:

```ts
it("accepts a normalized read-state key when the stored display path differs", async () => {
  const file = join(tmpDir, "existing-normalized-key.txt");
  const fs = createMemoryFileSystem({
    [file]: "original\n",
  });
  const revision = revisionFor(file, "original\n");
  const readFileState: ReadFileStateMap = new Map([
    [
      createReadFileStateKey(file, 1, undefined),
      {
        path: `${tmpDir}/nested/../existing-normalized-key.txt`,
        content: "original\n",
        offset: 1,
        limit: undefined,
        isPartialView: false,
        readAt: new Date(),
        revisionId: revision.id,
        mtimeMs: revision.mtimeMs,
        sizeBytes: revision.sizeBytes,
      },
    ],
  ]);
  const context = contextWith(fs, { readFileState });

  const output = await editHandler(
    {
      file_path: file,
      old_string: "original",
      new_string: "modified-by-edit",
    },
    context,
  );

  expect(output).toMatchObject({
    filePath: file,
    oldString: "original",
    newString: "modified-by-edit",
    originalFile: "original\n",
  });
  expect(fs.files.get(file)).toBe("modified-by-edit\n");
});
```

- [ ] **Step 3: Run Edit test to confirm it will fail before implementation**

run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/edit-tool-contract.test.ts -t "normalized read-state key"
```

Task 7 Pre-implementation expectations: Failed with error `File has not been read yet. Read it first before writing to it.`

---

### Task 7: Let Edit use shared lookup

**document:**

- Modification: `apps/pixcode-cli/packages/core/src/tool/handlers/edit.ts`

- [ ] **Step 1: Import sharing helper**

Increase:

```ts
import { createReadFileStateKey, findEditableReadFileState } from "../read-file-state.js";
```

- [ ] **Step 2: Replace local lookup call**

Will:

```ts
const lastRead = findEditableReadState(readFileState, filePath);
```

Keep the call with the same name, but change the source to the shared module. In order to avoid naming conflicts, you need to delete the local function according to step 3 before running TypeScript.

- [ ] **Step 3: Remove local lookup helper**

Remove local `findEditableReadState(...)` function:

```ts
function findEditableReadState(
  readFileState: ReadFileStateMap,
  filePath: string,
): ReadFileStateEntry | undefined {
  let partialRead: ReadFileStateEntry | undefined;
  for (const entry of readFileState.values()) {
    if (entry.path !== filePath) continue;
    if (entry.isPartialView) {
      partialRead ??= entry;
      continue;
    }
    return entry;
  }
  // Bugfix: Allow partial Read of unchanged files as context for Edit;
  // Still leave it to stale guard to verify revision/mtime to avoid bypassing read-before-edit protection after file changes.
  return partialRead;
}
```

- [ ] **Step 4: Replace the read-state key after editing and writing**

Will:

```ts
readFileState.set(createFullReadCacheKey(filePath), {
```

Replace with:

```ts
readFileState.set(createReadFileStateKey(filePath, 1, undefined), {
```

- [ ] **Step 5: Remove local full-read key function**

delete:

```ts
function createFullReadCacheKey(filePath: string): string {
  return [filePath, "1", ""].join("\0");
}
```

- [ ] **Step 6: Keep Chinese bugfix comments**

Move the existing partial-read annotation into `findEditableReadFileState(...)` in `read-file-state.ts`:

```ts
// Bugfix: Allow partial Read of unchanged files as context for Edit;
// Still leave it to stale guard to verify revision/mtime to avoid bypassing read-before-edit protection after file changes.
return partialRead;
```

- [ ] **Step 7: Remove unused types as needed import**

If TypeScript reports `ReadFileStateEntry` as unused, remove it from the Edit handler's type import.

- [ ] **Step 8: Run Edit to verify**

run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/edit-tool-contract.test.ts tests/read-file-state.test.ts
```

Expectation: Pass.

---

### Task 8: Calibrate the file-tool-port direct-handler test

**document:**

- Modification: `apps/pixcode-cli/packages/core/tests/file-tool-port.test.ts`

- [ ] **Step 1: Add explicit read-state to direct-handler Write existing-file case**

Add the following to the options of `contextWith(...)`:

```ts
readFileState?: ReadFileStateMap;
```

- [ ] **Step 2: Add file-tool-port local read-state helper**

Add to the test file:

```ts
function createReadFileState(filePath: string, content: string): ReadFileStateMap {
  const revision = revisionFor(filePath, content);
  return new Map([
    [
      createReadFileStateKey(filePath, 1, undefined),
      {
        path: filePath,
        content: normalizeTestLineEndings(content),
        offset: 1,
        limit: undefined,
        isPartialView: false,
        readAt: new Date(),
        revisionId: revision.id,
        sizeBytes: revision.sizeBytes,
      },
    ],
  ]);
}
```

- [ ] **Step 3: Change the direct Write existing-file use case to explicitly provide read-state**

The existing Write contract requires Read state before existing-file Write; these direct-handler use cases should not bypass the contract.

- [ ] **Step 4: Change the Write relative path output expectation to the original input path**

The provider-visible result of Write/Edit continues to retain the original tool input path; do not expect a resolved absolute path.

---

### Task 9: Final Verification

**document:**

- Only verify modified core packages.

- [ ] **Step 1: Run the Focus File Tool Test**

run:

```bash
pnpm --filter @pixcode/core exec vitest run \
  tests/read-file-state.test.ts \
  tests/write-tool-contract.test.ts \
  tests/edit-tool-contract.test.ts \
  tests/file-tool-port.test.ts
```

Expectation: Pass.

- [ ] **Step 2: Run core typecheck**

run:

```bash
pnpm --filter @pixcode/core typecheck
```

Expectation: Pass.

- [ ] **Step 3: Run core lint**

run:

```bash
pnpm --filter @pixcode/core lint
```

Expectation: Pass.

- [ ] **Step 4: Check that provider-visible behavior has not been changed**

run:

```bash
git diff -- apps/pixcode-cli/packages/core/src/tool/handlers/read.ts \
  apps/pixcode-cli/packages/core/src/tool/handlers/write.ts \
  apps/pixcode-cli/packages/core/src/tool/handlers/edit.ts \
  apps/pixcode-cli/packages/core/src/tool/read-file-state.ts
```

confirm:

- There are no changes to the success/failure copy.
- `output.filePath` in Write/Edit results still uses the original tool input path.
- There is no change in permission metadata and tool description.
- No change to `resolveWorkspacePath(...)`.
- Windows only does delimiter, Git Bash `/c/...` POSIX drive alias, extended drive/UNC prefix and drive letter normalization in the internal read-state key, and does not do case folding of the entire path, nor does it perform additional merging of `/cygdrive/...` or device namespace paths.

---

## Self-test

- Coverage: This plan fixes the reoccurring Windows `Write repro.txt` after `Read c:/...` false positive not Read issue, and also overwrites Edit synchronously, because Edit uses the same class of read-before-write guard.
- Shared key structure: This plan allows Read/Write/Edit to share the normalized key, and the read-state entry only reuses Windows `/c/...` drive alias normalization; `/cygdrive/...` will not be additionally merged in this entry. To avoid accidentally merging different files in case-sensitive Windows directories, the plan is to only canonicalize the drive letter and not do `toLowerCase()` on the entire path.
- Risk boundary: Do not change provider-visible output structure, do not change permission behavior, do not change global path resolution, do not change file system adapter semantics, do not change tool description.
- Test coverage: Single test covers platform-related key behaviors; contract test covers Write/Edit regression; integrated form test covers the actual absolute-to-relative reproduction path.

Plan saved to `docs/superpowers/plans/2026-06-15-read-file-state-windows-path-key.md`.

Execution options:

1. **Subagent-Driven (recommended)**: Dispatch a fresh subagent for each task, review between tasks, and iterate faster.
2. **Inline Execution**: Use `executing-plans` to execute in batches in the current session, and stop review at key points.
