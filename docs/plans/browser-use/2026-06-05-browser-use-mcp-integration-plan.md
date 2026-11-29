# Browser Use MCP Integration Implementation Plan

> ** State: historical planning, not achieved. ** Proposed in this paper `automationSurface` / `browser_use` The module does not exist in the current branch, and cannot be used to judge the current browser automation capability. Current product CUA I'll see you at the line of authority. [PixCode CUA Permission Broker](../../cua-permission-broker/pixcode-cua-permission-broker.md).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers: executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Jean pixcode-cli The internal model can be internalized after access to the controlled switch. `browser_use` session-injected MCP Operation z-code Desktop Internal Browser and Future iOS Simulator, Android Emulator, etc. session/instance Management structure.

**Architecture:** Inlined session-injected MCP, instead of ordinary plugin. Host/service Layer Press PixCode task/session Create `AutomationSurfaceSession` Injection as required per-session loopback HTTP MCP; Desktopmain only load Electron WebContents/platform I'm in charge of this, provider. retained/visible View rendering. `browser` It's the first one. `AutomationSurfaceProvider` The future `ios-simulator`,`android-emulator` Only add a new projectr with a tool adapter, without redoing session management.

**Tech Stack:** TypeScript, Electron webview, React, Zustand, zod, PixCode Protocol, host/main postMessage bridge, pixcode-cli HTTP MCP transport, Vitest, WebdriverIO/Electron e2e.

---

## Design identified

1. `browser_use` It's built-in. session-injected MCP, but must have a switch:
   - `AppSettings.automationSurface.browserUse.enabled` Controls for new/recovered PixCode Session Injecting Inner MCP.
   - `AppSettings.automationSurface.browserUse.autoOpenOnToolCall` Control whether tool call automatically displays the corresponding view to side pane.
   - Initial Rollout Default `enabled=false`,`autoOpenOnToolCall=true`; Development/test available `PIXCODE_BROWSER_USE_MCP=1` Force open, use it. `PIXCODE_BROWSER_USE_MCP=0` Forced closure.
   - Do not start on close MCP HTTP Server, without creating an entry, without exposure `browser_use` tool.

2. The cross-session management must be universalized:
   - One. PixCode task/session For one. `AutomationSurfaceSession`.
   - One. `AutomationSurfaceSession` You can hang more than one. `AutomationSurfaceInstance`, only hang up for now `kind="browser"` We can hang up in the future. `kind="ios-simulator"` / `kind="android-emulator"`.
   - Isolation, key must contain `workspaceKey = workspaceIdentity?.trim() || workspacePath`,`taskId/sessionId`,`surface kind` and `instanceId`, cannot re-use the current human Browner workspace level side pane memory.

3. z-ai-pc The direction may be relocated but cannot be replicated:
   - Moveable: per-session HTTP MCP, runtime Map pipe session, partition/lastUrl Press session durability, renderer automatically open and execute attach webview, best preload DOM Operation.
   - Need for improvement: take out the whole picture `registerBrowserRuntime` Style, read z-code DI;`BrowserRuntime` Raise to Universal `AutomationSurfaceRuntime`;`active/visible` You can't just press naked. sessionID♪ Gotta workspace education, ♪clientMode; Electron preload has to be qualified as a party; mobile `/remote` Only attach, available host/runtime Can't start on your own.

## Key borders

- `Main` Only platform scheduling: Window Focus, WebContents attach, Webview preload release, screenshot and provider company dispatch. It doesn't have it. PixCode task/session, stream, queue, snapshot state of business.
- `Host/services` "Automation session review, future policy, MCP server life cycle, summary of powers, workspace segregation and PixCode Protocol MCP Injecting.
- `UI` No direct call to Repo, no direct contact with Electron WebContents; UI Passed `IPlatformService`/preload Bridge rendering retained view, attach webview, subscription platform event.
- Desktop Maintain `desktop-continuous` (a) Main links; mobile `/remote` Hold `web-remote-replayable`, only through shared-host Attachment already has a host using desktop, not starting independent browser/simulator runtime.
- Log to comply with existing norms: UI used `packages/ui/src/logger.ts`; Use the service `createServiceLogger(scope)`; HF command/event It's for trace. `debug` Life cycle/switch decision-making `info`.
- UI must read before changing `DESIGN.md`; All new UI files must go i18n, compatible with light/dark themes and desktop/cell phone layout.
- Individual Committee; Eventually, it has to be implemented. `pnpm typecheck` and `pnpm lint`.

## Current facts

- z-code Human Browner sidepane: `packages/ui/src/EmbeddedBrowserPane.tsx` + `packages/ui/src/EmbeddedBrowserPaneParts.tsx`.
- Browner side pane memory is currently a workspace level shared, not suitable for direct load task/session-scoped automation instance.
- `packages/desktop/src/main/desktopWindowChrome.ts` Currently delete all Webview preload and enforce Sandbox; But I'm not sure I'm going to do it. partition-scoped Exception.
- PixCode app/server create/resume Schema is not fully connected. UI/host Injecting. MCP servers.
- z-ai-pc The Browner Runtime proves that direction is possible: `BrowserRuntime` Each method belt of interface `sessionID` Inside, desktop runtime `Map<string, BrowserSession>`, MCP Yes, sir. per-session loopback HTTP.
- Browner Use cannot press normal. MCP plugin processing: needs to be done on current session/turn Filter backend, and put session/turn I'm going to have to go to the hospital, and I'm going to have to go to the hospital. UI webview press conversation/tab Reservations.

## Documentation job charts

### Shared Contracts

- Create: `packages/shared/src/automationSurface.ts`
  - Definitions `AutomationSurfaceKind`,`AutomationSurfaceSessionRef`,`AutomationSurfaceInstanceRef`, event, command/result, feature policy schema.
- Create: `packages/shared/src/browserUse.ts`
  - Definitions `browser_use` MCP server/tool Constant, Browner tool input/result schema, browser-specific DOM Snapshot type.
- Modify: `packages/shared/src/protocol.ts`
  - `AppSettings` Increase `automationSurface.browserUse.enabled` and `autoOpenOnToolCall`.
- Modify: `packages/shared/src/validationAppSettings.ts`
  - Add Settings schema/patch Schema, default close injection.
- Modify: `packages/shared/src/pixcode-protocol/index.ts`
  - `pixcodeSessionCreateParamsSchema` / `pixcodeSessionResumeParamsSchema` Add Optional `mcpServers`.
- Modify: `packages/shared/src/mcp.ts`
  - Exposure HTTP MCP I'll take care of it. PixCode Protocol runtime verification.
- Modify: `packages/shared/src/channels.ts`
  - Increase renderer/main Photo courtesy channels and host/main automation request/response message types.
- Modify: `packages/shared/src/platform.ts`
  - Yes. `IPlatformService` Add automation surface plain API.
- Modify: `packages/shared/src/index.ts`
  - Export new shared type.

### Services / Host

- Create: `packages/services/src/automation-surface/automationSurface.ts`
  - Definitions `IAutomationSurfaceService` descriptor.
- Create: `packages/services/src/automation-surface/automationSurfaceService.ts`
  - Management session/instance registry, feature policy, MCP server lifecycle, host/main Bridge call.
- Create: `packages/services/src/automation-surface/automationSurfaceFeaturePolicy.ts`
  - Merge env, settings, platform capacity, output injected or not auto-open.
- Create: `packages/services/src/automation-surface/automationSurfaceMcpServer.ts`
  - per-session loopback HTTP MCP I'm sorry, I'm sorry. JSON-RPC, timeout, dispose.
- Create: `packages/services/src/automation-surface/browserUseTool.ts`
  - `browser_use.browser` tool adapter, parsing parameters, application privileges, call `AutomationSurfaceService.executeBrowserCommand()`.
- Create: `packages/services/src/automation-surface/automationSurfaceHostBridge.ts`
  - I'm sorry, host process passed `parentPort` Send platform request, and wait requestId Corresponds to resonese.
- Modify: `packages/services/src/node.ts`
  - Registration `IAutomationSurfaceService`Take it. `parentPort` Injection of host Bridge; remote/web Unsuppleted returns disabled policy.
- Modify: `packages/services/src/accessor.ts`
  - Exposure `automationSurfaceService`.
- Modify: `packages/services/src/index.ts`
  - Export service practice and type.
- Modify: `packages/services/src/pixcode-agent/pixcodeTaskServiceAdapter.ts`
  - create/resume Press ahead policy to prepare for internalization MCP ♪ Servers, along with ♪ PixCode Protocol params injection.
- Modify: `packages/services/src/session/pixcodeTaskService.ts`
  - Hold `mcpServers?: PixCodeAgentMcpServer[]` control, and add the comment in Chinese MCP Only injected by host.

### pixcode-cli Runtime

- Modify: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/server-operations.ts`
  - Received `mcpServers` , and merge runtimeConfig.
- Modify: `apps/pixcode-cli/packages/bootstrap/src/app/runtime-config.ts`
  - MCP The merge order is fixed to `plugin/config < explicit injected` Make sure it's built-in. per-session Server priority.
- Test: `apps/pixcode-cli/packages/bootstrap/tests/pixcode-protocol-session-mcp.test.ts`
  - Overwrite create/resume Injection HTTP MCP.

### Desktop Main / Platform

- Create: `packages/desktop/src/main/automationSurface/runtime.ts`
  - General runtime, press `surfaceSessionId` / `instanceId` It's like a "active," "visible," "provider dispatch."
- Create: `packages/desktop/src/main/automationSurface/browser/browserProvider.ts`
  - Browner program: managing parties, WebContents attach, navigation, screenshot, DOM command.
- Create: `packages/desktop/src/main/automationSurface/browser/browserSession.ts`
  - Single Browner status, migration z-ai-pc `BrowserSession` Ideas.
- Create: `packages/desktop/src/main/automationSurface/browser/browserStore.ts`
  - Press instance to last partition/lastUrl.
- Create: `packages/desktop/src/main/automationSurface/browser/guestChannel.ts`
  - main <-> webview guest preload request/reply.
- Create: `packages/desktop/src/main/automationSurface/security.ts`
  - partition parse, URL Protocol allowlist, request verification.
- Modify: `packages/desktop/src/main/desktopWindowChrome.ts`
  - Make a controlled preload exception to automation partition.
- Modify: `packages/desktop/src/main/desktopHostProcess.ts`
  - Processing host/main Automation plain request and return.
- Modify: `packages/desktop/src/main/index.ts`
  - Create automation surface runtime and inject host process / IPC handlers.
- Modify: `packages/desktop/src/preload/index.ts`
  - Exposure `window.pixcode.automationSurface.*` Give it to the renderer.
- Modify: `packages/desktop/src/renderer/src/main.tsx`
  - `desktopPlatform` Realize Automation API.

### Desktop Webview Preload

- Create: `packages/desktop/src/preload/automation-surface-browser-webview.ts`
  - Browner guest preload, executed snapshot/click/fill/type/press/wait/get.
- Create: `packages/desktop/src/preload/automationSurfaceBrowserDom.ts`
  - DOM Helper, easy to measure.
- Modify: desktop preload build config
  - Output is stable `automation-surface-browser-webview.js`.

### UI

- Modify: `packages/ui/src/lib/workspaceSidePane.ts`
  - Add `AutomationSurfaceSidePaneTab` Do not mix automation tab into human `BrowserSidePaneTab`.
- Modify: `packages/ui/src/lib/taskSidePaneMemory.ts`
  - But I'm not sure if you're going to be able to do that, but you're not going to be able to do that. task/session Resume or filter, avoid workspace level memory session.
- Create: `packages/ui/src/automation-surface/AutomationSurfaceHost.tsx`
  - Retained host: side pane mounted webview; autoOpen=false keeps hidden.
- Create: `packages/ui/src/automation-surface/BrowserAutomationPane.tsx`
  - Browner projecter UI, reuse existing Browner toolbar/content Logical or from `EmbeddedBrowserPane` Smack the hook.
- Modify: `packages/ui/src/EmbeddedBrowserPane.tsx`
  - Draws the navigational state logic shared by human Browner and contorted Browner to avoid plugging directly into automation props.
- Modify: `packages/ui/src/EmbeddedBrowserPaneParts.tsx`
  - Supported controlled party parameters; Keeps the human Browner default partition.
- Modify: `packages/ui/src/hooks/useAppPanels.ts`
  - Listening open/focus You're gonna have to do it, Ivan. You're gonna do it. retained-only Or spread side pane.
- Modify: `packages/ui/src/app-shell/AnimatedSidePanePanel.tsx`
  - Render `automation-surface` tab.
- Modify: `packages/web/src/main.tsx`
  - Web/mobile Fallback returns unsuppleted, does not start local runtime.

### Docs

- Create: `docs/browser-use-mcp.md`
  - Record structure, switches, privileges, session/instance Segregation, desktop/cellular remote control of borders, authentication.
- Modify: `docs/web-remote-control/task-realtime-sync.md`
  - Add Browner_use continuous/replayable Semantics.

---

## Task 0: Preread and baseline confirmation

**Files:**

- Read: `DESIGN.md`
- Read: `docs/web-remote-control/web-remote-control-architecture.md`
- Read: `docs/web-remote-control/task-realtime-sync.md`
- Read: `docs/web-remote-control-task-command-queue.md`
- Read: `packages/shared/src/platform.ts`
- Read: `packages/desktop/src/main/desktopWindowChrome.ts`

- [ ] **Step 1: Read UI / Remote / Platform Boundary Document**

Run:

```bash
sed -n '1,260p' DESIGN.md
sed -n '1,260p' docs/web-remote-control/web-remote-control-architecture.md
sed -n '1,260p' docs/web-remote-control/task-realtime-sync.md
sed -n '1,260p' docs/web-remote-control-task-command-queue.md
sed -n '180,260p' packages/shared/src/platform.ts
sed -n '180,230p' packages/desktop/src/main/desktopWindowChrome.ts
```

Expected: Confirm UI Design Rules, desktop common/ mobile replayable boundary, `IPlatformService` Only the platform operation, the current Webview preload, is deleted.

- [ ] **Step 2: Confirm Workspace Status**

Run:

```bash
git status --short
```

Expected: Only changes related to the current mandate are observed; This should not overwhelm the failure of users to submit changes.

---

## Task 1: Increase switches and share access

**Files:**

- Create: `packages/shared/src/automationSurface.ts`
- Create: `packages/shared/src/browserUse.ts`
- Modify: `packages/shared/src/protocol.ts`
- Modify: `packages/shared/src/validationAppSettings.ts`
- Modify: `packages/shared/src/index.ts`
- Test: `packages/shared/test/automationSurfaceSettings.test.ts`
- Test: `packages/shared/test/automationSurfaceRefs.test.ts`

- [ ] \*\*Step 1: Writeting

Create `packages/shared/test/automationSurfaceSettings.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { appSettingsPatchSchema, appSettingsSchema } from "../src/validation.js";

describe("automation surface settings", () => {
  it("defaults browser_use injection off and auto-open on", () => {
    const settings = appSettingsSchema.parse({});
    expect(settings.automationSurface?.browserUse?.enabled).toBe(false);
    expect(settings.automationSurface?.browserUse?.autoOpenOnToolCall).toBe(true);
  });

  it("accepts explicit browser_use settings patches", () => {
    const patch = appSettingsPatchSchema.parse({
      automationSurface: {
        browserUse: {
          enabled: true,
          autoOpenOnToolCall: false,
        },
      },
    });
    expect(patch.automationSurface?.browserUse?.enabled).toBe(true);
    expect(patch.automationSurface?.browserUse?.autoOpenOnToolCall).toBe(false);
  });
});
```

Run:

```bash
pnpm vitest run packages/shared/test/automationSurfaceSettings.test.ts --runInBand
```

Expected: FAIL because settings schema does not contain `automationSurface`.

- [ ] **Step 2: Add `AppSettings.automationSurface`**

In `packages/shared/src/protocol.ts`, add:

```ts
export interface AutomationSurfaceSettings {
  browserUse?: {
    /** Whether to inject the built-in browser_use MCP into the PixCode session. */
    enabled?: boolean;
    /** Whether to automatically expand the corresponding visualization instance when tool call is triggered. */
    autoOpenOnToolCall?: boolean;
  };
}

export interface AppSettings {
  // existing fields...
  /** Built-in visual automation instance switch; per-session MCP/runtime will not be started when turned off. */
  automationSurface?: AutomationSurfaceSettings;
}
```

In `packages/shared/src/validationAppSettings.ts`, add schema:

```ts
const automationSurfaceSettingsSchema = z
  .object({
    browserUse: z
      .object({
        enabled: z.boolean().default(false),
        autoOpenOnToolCall: z.boolean().default(true),
      })
      .default({}),
  })
  .default({});
```

Add `automationSurface: automationSurfaceSettingsSchema` to `appSettingsObjectSchema`, and optional version to `appSettingsPatchSchema`.

- [ ] **Step 3: Add generic automation surface shared types**

Create `packages/shared/src/automationSurface.ts`:

```ts
import { z } from "zod";

export const automationSurfaceKindSchema = z.enum(["browser", "ios-simulator", "android-emulator"]);
export type AutomationSurfaceKind = z.infer<typeof automationSurfaceKindSchema>;

export const automationSurfaceClientModeSchema = z.enum([
  "desktop-continuous",
  "web-remote-replayable",
]);
export type AutomationSurfaceClientMode = z.infer<typeof automationSurfaceClientModeSchema>;

export const automationSurfaceSessionRefSchema = z
  .object({
    surfaceSessionId: z.string().min(1),
    pixcodeSessionId: z.string().min(1),
    taskId: z.string().min(1),
    workspacePath: z.string().min(1),
    workspaceIdentity: z.string().optional(),
    clientMode: automationSurfaceClientModeSchema,
  })
  .strict();
export type AutomationSurfaceSessionRef = z.infer<typeof automationSurfaceSessionRefSchema>;

export const automationSurfaceInstanceRefSchema = z
  .object({
    instanceId: z.string().min(1),
    kind: automationSurfaceKindSchema,
    session: automationSurfaceSessionRefSchema,
  })
  .strict();
export type AutomationSurfaceInstanceRef = z.infer<typeof automationSurfaceInstanceRefSchema>;

export function getAutomationSurfaceWorkspaceKey(input: {
  workspacePath: string;
  workspaceIdentity?: string;
}): string {
  return input.workspaceIdentity?.trim() || input.workspacePath;
}

export function buildAutomationSurfaceSessionId(input: {
  workspacePath: string;
  workspaceIdentity?: string;
  taskId: string;
}): string {
  const workspaceKey = getAutomationSurfaceWorkspaceKey(input);
  return `${encodeURIComponent(workspaceKey)}:${encodeURIComponent(input.taskId)}`;
}

export function buildAutomationSurfaceInstanceId(input: {
  surfaceSessionId: string;
  kind: AutomationSurfaceKind;
  ordinal?: number;
}): string {
  return `${input.kind}:${input.surfaceSessionId}:${input.ordinal ?? 0}`;
}

export const automationSurfaceEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("open"), instance: automationSurfaceInstanceRefSchema }).strict(),
  z.object({ type: z.literal("focus"), instance: automationSurfaceInstanceRefSchema }).strict(),
  z
    .object({
      type: z.literal("state"),
      instance: automationSurfaceInstanceRefSchema,
      title: z.string().optional(),
      url: z.string().optional(),
      loading: z.boolean().optional(),
      lastError: z.string().optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("warning"),
      instance: automationSurfaceInstanceRefSchema.optional(),
      message: z.string(),
    })
    .strict(),
]);
export type AutomationSurfaceEvent = z.infer<typeof automationSurfaceEventSchema>;
```

- [ ] **Step 4: Add browser_use shared constants**

Create `packages/shared/src/browserUse.ts`:

```ts
import { z } from "zod";

export const BROWSER_USE_MCP_SERVER_NAME = "browser_use";
export const BROWSER_USE_MCP_TOOL_NAME = "browser";
export const BROWSER_USE_MCP_TOKEN_HEADER = "X-PixCode-Browser-MCP-Token";
export const BROWSER_USE_PARTITION_HINT_PREFIX = "pixcode-browser-use:";

export const browserUseActionSchema = z.enum([
  "open",
  "goto",
  "snapshot",
  "click",
  "fill",
  "type",
  "press",
  "wait",
  "get",
  "screenshot",
  "visibility",
]);

export const browserUseToolInputSchema = z
  .object({
    action: browserUseActionSchema,
    url: z.string().optional(),
    ref: z.string().optional(),
    selector: z.string().optional(),
    value: z.string().optional(),
    text: z.string().optional(),
    key: z.string().optional(),
    timeoutMs: z.number().int().positive().optional(),
    visible: z.boolean().optional(),
  })
  .strict();
export type BrowserUseToolInput = z.infer<typeof browserUseToolInputSchema>;
```

- [ ] **Step 5: Add ref tests and export**

Create `packages/shared/test/automationSurfaceRefs.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  buildAutomationSurfaceInstanceId,
  buildAutomationSurfaceSessionId,
  getAutomationSurfaceWorkspaceKey,
} from "../src/automationSurface.js";

describe("automation surface refs", () => {
  it("uses workspaceIdentity for isolation when present", () => {
    expect(
      getAutomationSurfaceWorkspaceKey({
        workspacePath: "/repo",
        workspaceIdentity: "ssh://host/repo",
      }),
    ).toBe("ssh://host/repo");
  });

  it("builds session and instance ids with task isolation", () => {
    const surfaceSessionId = buildAutomationSurfaceSessionId({
      workspacePath: "/repo",
      workspaceIdentity: "ssh://host/repo",
      taskId: "task-1",
    });
    expect(surfaceSessionId).toContain("task-1");
    expect(buildAutomationSurfaceInstanceId({ surfaceSessionId, kind: "browser" })).toContain(
      "browser",
    );
  });
});
```

Export from `packages/shared/src/index.ts`.

Run:

```bash
pnpm vitest run packages/shared/test/automationSurfaceSettings.test.ts packages/shared/test/automationSurfaceRefs.test.ts --runInBand
```

Expected: PASS.

- [ ] **Step 6: Commit Task 1**

```bash
git add packages/shared/src/automationSurface.ts packages/shared/src/browserUse.ts packages/shared/src/protocol.ts packages/shared/src/validationAppSettings.ts packages/shared/src/index.ts packages/shared/test/automationSurfaceSettings.test.ts packages/shared/test/automationSurfaceRefs.test.ts
git commit -m "feat: add automation surface settings and contracts"
```

---

## Task 2: Access. PixCode Protocol's projected MCP Server Link

**Files:**

- Modify: `packages/shared/src/mcp.ts`
- Modify: `packages/shared/src/pixcode-protocol/index.ts`
- Modify: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/server-operations.ts`
- Modify: `apps/pixcode-cli/packages/bootstrap/src/app/runtime-config.ts`
- Test: `apps/pixcode-cli/packages/bootstrap/tests/pixcode-protocol-session-mcp.test.ts`

- [ ] **Step 1: Add failing bootstrap test**

Create `apps/pixcode-cli/packages/bootstrap/tests/pixcode-protocol-session-mcp.test.ts` with a create/resume operation fixture that includes:

```ts
const mcpServers = [
  {
    name: "browser_use",
    type: "http" as const,
    url: "http://127.0.0.1:43210/mcp",
    headers: [{ name: "X-PixCode-Browser-MCP-Token", value: "secret" }],
  },
];
```

Assert runtime config contains:

```ts
expect(runtimeConfig.mcp?.servers.browser_use).toMatchObject({
  type: "http",
  url: "http://127.0.0.1:43210/mcp",
  headers: { "X-PixCode-Browser-MCP-Token": "secret" },
});
```

Run:

```bash
pnpm vitest run apps/pixcode-cli/packages/bootstrap/tests/pixcode-protocol-session-mcp.test.ts --runInBand
```

Expected: FAIL because create/resume params do not accept `mcpServers`.

- [ ] **Step 2: Add shared MCP server schema**

In `packages/shared/src/mcp.ts`, add/export a zod schema for stdio/http/sse MCP servers. For HTTP:

```ts
export const pixcodeAgentMcpHeaderSchema = z.object({
  name: z.string().min(1),
  value: z.string(),
});

export const pixcodeAgentHttpMcpServerSchema = z.object({
  name: z.string().min(1),
  type: z.literal("http"),
  url: z.string().url(),
  headers: z.array(pixcodeAgentMcpHeaderSchema).optional(),
  timeoutMs: z.number().int().positive().optional(),
  enabled: z.boolean().optional(),
});
```

Include existing stdio/sse shapes if they already exist; do not duplicate type names.

- [ ] **Step 3: Extend PixCode Protocol schemas**

In `packages/shared/src/pixcode-protocol/index.ts`, add:

```ts
mcpServers: z.array(pixcodeAgentMcpServerSchema).optional(),
```

to both `pixcodeSessionCreateParamsSchema` and `pixcodeSessionResumeParamsSchema`.

- [ ] **Step 4: Merge injected MCP into runtime config**

In `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/server-operations.ts`, convert array headers to runtime config object:

```ts
function headerArrayToRecord(headers: { name: string; value: string }[] | undefined) {
  return headers
    ? Object.fromEntries(headers.map((entry) => [entry.name, entry.value]))
    : undefined;
}
```

Then merge into runtime config.

In `apps/pixcode-cli/packages/bootstrap/src/app/runtime-config.ts`, enforce:

```ts
// The built-in session-injected MCP must be merged last to avoid being overwritten by the user's global MCP configuration token/url.
const mergedMcpServers = {
  ...pluginMcpServers,
  ...configuredMcpServers,
  ...explicitInjectedMcpServers,
};
```

- [ ] **Step 5: Run and commit**

Run:

```bash
pnpm vitest run apps/pixcode-cli/packages/bootstrap/tests/pixcode-protocol-session-mcp.test.ts --runInBand
```

Expected: PASS.

Commit:

```bash
git add packages/shared/src/mcp.ts packages/shared/src/pixcode-protocol/index.ts apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/server-operations.ts apps/pixcode-cli/packages/bootstrap/src/app/runtime-config.ts apps/pixcode-cli/packages/bootstrap/tests/pixcode-protocol-session-mcp.test.ts
git commit -m "feat: support injected mcp servers in pixcode protocol"
```

---

## Task 3: Achieving service-side universal AutomationSurfaceService

**Files:**

- Create: `packages/services/src/automation-surface/automationSurface.ts`
- Create: `packages/services/src/automation-surface/automationSurfaceFeaturePolicy.ts`
- Create: `packages/services/src/automation-surface/automationSurfaceHostBridge.ts`
- Create: `packages/services/src/automation-surface/automationSurfaceMcpServer.ts`
- Create: `packages/services/src/automation-surface/browserUseTool.ts`
- Create: `packages/services/src/automation-surface/automationSurfaceService.ts`
- Modify: `packages/services/src/node.ts`
- Modify: `packages/services/src/accessor.ts`
- Modify: `packages/services/src/index.ts`
- Test: `packages/services/test/automationSurfaceFeaturePolicy.test.ts`
- Test: `packages/services/test/automationSurfaceMcpServer.test.ts`

- [ ] **Step 1: Feature policy tests**

Create `packages/services/test/automationSurfaceFeaturePolicy.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { resolveAutomationSurfaceFeaturePolicy } from "../src/automation-surface/automationSurfaceFeaturePolicy.js";

describe("automation surface feature policy", () => {
  it("keeps browser_use disabled by default", () => {
    expect(
      resolveAutomationSurfaceFeaturePolicy({ settings: {}, env: {} }).browserUse.enabled,
    ).toBe(false);
  });

  it("lets env force-enable browser_use for dev and tests", () => {
    expect(
      resolveAutomationSurfaceFeaturePolicy({
        settings: {},
        env: { PIXCODE_BROWSER_USE_MCP: "1" },
      }).browserUse.enabled,
    ).toBe(true);
  });

  it("lets env force-disable browser_use", () => {
    expect(
      resolveAutomationSurfaceFeaturePolicy({
        settings: { automationSurface: { browserUse: { enabled: true } } },
        env: { PIXCODE_BROWSER_USE_MCP: "0" },
      }).browserUse.enabled,
    ).toBe(false);
  });
});
```

- [ ] **Step 2: Implement feature policy**

Create `packages/services/src/automation-surface/automationSurfaceFeaturePolicy.ts`:

```ts
import type { AppSettings } from "@pixcode/shared";

export interface AutomationSurfaceFeaturePolicy {
  browserUse: {
    enabled: boolean;
    autoOpenOnToolCall: boolean;
    reason?: "setting-disabled" | "env-disabled" | "unsupported-platform";
  };
}

export function resolveAutomationSurfaceFeaturePolicy(input: {
  settings: Partial<AppSettings>;
  env: Record<string, string | undefined>;
  platformSupported?: boolean;
}): AutomationSurfaceFeaturePolicy {
  const forced = input.env.PIXCODE_BROWSER_USE_MCP;
  const browserUse = input.settings.automationSurface?.browserUse;
  const platformSupported = input.platformSupported ?? true;

  if (!platformSupported) {
    return {
      browserUse: { enabled: false, autoOpenOnToolCall: false, reason: "unsupported-platform" },
    };
  }
  if (forced === "0") {
    return { browserUse: { enabled: false, autoOpenOnToolCall: false, reason: "env-disabled" } };
  }
  if (forced === "1") {
    return {
      browserUse: { enabled: true, autoOpenOnToolCall: browserUse?.autoOpenOnToolCall ?? true },
    };
  }
  return {
    browserUse: {
      enabled: browserUse?.enabled ?? false,
      autoOpenOnToolCall: browserUse?.autoOpenOnToolCall ?? true,
      reason: browserUse?.enabled ? undefined : "setting-disabled",
    },
  };
}
```

- [ ] **Step 3: Define service descriptor and registry API**

Create `packages/services/src/automation-surface/automationSurface.ts`:

```ts
import { createServiceDescriptor } from "../collection.js";
import type { AutomationSurfaceInstanceRef, AutomationSurfaceSessionRef } from "@pixcode/shared";

export interface PrepareAutomationSurfaceSessionResult {
  mcpServers: Array<{
    name: string;
    type: "http";
    url: string;
    headers: { name: string; value: string }[];
  }>;
  instances: AutomationSurfaceInstanceRef[];
}

export interface IAutomationSurfaceService {
  prepareSession(input: {
    session: AutomationSurfaceSessionRef;
    requestedKinds: Array<"browser">;
  }): Promise<PrepareAutomationSurfaceSessionResult>;
  disposeSession(session: AutomationSurfaceSessionRef): Promise<void>;
}

export const IAutomationSurfaceService = createServiceDescriptor<IAutomationSurfaceService>(
  "automationSurfaceService",
);
```

- [ ] **Step 4: Implement host/main bridge**

Create `packages/services/src/automation-surface/automationSurfaceHostBridge.ts` with a requestId map over `parentPort`.

Required request shape:

```ts
{
  type: HostResponseTypes.AutomationSurfacePlatformRequest,
  requestId,
  command: "ensure" | "execute" | "dispose",
  instance,
  payload,
}
```

Required response shape:

```ts
{
  type: HostMessageTypes.AutomationSurfacePlatformResponse,
  requestId,
  ok,
  result,
  error,
}
```

Add timeout default `30_000ms` and `debug` logs only.

- [ ] **Step 5: Implement per-session MCP server**

Create `automationSurfaceMcpServer.ts` modeled after z-ai-pc's per-session server:

- bind to `127.0.0.1` port `0`
- require `X-PixCode-Browser-MCP-Token`
- support `initialize`, `tools/list`, `tools/call`, `ping`
- expose one tool: `{ name: "browser", title: "Browser Use" }`
- timeout `30_000ms`
- return screenshots as MCP image blocks

Add test `packages/services/test/automationSurfaceMcpServer.test.ts` for token rejection, `tools/list`, invalid tool, and screenshot image block.

- [ ] **Step 6: Implement service factory and register**

Create `automationSurfaceService.ts`:

- read settings via `ISettingService`
- resolve policy
- if disabled, return empty `mcpServers`
- create one browser instance ref for the session
- start per-session MCP server and retain dispose handle in a `Map<surfaceSessionId, Handle>`
- call host bridge `ensure` so desktop can prepare retained view

Modify `packages/services/src/node.ts`, `accessor.ts`, and `index.ts` to register/export service.

- [ ] **Step 7: Run and commit**

Run:

```bash
pnpm vitest run packages/services/test/automationSurfaceFeaturePolicy.test.ts packages/services/test/automationSurfaceMcpServer.test.ts --runInBand
pnpm typecheck
```

Expected: PASS.

Commit:

```bash
git add packages/services/src/automation-surface packages/services/src/node.ts packages/services/src/accessor.ts packages/services/src/index.ts packages/services/test/automationSurfaceFeaturePolicy.test.ts packages/services/test/automationSurfaceMcpServer.test.ts
git commit -m "feat: add automation surface service"
```

---

## Task 4: Achieved host/main General Platform Bridge and desktop runtime

**Files:**

- Modify: `packages/shared/src/channels.ts`
- Create: `packages/desktop/src/main/automationSurface/runtime.ts`
- Create: `packages/desktop/src/main/automationSurface/security.ts`
- Modify: `packages/desktop/src/main/desktopHostProcess.ts`
- Modify: `packages/desktop/src/main/index.ts`
- Test: `packages/desktop/test/automationSurfaceRuntime.test.ts`

- [ ] **Step 1: Add host/main message types**

In `packages/shared/src/channels.ts`, add:

```ts
AutomationSurfacePlatformRequest: "automation-surface-platform-request",
AutomationSurfacePlatformEvent: "automation-surface-platform-event",
```

to `HostResponseTypes`, and:

```ts
AutomationSurfacePlatformResponse: "automation-surface-platform-response",
```

to `HostMessageTypes`.

Add comments in Chinese explaining these are host/main platform dispatch messages and do not carry PixCode stream state.

- [ ] **Step 2: Add desktop runtime tests**

Create `packages/desktop/test/automationSurfaceRuntime.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  isAllowedAutomationSurfaceUrl,
  parseAutomationSurfacePartitionHint,
} from "../src/main/automationSurface/security.js";

describe("automation surface desktop security", () => {
  it("only parses dedicated partition hints", () => {
    expect(parseAutomationSurfacePartitionHint("pixcode-browser-use:abc")).toEqual({
      kind: "browser",
      instanceId: "abc",
    });
    expect(parseAutomationSurfacePartitionHint("persist:pixcode-embedded-browser")).toBeNull();
  });

  it("blocks local file and script navigation for browser provider", () => {
    expect(isAllowedAutomationSurfaceUrl("about:blank")).toBe(true);
    expect(isAllowedAutomationSurfaceUrl("https://example.com")).toBe(true);
    expect(isAllowedAutomationSurfaceUrl("file:///Users/me/.ssh/id_rsa")).toBe(false);
    expect(isAllowedAutomationSurfaceUrl("javascript:alert(1)")).toBe(false);
  });
});
```

- [ ] **Step 3: Implement security helpers**

Create `packages/desktop/src/main/automationSurface/security.ts`:

```ts
import { BROWSER_USE_PARTITION_HINT_PREFIX } from "@pixcode/shared";

export function parseAutomationSurfacePartitionHint(raw: string | undefined) {
  if (!raw?.startsWith(BROWSER_USE_PARTITION_HINT_PREFIX)) {
    return null;
  }
  const instanceId = decodeURIComponent(raw.slice(BROWSER_USE_PARTITION_HINT_PREFIX.length));
  return instanceId ? { kind: "browser" as const, instanceId } : null;
}

export function isAllowedAutomationSurfaceUrl(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    return url.protocol === "about:" || url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}
```

- [ ] **Step 4: Implement generic runtime skeleton**

Create `packages/desktop/src/main/automationSurface/runtime.ts`:

- keep `instances = new Map<string, AutomationSurfaceInstanceRef>()`
- keep `activeInstanceId` and `visibleInstanceId`
- expose `ensure(instance)`, `execute(instance, command, payload)`, `setVisible(instanceId | null)`, `dispose(instance)`
- dispatch `kind="browser"` to browser provider once Task 5 lands
- emit events to renderer via platform channel and to host via `AutomationSurfacePlatformEvent`

Do not import services or PixCode session modules.

- [ ] **Step 5: Route host requests in main**

In `packages/desktop/src/main/desktopHostProcess.ts`, handle `HostResponseTypes.AutomationSurfacePlatformRequest`:

```ts
const response = await automationSurfaceRuntime.handleHostRequest(result.data);
hostProcess.postMessage({
  type: HostMessageTypes.AutomationSurfacePlatformResponse,
  requestId: result.data.requestId,
  ok: true,
  result: response,
});
```

On error, return `{ ok: false, error }`. Keep logs at `debug` for per-command traffic.

- [ ] **Step 6: Run and commit**

Run:

```bash
pnpm vitest run packages/desktop/test/automationSurfaceRuntime.test.ts --runInBand
pnpm typecheck
```

Expected: PASS.

Commit:

```bash
git add packages/shared/src/channels.ts packages/desktop/src/main/automationSurface packages/desktop/src/main/desktopHostProcess.ts packages/desktop/src/main/index.ts packages/desktop/test/automationSurfaceRuntime.test.ts
git commit -m "feat: add desktop automation surface runtime"
```

---

## Task 5: Achieve Browner program, Webview preload and retained UI

**Files:**

- Create: `packages/desktop/src/main/automationSurface/browser/browserProvider.ts`
- Create: `packages/desktop/src/main/automationSurface/browser/browserSession.ts`
- Create: `packages/desktop/src/main/automationSurface/browser/browserStore.ts`
- Create: `packages/desktop/src/main/automationSurface/browser/guestChannel.ts`
- Create: `packages/desktop/src/preload/automation-surface-browser-webview.ts`
- Create: `packages/desktop/src/preload/automationSurfaceBrowserDom.ts`
- Modify: `packages/desktop/src/main/desktopWindowChrome.ts`
- Modify: desktop preload build config
- Test: `packages/desktop/test/browserAutomationProvider.test.ts`
- Test: `packages/desktop/test/browserAutomationPreload.test.ts`

- [ ] **Step 1: Port z-ai-pc BrowserSession with z-code constraints**

Implement browser provider with these differences from z-ai-pc:

- no global runtime registration
- key by `AutomationSurfaceInstanceRef.instanceId`, not bare `sessionID`
- persist partition/lastUrl under `automationSurface.browser.instances.${instanceId}`
- URL allowlist remains `about/http/https`
- popup and permission requests denied by default
- webview preload exception only when partition hint matches `BROWSER_USE_PARTITION_HINT_PREFIX`

- [ ] **Step 2: Add guest preload DOM dispatcher**

Create DOM helpers in `automationSurfaceBrowserDom.ts`:

```ts
export function listInteractiveElements(root: ParentNode = document): Element[] {
  return Array.from(
    root.querySelectorAll(
      'a[href],button,input,textarea,select,[role="button"],[role="link"],[tabindex],[contenteditable="true"]',
    ),
  ).filter((element) => {
    const rect = element.getBoundingClientRect();
    const style = window.getComputedStyle(element);
    return (
      rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden"
    );
  });
}
```

The preload listens for `pixcode:automation-surface:browser-call`, executes `snapshot/click/fill/type/press/wait/get`, and replies with `pixcode:automation-surface:browser-reply`.

- [ ] **Step 3: Add controlled preload exception**

In `desktopWindowChrome.ts`, before the existing preload deletion:

```ts
const automationPartition = parseAutomationSurfacePartitionHint(params.partition);
if (automationPartition?.kind === "browser") {
  // Reason for fix: browser_use MCP requires controlled guest preload to execute DOM snapshot/click/fill.
  // Only open to automation partition, ordinary built-in browsers still delete preload to avoid expanding page permissions.
  webPreferences.preload = automationSurfaceBrowserPreloadPath;
  webPreferences.contextIsolation = true;
  webPreferences.nodeIntegration = false;
  webPreferences.webSecurity = true;
  webPreferences.sandbox = false;
  params.partition = browserProvider.resolvePersistPartition(automationPartition.instanceId);
  return;
}
```

If sandbox-compatible ESM preload works in current Electron version, prefer `sandbox=true`; otherwise keep `sandbox=false` only here and retain the Chinese reason comment.

- [ ] **Step 4: Add unit tests**

Run:

```bash
pnpm vitest run packages/desktop/test/browserAutomationProvider.test.ts packages/desktop/test/browserAutomationPreload.test.ts --runInBand
pnpm typecheck
```

Expected: PASS.

- [ ] **Step 5: Commit Task 5**

```bash
git add packages/desktop/src/main/automationSurface/browser packages/desktop/src/preload/automation-surface-browser-webview.ts packages/desktop/src/preload/automationSurfaceBrowserDom.ts packages/desktop/src/main/desktopWindowChrome.ts packages/desktop/test/browserAutomationProvider.test.ts packages/desktop/test/browserAutomationPreload.test.ts
git commit -m "feat: add browser automation surface provider"
```

---

## Task 6: UI access retained AutomationSurfacehost side pane tab

**Files:**

- Modify: `packages/ui/src/lib/workspaceSidePane.ts`
- Modify: `packages/ui/src/lib/taskSidePaneMemory.ts`
- Create: `packages/ui/src/automation-surface/AutomationSurfaceHost.tsx`
- Create: `packages/ui/src/automation-surface/BrowserAutomationPane.tsx`
- Modify: `packages/ui/src/hooks/useAppPanels.ts`
- Modify: `packages/ui/src/app-shell/AnimatedSidePanePanel.tsx`
- Modify: `packages/desktop/src/preload/index.ts`
- Modify: `packages/desktop/src/renderer/src/main.tsx`
- Modify: `packages/web/src/main.tsx`
- Test: `packages/ui/test/automationSurfaceSidePane.test.tsx`
- Test: `packages/ui/test/automationSurfaceWebFallback.test.tsx`

- [ ] **Step 1: Read DESIGN.md**

Run:

```bash
sed -n '1,260p' DESIGN.md
```

Expected: Confirm spacing, radius, theme, responsive and i18n rules before UI edits.

- [ ] **Step 2: Add side pane tab type**

In `workspaceSidePane.ts`, add:

```ts
export interface AutomationSurfaceSidePaneTab {
  id: string;
  type: "automation-surface";
  kind: AutomationSurfaceKind;
  instanceId: string;
  surfaceSessionId: string;
  controlledByTaskId: string;
  openedAt?: number;
  title?: string | null;
}
```

Add helper `openAutomationSurfaceSidePane(current, tab)` that reuses the same `instanceId`.

In `taskSidePaneMemory.ts`, filter restored automation tabs whose `controlledByTaskId` does not match the active task. Human browser/git/code-viewer remain workspace-level memory.

- [ ] **Step 3: Add retained host**

Create `AutomationSurfaceHost.tsx`:

- subscribes to `platform.onAutomationSurfaceEvent`
- keeps a retained map of instances
- mounts hidden browser webview for `kind="browser"` even when side pane is collapsed
- if `autoOpenOnToolCall=true`, opens/focuses side pane tab on `open/focus` event
- if `autoOpenOnToolCall=false`, keeps instance hidden but attached

Do not use visible instructional text; use existing tooltips/icons when controls are visible.

- [ ] **Step 4: Add BrowserAutomationPane**

Create `BrowserAutomationPane.tsx` by extracting reusable parts from `EmbeddedBrowserPane`:

- controlled partition is `${BROWSER_USE_PARTITION_HINT_PREFIX}${encodeURIComponent(instanceId)}`
- on `dom-ready`, call `platform.attachAutomationSurfaceView({ instance, webContentsId })`
- on unmount, call `platform.detachAutomationSurfaceView(instance)`
- toolbar compactness follows existing browser toolbar
- all logs use `logger.debug/info/warn`

- [ ] **Step 5: Wire platform preload/web fallback**

Expose `window.pixcode.automationSurface` in desktop preload and map through `desktopPlatform`.

In `packages/web/src/main.tsx`, return unsupported:

```ts
automationSurface: {
  ensureView: async () => ({ available: false, reason: "unsupported-platform" }),
  onEvent: () => () => undefined,
}
```

Add Chinese comment:

```ts
//Mobile phone /remote only attaches the existing host/runtime to the desktop and does not start the independent automation surface on the web side.
```

- [ ] **Step 6: Run UI tests and commit**

Run:

```bash
pnpm vitest run packages/ui/test/automationSurfaceSidePane.test.tsx packages/ui/test/automationSurfaceWebFallback.test.tsx --runInBand
pnpm typecheck
```

Expected: PASS.

Commit:

```bash
git add packages/ui/src/lib/workspaceSidePane.ts packages/ui/src/lib/taskSidePaneMemory.ts packages/ui/src/automation-surface packages/ui/src/hooks/useAppPanels.ts packages/ui/src/app-shell/AnimatedSidePanePanel.tsx packages/desktop/src/preload/index.ts packages/desktop/src/renderer/src/main.tsx packages/web/src/main.tsx packages/ui/test/automationSurfaceSidePane.test.tsx packages/ui/test/automationSurfaceWebFallback.test.tsx
git commit -m "feat: render retained automation surface views"
```

---

## Task - At 7:30. PixCode session create/resume Front Injection Browner_use MCP

**Files:**

- Modify: `packages/services/src/pixcode-agent/pixcodeTaskServiceAdapter.ts`
- Modify: `packages/services/src/session/pixcodeTaskService.ts`
- Modify: `packages/ui/src/lib/pixcodeSessionPromptControl.ts`
- Test: `packages/services/test/pixcodeTaskBrowserUseInjection.test.ts`
- Test: `packages/ui/test/pixcodeSessionPromptControl.test.ts`

- [ ] **Step 1: Add failing service test**

Create `packages/services/test/pixcodeTaskBrowserUseInjection.test.ts` by copying these existing helper functions from `packages/services/test/pixcodeLegacyTaskCompatTaskIndex.test.ts`: `useTempDataBaseDir()`, `makeSnapshot()`, and `createAgentMock()`. The test constructs `createPixCodeTaskServiceAdapter()` with a fake `automationSurfaceService`, calls `service.createTask()`, and asserts the injected MCP server reaches `pixcodeAgentService.createSession()`.

```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { setDataBaseDir } from "../src/paths.js";
import { createPixCodeTaskServiceAdapter } from "../src/pixcode-agent/pixcodeTaskServiceAdapter.js";
import { createPixCodeTaskIndexSyncer } from "../src/pixcode-agent/pixcodeTaskIndexSyncer.js";
import { TaskIndexRepo } from "../src/session/taskIndexRepo.js";

afterEach(() => {
  setDataBaseDir(null);
});

describe("browser_use MCP injection", () => {
  it("injects browser_use only when automation surface policy enables it", async () => {
    useTempDataBaseDir();
    const createSession = vi.fn(async () =>
      makeSnapshot({
        sessionId: "task-browser",
        workspacePath: "/repo",
        workspaceIdentity: "ssh://host/repo",
      }),
    );
    const taskIndexRepo = new TaskIndexRepo();
    const { agent: pixcodeAgentService } = createAgentMock();
    vi.mocked(pixcodeAgentService.createSession).mockImplementation(createSession);
    const taskIndexSyncer = createPixCodeTaskIndexSyncer({
      agentService: pixcodeAgentService,
      taskIndexRepo,
    });
    const automationSurfaceService = {
      prepareSession: vi.fn(async () => ({
        mcpServers: [
          {
            name: "browser_use",
            type: "http" as const,
            url: "http://127.0.0.1:4567/mcp",
            headers: [{ name: "X-PixCode-Browser-MCP-Token", value: "secret" }],
          },
        ],
        instances: [],
      })),
    };

    const service = createPixCodeTaskServiceAdapter({
      pixcodeAgentService,
      taskIndexRepo,
      taskIndexSyncer,
      automationSurfaceService,
    });

    await service.createTask({
      workspacePath: "/repo",
      workspaceIdentity: "ssh://host/repo",
      provider: "glm",
    });

    expect(automationSurfaceService.prepareSession).toHaveBeenCalledWith(
      expect.objectContaining({
        requestedKinds: ["browser"],
      }),
    );
    expect(createSession).toHaveBeenCalledWith(
      expect.objectContaining({
        workspacePath: "/repo",
        workspaceIdentity: "ssh://host/repo",
        mcpServers: [
          expect.objectContaining({
            name: "browser_use",
            type: "http",
          }),
        ],
      }),
    );
  });
});
```

- [ ] **Step 2: Inject in create/resume path**

In `pixcodeTaskServiceAdapter.ts`, before protocol create/resume:

```ts
const surfaceSessionId = buildAutomationSurfaceSessionId({
  workspacePath: params.workspacePath,
  workspaceIdentity: params.workspaceIdentity,
  taskId: params.taskId,
});
const automation = await automationSurfaceService.prepareSession({
  session: {
    surfaceSessionId,
    pixcodeSessionId: params.taskId,
    taskId: params.taskId,
    workspacePath: params.workspacePath,
    workspaceIdentity: params.workspaceIdentity,
    clientMode: params.clientMode ?? "desktop-continuous",
  },
  requestedKinds: ["browser"],
});
const mcpServers = [...(params.mcpServers ?? []), ...automation.mcpServers];
```

Do not inject for `clientMode === "web-remote-replayable"` unless the call is executing inside the already-attached desktop host. Add a Chinese comment explaining the remote boundary.

- [ ] **Step 3: Pass mcpServers through UI continuous path**

If `packages/ui/src/lib/pixcodeSessionPromptControl.ts` still has a direct `createSession`/`resumeSession` path, include `mcpServers` in both calls.

- [ ] **Step 4: Run and commit**

Run:

```bash
pnpm vitest run packages/services/test/pixcodeTaskBrowserUseInjection.test.ts packages/ui/test/pixcodeSessionPromptControl.test.ts --runInBand
pnpm typecheck
```

Expected: PASS.

Commit:

```bash
git add packages/services/src/pixcode-agent/pixcodeTaskServiceAdapter.ts packages/services/src/session/pixcodeTaskService.ts packages/ui/src/lib/pixcodeSessionPromptControl.ts packages/services/test/pixcodeTaskBrowserUseInjection.test.ts packages/ui/test/pixcodeSessionPromptControl.test.ts
git commit -m "feat: inject browser use mcp per pixcode session"
```

---

## Task 8: Permissions, Logs, Errors and User Switches UI

**Files:**

- Modify: `packages/services/src/automation-surface/browserUseTool.ts`
- Modify: `packages/services/src/automation-surface/automationSurfaceService.ts`
- Modify: `packages/ui/src/SettingsPage.tsx`
- Create or Modify: settings section component for automation surface
- Modify: `packages/ui/src/i18n/locales/zh-CN.ts`
- Modify: `packages/ui/src/i18n/locales/en-US.ts`
- Test: `packages/services/test/browserUsePermission.test.ts`
- Test: `packages/ui/test/automationSurfaceSettingsUi.test.tsx`

- [ ] **Step 1: Add permission tests**

Test cases:

- `goto https://example.com` produces permission summary containing origin.
- `screenshot` and `snapshot` use debug logs for high-frequency details.
- `file://` and `javascript:` are rejected before reaching provider.
- closing/dispose errors log `warn`, not `error`, when recoverable.

- [ ] **Step 2: Implement permission and logging**

In `browserUseTool.ts`, route dangerous actions through existing permission/elicitation flow. Use concise summaries:

```ts
{
  permission: "browser_use",
  patterns: [`browser:${origin}`],
  description: `Allow browser_use to navigate ${origin}`,
}
```

Do not log raw DOM snapshot or typed text at `info`.

- [ ] **Step 3: Add Settings UI switch**

Add settings rows:

- Enable Browser Use MCP
- Open controlled browser automatically

Use `SettingsRow`, existing Switch components, and i18n strings. No standalone marketing copy.

- [ ] **Step 4: Run and commit**

Run:

```bash
pnpm vitest run packages/services/test/browserUsePermission.test.ts packages/ui/test/automationSurfaceSettingsUi.test.tsx --runInBand
pnpm typecheck
```

Expected: PASS.

Commit:

```bash
git add packages/services/src/automation-surface/browserUseTool.ts packages/services/src/automation-surface/automationSurfaceService.ts packages/ui/src/SettingsPage.tsx packages/ui/src/i18n/locales/zh-CN.ts packages/ui/src/i18n/locales/en-US.ts packages/services/test/browserUsePermission.test.ts packages/ui/test/automationSurfaceSettingsUi.test.tsx
git commit -m "feat: add browser use permissions and settings"
```

---

## Task 9: Desktop-to-end authentication

**Files:**

- Create: `packages/desktop/test/browserUseMcp.e2e.test.ts` or WebdriverIO spec under current desktop e2e structure
- Modify: package test script if needed

- [ ] **Step 1: Add e2e scenario**

Scenario:

1. enable `PIXCODE_BROWSER_USE_MCP=1`
2. start desktop app
3. create a PixCode session
4. assert injected MCP server exists in protocol request
5. call `browser` tool with `goto`
6. assert retained webview attaches
7. assert `autoOpenOnToolCall=true` opens side pane
8. call `snapshot`, `click`, `screenshot`
9. assert screenshot is non-empty PNG

- [ ] **Step 2: Verify no mobile independent runtime**

Add test or manual verification note:

- mobile `/remote` attaches shared host
- no separate browser MCP server starts from web bundle
- replayable task snapshot semantics unchanged

- [ ] **Step 3: Run focused e2e**

Run the repo's desktop e2e command. If no stable command exists, run the closest WebdriverIO/Electron command and record the exact command in `docs/browser-use-mcp.md`.

Expected: controlled browser opens and tool calls succeed.

- [ ] **Step 4: Commit Task 9**

```bash
git add packages/desktop/test/browserUseMcp.e2e.test.ts
git commit -m "test: cover browser use mcp desktop flow"
```

---

## Task 10: Document, remote control description and final validation

**Files:**

- Create: `docs/browser-use-mcp.md`
- Modify: `docs/web-remote-control/task-realtime-sync.md`

- [ ] **Step 1: Write architecture doc**

Create `docs/browser-use-mcp.md` with sections:

```md
# Browser Use MCP

## Summary

## Feature Switches

## Session And Instance Isolation

## Data Flow

## Permission Model

## Desktop Continuous Boundary

## Mobile Remote Replayable Boundary

## Provider Extension Guide

## Verification
```

Provider extension guide must explain how iOS/Android add a provider without changing session manager:

```text
AutomationSurfaceService
  -> AutomationSurfaceProvider(kind)
       -> platform runtime
       -> retained UI view
       -> optional MCP/tool adapter
```

- [ ] **Step 2: Update remote-control doc**

In `docs/web-remote-control/task-realtime-sync.md`, add:

- browser_use MCP is injected by the attached desktop host only
- mobile remote does not spawn independent browser/simulator runtime
- automation surface events are UI/platform events, not replayable stream source of truth

- [ ] **Step 3: Full validation**

Run:

```bash
pnpm typecheck
pnpm lint
```

Expected: PASS.

- [ ] **Step 4: Commit Task 10**

```bash
git add docs/browser-use-mcp.md docs/web-remote-control/task-realtime-sync.md
git commit -m "docs: document browser use mcp architecture"
```

---

## Data Flow

```mermaid
sequenceDiagram
  participant UI as Renderer UI
  participant Host as Host Services
  participant Agent as pixcode app-server
  participant MCP as per-session browser_use MCP
  participant Main as Desktop Main Runtime
  participant View as Retained Webview

  UI->>Host: create/resume PixCode session
  Host->>Host: resolve feature policy
  Host->>MCP: start loopback HTTP server when enabled
  Host->>Agent: session/new or session/load with injected mcpServers
  Agent->>MCP: tools/call browser
  MCP->>Host: executeBrowserCommand(sessionRef, instanceRef)
  Host->>Main: AutomationSurfacePlatformRequest
  Main->>UI: AutomationSurfaceEvent(open/focus/state)
  UI->>View: mount retained browser webview
  UI->>Main: attachAutomationSurfaceView(webContentsId)
  Main->>View: guest preload command
  View-->>Main: guest preload reply
  Main-->>Host: AutomationSurfacePlatformResponse
  Host-->>MCP: MCP result text/image
  MCP-->>Agent: tool result
```

## z-ai-pc Migration Notes

- Keep the good shape: per-session MCP and runtime-managed sessions.
- Improve naming and extensibility: `BrowserRuntime` becomes provider under `AutomationSurfaceRuntime`.
- Replace globals with DI and typed host/main bridge.
- Replace bare `sessionID` with `AutomationSurfaceSessionRef`.
- Replace browser-only side pane state with `AutomationSurfaceSidePaneTab`.
- Preserve z-code remote-control boundaries and workspace identity rules.

## Self-Review

- Confirmed item 1: Plan uses built-in session-injected MCP and defines both enable and auto-open switches.
- Confirmed item 2: Plan introduces generic `AutomationSurfaceSession` / `AutomationSurfaceInstance` / provider structure for browser, iOS simulator, and Android emulator.
- Confirmed item 3: Plan reuses z-ai-pc's per-session/runtime shape but explicitly fixes z-code-specific gaps: DI, workspace identity, clientMode, host/main bridge, preload scope, remote-control boundaries, logging, settings, and i18n.
- Complete scanning: All missions include specific documents, validation orders and expected results.
- Residual risk: Electron sandbox-compatible guest preload must be verified in Task 5. If current Electron cannot load the preload with `sandbox=true`, keep `sandbox=false` only for automation partition and document the reason in code and docs.
