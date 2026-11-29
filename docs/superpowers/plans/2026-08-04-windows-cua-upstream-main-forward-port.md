# Windows CUA Upstream Main Forward Port Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Forward migrate the verified Windows CUA runtime to the latest upstream main of `pixcode-cua`, and let the current branch of `z-code` generate, verify and package the runtime through the explicit local producer path in the clean consumer tree; the remote Git pin is left to close the loop after the producer commit push.

**Architecture:** `pixcode-cua` is the producer of Windows Helper entry, native addon and package runtime contract; `z-code` only fixes producer Git SHA, reads producer contract, generates digest manifest, and is started by desktop-local Host on demand. Migrations rewire the current upstream broker/incremental/input-cleanup semantics without overwriting its commits or reverting the old implementation.

**Tech Stack:** TypeScript 5/6, Vitest, Node 24, N-API/node-gyp, C++/Win32 UIA/WGC/D3D11, Electron 41, pnpm 10.

## Global Constraints

- `z-code` is developed in-place in the current `feat/cua-helper-app` branch.
- `pixcode-cua` is developed on the local `main`; keep the safe branch first, and then point `main` to the latest `origin/main`.
- Windows porting changes end up with only one new commit in `pixcode-cua/main`; no upstream commits are rewritten and no push is made.
- The producer contract schema is fixed to `1`, and the package name is fixed to `@pixcode/pixcode-cua`.
- The consumer fixes the complete Git SHA and no longer repeats the hard-coded package version.
- Windows raw input must verify a unique foreground PID; the identity cannot be guessed using the UIA, title, basename, or first item of the enumeration.
- Windows Helper only serves local desktop continuous; SSH, WSL, Docker, remote workspace and mobile `/remote` do not create independent runtimes.
- The token is only passed through environment variables and does not go into argv, manifest or logs.
- All functional modifications must be written first to fail the test; production code cannot precede the RED test.
- Added bug reason/fix comments in Chinese.
- Both repositories execute their respective typecheck, lint and focused/full tests before completion.

---

### Task 1: Prepare pixcode-cua latest main and recoverable references

**Files:**

- No product file changes.

**Interfaces:**

- Consumes: `origin/main`, migration source `codex/windows-cua-pointer-foundation`.
- Produces: local `main` points to the latest upstream main; two backup branches retain old references.

- [ ] **Step 1: Verify that there are no uncommitted changes in both workspaces**

```powershell
git -C C:\Users\dev\z-code status --short
git -C C:\Users\dev\pixcode-cua status --short
```

Expected: Neither command outputs a file; `z-code` only allows branch ahead status.

- [ ] **Step 2: Refresh and record producer baseline**

```powershell
git -C C:\Users\dev\pixcode-cua fetch origin --prune
git -C C:\Users\dev\pixcode-cua show -s --format="%H %an %s" origin/main
```

Expected: `origin/main` is resolvable, author/merge history belongs to the upstream current mainline.

- [ ] **Step 3: Create a safe reference that will not be overwritten**

```powershell
git -C C:\Users\dev\pixcode-cua branch backup/windows-cua-before-forward-port-20260804 codex/windows-cua-pointer-foundation
git -C C:\Users\dev\pixcode-cua branch backup/local-main-before-forward-port-20260804 main
```

Expected: The two backup branches point to the original commit; if the names already exist, verify that they point to the expected commit and reuse them.

- [ ] **Step 4: Align the local main in place without using hard reset**

```powershell
git -C C:\Users\dev\pixcode-cua switch codex/windows-cua-pointer-foundation
git -C C:\Users\dev\pixcode-cua branch -f main origin/main
git -C C:\Users\dev\pixcode-cua switch main
```

Expected: `git status --short --branch` shows `main...origin/main`, no ahead/behind, no file modification.

- [ ] **Step 5: Install dependencies and establish baseline**

```powershell
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm test
```

Expected: All commands exit 0. If baseline fails, stop and record the failure, and do not enter Task 2.

---

### Task 2: Lock the Windows Helper package contract with producer-owned contract

**Files:**

- Create: `C:\Users\dev\pixcode-cua\test\windows-package-artifacts.test.ts`
- Create: `C:\Users\dev\pixcode-cua\src\windows-helper.ts`
- Modify: `C:\Users\dev\pixcode-cua\package.json`
- Modify: `C:\Users\dev\pixcode-cua\scripts\build.mjs`

**Interfaces:**

- Produces: `packageJson.pixcodeCuaRuntime.windows.entry === "dist/windows-helper.js"`.
- Produces: export `./windows-helper` points to `./dist/windows-helper.js`.
- Consumes later: z-code staging/runtime resolver.

- [ ] **Step 1: Write package contract RED test**

```ts
it("publishes the current Windows helper runtime contract", () => {
  const packageJson = JSON.parse(readFileSync(resolve(packageRoot, "package.json"), "utf8"));
  expect(packageJson.name).toBe("@pixcode/pixcode-cua");
  expect(packageJson.pixcodeCuaRuntime).toEqual({
    schema: 1,
    windows: {
      entry: "dist/windows-helper.js",
      nativeAddon: "build/Release/ax_native.node",
    },
  });
  expect(packageJson.exports["./windows-helper"]?.import).toBe("./dist/windows-helper.js");
});
```

The same test calls `pnpm pack --dry-run --json`, asserting that pack contains:

```ts
for (const path of [
  "dist/windows-helper.js",
  "binding.gyp",
  "src/native/ax_win.cc",
  "scripts/build-native.cjs",
]) {
  expect(paths).toContain(path);
}
```

- [ ] **Step 2: Run test and confirm RED**

```powershell
pnpm exec vitest run test/windows-package-artifacts.test.ts
```

Expected: FAIL, the reason is that `pixcodeCuaRuntime`/`./windows-helper`/entry does not exist, not a test loading error.

- [ ] **Step 3: Add minimum package contract and build entry**

In `package.json` add:

```json
"./windows-helper": {
  "types": "./dist/windows-helper.d.ts",
  "import": "./dist/windows-helper.js"
},
"pixcodeCuaRuntime": {
  "schema": 1,
  "windows": {
    "entry": "dist/windows-helper.js",
    "nativeAddon": "build/Release/ax_native.node"
  }
}
```

`src/windows-helper.ts` can only call Windows Helper main provided by broker/server; broker cannot be implemented repeatedly.
`scripts/build.mjs` Add this entry to existing esbuild entries.

- [ ] **Step 4: Run GREEN verification**

```powershell
pnpm build
pnpm exec vitest run test/windows-package-artifacts.test.ts
```

Expected: build and test exit 0; pack contents come from the current source build.

---

### Task 3: Connect the Windows Helper life cycle to the current upstream broker

**Files:**

- Create: `C:\Users\dev\pixcode-cua\src\broker\server\windowsDevHelperMain.ts`
- Create: `C:\Users\dev\pixcode-cua\src\broker\server\windowsSystemSurface.ts`
- Create: `C:\Users\dev\pixcode-cua\test\windowsDevHelperMain.test.ts`
- Create: `C:\Users\dev\pixcode-cua\test\broker\windowsSystemSurface.test.ts`
- Modify: `C:\Users\dev\pixcode-cua\src\broker\server\index.ts`
- Modify: `C:\Users\dev\pixcode-cua\src\broker\server\helperMain.ts`
- Modify: `C:\Users\dev\pixcode-cua\src\broker\server\nodeSystemSurface.ts`

**Interfaces:**

- Produces: `parseWindowsDevHelperConfig`, `runWindowsDevHelper`, `WINDOWS_DEV_CONTROL_PROTOCOL`.
- Consumes: Current `startCuaPermissionBroker`, native loader, upstream cleanup/cancellation semantics.

- [ ] **Step 1: Write Helper config/lifecycle RED tests**

Covers the following real behavior:

```ts
expect(
  parseWindowsDevHelperConfig({
    argv: ["node", "entry", "--socket", SOCKET, "--parent-pid", "12"],
    env: { PIXCODE_CUA_PERMISSION_BROKER_TOKEN: TOKEN },
    platform: "win32",
  }),
).toEqual({ socketPath: SOCKET, parentPid: 12, token: TOKEN });
```

And assert that: non-win32, non-named pipe, non-positive parent PID, missing token, and `--token` are rejected;
ready must wait for broker bound; IPC/disconnect/signal/parent loss reuses an idempotent async stop;
Error messages and control IPC do not contain tokens.

- [ ] **Step 2: Run and confirm RED**

```powershell
pnpm exec vitest run test/windowsDevHelperMain.test.ts test/broker/windowsSystemSurface.test.ts
```

Expected: FAIL because the Windows Helper modules do not exist yet.

- [ ] **Step 3: Implement the minimum Helper entry compatible with current-main**

Implementation sequence: configuration verification → native/system surface injection → broker ready IPC → watchdog/listeners →
Unified terminal cleanup. Chinese comment record: Windows does not have TCC Helper.app, but is still managed by a standalone Host child
Holds automation capabilities; putting argv in token will leak to the process list, so only env is accepted.

- [ ] **Step 4: Verify GREEN**

```powershell
pnpm exec vitest run test/windowsDevHelperMain.test.ts test/broker/windowsSystemSurface.test.ts
```

Expected: All non-native tests pass; native smoke is explicitly skipped if the addon is not built.

---

### Task 4: Forward migration of Windows AUMID, pointer and clipboard

**Files:**

- Modify: `C:\Users\dev\pixcode-cua\src\native\ax_win.cc`
- Modify: `C:\Users\dev\pixcode-cua\src\native\win.ts`
- Modify: `C:\Users\dev\pixcode-cua\src\native\types.ts`
- Modify: `C:\Users\dev\pixcode-cua\src\broker\server\electronNativeBackend.ts`
- Modify: `C:\Users\dev\pixcode-cua\src\broker\server\electronNativeBackendTypes.ts`
- Modify: `C:\Users\dev\pixcode-cua\src\broker\server\nodeAutomationAdapter.ts`
- Modify: `C:\Users\dev\pixcode-cua\src\broker\server\electronInputHandlers.ts`
- Modify: `C:\Users\dev\pixcode-cua\src\broker\server\electronAppHelpers.ts`
- Modify: `C:\Users\dev\pixcode-cua\src\tools\pointer.ts`
- Create: Windows pointer/clipboard/AUMID tests listed in the design WCFR-06/07/08.

**Interfaces:**

- Produces native ABI: `moveTo`, `scrollAt`, `drag`, `mouseDown`, `mouseUp`,
  `releaseSyntheticInputs`, async clipboard read/write, AUMID activate/resolve.
- Preserves upstream `InputHoldRegistry`, delivery-state and re-resolution.

- [ ] **Step 1: Import and adapt the test, first lock the current-main semantics**

Read the test intent from the safe branch, but recreate the test on main. Cover at least:

```ts
expect(
  await dispatchWindowsPointer({ appRef: expectedApp, activeApps: [expectedApp] }),
).toMatchObject({ sent: true });
expect(() => dispatchWindowsPointer({ appRef: expectedApp, activeApps: [otherApp] })).toThrow(
  /frontmost/iu,
);
```

Also covered: negative coordinates of virtual desktop, drag partial failure reissue up, stop/cancel release owned input,
Unicode clipboard exact round-trip, AUMID 0/multi-candidate fail closed, plain Win32 using canonical exe.

- [ ] **Step 2: Run focused tests and confirm RED**

```powershell
pnpm exec vitest run `
  test/native/windows-aumid-application.test.ts `
  test/native/windows-input-dispatch.test.ts `
  test/native/windows-clipboard.test.ts `
  test/windows-pointer-foreground-gate.test.ts `
  test/windows-native-clipboard-adapter.test.ts `
  test/windows-open-application-identity.test.ts
```

Expected: FAIL, pointing to missing ABI/adapter/identity behavior respectively.

- [ ] **Step 3: Achieve minimum GREEN by layer**

The order is fixed as: native ABI → TS adapter → neutral backend ports → broker handler → tool scope.
Win32/UIA names must not appear in the tool layer; only native/Helper adapters exist in the Windows-only branch.

- [ ] **Step 4: Rebuild addon and run GREEN**

```powershell
pnpm rebuild:native
pnpm exec vitest run `
  test/native/windows-aumid-application.test.ts `
  test/native/windows-input-dispatch.test.ts `
  test/native/windows-clipboard.test.ts `
  test/windows-pointer-foreground-gate.test.ts `
  test/windows-native-clipboard-adapter.test.ts `
  test/windows-open-application-identity.test.ts
```

Expected: focused tests exit 0; tests requiring interactive desktop explicitly skip, rather than fake pass.

---

### Task 5: Forward migration of WGC and state-image binding

**Files:**

- Create: `C:\Users\dev\pixcode-cua\src\native\screen_capture_win.h`
- Create: `C:\Users\dev\pixcode-cua\src\native\screen_capture_win.cc`
- Create: `C:\Users\dev\pixcode-cua\src\native\windowsScreenCapture.ts`
- Modify: `C:\Users\dev\pixcode-cua\binding.gyp`
- Modify: `C:\Users\dev\pixcode-cua\src\native\ax_win.cc`
- Modify: `C:\Users\dev\pixcode-cua\src\native\win.ts`
- Modify: current broker observation/capture adapters without replacing upstream incremental state logic.
- Create: WGC capability/adapter/app-state tests listed in WCFR-04/05.

**Interfaces:**

- Produces: async display/window PNG capture + exact logical bounds.
- Consumes: current upstream explicit visual capture and incremental/full observation contract.

- [ ] **Step 1: Write WGC RED tests**

Coverage: Support status to truly reflect native ABI; display/window capture returns PNG+bounds;
`capture_app` binds image to verified HWND/window_id; state-image uses the same bounds;
Minimize/lockscreen/unsupported returns explicitly unavailable.

- [ ] **Step 2: Run and confirm RED**

```powershell
pnpm exec vitest run `
  test/native/windows-wgc-screen-capture.test.ts `
  test/windows-native-screen-capture-adapter.test.ts `
  test/windows-app-state-screen-capture.test.ts `
  test/windows-capability-truthfulness.test.ts
```

Expected: FAIL, the current `captureWindowImage`/capability of main does not have WGC implementation.

- [ ] **Step 3: Implement WGC bridge**

Migrate WinRT capture item, D3D11 device/frame pool, PNG encoding and bounds verification from the safe branch;
Access the explicit visual capture seam of the current main. Chinese comments explaining why a minimized/non-interactive desktop is necessary
fail closed, cannot return a blank image to pretend to be successful.

- [ ] **Step 4: Build and run GREEN**

```powershell
pnpm rebuild:native
pnpm build
pnpm exec vitest run `
  test/native/windows-wgc-screen-capture.test.ts `
  test/windows-native-screen-capture-adapter.test.ts `
  test/windows-app-state-screen-capture.test.ts `
  test/windows-capability-truthfulness.test.ts
```

Expected: focused tests exit 0, current-main incremental observation tests continue to pass.

---

### Task 6: Producer full verification and single commit

**Files:**

- Modify generated: `C:\Users\dev\pixcode-cua\dist\**`
- Create/update: Windows live smoke scripts and `docs/platforms.md` only when current behavior needs logging.

**Interfaces:**

- Produces: A complete producer commit SHA installable by Git dependency.

- [ ] **Step 1: Regenerate the product and check the diff**

```powershell
pnpm build
git status --short
git diff --check
```

Expected: `dist` only reflects the current source build; no conflict markers, no unexpected macOS/Linux removals.

- [ ] **Step 2: Execute producer complete automated access control**

```powershell
pnpm typecheck
pnpm lint
pnpm test
pnpm rebuild:native
pnpm build
pnpm pack --dry-run --json
```

Expected: All exit 0; record the number of tests passed/skipped.

- [ ] **Step 3: Execute Windows live smoke**

```powershell
node scripts/windows-pointer-live-smoke.mjs
node scripts/windows-clipboard-live-smoke.mjs
node scripts/windows-screen-capture-live-smoke.mjs
node scripts/windows-tool-surface-live-smoke.mjs
```

Expected: pointer/clipboard restored to original state, WGC/30-tool smoke exit 0, no Helper/fixture orphan.

- [ ] **Step 4: Create a unique producer commit**

```powershell
git add --all
git diff --cached --check
git commit -m "feat(windows): forward-port CUA runtime onto current main"
```

Expected: `origin/main..main` has only one new commit and has not been pushed.

---

### Task 7: z-code consumer first uses RED tests to remove the old version of the truth

**Files:**

- Modify: `C:\Users\dev\z-code\packages\desktop\test\windows-cua-helper-assets.test.ts`
- Modify: `C:\Users\dev\z-code\packages\services\test\windowsCuaDevRuntime.test.ts`
- Modify: `C:\Users\dev\z-code\packages\desktop\test\runtime-asset-scripts.test.ts`

**Interfaces:**

- Consumes: Task 6 local producer commit and `pixcodeCuaRuntime` contract.
- Produces: RED evidence that hardcoded `0.3.28` consumer cannot consume current producer.

- [ ] **Step 1: Record the local producer SHA and keep the remote dependency pin unchanged**

run:

```powershell
$producerCommit = git -C C:\Users\dev\pixcode-cua rev-parse HEAD
Write-Output $producerCommit
```

The user explicitly requested not to push, so the SHA cannot be obtained by Git URL clean checkout for the time being. Implementation and local products
Verify using explicit `PIXCODE_CUA_HELPER_RUNTIME_PACKAGE_DIR=C:\Users\dev\pixcode-cua`;
`pnpm-workspace.yaml` and `pnpm-lock.yaml` remain current until the producer commit is available from the remote
Upstream pin, disallow submission of unobtainable SHA or `file:` local paths. Final Git URL pin/clean-install gate
Marked to be executed after user push, success cannot be forged.

- [ ] **Step 2: Modify consumer tests to express the new contract**

Test package fixture using:

```ts
{
  name: "@pixcode/pixcode-cua",
  version: "0.5.2",
  pixcodeCuaRuntime: {
    schema: 1,
    windows: {
      entry: "dist/windows-helper.js",
      nativeAddon: "build/Release/ax_native.node",
    },
  },
}
```

In addition, the assertion version can be changed to `0.5.3` without modifying the consumer constant, but schema/name/path/digest is still strictly verified.

- [ ] **Step 3: Run and confirm RED**

```powershell
pnpm exec vitest run packages/desktop/test/windows-cua-helper-assets.test.ts
pnpm exec vitest run packages/services/test/windowsCuaDevRuntime.test.ts
pnpm exec vitest run packages/desktop/test/runtime-asset-scripts.test.ts
```

Expected: FAIL, the old implementation still requires `0.3.28` and preparation does not call Windows CUA staging.

---

### Task 8: Implement consumer contract, clean staging and runtime resolver

**Files:**

- Modify: `C:\Users\dev\z-code\packages\desktop\scripts\windows-cua-helper-assets.mjs`
- Modify: `C:\Users\dev\z-code\packages\desktop\scripts\prepare-runtime-assets.mjs`
- Modify: `C:\Users\dev\z-code\packages\services\src\cua-permission-broker\windowsCuaDevRuntime.ts`
- Keep validation local to each allowed layer: desktop staging validates producer package contract; services validates the staged manifest and explicit dev-root contract. The two places lock the schema/name/path rules through the same parity fixture, and do not import the desktop/service implementation across layers.
- Update: `C:\Users\dev\z-code\docs\cua\windows-product-runtime.md`
- Update: `C:\Users\dev\z-code\docs\cua\windows-source-development.md`

**Interfaces:**

- Produces: canonical `WindowsCuaRuntimeContract` parser semantics.
- Produces: staged `runtime-manifest.json` with observed version and digests.

- [ ] **Step 1: Implement producer contract parser**

Parser only accepts:

```ts
type WindowsCuaRuntimeContract = {
  schema: 1;
  windows: {
    entry: string;
    nativeAddon: string;
  };
};
```

Path checking rejects absolute, backslash, empty segments, `.`, `..`, NUL, link escapes. package version as
manifest provenance is recorded as it is and is not compared with consumer constants; the specific value of entry/nativeAddon is fixed by
The producer commit states that the consumer will no longer save these two path constants repeatedly.

- [ ] **Step 2: Connect the contract to staging/resolver**

staging reads the contract from package JSON and generates SHA-256 inventory; the resolver verifies the manifest,
entry/native addon, Electron, PE arch and digest. Existing dev override/product-only lookup boundaries remain unchanged.

- [ ] **Step 3: Prepare Windows staging access resources**

`prepare-runtime-assets.mjs` only calls Windows CUA staging when the target platform/architecture is Windows;
macOS/Linux processes do not read Windows native addons.

- [ ] **Step 4: Run GREEN tests**

```powershell
pnpm exec vitest run packages/desktop/test/windows-cua-helper-assets.test.ts
pnpm exec vitest run packages/services/test/windowsCuaDevRuntime.test.ts
pnpm exec vitest run packages/desktop/test/runtime-asset-scripts.test.ts
```

Expected: all exit 0.

---

### Task 9: Clean-tree/package smoke and z-code commit

**Files:**

- Update docs only if verification reveals an exact command/limitation not covered by Task 8.

**Interfaces:**

- Produces: P0 completion evidence and z-code implementation commit.

- [ ] **Step 1: Verify that there are no ignored resource dependencies in the independent temporary directory**

Create a temporary checkout from the current tracked tree and confirm that `packages/desktop/bundled-tools` does not initially exist;
Explicitly point `PIXCODE_CUA_HELPER_RUNTIME_PACKAGE_DIR` to the Task 6 local producer and execute staging.
Then check manifest/entry/native digests.

Expected: `bundled-tools` can generate resources without copying the current workspace history. Since the producer commit has not been pushed,
This result is evidence of local producer + clean consumer tree and does not claim that the remote Git dependency clean install has closed the loop.

- [ ] **Step 2: Execute z-code focused/integration gates**

```powershell
pnpm exec vitest run packages/services/test/windowsCuaDevHelperHost.test.ts
pnpm exec vitest run packages/services/test/windowsCuaProductHelper.integration.test.ts
pnpm --filter @pixcode/pixcode-cua-plugin test
```

Expected: exit 0; true child integration is explicitly skipped if prerequisites are missing.

- [ ] **Step 3: Execute mandatory global access control**

```powershell
pnpm typecheck
pnpm lint
```

Expected: Two commands exit 0. If all or affected tests fail, keep the complete output and do a clean baseline comparison.

- [ ] **Step 4: Check mode invariants**

Prove with tests/static assertions: remote workspace, SSH, WSL, Docker, mobile `/remote` does not enter
Windows Helper start/staging; desktop continuous and web replayable have no protocol changes.

- [ ] **Step 5: Create z-code implementation commit**

```powershell
git add --all
git diff --cached --check
git commit -m "fix(cua): align Windows runtime with current producer"
```

Expected: commit successful, workspace clean, not pushed.

---

### Task 10: Complete audit and next milestone entry

**Files:**

- No required product changes.

**Interfaces:**

- Produces: Two warehouse commit SHA, verification results, known risks and subsequent Windows settings/indicator entry.

- [ ] **Step 1: Check submitted topology**

```powershell
git -C C:\Users\dev\pixcode-cua log --oneline origin/main..main
git -C C:\Users\dev\z-code log --oneline origin/feat/cua-helper-app..HEAD
```

Expected: pixcode-cua has only one new Windows commit; z-code includes existing Windows integration, spec and this consumer fix.

- [ ] **Step 2: Check workspace and push status**

```powershell
git -C C:\Users\dev\pixcode-cua status --short --branch
git -C C:\Users\dev\z-code status --short --branch
```

Expected: Two working trees clean; branches are only local ahead, no push.

- [ ] **Step 3: Compare spec item by item to complete the definition**

Check WCFR-01 through WCFR-10; any unvalidated live/package items must be explicitly marked as incomplete and cannot be extrapolated from unit tests.

- [ ] **Step 4: Update plan status before entering subsequent P1**

After all P0 are satisfied, start the Windows independent setting of Tab; before modifying the UI, read the root `DESIGN.md` and run spec/TDD separately.
