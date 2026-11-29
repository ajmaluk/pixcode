# ARMS RUM user.id Inject login account userId implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Inject the desktop login account `userId` into the `user.id` of ARMS RUM, backfill `device_mid` when not logged in, and dynamically synchronize with login/logout/number switching.

**Architecture:** Add a single-responsibility main process module `armsUserIdentity.ts`, which parses the "currently reported user.id" through dependency injection (`loadUserId`, `deviceMid`, `setUser`) and rewrites `armsRum.setConfig("user", { id })`. There are three trigger points in the main process of `index.ts`: first time after ARMS init, login IPC callback bypass, and window focus. Only changing one part of the main process will overwrite the main + rendering (autoInject downloads user.id).

**Tech Stack:** TypeScript, Electron main process, `@arms/rum-electron`, vitest.

## Global Constraints

- ARMS SDK is only in the electron main process init; the OAuth logout hook is in the host sub-process forked out, and the main process cannot receive its events - dynamic synchronization can only rely on the main process reachable signal (after init, login IPC, window focus).
- `armsRum.setConfig("user", { id })` is the runtime update entry; `user.id` is automatically downloaded to renderer via autoInject, and **does not change renderer/web**.
- Do not change the host sub-process, self-developed telemetry core, or three `setConfig("properties", { device_mid })`.
- Root `pnpm typecheck` does not cover desktop main and requires separate tsc verification for `packages/desktop`.
- In the single test, `@arms/rum-electron` has been aliased to `armsRumElectronStub` by `vitest.config.ts`; but this module depends on testing by injecting `setUser` and does not directly rely on SDK mock.
- Reuse existing variables: `createTelemetryUserIdLoader(appTelemetryCredentialService)` in `index.ts:229`, `deviceMid` in `index.ts:353`.

---

### Task 1: armsUserIdentity module + single test

**Files:**

- Create: `packages/desktop/src/main/armsUserIdentity.ts`
- Test: `packages/desktop/test/armsUserIdentity.test.ts`

**Interfaces:**

- Consumes: None (pure dependency injection).
- Produces:
  - `interface ArmsUserIdentitySyncDeps { loadUserId: () => Promise<string>; deviceMid: string; setUser: (user: { id: string }) => void; }`
  - `interface ArmsUserIdentitySync { refresh: () => Promise<void>; }`
  - `function createArmsUserIdentitySync(deps: ArmsUserIdentitySyncDeps): ArmsUserIdentitySync`

- [ ] **Step 1: Write the failing test**

Create `packages/desktop/test/armsUserIdentity.test.ts`:

```typescript
import { describe, expect, it, vi } from "vitest";
import { createArmsUserIdentitySync } from "../src/main/armsUserIdentity.js";

const DEVICE_MID = "device-mid-abc";

describe("armsUserIdentity", () => {
  it("Backfill device_mid as user.id when not logged in", async () => {
    const setUser = vi.fn();
    const sync = createArmsUserIdentitySync({
      loadUserId: async () => "",
      deviceMid: DEVICE_MID,
      setUser,
    });
    await sync.refresh();
    expect(setUser).toHaveBeenCalledTimes(1);
    expect(setUser).toHaveBeenCalledWith({ id: DEVICE_MID });
  });

  it("Use account id as user.id when logged in", async () => {
    const setUser = vi.fn();
    const sync = createArmsUserIdentitySync({
      loadUserId: async () => "acc-123",
      deviceMid: DEVICE_MID,
      setUser,
    });
    await sync.refresh();
    expect(setUser).toHaveBeenCalledWith({ id: "acc-123" });
  });

  it("Remove duplication when the id does not change, do not repeat setUser", async () => {
    const setUser = vi.fn();
    const sync = createArmsUserIdentitySync({
      loadUserId: async () => "acc-123",
      deviceMid: DEVICE_MID,
      setUser,
    });
    await sync.refresh();
    await sync.refresh();
    expect(setUser).toHaveBeenCalledTimes(1);
  });

  it("Log in and log out, backfill device_mid and write again", async () => {
    const setUser = vi.fn();
    let current = "acc-123";
    const sync = createArmsUserIdentitySync({
      loadUserId: async () => current,
      deviceMid: DEVICE_MID,
      setUser,
    });
    await sync.refresh();
    current = "";
    await sync.refresh();
    expect(setUser).toHaveBeenCalledTimes(2);
    expect(setUser).toHaveBeenLastCalledWith({ id: DEVICE_MID });
  });

  it("When loadUserId throws an error, it will be treated as not logged in, and device_mid will be dropped without throwing", async () => {
    const setUser = vi.fn();
    const sync = createArmsUserIdentitySync({
      loadUserId: async () => {
        throw new Error("cred read failed");
      },
      deviceMid: DEVICE_MID,
      setUser,
    });
    await expect(sync.refresh()).resolves.toBeUndefined();
    expect(setUser).toHaveBeenCalledWith({ id: DEVICE_MID });
  });

  it("Concurrent refresh does not write back the old value (the last value takes effect)", async () => {
    const setUser = vi.fn();
    const values = ["acc-1", "acc-2"];
    let i = 0;
    const sync = createArmsUserIdentitySync({
      loadUserId: async () => {
        const v = values[i] ?? "acc-2";
        i += 1;
        await new Promise((r) => setTimeout(r, v === "acc-1" ? 20 : 0));
        return v;
      },
      deviceMid: DEVICE_MID,
      setUser,
    });
    await Promise.all([sync.refresh(), sync.refresh()]);
    //The last written user.id must be acc-2 (last time) and cannot be overwritten by the slow acc-1
    const lastCall = setUser.mock.calls.at(-1);
    expect(lastCall?.[0]).toEqual({ id: "acc-2" });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run packages/desktop/test/armsUserIdentity.test.ts`
Expected: FAIL — Unable to resolve `../src/main/armsUserIdentity.js` / `createArmsUserIdentitySync is not a function`.

- [ ] **Step 3: Write minimal implementation**

Create `packages/desktop/src/main/armsUserIdentity.ts`:

```typescript
export interface ArmsUserIdentitySyncDeps {
  /** Read the current login account id; return an empty string if not logged in */
  loadUserId: () => Promise<string>;
  /** The device dimension id used when not logged in */
  deviceMid: string;
  /** Write ARMS user configuration (default packaging armsRum.setConfig("user", ...)) */
  setUser: (user: { id: string }) => void;
}

export interface ArmsUserIdentitySync {
  /** Parse the user.id that should be reported currently and write it to ARMS when it changes (with duplication removed, concurrent and last effective) */
  refresh: () => Promise<void>;
}

/**
 * Main process ARMS RUM user identity synchronization: login account id takes priority, device_mid is backfilled when not logged in.
 * Injected dependencies facilitate single testing; concurrent refresh is based on the "last parsed value" to avoid slow requests from writing back old values.
 */
export function createArmsUserIdentitySync(deps: ArmsUserIdentitySyncDeps): ArmsUserIdentitySync {
  let lastWrittenId: string | null = null;
  // Concurrency serial number: refresh After the parsing is completed, only the "latest one" is allowed to be written.
  let latestTicket = 0;

  async function refresh(): Promise<void> {
    const ticket = ++latestTicket;
    let resolvedId: string;
    try {
      resolvedId = (await deps.loadUserId()) || deps.deviceMid;
    } catch {
      // Failure to read credentials is handled as not logged in, ensuring user.id is always non-empty
      resolvedId = deps.deviceMid;
    }

    // A later refresh has been initiated, so abandon this write to prevent the old value from overwriting the new value.
    if (ticket !== latestTicket) {
      return;
    }
    if (resolvedId === lastWrittenId) {
      return;
    }
    lastWrittenId = resolvedId;
    deps.setUser({ id: resolvedId });
  }

  return { refresh };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run packages/desktop/test/armsUserIdentity.test.ts`
Expected: PASS (all 6 use cases passed).

- [ ] **Step 5: Commit**

```bash
git add packages/desktop/src/main/armsUserIdentity.ts packages/desktop/test/armsUserIdentity.test.ts
git commit -m "feat(desktop): armsUserIdentity parses and deduplicates ARMS user.id"
```

---

### Task 2: index.ts wiring (first time + focus)

**Files:**

- Modify: `packages/desktop/src/main/index.ts` (import area; construct sync after `deviceMid` is defined; append refresh in `syncAppTelemetryInteractiveState`; first refresh after `await armsInitPromise`)

**Interfaces:**

- Consumes: `createArmsUserIdentitySync` of Task 1; existing `createTelemetryUserIdLoader(appTelemetryCredentialService)`, `deviceMid`, `armsRum` (`appARMSBootstrap` uses the `@arms/rum-electron` default export).
- Produces: Module-level `armsUserIdentitySync` (called by Task 3 in IPC callback bypass).

- [ ] **Step 1: Confirm the availability of armsRum in index.ts**

Run: `grep -nE "^import armsRum|from \"@arms/rum-electron\"" packages/desktop/src/main/index.ts`
Expected: If there is no output, index.ts has not directly imported armsRum, and you need to add `import armsRum from "@arms/rum-electron";` in Step 2 (default export, consistent with `appARMSBootstrap.ts:1`).

- [ ] **Step 2: Add import and construct sync**

Add in the import area at the top of `packages/desktop/src/main/index.ts` (if Step 1 shows that armsRum import already exists, skip this line):

```typescript
import armsRum from "@arms/rum-electron";
import { createArmsUserIdentitySync } from "./armsUserIdentity.js";
```

Added after `const deviceMid = createHash(...).slice(0, 32);` (about `index.ts:353-356`):

```typescript
const armsUserIdentitySync = createArmsUserIdentitySync({
  loadUserId: createTelemetryUserIdLoader(appTelemetryCredentialService),
  deviceMid,
  setUser: (user) => armsRum.setConfig("user", user),
});
```

- [ ] **Step 3: Add bottom refresh in focus handler**

Change `syncAppTelemetryInteractiveState` (`index.ts:241-247`) to:

```typescript
function syncAppTelemetryInteractiveState(): void {
  appTelemetryRuntime.setInteractive(
    BrowserWindow.getAllWindows().some(
      (win) => !win.isDestroyed() && win.isVisible() && win.isFocused(),
    ),
  );
  // Logout/number switching occurs in the host sub-process, and there is no immediate signal in the main process; ARMS user.id is refreshed when the window is focused.
  void armsUserIdentitySync.refresh();
}
```

- [ ] **Step 4: First refresh after ARMS init**

After `await armsInitPromise;`(`index.ts:1221`) and before `configureDesktopStabilityTelemetry({`) add:

```typescript
// Write user.id for the first time after ARMS init is completed (usually not logged in → drop device_mid)
void armsUserIdentitySync.refresh();
```

- [ ] **Step 5: typecheck**

Run: `cd packages/desktop && pnpm exec tsc -p tsconfig.main.json --noEmit`
(If the tsconfig name does not exist, first use `ls packages/desktop/tsconfig*.json` to select the one that covers `src/main`; desktop main uses the node side tsconfig.)
Expected: No error reported.

- [ ] **Step 6: Commit**

```bash
git add packages/desktop/src/main/index.ts
git commit -m "feat(desktop): synchronize user.id after ARMS init and when the window is focused"
```

---

### Task 3: Login callback instant refresh (IPC bypass)

**Files:**

- Modify: `packages/desktop/src/main/desktopMainIpcRemote.ts` (`registerRemoteIpcHandlers` options adds optional callback; `OAuthCallbackHandled` is triggered within the listener)
- Modify: `packages/desktop/src/main/index.ts` (callback passed in at the calling point)

**Interfaces:**

- Consumes: Task 2's `armsUserIdentitySync.refresh`.
- Produces: `registerRemoteIpcHandlers` options added `onOAuthCallbackHandledSideEffect?: () => void`.

- [ ] **Step 1: Add optional callback to options type**

In the `registerRemoteIpcHandlers(options: { ... })` type of `desktopMainIpcRemote.ts`, add a new line after the `appTelemetryRuntime` field:

```typescript
  /** Additional side effects after OAuth callback processing is completed (such as refreshing ARMS user.id); does not affect the existing runtime process */
  onOAuthCallbackHandledSideEffect?: () => void;
```

- [ ] **Step 2: Trigger side effects within the listener**

Change the `OAuthCallbackHandled` listener (`desktopMainIpcRemote.ts:157-159`) to:

```typescript
ipcMain.on(PlatformChannels.OAuthCallbackHandled, (event) => {
  options.appTelemetryRuntime.onOAuthCallbackHandled({ rendererId: event.sender.id });
  options.onOAuthCallbackHandledSideEffect?.();
});
```

- [ ] **Step 3: Pass in callback at the calling location**

In the `registerRemoteIpcHandlers({ ... })` call (`index.ts:1199`) in `index.ts`, add a new line after `appTelemetryRuntime,`:

```typescript
    onOAuthCallbackHandledSideEffect: () => {
      void armsUserIdentitySync.refresh();
    },
```

- [ ] **Step 4: typecheck**

Run: `cd packages/desktop && pnpm exec tsc -p tsconfig.main.json --noEmit`
Expected: No error reported.

- [ ] **Step 5: Run existing IPC/telemetry related tests to confirm there is no regression**

Run: `pnpm vitest run packages/desktop/test/armsUserIdentity.test.ts packages/desktop/test/desktopNetworkTelemetry.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/desktop/src/main/desktopMainIpcRemote.ts packages/desktop/src/main/index.ts
git commit -m "feat(desktop): Refresh ARMS user.id immediately after the login callback is completed"
```

---

### Task 4: Full verification

**Files:** No changes (only validation).

- [ ] **Step 1: Run single test of new module**

Run: `pnpm vitest run packages/desktop/test/armsUserIdentity.test.ts`
Expected: PASS.

- [ ] **Step 2: desktop main typecheck**

Run: `cd packages/desktop && pnpm exec tsc -p tsconfig.main.json --noEmit`
Expected: No error reported.

- [ ] **Step 3: Root typecheck (confirm that shared types are not destroyed)**

Run: `pnpm typecheck`
Expected: No error reported.

- [ ] **Step 4: (Optional) Smoke instructions**

After dev is started, the ARMS background should be able to see `user.id` = account id for a logged-in session; for a non-logged-in session, it is `device_mid`. No automated assertions, recorded as manual verification items.

---

## Self-Review

**1.Spec coverage：**

- New module `armsUserIdentity.ts` + Duplication → Task 1 ✓
- Three trigger points (after init / focus / login IPC bypass) → Task 2 (init+focus), Task 3 (IPC) ✓
- Backfill device_mid when not logged in, exceptions revealed → Task 1 testing and implementation ✓
- Only change the main process, do not change host/property/renderer/web → Change files only `armsUserIdentity.ts`/`index.ts`/`desktopMainIpcRemote.ts` ✓
- Single test 5 scenarios → Task 1 coverage (including concurrency taking effect at the last time, exceeding the spec but complying with the implemented concurrency constraints) ✓
- Verification (desktop alone tsc + vitest) → Task 4 ✓

**2. Placeholder scan:** No TBD/TODO; the tsconfig name is given to the `ls` fallback confirmation step (Task 2 Step 5), not a placeholder but an explicit branch. armsRum import uses Step 1 grep to decide whether to add a new one, not a placeholder.

**3. Type consistency:** `createArmsUserIdentitySync` / `ArmsUserIdentitySyncDeps` (`loadUserId`/`deviceMid`/`setUser`) / `ArmsUserIdentitySync.refresh` is defined in Task 1, consistent reference in Task 2/3; `onOAuthCallbackHandledSideEffect` is defined in Task 3 Step 1, Step 3 uses, the names are consistent.
