# ARMS RUM user.id Injecting login account number userId - Design

Date: 2026-06-23 Branch: feat/launch-to-input-telemetry

## Background and issues

There are currently two sets of telemetry, user dimensions completely different:

1. **ARMS RUM(`@arms/rum-electron`, electron main process**: `armsRum.init(...)`(`appARMSBootstrap.ts`** Not passed `user`** Renderer's `buildArmsBrowserInitConfig()`(`armsRumShared.ts` Neither did I. And so... ARMS The "user" that you saw backstage was just... SDK Automatically generated** anonymous session**. The only dimension of identity is three. `armsRum.setConfig("properties", { device_mid, ... })`, where `device_mid = sha256(app.getPath("userData")).slice(0, 32)`(`index.ts:353`) -** A value of one device not related to login account number**.

2. ** Self-study telemetry core `@pixcode/shared` / `packages/services` It's... `createTelemetryCore`, run a host subprocess from fork**: with a real account number `userId` The source is `createTelemetryUserIdLoader`(`node.ts:453`) or OAuth `loadUserProfile(activeProvider).id`.

**Conclusion**ARMS There's no account level in the surveillance. userId Only anonymous session + device level `device_mid`. The goal is to get the real number in the second set. `userId` Injection ARMS RUM It's... `user.id`.

## Key structural facts

- ARMS SDK Initialization of the main process** in **electron; Outlook Logout Hook()`oauthService.onProviderLogout`) Host subprocesse** (from **fork)`utilityProcess`) Main process `armsRum` It's not enough to get the subprocess out of the logout.
- But **The main process is owned by itself `appTelemetryCredentialService`**(`index.ts:220`), read directly userId(`createTelemetryUserIdLoader` Based on it), there is no need to cross the process.
- ARMS Electron SDK Support for dynamic updates on running time: `armsRum.setConfig("user", { id })`(README L243-246;`IConfiguration.user?: { id?, name?, tags? }` From `@arms/rum-core` It's... `types/client.d.ts`).
- Main process is passed when init autoInject Take it. `user:{ id: getUserId() }` I'm going to put it in the ender's browser SDK,** only one change of process, i.e. covering the main process + the rendering process is reported** without change renderer/web.

## Design decision-making (matched with users)

- ** Synchronization policy: dynamic sync**. Try to set it up once at init; Login callback completed, and window focus refreshed to reflect login/post/tangular ARMS.
- ** Unlogged in: backfill data_mid**. `userId` ♪ For free time, put ♪ `device_mid` Consider `user.id`, ensures that each article is reported with a non-empty usr dimension (equipment size); Overwrite as real account id after login.

## Programme

### Add module: `packages/desktop/src/main/armsUserIdentity.ts`

Single duties: parsing the "Current Reportable" ARMS user.id* And write it in * SDK Take it heavy.

- `createArmsUserIdentitySync(deps)`, dependent on injection:
  - `loadUserId: () => Promise<string>`(Renewal of existing main process) `createTelemetryUserIdLoader(appTelemetryCredentialService)`)
  - `deviceMid: string`
  - `setUser: (user: { id: string }) => void`(Default Packaging `armsRum.setConfig("user", ...)`. Tests can be injected into stubs.
- Exposure `refresh(): Promise<void>`:
  1. `const userId = (await loadUserId()) || deviceMid;`(empty string backfilling data_mid)
  2. Compared with the id that was last written,** skipping** (avoid every Focus setConfig)
  3. Call on Change `setUser({ id: userId })` Cache
  - Internally do serialization/neglecting superimposes for both ends, avoiding competition to write back old values (simplistic approach: mark in progress + last run).
- Failed to be safe: `loadUserId()` Unlogged (refill data_mid) at error, without throwing up, without prejudice to start.

### Connected (`packages/desktop/src/main/index.ts`)

Main Process Already `await armsInitPromise`(L1221) and then configure three places desktop telemetry. Construct here `armsUserIdentitySync`(`loadUserId` Reuse L229 I'm not sure if I'm going to be able to do this. `deviceMid` Reuse L353):

1. ** First set-up**: `await armsInitPromise` After `void armsUserIdentitySync.refresh()`(At this point, usually no log-in data_mid).
2. **Instant login**: in `desktopMainIpcRemote` It's... `OAuthCallbackHandled` Listening `desktopMainIpcRemote.ts:155`, login login to login to complete the existing callback processing IPC ♪ We're going to be in the air ♪ `refresh()`. Select this place instead of changing it. `appTelemetryRuntime` To reduce the re-facement of public interfaces; The specific method is to inject an option into the module's options `onOAuthCallbackHandled` Bypass or direct insync handle, add to existing handler `void armsUserIdentitySync.refresh()`.
3. **Backside of logout/truck**: already available for ride `app.on("browser-window-focus", syncAppTelemetryInteractiveState)`(`index.ts:249`)—add in this handler `void armsUserIdentitySync.refresh()`. Overwrites the gap in the untimely signal of the main process posted on the host side (renewed by the user returning to the window after posting).

### No change

- host subprocess, self-study telemetry core userId The link is unchanged.
- Three. `setConfig("properties", { device_mid })`(Retain as equipment dimension, and user.id Stay together.
- renderer `armsBrowserInit.ts` / `web` End (%1)user.id I'm sorry. autoInject Autodown.

## Test

Yeah. `armsUserIdentity` Do single measurements, inject stub dependencies, do not rely on real SDK):

- Not Login (in)`loadUserId` Return empty string) `setUser` Copy that. `{ id: deviceMid }`.
- Login `loadUserId` Back `"acc-123"`)→ `setUser` Copy that. `{ id: "acc-123" }`.
- id unchanged twice in a row `setUser` It's only called once (to weigh).
- Login and login (in)id: Account empty) second refresh fill in device_mid and trigger setConfig.
- `loadUserId` Push Unlogged Process (lost data_mid), do not throw out.

No new tests are required for the interface layer (continue the existing telemetry integration path).

## Authentication

- Root `pnpm typecheck` Do not overwrite dsktop Main, as is customary `packages/desktop` Alone. `tsc -p` Validation (see memory: typecheck covers the blind area.
- `pnpm vitest run packages/desktop/test/armsUserIdentity.test.ts`.
