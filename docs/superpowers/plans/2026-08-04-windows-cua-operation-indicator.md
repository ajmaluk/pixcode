# Windows CUA Operation Indicator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After starting the real desktop tool for the first time in Windows native Computer Use turn, the "PixCode is operating the computer" prompt at the top of the screenshot will be displayed without grabbing focus, mouse penetration, or entering the screenshot, and is reliably hidden in the turn/Host/runtime final state.

**Architecture:** `PixCodeAgentService` hands the event to the pure state machine `CuaOperationTurnTracker` after protocol verification, seq normalization and live deduplication; only desktop-local Windows Host reports state transitions through strict Host→Main messages. Desktop Main aggregates active keys by `UtilityProcess source + workspaceKey + sessionId + turnId` and projects the UI as a standalone transparent `BrowserWindow`; state does not enter Renderer, task snapshot, broadcast or mobile replayable links.

**Tech Stack:** TypeScript 6, Zod, Vitest 4, Electron 41 `BrowserWindow`/`screen`, Services `createServiceLogger`, existing Host `utilityProcess` postMessage.

## Global Constraints

- Only Windows desktop-local creates the top prompt; macOS, Linux, remote workspace, server, and normal Web do not create it.
- Mobile `/remote` allows physical Windows screen prompts to be displayed when reusing the same desktop-local Host, but does not add mobile UI or replayable events.
- The tool identity only accepts canonical `mcp__computer-use__*` and official namespaced `mcp__plugin_pixcode-cua_computer-use__*`, and does not add a `computer_use` link.
- `workspaceKey = workspaceIdentity?.trim() || workspacePath`; path IO/display continues to use `workspacePath`.
- `wait` and `request_access` are not activated; `stop_computer_control` clears the current session immediately.
- Single tool result/error is not hidden; `turn.completed`, `turn.failed`, `session.closed`, runtime/workspace dispose, Host exit, app quit are closed.
- The floating layer must have `focusable: false`, `skipTaskbar: true`, `setIgnoreMouseEvents(true)`, `setContentProtection(true)`.
- Do not modify `pixcode-cua` broker/native wire protocol, and do not add new dependencies.
- When adding/modifying behaviors, first observe failed tests, then write the minimum implementation; finally execute `pnpm typecheck` and `pnpm lint`.

---

## File Structure

- Create `packages/services/src/pixcode-agent/cuaOperationTurnTracker.ts`: pure turn/session/workspace state machine and reporter type.
- Create `packages/services/test/cuaOperationTurnTracker.test.ts`: tracker's canonical tool, idempotent, final state and isolation tests.
- Modify `packages/services/src/pixcode-agent/pixcodeAgentService.ts`: Connect to tracker after live deduplication and clean up at runtime/dispose boundary.
- Modify `packages/services/test/pixcodeAgentService.test.ts`: real notification → deduplication → reporter integration test.
- Modify `packages/services/src/node.ts`: Expose reporter injection point and only allow `desktop-local` authority to access.
- Modify `packages/services/test/cuaPermissionBrokerProductAgentEnv.test.ts`: authority gate test.
- Modify `packages/shared/src/channels.ts`: Added Host response type constant.
- Modify `packages/shared/src/validation.ts`: Added strict `cua-operation-state` schema and exported types.
- Modify `packages/shared/test/validation.test.ts`: Host payload to accept/reject testing.
- Modify `packages/desktop/src/host/index.ts`: Windows local Host reporter → parentPort.
- Modify `packages/desktop/src/main/desktopHostProcess.ts`: forward the status after verification and clean up the source after child exit.
- Create `packages/desktop/src/main/windowsCuaOperationIndicator.ts`: source aggregation, window lifecycle, positioning, copywriting and animation.
- Create `packages/desktop/test/windowsCuaOperationIndicator.test.ts`: window properties, aggregation, DPI/display, locale, hide/recreate tests.
- Modify `packages/desktop/test/desktopHostProcess.test.ts`: Host message routing/exit cleanup test.
- Modify `packages/desktop/src/main/index.ts`: instantiate indicator, two Host spawn entrance wiring, locale/app quit synchronization.
- Modify `apps/dev-docs/src/data/productCapabilityMap.ts`: Mark Windows turn-level indicator as current capability and add local Host status edge.
- Modify `apps/dev-docs/test/capabilityMapOfficeComputerUse.test.ts`: capability map anti-drift test.
- Modify `docs/product-capability-map-office-computer-use.md`: Update Windows current fact, state owner and link map.

---

### Task 1: Strict Host→Main State Contract

**Files:**

- Modify: `packages/shared/src/channels.ts`
- Modify: `packages/shared/src/validation.ts`
- Test: `packages/shared/test/validation.test.ts`

**Interfaces:**

- Produces: `HostResponseTypes.CuaOperationState`
- Produces: `hostCuaOperationStateResponseSchema`
- Produces: `HostCuaOperationStateResponse`

- [ ] **Step 1: Write the failing schema tests**

Add one acceptance test and a table of invalid payloads:

```ts
it("accepts a strict CUA operation state payload", () => {
  expect(
    hostResponseMessageSchema.safeParse({
      type: HostResponseTypes.CuaOperationState,
      active: true,
      sessionId: "sess-1",
      turnId: "turn-1",
      workspacePath: "C:\\repo",
      workspaceIdentity: "local:test",
    }).success,
  ).toBe(true);
});

it.each([{ active: "true" }, { sessionId: "" }, { turnId: "" }, { workspacePath: "" }])(
  "rejects invalid CUA operation state payload %#",
  (override) => {
    expect(
      hostResponseMessageSchema.safeParse({
        type: "cua-operation-state",
        active: true,
        sessionId: "sess-1",
        turnId: "turn-1",
        workspacePath: "C:\\repo",
        ...override,
      }).success,
    ).toBe(false);
  },
);
```

- [ ] **Step 2: Run RED**

Run: `pnpm exec vitest run packages/shared/test/validation.test.ts`

Expected: FAIL because `HostResponseTypes.CuaOperationState` and the discriminated-union member do not exist.

- [ ] **Step 3: Add the minimal strict contract**

Add the response constant and schema:

```ts
CuaOperationState: "cua-operation-state",

export const hostCuaOperationStateResponseSchema = z.object({
  type: z.literal("cua-operation-state"),
  active: z.boolean(),
  sessionId: nonEmptyStringSchema,
  turnId: nonEmptyStringSchema,
  workspacePath: nonEmptyStringSchema,
  workspaceIdentity: nonEmptyStringSchema.optional(),
});

export type HostCuaOperationStateResponse = z.infer<
  typeof hostCuaOperationStateResponseSchema
>;
```

Insert the schema into `hostResponseMessageSchema`.

- [ ] **Step 4: Run GREEN**

Run: `pnpm exec vitest run packages/shared/test/validation.test.ts`

Expected: PASS.

---

### Task 2: Turn-Level CUA Tracker and Services Wiring

**Files:**

- Create: `packages/services/src/pixcode-agent/cuaOperationTurnTracker.ts`
- Create: `packages/services/test/cuaOperationTurnTracker.test.ts`
- Modify: `packages/services/src/pixcode-agent/pixcodeAgentService.ts`
- Modify: `packages/services/test/pixcodeAgentService.test.ts`
- Modify: `packages/services/src/node.ts`
- Modify: `packages/services/test/cuaPermissionBrokerProductAgentEnv.test.ts`

**Interfaces:**

- Consumes: `PixCodeSessionEvent`, `PixCodeAgentWorkspaceTarget`, `resolveWorkspaceKey`
- Produces: `CuaOperationState`, `CuaOperationStateReporter`, `CuaOperationTurnTracker`
- Produces: `createCuaOperationTurnTracker({ reporter })`
- Produces: `shouldEnableCuaOperationStateReporter({ serviceAuthorityMode, hasReporter })`

- [ ] **Step 1: Write failing tracker behavior tests**

Use a real tracker with an array reporter and protocol-valid event fixtures. Cover these separate assertions:

```ts
tracker.accept(workspace, turnStarted("turn-1"));
tracker.accept(workspace, toolScheduled("turn-1", "call-1", "mcp__computer-use__left_click"));
tracker.accept(workspace, toolStarted("turn-1", "call-1"));
expect(states).toEqual([{ active: true, sessionId: "sess-1", turnId: "turn-1", workspacePath }]);

tracker.accept(workspace, toolResult("turn-1", "call-1"));
expect(states).toHaveLength(1);
tracker.accept(workspace, turnCompleted("turn-1"));
expect(states.at(-1)).toMatchObject({ active: false, turnId: "turn-1" });
```

Also test started-with-toolName fallback, duplicate CUA started, namespaced official tool, underscore rejection, ordinary MCP rejection, `wait`/`request_access`, `stop_computer_control`, new-turn replacement, failed/session.closed, missing turnId, workspaceIdentity isolation, `clearWorkspaceKey`, and `clearAll`.

- [ ] **Step 2: Run tracker RED**

Run: `pnpm exec vitest run packages/services/test/cuaOperationTurnTracker.test.ts`

Expected: FAIL because the tracker module does not exist.

- [ ] **Step 3: Implement the minimal tracker**

Implement the public API:

```ts
export interface CuaOperationState {
  active: boolean;
  sessionId: string;
  turnId: string;
  workspacePath: string;
  workspaceIdentity?: string;
}

export interface CuaOperationStateReporter {
  onStateChanged(event: CuaOperationState): void;
}

export interface CuaOperationTurnTracker {
  accept(workspace: PixCodeAgentWorkspaceTarget, event: PixCodeSessionEvent): void;
  clearWorkspaceKey(workspaceKey: string): void;
  clearAll(): void;
}
```

The tracker stores current turn per workspace/session, scheduled tool names per tool call, and active turn records. It reports only state transitions. Tool matching is exact-prefix based:

```ts
const prefixes = ["mcp__computer-use__", "mcp__plugin_pixcode-cua_computer-use__"] as const;
```

`wait` and `request_access` return without activation; `stop_computer_control` clears the session. Terminal and clear methods emit inactive before deleting records. Add Chinese comments explaining that tool results cannot end a turn and why underscore aliases are deliberately excluded.

- [ ] **Step 4: Run tracker GREEN**

Run: `pnpm exec vitest run packages/services/test/cuaOperationTurnTracker.test.ts`

Expected: PASS.

- [ ] **Step 5: Write failing authority and integration tests**

Add table assertions for:

```ts
expect(
  shouldEnableCuaOperationStateReporter({
    serviceAuthorityMode: "desktop-local",
    hasReporter: true,
  }),
).toBe(true);
expect(
  shouldEnableCuaOperationStateReporter({
    serviceAuthorityMode: "desktop-attached-remote",
    hasReporter: true,
  }),
).toBe(false);
expect(
  shouldEnableCuaOperationStateReporter({
    serviceAuthorityMode: "standalone-server",
    hasReporter: true,
  }),
).toBe(false);
```

In `pixcodeAgentService.test.ts`, inject a reporter into the service fixture, deliver protocol notifications, and assert the reporter receives active then inactive only after live dedup. If the fixture cost makes this test process-isolated, keep it in the existing `pixcodeAgentService.test.ts` project rather than mocking the tracker.

- [ ] **Step 6: Run integration RED**

Run: `pnpm exec vitest run packages/services/test/cuaPermissionBrokerProductAgentEnv.test.ts packages/services/test/pixcodeAgentService.test.ts`

Expected: FAIL because authority gate/options/wiring do not exist.

- [ ] **Step 7: Wire tracker after validation and live dedup**

Extend `CreatePixCodeAgentServiceOptions` and `createLocalServices` options with `cuaOperationStateReporter?: CuaOperationStateReporter`. Create the tracker only when the node authority helper returns true, pass it into `createPixCodeAgentService`, and call it immediately after `shouldDeliverLiveSessionEvent` succeeds:

```ts
cuaOperationTurnTracker?.accept(workspace, normalizedEvent);
emitSessionEvent(workspace, normalizedEvent.sessionId, {
  type: "session.event",
  event: normalizedEvent,
});
```

Clear by `workspaceKey` from `processManager.onRuntimeRestarted` and `disposeWorkspace`; call `clearAll()` from `disposeLocalState`. Use `createServiceLogger("cua-operation-turn")`: per-event diagnostics are `debug`, state transitions are `info`.

- [ ] **Step 8: Run integration GREEN**

Run: `pnpm exec vitest run packages/services/test/cuaOperationTurnTracker.test.ts packages/services/test/cuaPermissionBrokerProductAgentEnv.test.ts packages/services/test/pixcodeAgentService.test.ts`

Expected: PASS.

---

### Task 3: Windows Host Reporting and Main Routing

**Files:**

- Modify: `packages/desktop/src/host/index.ts`
- Modify: `packages/desktop/src/main/desktopHostProcess.ts`
- Modify: `packages/desktop/test/desktopHostProcess.test.ts`

**Interfaces:**

- Consumes: `HostResponseTypes.CuaOperationState`, `HostCuaOperationStateResponse`
- Produces dependency callbacks:

```ts
onCuaOperationStateChanged?: (
  source: ElectronUtilityProcess,
  event: HostCuaOperationStateResponse,
) => void;
onCuaOperationStateSourceExited?: (source: ElectronUtilityProcess) => void;
```

- [ ] **Step 1: Write failing routing tests**

Mock `utilityProcess.fork()` with `MockUtilityProcess`, call `spawnHostProcess`, emit a valid `cua-operation-state` message, and assert the callback receives the exact child source and payload. Emit child `exit` and assert `onCuaOperationStateSourceExited(child)` once. Emit an invalid payload and assert no callback.

- [ ] **Step 2: Run routing RED**

Run: `pnpm exec vitest run packages/desktop/test/desktopHostProcess.test.ts`

Expected: FAIL because callback dependencies and response branch do not exist.

- [ ] **Step 3: Add reporter and routing**

In Host define a reporter satisfying the `createLocalServices` option and post:

```ts
parentPort?.postMessage({
  type: HostResponseTypes.CuaOperationState,
  ...event,
});
```

Pass it only inside `InitLocal` and only when `process.platform === "win32"`. In Main, after Zod validation, route the message with the child as source. In the existing child `exit` handler, call source cleanup before deleting maps. Add Chinese comments explaining why main does not parse session events and why Host exit is an authoritative fail-hidden boundary.

- [ ] **Step 4: Run routing GREEN**

Run: `pnpm exec vitest run packages/desktop/test/desktopHostProcess.test.ts`

Expected: PASS.

---

### Task 4: Native Windows Indicator Window

**Files:**

- Create: `packages/desktop/src/main/windowsCuaOperationIndicator.ts`
- Create: `packages/desktop/test/windowsCuaOperationIndicator.test.ts`

**Interfaces:**

- Consumes: `HostCuaOperationStateResponse`, `Locale`, Electron `BrowserWindow` and `screen`
- Produces:

```ts
export interface WindowsCuaOperationIndicator {
  handleState(source: object, event: HostCuaOperationStateResponse): void;
  clearSource(source: object): void;
  refreshContent(): void;
  dispose(): void;
}

export interface WindowsCuaOperationIndicatorWindow {
  readonly webContents: Pick<BrowserWindow["webContents"], "executeJavaScript">;
  destroy(): void;
  hide(): void;
  isDestroyed(): boolean;
  loadURL(url: string): Promise<void>;
  on(event: "closed", listener: () => void): this;
  setBounds(bounds: Rectangle): void;
  setContentProtection(enable: boolean): void;
  setIgnoreMouseEvents(ignore: boolean): void;
  showInactive(): void;
}

export function createWindowsCuaOperationIndicator(options: {
  platform?: NodeJS.Platform;
  getLocale: () => Locale;
  logger: { warn(...args: unknown[]): void; debug(...args: unknown[]): void };
  createWindow?: (options: BrowserWindowConstructorOptions) => WindowsCuaOperationIndicatorWindow;
  getCursorScreenPoint?: () => Point;
  getDisplayNearestPoint?: (point: Point) => Pick<Display, "workArea">;
  schedule?: (callback: () => void, delayMs: number) => ReturnType<typeof setTimeout>;
  cancelSchedule?: (timer: ReturnType<typeof setTimeout>) => void;
}): WindowsCuaOperationIndicator;
```

- [ ] **Step 1: Write failing indicator tests**

Use injected fake window/screen dependencies and fake timers. Assert separately:

1. non-Windows is a no-op;
2. first active creates with `alwaysOnTop`, `focusable: false`, `frame: false`, `resizable: false`, `show: false`, `skipTaskbar: true`, `transparent: true`;
3. creation calls `setIgnoreMouseEvents(true)` and `setContentProtection(true)`;
4. repeated active is idempotent;
5. two sources/turns remain visible until the final inactive/clearSource;
6. position is `workArea.x + (workArea.width - width) / 2`, `workArea.y + 12`;
7. zh-CN and en-US render exact approved copy;
8. inactive executes exit state, waits 120ms, then hides;
9. active during exit cancels hide;
10. unexpected `closed` schedules one reconcile when active;
11. `loadURL` failure only warns and never throws into CUA state handling;
12. `dispose` destroys and prevents recreation.

- [ ] **Step 2: Run indicator RED**

Run: `pnpm exec vitest run packages/desktop/test/windowsCuaOperationIndicator.test.ts`

Expected: FAIL because the indicator module does not exist.

- [ ] **Step 3: Implement minimal window projection**

Create one lazy `BrowserWindow`. The generated data URL contains a CSP, semantic light/dark colors through `prefers-color-scheme`, 40px compact pill, three-dot animation, 140ms enter/120ms exit, and `prefers-reduced-motion`. Use a base64 data URL so Chinese copy and CSP do not depend on URL escaping.

The active key is:

```ts
const workspaceKey = event.workspaceIdentity?.trim() || event.workspacePath;
const turnKey = `${workspaceKey}\0${event.sessionId}\0${event.turnId}`;
```

Store it under the source object. `showInactive()` is called only after `loadURL()` resolves and the aggregate set is still non-empty. Failures log `warn` and never reject into CUA execution. `clearSource` removes all keys for that child. `closed` preserves aggregate state and schedules one reconcile. `setContentProtection(true)` is mandatory to exclude Windows capture.

- [ ] **Step 4: Run indicator GREEN**

Run: `pnpm exec vitest run packages/desktop/test/windowsCuaOperationIndicator.test.ts`

Expected: PASS.

---

### Task 5: Main Composition, Locale/App Quit, and Capability Truth

**Files:**

- Modify: `packages/desktop/src/main/index.ts`
- Modify: `apps/dev-docs/src/data/productCapabilityMap.ts`
- Modify: `apps/dev-docs/test/capabilityMapOfficeComputerUse.test.ts`
- Modify: `docs/product-capability-map-office-computer-use.md`

**Interfaces:**

- Consumes: `createWindowsCuaOperationIndicator`
- Connects both `spawnHostProcess` dependency sites to the same singleton.

- [ ] **Step 1: Write failing capability graph assertions**

Assert the `computer-use-task-ux` node scope contains `Windows top turn Level operation tips`, owner is `Desktop Main native projection + Renderer tool projection`, and a state edge exists from `local-host` to `computer-use-task-ux` labelled `Windows CUA turn state`.

- [ ] **Step 2: Run capability RED**

Run: `pnpm exec vitest run apps/dev-docs/test/capabilityMapOfficeComputerUse.test.ts`

Expected: FAIL because node/edge still describe only generic tool projection.

- [ ] **Step 3: Compose Main and update docs**

Instantiate once beside the Host maps:

```ts
const windowsCuaOperationIndicator = createWindowsCuaOperationIndicator({
  platform: process.platform,
  getLocale: () => currentApplicationLocale,
  logger,
});
```

At both Host spawn dependency objects wire `handleState` and `clearSource`. In `applyApplicationLocale`, call `refreshContent()` after updating locale. At the beginning of `prepareAppQuit`, call `dispose()` so the prompt disappears before waiting for Host cleanup.

Update the capability node/edge and current-fact document. Preserve the statement that pause/takeover/live video remain planned, and document this exact state chain:

```text
validated live session event
        -> desktop-local Host turn tracker
        -> strict Host→Main cua-operation-state
        -> capture-excluded Windows BrowserWindow
```

- [ ] **Step 4: Run composed focused suite**

Run:

```powershell
pnpm exec vitest run packages/shared/test/validation.test.ts packages/services/test/cuaOperationTurnTracker.test.ts packages/services/test/cuaPermissionBrokerProductAgentEnv.test.ts packages/services/test/pixcodeAgentService.test.ts packages/desktop/test/desktopHostProcess.test.ts packages/desktop/test/windowsCuaOperationIndicator.test.ts apps/dev-docs/test/capabilityMapOfficeComputerUse.test.ts
```

Expected: PASS with zero failed tests and no unhandled errors.

---

### Task 6: Repository Verification and Commit

**Files:**

- Review all paths listed above.

- [ ] **Step 1: Run formatting/diff hygiene checks**

Run: `git diff --check`

Expected: exit 0.

- [ ] **Step 2: Run affected unit tests**

Run: `pnpm test:unit:affected`

Expected: exit 0. If a pre-existing unrelated Windows baseline fails, record exact file/test names; any new CUA/shared/desktop/dev-docs failure blocks completion.

- [ ] **Step 3: Run required typecheck**

Run: `pnpm typecheck`

Expected: exit 0.

- [ ] **Step 4: Run required lint**

Run: `pnpm lint`

Expected: exit 0.

- [ ] **Step 5: Review final diff against spec**

Run:

```powershell
git status --short
git diff --stat
git diff -- packages/shared packages/services packages/desktop apps/dev-docs docs/product-capability-map-office-computer-use.md
```

Confirm every acceptance criterion in `docs/superpowers/specs/2026-08-04-windows-cua-operation-indicator-design.md` has code or test evidence, and confirm no `computer_use` producer/detector was added.

- [ ] **Step 6: Commit implementation**

Run:

```powershell
git add -- packages/shared packages/services packages/desktop apps/dev-docs docs/product-capability-map-office-computer-use.md docs/superpowers/plans/2026-08-04-windows-cua-operation-indicator.md
git diff --cached --check
git commit -m "feat(cua): show Windows operation indicator"
```

Expected: one Conventional Commit, no push.
