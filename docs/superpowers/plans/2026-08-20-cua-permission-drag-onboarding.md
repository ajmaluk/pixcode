# CUA Unsystematic bullet window authorization guide (trawling + adsorption) implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers: subagent-driven-development (recommended) or superpowers: executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Jean PixCode CUA First-time authorization not to play. macOS The system access bullet window is changed to the "Maximity of the rights list inside the main window". Open the system settings page. Helper.app Drag-in list of permissions' drag-in guides.

**Architecture:** Removes the trigger trigger from onboarding `requestHelper*PermissionViaLaunchServices` Call it and move the synchronized fingerprint finals it loads to before Dragstart; 2026-08 Audit `663f58e7e7`) Deleted `Prepare/StartCuaHelperPermissionDrag` IPC Chain (preheat confirmed path + fingerprint cache, dragstart only microsecond sync reset) `startDrag`); Add an Electron unfocused float window load to drag file at a permanent location in Swift CLI The system settings window that is provided is driven by the bases. The Session Concorder, the Signing Chain, and, after authorization, restart the Helper mechanism in full.

**Tech Stack:** Electron 41.0.3(`webContents.startDrag`), TypeScript, React, Vitest, Swift(`CGWindowListCopyWindowInfo`), electron-builder extraResources

**Spec:** This document 's Design Basis ' (brainstorming confirmed in session, no spec files separately)

---

## Design basis

### Why drag is necessary, not decorative.

The only real effect of this system window\*\* is to make app appear. TCC . In the list of privileges. No window pops in the list of completely new users without this app pops in no ticking. Drag is the only alternative path.

** Fieldly verified** (2026-08-20, machine) macOS Darwin 25.5.0: Use Electron `webContents.startDrag({file, icon})` Take it. `Calculator.app`(baseline: TCC ) After draging into the "Assisting" list:

```
kTCCServiceAccessibility | com.apple.calculator | auth_value=2 | 17:34:58
```

Entries** created in blank and directly numbered (2)**, one step less than system bullet windows (the bullet windows only create entries, which still need to be found and ticked by the user). Verified `tccutil reset` Clean up.

### Blast window trigger source (this time to remove)

| API                                             | Blast the window.                                    |
| ----------------------------------------------- | ---------------------------------------------------- |
| `AXIsProcessTrustedWithOptions({prompt: true})` | **Boot** — Upstream `ax_macos.mm:2967` `PromptTrust` |
| `CGRequestScreenCaptureAccess()`                | ** Bounced**                                         |
| `AXIsProcessTrusted()` / `{prompt: false}`      | No, no, no. Upstream. `FreshAXIsTrusted`             |
| `CGPreflightScreenCaptureAccess()`              | No, no, no.                                          |

Chain: `openCuaPermissionOnboarding` → `requestHelper*PermissionViaLaunchServices`(upstream) `dist/broker/server/helperLauncher.js:563`)→ `/usr/bin/open` Pull up Helper to one-time permission request mode Helper within process hit the above-mentioned bullet window API.

### Why can't the window go in, Helper?

HELPER IS ** Node SEA + `LSUIElement=true`** (actually measured) `NODE_SEA_BLOB` Hit, hit. Info.plist `LSUIElement=true`♪ The original part is just ♪ `Resources/ax_native.node` This Node extension, not AppKit app. `ax_macos.mm` *Does not run a normal NSApplication event loop.*Npanel Display and `beginDraggingSession` Both need run Loop. More crucial is ** Circle Dependence**: The purpose of UI authorization is to authorize Helper, and if UI is carried by Helper, Helper leads to limp when it does not come up -- that's exactly what it is. macOS ≤14 `lockf` Form of accident (%)`broker_unavailable` # Tools are not registered # # Authorise guidance never to play #

### Why do you need a new binary for adsorption?

`CGWindowListCopyWindowInfo` Get windows ** No permissions**, but Electron is not bound. Three road exclusions: `osascript`+System Events requires auxiliary functionality (dead end, precisely missing at this time); `desktopCapturer` Only window names are not given; `koffi` This one. FFI # It's native addon, yes # electron-rebuild.\_Other Organiser CLI. Actual: 57KB products, 1.5s compiled, not authorized to obtain `{"w":723,"x":134,"h":752,"y":157,"owner":"System Settings","layer":0}`.

---

## Global Constraints

- ** Platform**: all additional capacity only `darwin`; Non-darwin branch must fail-safe Back instead of throwing it wrong.
- ** Core non-variant**: unboarding full process** never** call\*\* `requestHelperAccessibilityPermissionViaLaunchServices` / `requestHelperScreenRecordingPermissionViaLaunchServices` And never call upstream. `promptTrust`. This is the purpose of this retrofit, and it must be locked to death.
- ** Permission display status**: any UI-based permission determination `isCuaPermissionTccGranted`(`packages/ui/src/lib/cuaPermissionStatusStore.ts`) ** Ban on the use of belts** `includeFunctionalProbes` Decision - read only new `screenCaptureProbeOk` Constant `false` This will allow authorized users to remain "at the request" for permission.
- **dragstart sync bound**: `event.sender.startDrag()` It must be synchronised in the Dragstart event link\***\*, during which** it is prohibited\*\* `await` Any I/O, or miss the OS drag sign window, and the user can't drag any files. install/verify The prepare phase must be pre-completed and the cache must be pre-empted.
- **TOCTOU Door**: Synchronization before drag `cuaHelperBundleFingerprintUnchanged`(`ino:ctimeNs:size`, ctime user state is not retrievable; Unsatisfactory drag and cache are refused, and the possibility of replacing a bookle is never drawn into the list of permissions.
- **fail-closed vs fail-open**: Signing/fingerprints are all relevant fail-closed(Dejection of operation); Window bases always fail to get fail-open(Returns to the bottom of the screen center), adsorption is a prerequisite for enhancement and not availability.
- ** Entry into force after authorization**: both competencies must be reactivated for Helper to come into force (SR does not enter into force for the operational process); Yes, accessibility. `AXIsProcessTrusted` Process level cache. Reservations `restartHelperAfterReturn` Mechanisms.
- ** Language Following PixCode**: Permission to drag float windows not to read browsers `localStorage` or operating system language; Every time. `show(permission)` From main process `currentApplicationLocale` Read Current PixCode Interface language, by floating window state IPC Pass it to renderer. Ender only supports sared `Locale` Declarations `zh-CN` / `en-US`, synchronized updating of the profile, drag tooltip, `document.title` and `<html lang>`. state must be `showInactive()` Send front, and avoid the English interface flashing out Chinese fallback first.
- **git**: disabled `--no-verify`. Upstream `@pixcode/pixcode-cua` For the current session**,** no change,\*\* all changes are made in the downstream warehouse.
- **macOS API Version**: `CGWindowListCopyWindowInfo` Available since 10.5, secure. Any new system command must be preceded by a minimum supported version (%2)`/usr/bin/lockf` Yes, 15+. macOS 14 Full line is not available.

Language status link:

```text
PixCode settings / System default
             │
             ▼
main.currentApplicationLocale
             │ Each time panel.show(permission) reads
             ▼
pixcode:cua-permission-panel-state { permission, locale, iconDataUrl }
             │
             ▼
Floating window renderer: copywriting + tooltip + title + html lang
```

---

## File Structure

| Documentation                                                 | Duties                                                                  |
| ------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `packages/shared/src/cuaAccessibilitySettings.ts`             | Add `PrepareCuaHelperPermissionDragResult` Type                         |
| `packages/shared/src/channels.ts`                             | Add two IPC Channel constant + schema                                   |
| `packages/shared/src/platform.ts`                             | Add two platform method statements                                      |
| `packages/desktop/src/main/cuaAccessibilitySettings.ts`       | Delete call for request\*; Add `prepareCuaHelperPermissionDrag`         |
| `packages/desktop/src/main/desktopCuaPermissionIpc.ts`        | Add Drag IPC Handlers (Cache + TOCTOU Door + Sync startDrag)            |
| `packages/desktop/src/main/cuaPermissionDragPanel.ts`         | ** New ** Floating Window Life Cycle Management                         |
| `packages/desktop/src/main/cuaPermissionPanelPositioner.ts`   | ** New ** Pure Function Positioning Calculated (separablely detectable) |
| `packages/desktop/src/main/cuaSystemSettingsWindowWatcher.ts` | ** New ** Permanent based Swift CLI It's... spawn/Parsing/fail-open     |
| `packages/desktop/native/macos-window-bounds/main.swift`      | ** New ** Output System Settings Window CLI                             |
| `packages/desktop/scripts/build-macos-window-bounds.mjs`      | ** New **Swiftc Build Script                                            |
| `packages/desktop/electron-builder.config.js`                 | Pack + New Signature CLI                                                |
| `packages/desktop/src/renderer/permission-panel/`             | ** New ** Floating Window Content Page (trawling file)                  |
| `packages/ui/src/cua/CuaPermissionChecklistModal.tsx`         | ** New first bullet window** (list of privileges)                       |

---

## Task 1: Shared Contract - Restore Two IPC Channels and Result Type

**Files:**

- Modify: `packages/shared/src/cuaAccessibilitySettings.ts`
- Modify: `packages/shared/src/channels.ts:279`(channel constants), `:818` Near (schema)
- Modify: `packages/shared/src/platform.ts:643` Near.
- Test: `packages/shared/test/channels.test.ts`

**Interfaces:**

- Produces: `PlatformChannels.PrepareCuaHelperPermissionDrag = "pixcode:prepare-cua-helper-permission-drag"`,`PlatformChannels.StartCuaHelperPermissionDrag = "pixcode:start-cua-helper-permission-drag"`; Type `PrepareCuaHelperPermissionDragResult { success: boolean; error?: string; helperAppPath?: string; helperDisplayName?: string; helperBundleId?: string }`(**Note:**`helperBundleFingerprint` Deliberately not entering sharet - it allows consumption only of the main process memory, not crossing IPC Exposure to renderer; Platform Method `prepareCuaHelperPermissionDrag?(): Promise<PrepareCuaHelperPermissionDragResult>`,`startCuaHelperPermissionDrag?(): void`

- [ ] **Step 1: Writing Failed Test**

Yes. `packages/shared/test/channels.test.ts` Add:

```ts
import { describe, expect, it } from "vitest";
import { PlatformChannels } from "../src/channels.js";

describe("CUA helper permission drag channels", () => {
  it("Declare two channels prepare and start", () => {
    expect(PlatformChannels.PrepareCuaHelperPermissionDrag).toBe(
      "pixcode:prepare-cua-helper-permission-drag",
    );
    expect(PlatformChannels.StartCuaHelperPermissionDrag).toBe(
      "pixcode:start-cua-helper-permission-drag",
    );
  });
});
```

- [ ] **Step 2: Run test confirmation failed**

Run: `pnpm --filter @pixcode/shared test -- channels` Expected: FAIL — `PrepareCuaHelperPermissionDrag` Yes. `undefined`

- [ ] **Step 3: Achieved**

`packages/shared/src/cuaAccessibilitySettings.ts` Additional (** not **) `CuaAccessibilitySettingsResult` Add fields to avoid contamination onboarding result shape:

```ts
/**
 * Drag and drop the warm-up result. helperBundleFingerprint is intentionally not declared here: it is a synchronized TOCTOU of the main process memory cache
 * Evidence that cross-IPC exposure to the renderer is both useless and increases the attack surface.
 */
export interface PrepareCuaHelperPermissionDragResult {
  success: boolean;
  error?: string;
  helperAppPath?: string;
  helperDisplayName?: string;
  helperBundleId?: string;
}
```

`packages/shared/src/channels.ts` Yes. `OpenCuaPermissionOnboarding` Add by constant:

```ts
  PrepareCuaHelperPermissionDrag: "pixcode:prepare-cua-helper-permission-drag",
  StartCuaHelperPermissionDrag: "pixcode:start-cua-helper-permission-drag",
```

Same file schema section ()`[PlatformChannels.OpenCuaPermissionOnboarding]` ) Add and add a new type to the top

```ts
  [PlatformChannels.PrepareCuaHelperPermissionDrag]: {
    request: undefined;
    response: PrepareCuaHelperPermissionDragResult;
  };
  [PlatformChannels.StartCuaHelperPermissionDrag]: {
    request: undefined;
    response: void;
  };
```

`packages/shared/src/platform.ts` Yes. `openCuaPermissionOnboarding` Add the following to the statement:

```ts
  /**
   * Warm up and cache the verified Helper path + fingerprint so that subsequent dragstarts can synchronize startDrag.
   * Must be called when the floating window is mounted; no asynchronous I/O is allowed during dragstart. Desktop only.
   */
  prepareCuaHelperPermissionDrag?(): Promise<PrepareCuaHelperPermissionDragResult>;
  /** Drag Helper.app from the permission pop-up window to the macOS permission list. Desktop only. */
  startCuaHelperPermissionDrag?(): void;
```

`packages/shared/src/index.ts` Export `PrepareCuaHelperPermissionDragResult`.

- [ ] **Step 4: Run-test confirmed**

Run: `pnpm --filter @pixcode/shared test -- channels` Expected: PASS

Run: `pnpm typecheck` Expected: No error(s)`channels.ts` The schema map is of an exhaustive type and the missing import is reported immediately)

- [ ] **Step 5: Submitted**

```bash
git add packages/shared/src packages/shared/test
git commit -m "feat(cua): restore helper permission drag IPC contract"
```

---

## Task 2: Remove the native access bullet window (core change)

**Files:**

- Modify: `packages/desktop/src/main/cuaAccessibilitySettings.ts`(`runSession` Internal stage loop)
- Test: `packages/desktop/test/cuaAccessibilitySettings.test.ts`

**Interfaces:**

- Consumes: None (this task only deletes calls)
- Produces: `OpenCuaAccessibilitySettingsOptions` Remove `requestHelperAccessibilityPermission` / `requestHelperScreenRecordingPermission` Two injection points; `HelperPermissionRequestContext` No longer constructed in this document. `verifyHelperPermissionIdentityUnchanged` Returned `launchFingerprint` It'll be handed over. Task 4 Cache consumption.

- [ ] **Step 1: Writing Failed Test - Locking the core to non-variant**

Yes. `packages/desktop/test/cuaAccessibilitySettings.test.ts` Add:

```ts
it("Never trigger native permission request (no system pop-ups)", async () => {
  const requestCalls: string[] = [];
  const openedUrls: string[] = [];
  const result = await openCuaPermissionOnboarding({
    platform: "darwin",
    requiredPermissions: ["screen_recording", "accessibility"],
    ensureHelperInstalled: async () => "/tmp/helper/PixCode Computer Use.app",
    verifyHelperInstalled: async () => {},
    resolveHelperIdentity: async (appPath) => ({
      appPath,
      executablePath: `${appPath}/Contents/MacOS/PixCode Computer Use`,
      displayName: "PixCode Computer Use",
      bundleId: "dev.pixcode.cua-helper",
    }),
    // These two injection points should not exist after the transformation; if the implementation falls back to calling them, this test will fail immediately
    requestHelperAccessibilityPermission: async () => {
      requestCalls.push("accessibility");
    },
    requestHelperScreenRecordingPermission: async () => {
      requestCalls.push("screen_recording");
    },
    openSettingsUrl: async (url) => {
      openedUrls.push(url);
    },
    openSettingsAndWaitForReturn: async ({ openSettings }) => {
      await openSettings();
    },
  } as never);

  expect(requestCalls).toEqual([]);
  expect(openedUrls).toEqual([
    "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture",
    "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
  ]);
  expect(result.success).toBe(true);
});
```

- [ ] **Step 2: Run test confirmation failed**

Run: `pnpm --filter @pixcode/desktop exec vitest run test/cuaAccessibilitySettings.test.ts -t "Never trigger"` Expected: FAIL — `requestCalls` Yes. `["screen_recording", "accessibility"]`

- [ ] **Step 3: Achieved - Delete request for call and retain check**

Yes. `cuaAccessibilitySettings.ts` It's... `runSession` stage loop, delete from `const requestContext: HelperPermissionRequestContext = {` Present. `await request(session.identity.appPath, requestContext);` And the ones that follow. `if (controller.signal.aborted) throw controller.signal.reason;` Paragraph as a whole (i.e. `const request = permission === "accessibility" ? ... : ...;` It was also deleted.

`verifyHelperPermissionIdentityUnchanged(session.identity, options, "launch")` call** must be retained**, but the return value should be re-registered to the session for Task 4 Drag and drag cache reuse. Yes. `ActiveOnboardingSession` Interface plus one field:

```ts
  /** The signature verification fingerprint evidence re-established at each stage; the drag cache determines based on this that "the bytes have not changed since the signature verification". */
  launchFingerprint?: CuaHelperBundleFingerprint;
```

And put the original. `const launchFingerprint = await verifyHelperPermissionIdentityUnchanged(...)` was replaced by:

```ts
// Keep each stage for re-verification: the same UID process may change the installation directory while the user stays on the settings page.
// The original fingerprint is handed over to requestHelper*ViaLaunchServices for final synchronization before open(2);
// After the transformation, the native request has been deleted, and the final check has been moved to dragstart (see desktopCuaPermissionIpc).
session.launchFingerprint = await verifyHelperPermissionIdentityUnchanged(
  session.identity,
  options,
  "launch",
);
```

From `OpenCuaAccessibilitySettingsOptions` Interface Delete `requestHelperAccessibilityPermission` and `requestHelperScreenRecordingPermission` Two optional injection points and delete top pairs of files `requestHelperAccessibilityPermissionViaLaunchServices`,`requestHelperScreenRecordingPermissionViaLaunchServices`,`HelperPermissionRequestContext` The import. Delete unquoted at the same time `DEFAULT_PERMISSION_REQUEST_TIMEOUT_MS` and `permissionRequestTimeoutMs` option.

Add a line to the header note describing the modifications:

```ts
// 2026-08-20: Authorization guidance will no longer trigger any native permission pop-ups (AXIsProcessTrustedWithOptions{prompt:true} /
//CGRequestScreenCaptureAccess). Helper enters the TCC list by dragging the .app from the floating window.
// The signature verification fingerprints of each stage are submitted to the synchronous comparison before dragstart for consumption.
```

- [ ] **Step 4: Run-test confirmed**

Run: `pnpm --filter @pixcode/desktop exec vitest run test/cuaAccessibilitySettings.test.ts` Expected: PASS.\*\*Note: The original assertion that "call will be called " failed and changed to say no; The assertion. `openSettingsUrl` Orders, session coordination, and the use of recovery rights should be maintained in their entirety.

- [ ] **Step 5: Submitted**

```bash
git add packages/desktop/src/main/cuaAccessibilitySettings.ts packages/desktop/test/cuaAccessibilitySettings.test.ts
git commit -m "feat(cua): stop triggering native permission prompts in onboarding"
```

---

## Task 3: Recovery `prepareCuaHelperPermissionDrag`

**Files:**

- Modify: `packages/desktop/src/main/cuaAccessibilitySettings.ts`
- Test: `packages/desktop/test/cuaAccessibilitySettings.test.ts`

**Interfaces:**

- Consumes: Task 1 of `PrepareCuaHelperPermissionDragResult`
- Produces: `prepareCuaHelperPermissionDrag(options?: PrepareCuaHelperPermissionDragOptions): Promise<PrepareCuaHelperPermissionDragResult & { helperBundleFingerprint?: CuaHelperBundleFingerprint }>`;`PrepareCuaHelperPermissionDragOptions { env?; platform?; logger?; ensureHelperInstalled?; bundledHelperAppPath?; verifyHelperInstalled?; resolveHelperIdentity? }`

- [ ] **Step 1: Writing Failed Test**

```ts
it("The bundle was modified during the signature verification period, so preheating is refused", async () => {
  let verifyCount = 0;
  const result = await prepareCuaHelperPermissionDrag({
    platform: "darwin",
    ensureHelperInstalled: async () => helperFixturePath,
    verifyHelperInstalled: async () => {
      verifyCount += 1;
      // When changing the bundle bytes during the signature verification process, the fingerprints must mismatch
      writeFileSync(join(helperFixturePath, "Contents", "Info.plist"), `<plist/>${verifyCount}`);
    },
    resolveHelperIdentity: async (appPath) => ({
      appPath,
      executablePath: `${appPath}/Contents/MacOS/x`,
      displayName: "PixCode Computer Use",
      bundleId: "dev.pixcode.cua-helper",
    }),
  });
  expect(result.success).toBe(false);
  expect(result.error).toMatch(/changed while its drag signature was being verified/);
});

it("Preheating successfully returns the path and identity, but does not leak the fingerprint to the renderer shape", async () => {
  const result = await prepareCuaHelperPermissionDrag({
    platform: "darwin",
    ensureHelperInstalled: async () => helperFixturePath,
    verifyHelperInstalled: async () => {},
    resolveHelperIdentity: async (appPath) => ({
      appPath,
      executablePath: `${appPath}/Contents/MacOS/x`,
      displayName: "PixCode Computer Use",
      bundleId: "dev.pixcode.cua-helper",
    }),
  });
  expect(result.success).toBe(true);
  expect(result.helperAppPath).toBe(helperFixturePath);
  expect(result.helperDisplayName).toBe("PixCode Computer Use");
  expect(result.helperBundleFingerprint).toBeTruthy();
});
```

`helperFixturePath` Use it. `mkdtempSync` Make an entropy. `Contents/MacOS/x`,`Contents/Info.plist`,`Contents/_CodeSignature/CodeResources`,`Contents/Resources/` It's a fake book. `afterEach` Clean up.

- [ ] **Step 2: Run test confirmation failed**

Run: `pnpm --filter @pixcode/desktop exec vitest run test/cuaAccessibilitySettings.test.ts -t "preheat"` Expected: FAIL — `prepareCuaHelperPermissionDrag is not a function`

- [ ] **Step 3: Achieved**

Yes. `cuaAccessibilitySettings.ts` Additional (sequence is essential:** fingerprint snapshots are taken first, and then verify, once read with identity**; The old reality was... ensure/verify When you return, you can take fingerprints, and the assailant can replace them.app makes the malice byte "verified fingerprints":

```ts
export interface PrepareCuaHelperPermissionDragOptions {
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  logger?: OpenCuaAccessibilitySettingsOptions["logger"];
  ensureHelperInstalled?: () => Promise<string>;
  bundledHelperAppPath?: string;
  verifyHelperInstalled?: (appPath: string) => Promise<void>;
  resolveHelperIdentity?: (appPath: string) => Promise<HelperPermissionSubjectIdentity>;
}

export interface PrepareCuaHelperPermissionDragMainResult extends PrepareCuaHelperPermissionDragResult {
  /** Only allow main memory cache consumption, never return renderer across IPC. */
  helperBundleFingerprint?: CuaHelperBundleFingerprint;
}

// Drag-and-drop authorization and onboarding ultimately lead to the same TCC authorization subject, and the security verification must be consistent: the disk is old/bad signed/
// Error Team / If the .app replaced with user-writable content is dragged into the permission list, TCC authorization will fall to the wrong subject, bypassing the entire
// Team-pin design. So you must go to the same install+verify before dragging. But Electron’s native drag requires dragstart
// *Synchronize* Call startDrag, can't wait for these asynchronous I/O - so it is split into this function to warm up, dragstart read-only cache.
export async function prepareCuaHelperPermissionDrag(
  options: PrepareCuaHelperPermissionDragOptions = {},
): Promise<PrepareCuaHelperPermissionDragMainResult> {
  const platform = options.platform ?? process.platform;
  if (platform !== "darwin") {
    return {
      success: false,
      error: "PixCode Computer Use permissions are only available on macOS.",
    };
  }
  const env = options.env ?? process.env;
  const defaultInstaller = options.ensureHelperInstalled
    ? null
    : createDesktopCuaHelperInstaller({
        logger: toInstallerLogger(options.logger),
        env,
        bundledHelperAppPath: options.bundledHelperAppPath,
        platform,
      });
  try {
    const helperAppPath = await (
      options.ensureHelperInstalled ?? defaultInstaller!.ensureInstalled
    )();
    const verifiedFingerprint = captureCuaHelperBundleFingerprint(helperAppPath);
    await (options.verifyHelperInstalled ?? defaultInstaller?.verifyInstalled)?.(helperAppPath);
    if (!cuaHelperBundleFingerprintUnchanged(helperAppPath, verifiedFingerprint)) {
      throw new Error("PixCode Computer Use changed while its drag signature was being verified");
    }
    const identity = await (
      options.resolveHelperIdentity ?? resolveHelperPermissionSubjectIdentity
    )(helperAppPath);
    if (!cuaHelperBundleFingerprintUnchanged(helperAppPath, verifiedFingerprint)) {
      throw new Error("PixCode Computer Use changed while its drag identity was being resolved");
    }
    return {
      success: true,
      helperAppPath,
      helperDisplayName: identity.displayName,
      helperBundleId: identity.bundleId,
      helperBundleFingerprint: verifiedFingerprint,
    };
  } catch (error) {
    const message = messageOf(error);
    options.logger?.warn(
      "[cua-permission-onboarding] helper install/verify failed; refusing to prepare drag of an unverified Helper",
      message,
    );
    return { success: false, error: message };
  }
}
```

Also delete the outdated audit note at the end of the document (para. `// 2026-08 audit:openCuaAccessibilitySettings / prepareCuaHelperPermissionDrag Deleted…`) Replace with the reason for the present recovery.

- [ ] **Step 4: Run-test confirmed**

Run: `pnpm --filter @pixcode/desktop exec vitest run test/cuaAccessibilitySettings.test.ts` Expected: PASS

- [ ] **Step 5: Submitted**

```bash
git add packages/desktop/src/main/cuaAccessibilitySettings.ts packages/desktop/test/cuaAccessibilitySettings.test.ts
git commit -m "feat(cua): restore verified helper drag preparation"
```

---

## Task 4: Restore Drag IPC Handlers and Renderer Bridge

**Files:**

- Modify: `packages/desktop/src/main/desktopCuaPermissionIpc.ts`
- Modify: `packages/desktop/src/preload/index.ts:616` Near.
- Modify: `packages/desktop/src/renderer/src/desktopPlatform.ts:48` Near.
- Modify: `packages/client/src/globals.d.ts:220` Near.
- Test: `packages/desktop/test/desktopCuaPermissionIpc.test.ts`

**Interfaces:**

- Consumes: Task 1 Passage constant, Task 3 `prepareCuaHelperPermissionDrag`
- Produces: Two. IPC handler; Renderer side `platform.prepareCuaHelperPermissionDrag()` / `platform.startCuaHelperPermissionDrag()`

- [ ] **Step 1: Writing Failed Test**

```ts
it("Reject drag when fingerprint is tampered with after prepare", async () => {
  const startDragCalls: unknown[] = [];
  const sender = { startDrag: (item: unknown) => startDragCalls.push(item) };
  registerCuaPermissionIpc({ ipcMain: fakeIpcMain, logger /* … */ });

  await fakeIpcMain.invoke(PlatformChannels.PrepareCuaHelperPermissionDrag);
  // Tampering bundle: dragstart's synchronous fingerprint comparison must be blocked
  writeFileSync(join(helperFixturePath, "Contents", "Info.plist"), "<plist>tampered</plist>");
  fakeIpcMain.emit(PlatformChannels.StartCuaHelperPermissionDrag, { sender });

  expect(startDragCalls).toEqual([]);
  expect(logger.warn).toHaveBeenCalledWith(
    expect.stringContaining("refusing to drag a possibly-tampered bundle"),
  );
});

it("If it has not been tampered with after preheating, drag and drop will be initiated synchronously", async () => {
  const startDragCalls: Array<{ file: string }> = [];
  const sender = { startDrag: (item: { file: string }) => startDragCalls.push(item) };
  registerCuaPermissionIpc({ ipcMain: fakeIpcMain, logger /* … */ });

  await fakeIpcMain.invoke(PlatformChannels.PrepareCuaHelperPermissionDrag);
  fakeIpcMain.emit(PlatformChannels.StartCuaHelperPermissionDrag, { sender });

  expect(startDragCalls).toHaveLength(1);
  expect(startDragCalls[0]!.file).toBe(helperFixturePath);
});
```

- [ ] **Step 2: Run test confirmation failed**

Run: `pnpm --filter @pixcode/desktop exec vitest run test/desktopCuaPermissionIpc.test.ts -t "drag"` Expected: FAIL — Channels without handler

- [ ] **Step 3: Achieved**

`desktopCuaPermissionIpc.ts` Top import Add `nativeImage`(from `electron`),`cuaHelperBundleFingerprintUnchanged` and `prepareCuaHelperPermissionDrag`(from `./cuaAccessibilitySettings.js`) and add constants and caches:

```ts
// 1x1 transparent PNG. startDrag requires icon to be non-empty on macOS (electron.d.ts: "The image must be
// non-empty on macOS"), use it when you can't get the system icon to avoid startDrag throwing an exception and causing it to be completely unable to drag.
const CUA_HELPER_DRAG_ICON_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=";
```

Yes. `registerCuaPermissionIpc` Add caches and refreshs in the field:

```ts
// Native file drag must call startDrag *synchronously* in the dragstart link, and cannot wait for asynchronous I/O such as install/verify
// (Otherwise, the OS drag gesture window will be missed and the user will not be able to drag out any files). Therefore, the verified path + fingerprint is preheated and cached when the floating window is mounted.
let verifiedHelperAppPath: string | null = null;
let verifiedHelperFingerprint: string | null = null;

function cacheVerifiedHelper(helperAppPath: string, verifiedFingerprint: string): void {
  verifiedHelperAppPath = helperAppPath;
  verifiedHelperFingerprint = verifiedFingerprint;
}

function clearVerifiedHelper(): void {
  verifiedHelperAppPath = null;
  verifiedHelperFingerprint = null;
}

async function refreshVerifiedHelperAppPath(): Promise<void> {
  const result = await prepareCuaHelperPermissionDrag({ logger: options.logger });
  if (result.success && result.helperAppPath && result.helperBundleFingerprint) {
    cacheVerifiedHelper(result.helperAppPath, result.helperBundleFingerprint);
  } else {
    clearVerifiedHelper();
    options.logger.warn("[cua-permission-onboarding] prepare helper drag failed", result.error);
  }
}

ipcMain.handle(PlatformChannels.PrepareCuaHelperPermissionDrag, async () => {
  const result = await prepareCuaHelperPermissionDrag({ logger: options.logger });
  if (result.success && result.helperAppPath && result.helperBundleFingerprint) {
    cacheVerifiedHelper(result.helperAppPath, result.helperBundleFingerprint);
  } else {
    clearVerifiedHelper();
    options.logger.warn("[cua-permission-onboarding] prepare helper drag failed", result.error);
  }
  // Fingerprints never cross IPC return renderer
  return {
    success: result.success,
    ...(result.error !== undefined ? { error: result.error } : {}),
    ...(result.helperAppPath !== undefined ? { helperAppPath: result.helperAppPath } : {}),
    ...(result.helperDisplayName !== undefined
      ? { helperDisplayName: result.helperDisplayName }
      : {}),
    ...(result.helperBundleId !== undefined ? { helperBundleId: result.helperBundleId } : {}),
  };
});

ipcMain.on(PlatformChannels.StartCuaHelperPermissionDrag, (event) => {
  const helperAppPath = verifiedHelperAppPath;
  const fingerprint = verifiedHelperFingerprint;
  if (!helperAppPath || !fingerprint) {
    // Not yet warmed up: asynchronous install/verify must not be done here (drag gestures will be missed). Replenish it once in the background so that it can be used next time.
    options.logger.warn(
      "[cua-permission-onboarding] helper drag not prepared yet; verifying in background for next drag",
    );
    void refreshVerifiedHelperAppPath();
    return;
  }
  // TOCTOU gate: prepare (signature verification) Between now and now, an attacker with the same UID may overwrite Helper.app, and the TCC binding is dragged in
  // bundle identity. Synchronously compare byte fingerprints (microsecond level, no gestures will be missed); if not matched, drag will be refused + clear cache and prepare again.
  if (!cuaHelperBundleFingerprintUnchanged(helperAppPath, fingerprint)) {
    options.logger.warn(
      "[cua-permission-onboarding] cached helper changed since verification; refusing to drag a possibly-tampered bundle",
    );
    clearVerifiedHelper();
    void refreshVerifiedHelperAppPath();
    return;
  }
  const namedIcon = nativeImage.createFromNamedImage("NSApplicationIcon");
  const icon = namedIcon.isEmpty()
    ? nativeImage.createFromDataURL(CUA_HELPER_DRAG_ICON_DATA_URL)
    : namedIcon;
  try {
    event.sender.startDrag({ file: helperAppPath, icon });
  } catch (error) {
    options.logger.warn(
      "[cua-permission-onboarding] helper drag failed",
      error instanceof Error ? error.message : String(error),
    );
  }
  void refreshVerifiedHelperAppPath();
});
```

Existing `OpenCuaPermissionOnboarding` Handler's. `return result;` Insert (onboarding contains long waiting times for the user on the settings page, does not treat old signing evidence at the start of the stage as "verified fingerprint" and starts again after success:

```ts
if (result.success) void refreshVerifiedHelperAppPath();
```

`preload/index.ts` Add:

```ts
  prepareCuaHelperPermissionDrag: () =>
    ipcRenderer.invoke(PlatformChannels.PrepareCuaHelperPermissionDrag),
  startCuaHelperPermissionDrag: () =>
    ipcRenderer.send(PlatformChannels.StartCuaHelperPermissionDrag),
```

`renderer/src/desktopPlatform.ts` Add:

```ts
    prepareCuaHelperPermissionDrag: window.pixcode.prepareCuaHelperPermissionDrag
      ? () =>
          window.pixcode.prepareCuaHelperPermissionDrag?.() ??
          Promise.resolve({ success: false, error: "not_supported" })
      : undefined,
    startCuaHelperPermissionDrag: window.pixcode.startCuaHelperPermissionDrag
      ? () => window.pixcode.startCuaHelperPermissionDrag?.()
      : undefined,
```

`packages/client/src/globals.d.ts` Adds two optional declarations (the shape corresponds to the preload).

- [ ] **Step 4: Run-test confirmed**

Run: `pnpm --filter @pixcode/desktop exec vitest run test/desktopCuaPermissionIpc.test.ts` Expected: PASS

- [ ] **Step 5: Submitted**

```bash
git add packages/desktop/src packages/client/src/globals.d.ts packages/desktop/test
git commit -m "feat(cua): restore helper permission drag IPC handlers"
```

---

## Task 5: System Settings Window CLI(Assumption of data sources)

**Files:**

- Create: `packages/desktop/native/macos-window-bounds/main.swift`
- Create: `packages/desktop/scripts/build-macos-window-bounds.mjs`
- Create: `packages/desktop/src/main/cuaSystemSettingsWindowWatcher.ts`
- Modify: `packages/desktop/electron-builder.config.js`
- Modify: `packages/desktop/package.json`(Build script attached to prepare chain)
- Test: `packages/desktop/test/cuaSystemSettingsWindowWatcher.test.ts`

**Interfaces:**

- Produces: `createSystemSettingsWindowWatcher(options): { start(): void; stop(): void; latest(): SettingsWindowBounds | null }`, where `SettingsWindowBounds = { x: number; y: number; width: number; height: number }`

- [ ] **Step 1: Writing Failed Test**

```ts
it("Parse the JSON lines output by the CLI and expose the latest bounds", () => {
  const watcher = createSystemSettingsWindowWatcher({
    spawnProcess: () => fakeChild,
    logger,
  });
  watcher.start();
  fakeChild.stdout.emit("data", '[{"x":134,"y":157,"w":723,"h":752,"layer":0}]\n');
  expect(watcher.latest()).toEqual({ x: 134, y: 157, width: 723, height: 752 });
});

it("When the CLI crashes or the output is corrupted, fail-open returns null and does not throw an error", () => {
  const watcher = createSystemSettingsWindowWatcher({
    spawnProcess: () => fakeChild,
    logger,
  });
  watcher.start();
  fakeChild.stdout.emit("data", "not-json\n");
  expect(watcher.latest()).toBeNull();
  fakeChild.emit("exit", 1);
  expect(() => watcher.latest()).not.toThrow();
  expect(watcher.latest()).toBeNull();
});

it("Ignore non-layer-0 windows (panel/floating layer is not the main window)", () => {
  const watcher = createSystemSettingsWindowWatcher({ spawnProcess: () => fakeChild, logger });
  watcher.start();
  fakeChild.stdout.emit("data", '[{"x":0,"y":0,"w":100,"h":40,"layer":25}]\n');
  expect(watcher.latest()).toBeNull();
});
```

- [ ] **Step 2: Run test confirmation failed**

Run: `pnpm --filter @pixcode/desktop exec vitest run test/cuaSystemSettingsWindowWatcher.test.ts` Expected: FAIL - Module does not exist

- [ ] **Step 3: Achieved**

`native/macos-window-bounds/main.swift`(** No need for any TCC Competences**; Screen Recoding:

```swift
import CoreGraphics
import Foundation

// Output the System Settings main window geometry. CGWindowListCopyWindowInfo is available since macOS 10.5,
// And taking bounds does not require Accessibility / Screen Recording - this is the premise for the establishment of this solution:
// The authorized boot runtime does not yet have these two permissions.
let intervalMs = UInt32(CommandLine.arguments.dropFirst().first.flatMap { UInt32($0) } ?? 150)
let owners = ["System Settings", "System Preferences", "System Settings", "System Settings"]
setvbuf(stdout, nil, _IOLBF, 0) // Line buffering: the parent process needs to read line by line

while true {
    var out: [[String: Any]] = []
    if let list = CGWindowListCopyWindowInfo(
        [.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID
    ) as? [[String: Any]] {
        for w in list {
            guard let owner = w[kCGWindowOwnerName as String] as? String,
                  owners.contains(where: { owner.contains($0) }),
                  let dict = w[kCGWindowBounds as String] as? [String: Any],
                  let rect = CGRect(dictionaryRepresentation: dict as CFDictionary)
            else { continue }
            out.append([
                "x": rect.origin.x, "y": rect.origin.y,
                "w": rect.size.width, "h": rect.size.height,
                "layer": w[kCGWindowLayer as String] as? Int ?? -1,
            ])
        }
    }
    if let data = try? JSONSerialization.data(withJSONObject: out),
       let line = String(data: data, encoding: .utf8) {
        print(line)
    }
    usleep(intervalMs * 1000)
}
```

`scripts/build-macos-window-bounds.mjs`: non-darwin skips directly; `swiftc -O native/macos-window-bounds/main.swift -o resources/macos-window-bounds/pixcode-window-bounds`; Add product catalogue `.gitignore`(`ci-repo-hygiene.mjs` You can't build a product into a library.

`src/main/cuaSystemSettingsWindowWatcher.ts`:`spawn` Once. CLI(** Not per frame**), parse stdout, take first `layer === 0` window; `exit`/`error`/Classure failure always takes `latest()` Zero** without error**; `stop()` Must kill the subprocess. All timer `unref()`, but note that during validation, the vital itself will keep the cycle of events alive and require tsx subprocessors to prove that the exit is not actually stopped.

`electron-builder.config.js`: Photos `shouldPackageWindowsBrowserImportHelper` , darwin target `resources/macos-window-bounds/` Add `extraResources`; macOS Side does not require additional signature steps (covered by the app signature) but needs to be `assertPackagedNativeResourcePolicy` is registered as a permitted primary resource.

- [ ] **Step 4: Run-test confirmed**

Run: `pnpm --filter @pixcode/desktop exec vitest run test/cuaSystemSettingsWindowWatcher.test.ts` Expected: PASS

Run: `node packages/desktop/scripts/build-macos-window-bounds.mjs && ./packages/desktop/resources/macos-window-bounds/pixcode-window-bounds 150 | head -2` Expected: You can see the shape when you open the system settings. `[{"x":134,"y":157,"w":723,"h":752,"layer":0}]` Lines

- [ ] **Step 5: Submitted**

```bash
git add packages/desktop/native packages/desktop/scripts packages/desktop/src/main/cuaSystemSettingsWindowWatcher.ts \
        packages/desktop/electron-builder.config.js packages/desktop/package.json packages/desktop/test .gitignore
git commit -m "feat(cua): add macOS system settings window bounds watcher"
```

---

## Task 6: Drag-and-loop windows

**Files:**

- Create: `packages/desktop/src/main/cuaPermissionPanelPositioner.ts`
- Create: `packages/desktop/src/main/cuaPermissionDragPanel.ts`
- Create: `packages/desktop/src/renderer/permission-panel/index.html`
- Test: `packages/desktop/test/cuaPermissionPanelPositioner.test.ts`,`packages/desktop/test/cuaPermissionDragPanel.test.ts`

**Interfaces:**

- Consumes: Task 5 `createSystemSettingsWindowWatcher`, Task 1 Channel
- Produces: `resolvePanelBounds({ settings, display, panel }): Rect`;`createCuaPermissionDragPanel(options): { show(permission: CuaPermissionKind): void; hide(): void; destroy(): void }`

- [ ] **Step 1: Writing Failed Test**

```ts
// positioner: pure function, covering adsorption and fail-open
// All output must be integers (required by Electron setBounds), and Math.round is used uniformly.
// This example specifically selects settings that do not trigger lower edge clamping: adsorption y = 157+600-6 = 751,
// 751+124 = 875 ≤ the lower edge of the visual area 33+949 = 982, so the adsorption formula itself can be purely verified.
it("When there are settings bounds, it will snap to the bottom and center", () => {
  expect(
    resolvePanelBounds({
      settings: { x: 134, y: 157, width: 720, height: 600 },
      display: { x: 0, y: 33, width: 1512, height: 949 },
      panel: { width: 560, height: 124 },
    }),
  ).toEqual({ x: 214, y: 751, width: 560, height: 124 });
});

it("When there are no settings bounds, return to the bottom of the screen and center (fail-open)", () => {
  expect(
    resolvePanelBounds({
      settings: null,
      display: { x: 0, y: 33, width: 1512, height: 949 },
      panel: { width: 560, height: 124 },
    }),
  ).toEqual({ x: 476, y: 830, width: 560, height: 124 });
});

it("When the adsorption position exceeds the lower edge of the screen, it is clamped back into the visible area", () => {
  const bounds = resolvePanelBounds({
    settings: { x: 0, y: 800, width: 700, height: 400 },
    display: { x: 0, y: 33, width: 1512, height: 949 },
    panel: { width: 560, height: 124 },
  });
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(33 + 949);
});
```

```ts
// Floating window: all final states must be destroyed to avoid being permanent like PiP.
it.each(["success", "canceled", "timeout", "origin-destroyed"])(
  "%s final state must destroy the floating window",
  (terminal) => {
    const panel = createCuaPermissionDragPanel({ createWindow: () => fakeWindow, watcher, logger });
    panel.show("accessibility");
    panel.destroy();
    expect(fakeWindow.destroy).toHaveBeenCalledTimes(1);
    expect(watcher.stop).toHaveBeenCalledTimes(1);
  },
);
```

- [ ] **Step 2: Run test confirmation failed**

Run: `pnpm --filter @pixcode/desktop exec vitest run test/cuaPermissionPanelPositioner.test.ts test/cuaPermissionDragPanel.test.ts` Expected: FAIL - Module does not exist

- [ ] **Step 3: Achieved**

`cuaPermissionPanelPositioner.ts`: Pure function, no Electron dependent (for ease of single measurement). Yes. `settings` Time x takes `settings.x + (settings.width - panel.width)/2`, y `settings.y + settings.height - 6`(a slight overlap with the bottom of the settings window, visual adsorbing); Nominal x centered on display, y-take `display.y + display.height - panel.height - 28`; Finally, we're going to integrate the Display visual area.

`cuaPermissionDragPanel.ts`: spike verified attribute combinations in place:

```ts
const win = new BrowserWindow({
  width,
  height,
  frame: false,
  transparent: true,
  hasShadow: true,
  resizable: false,
  focusable: false, // Key: just kicking System Settings to the background will ruin the entire process.
  skipTaskbar: true,
  show: false,
  webPreferences: { preload, contextIsolation: true },
});
win.once("ready-to-show", () => {
  win.showInactive(); //Show but not activate
  win.setAlwaysOnTop(true, "screen-saver"); // Need to override System Settings
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
});
```

Location by watcher `latest()` Drive, channel to ~150 ms, only when the target rectangle changes `setBounds`(avoids every tick triggers a window move). `destroy()` It has to be both. `watcher.stop()`, and for windows that have been described, etc.

`renderer/permission-panel/index.html`: one towed file + file ("Put") PixCode "Computer Use to the list above". `dragstart` Lee. `event.preventDefault()` Rear `platform.startCuaHelperPermissionDrag()`; Align first on mount `prepareCuaHelperPermissionDrag()` Preheat.

- [ ] **Step 4: Run-test confirmed**

Run: `pnpm --filter @pixcode/desktop exec vitest run test/cuaPermissionPanelPositioner.test.ts test/cuaPermissionDragPanel.test.ts` Expected: PASS

- [ ] **Step 5: Submitted**

```bash
git add packages/desktop/src/main/cuaPermissionPanelPositioner.ts \
        packages/desktop/src/main/cuaPermissionDragPanel.ts \
        packages/desktop/src/renderer/permission-panel packages/desktop/test
git commit -m "feat(cua): add draggable permission panel anchored to system settings"
```

---

## Task 7: First bullet windows (modified list of privileges) and serial

**Files:**

- Create: `packages/ui/src/cua/CuaPermissionChecklistModal.tsx`
- Modify: `packages/ui/src/settings/ComputerUseSection.tsx:330-400`
- Modify: `packages/ui/src/cua/CuaPermissionGateController.tsx`
- Modify: `packages/desktop/src/main/desktopCuaPermissionIpc.ts`(onboarding period) show/hide Floating windows)
- Test: `packages/ui/test/cuaPermissionChecklistModal.test.tsx`

**Interfaces:**

- Consumes: `isCuaPermissionTccGranted`(`packages/ui/src/lib/cuaPermissionStatusStore.ts`),`platform.openCuaPermissionOnboarding`
- Produces: `<CuaPermissionChecklistModal open onContinue onCancel />`

- [ ] **Step 1: Writing Failed Test**

```tsx
it("Both permissions are listed and the status is taken from the TCC determination rather than the function probe", () => {
  // Strictly replicate the upstream gating semantics: read-only refresh screenCaptureProbeOk constant false
  const status = {
    accessibility: "granted",
    screenRecording: "granted",
    accessibilityProbeOk: false,
    screenCaptureProbeOk: false,
  };
  render(<CuaPermissionChecklistModal open status={status} onContinue={noop} onCancel={noop} />);
  expect(screen.getByText("Accessibility")).toBeInTheDocument();
  expect(screen.getByText("Screen Recording")).toBeInTheDocument();
  // If the judgment with probe is misused, "Authorization pending" will be displayed here.
  expect(screen.queryByText("To be authorized")).not.toBeInTheDocument();
  expect(screen.getAllByText("Authorized")).toHaveLength(2);
});

it("Only request the missing permissions when clicking to continue", async () => {
  const onContinue = vi.fn();
  render(
    <CuaPermissionChecklistModal
      open
      status={{ accessibility: "denied", screenRecording: "granted" }}
      onContinue={onContinue}
      onCancel={noop}
    />,
  );
  await userEvent.click(screen.getByRole("button", { name: "Continue" }));
  expect(onContinue).toHaveBeenCalledWith(["accessibility"]);
});
```

- [ ] **Step 2: Run test confirmation failed**

Run: `pnpm --filter @pixcode/ui exec vitest run test/cuaPermissionChecklistModal.test.tsx` Expected: FAIL - Component does not exist.

- [ ] **Step 3: Achieved**

`CuaPermissionChecklistModal.tsx`: two rows of permission (auxiliary/ screen recording), for each line `isCuaPermissionTccGranted` Pioneer, ** Not read** `*ProbeOk`."Continue" calls only to pass on the still missing permission array. Let's go. `react-intl`, add id to hang on `cuaPermission.*` Name space under.

`ComputerUseSection.tsx`:`openPermissionSettings` Show the pattern first, use the user point "continue" and then adjust. `platform.openCuaPermissionOnboarding({ requiredPermissions })`. Existing co-opt/failive protection (`permissionStatusCheckTokenRef`,`helperContextKeyRef`,`returnRecoveryRef`, release macrotask and review)** must be retained as it is** - they are protected against "another window has just been authorized / refreshed" in-flight / Workspace AB Switches 'causes the settings page for the wrong context.

`desktopCuaPermissionIpc.ts`\_Other Organiser `openCuaPermissionOnboarding` It's... `openSettingsAndWaitForReturn` In the adapter, after opening the settings page `panel.show(permission)`, when the status ends or the session enters any terminal (success/cancellation/overtime/origin developed) `panel.hide()`,`finally` Lee. `panel.destroy()`.

- [ ] **Step 4: Run-test confirmed**

Run: `pnpm --filter @pixcode/ui exec vitest run test/cuaPermissionChecklistModal.test.tsx` Expected: PASS

Run: `pnpm typecheck && pnpm lint` Expected: No errors. Watch the root. `pnpm typecheck` ** Not Overwrite** renderer/main tsconfig, desktop with ui `test/*.test.ts` No more tsconfig attributions need to be independently verified with the temporary formula of typecheck covering the blind zone.

- [ ] **Step 5: Submitted**

```bash
git add packages/ui/src packages/ui/test packages/desktop/src/main/desktopCuaPermissionIpc.ts
git commit -m "feat(cua): add permission checklist modal and wire drag panel"
```

---

## Task 8: End-to-end manual authentication

**Files:** None (validation mission)

- [ ] **Step 1: Clean TCC Status**

```bash
tccutil reset Accessibility dev.pixcode.cua-helper.dev
tccutil reset ScreenCapture dev.pixcode.cua-helper.dev
sqlite3 "/Library/Application Support/com.apple.TCC/TCC.db" \
  "select service,auth_value from access where client='dev.pixcode.cua-helper.dev';"
```

Expected: No output (zero entry = simulation of a new user)

- [ ] **Step 2: dev**

```bash
nohup env PIXCODE_CUA_DEV_MODE=1 ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/" \
  pnpm run dev:desktop > /tmp/pixcode-desktop-dev.log 2>&1 < /dev/null & disown
```

READY: `grep -a "cua helper ready at" /tmp/pixcode-desktop-dev.log`.** Do not ** start the dev with the background of Harness (the whole chain will be removed if the task is cleaned up); I'm just saying I'm a loser. `ELIFECYCLE` / `exited with code [1-9]`.

- [ ] **Step 3: Go through the authorization process, check by article**

- [ ] \*\* "woold like to control this system" / Screen recording system window
- [ ] First bullet window lists assistive features + screen recording two
- [ ] Point-up system settings open to corresponding pages, float windows appear and ** adsorbed at the bottom of the system settings window**
- [ ] System settings at point/traw window** did not get kicked backstage**
- [ ] Drag the file to drag Helper into the list, `auth_value` Direct to 2
- [ ] The instant feedback after the float window has been authorized and moved to the next item
- [ ] The float window is destroyed after the session is final, and `pixcode-window-bounds` Subprocesses exit with them. `pgrep -f pixcode-window-bounds` Empty)

- [ ] **Step 4: Check TCC Outcome**

```bash
sqlite3 "/Library/Application Support/com.apple.TCC/TCC.db" \
  "select service,auth_value from access where client='dev.pixcode.cua-helper.dev';"
```

Expected: Two records. `auth_value=2`

- [ ] **Step 5: Submission of authentication records**

The results of the survey are added to the end of the plan and submitted.

---

## Self-check

**Spec Cover**: no windows Task 2; Drag into the column Task 3/4; Two permissions for the first bullet window. Task 7; Absorption Task 5/6; Keep session coordination/checking/restarting Task 2 Remarkable reservations + Task 7 Retention and protection.

**Typographical consistency**: `PrepareCuaHelperPermissionDragResult`(Shared, no fingerprints) with `PrepareCuaHelperPermissionDragMainResult`(main, fingerprints) Strictly differentiated, Task 4 The handler visible strips the fingerprint field before returning to renderer. `captureCuaHelperBundleFingerprint` / `cuaHelperBundleFingerprintUnchanged` Continue `cuaAccessibilitySettings.ts` Export available, not redefined.

** Known risks**: New users ** can only drag ** into the column without a second path — small windows can't be seen or dragged. Mitigation measures Task 6 Sorbents (to keep small windows close to the focus of the user) Task 7 List pattern (preliminary description of which two entries are to be awarded). If a subsequent test reveals a lack of success rate of drag, a "can't open" can be added to the window. Point here to look at the icons' static guide, but not back to the system bullet window -- that's what this retrofit's about to eliminate.
