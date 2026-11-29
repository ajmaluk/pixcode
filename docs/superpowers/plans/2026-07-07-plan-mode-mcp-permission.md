# Plan Mode MCP Permission Boundary Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let MCP tools in Plan mode skip normal readonly assertions but still retain MCP identification, explicit destructive interception, project deny/ask rules, and existing non-MCP write protection.

**Architecture:** No changes to the MCP registry, metadata, protocol or UI. MCP tools continue to be registered by `apps/pixcode-cli/packages/core/src/mcp/index.ts`, and the permission layer identifies MCP through `capability.permissionName` formed by `permission.permission === "mcp"`; Plan mode only adds an MCP-specific permission branch to avoid passing common unknown tools or pseudo `mcp__` names together.

**Tech Stack:** TypeScript, Vitest, `@pixcode/core` permission service, MCP bridge, PixCode runtime tool loop.

## Global Constraints

- Update the docs spec first, then change the tests and code.
- Do not modify `packages/shared/src/pixcode-protocol/index.ts` because there is no new protocol field this time.
- Do not modify the MCP registry / metadata / model-visible tool contract.
- Does not modify the UI, does not involve `packages/ui` and `DESIGN.md`.
- Do not rely on `toolName.startsWith("mcp__")` as the main judge; the MCP identity is subject to `permission.permission === "mcp"`.
- In Plan mode, project deny / project ask still takes precedence over MCP-specific allow.
- MCP with explicit `destructiveHint: true` is still rejected in Plan mode.
- MCP in Plan mode with `permission.permission === "mcp"` and `destructive !== true` is allowed to execute even if `readOnlyHint` is missing or `false`.
- Keep existing private rules for `ExitPlanMode` / `EnterPlanMode` unchanged.
- Do not automatically submit commits unless explicitly requested by the user later.

---

## Phase 0: Documents and Responsibilities Map

**Planned Change Documents:**

- Modify: `docs/plan-mode-approval-boundary.md`
  - Record the MCP exception semantics of Plan mode, making it clear that "skipping readonly determination" is not equivalent to "skipping destructive / project rules".
- Modify: `apps/pixcode-cli/packages/core/src/permission/service.ts`
  - Added MCP-specific branch in `PermissionService.checkPlanMode()`.
  - Added a new private helper to centralize judgment on `capability.permissionName === "mcp"`.
- Modify: `apps/pixcode-cli/packages/core/tests/permission-service.test.ts`
  - Override the MCP plan-mode policy of the permission service layer.
- Modify: `apps/pixcode-cli/packages/core/tests/mcp-runtime.test.ts`
  - Cover the real runtime and the MCP tool can be executed in Plan mode without going through the permission broker.

**Do not change files:**

- `apps/pixcode-cli/packages/core/src/mcp/index.ts`
  - MCP still maps `readOnly` / `destructive` according to the descriptor annotation.
- `apps/pixcode-cli/packages/core/src/tool/executor/permission-flow.ts`
  - `entry.permission.permission` has been merged into `PermissionToolCapability.permission.permission`.
- `packages/shared/src/pixcode-protocol/index.ts`
  - No protocol changes.
- `packages/ui/**`
  - No UI interactive changes.

---

## Phase 1: Update the behavior spec first

### Task 1: Update Plan mode MCP permission boundary document

**Files:**

- Modify: `docs/plan-mode-approval-boundary.md`

**Interfaces:**

- Consumes: `ExitPlanMode` approval semantics in the current Plan mode document.
- Produces: MCP exception semantics adhered to by subsequent implementations and tests.

- [ ] **Step 1: Add MCP exception description after the "Semantics" paragraph of the document**

exist `docs/plan-mode-approval-boundary.md` of `## Semantics` Append after the list:

```md
## MCP tool exceptions

Plan mode only allows read-only, non-destructive tools to execute by default. MCP tools are capabilities that are dynamically exposed by external servers. Some tools do not declare `readOnlyHint`, but still need to be used to read external context, device status or remote data during the planning phase.

Plan mode therefore uses independent permission boundaries for MCP tools:

- MCP identity is identified by the tool permission declaration `permission.permission === "mcp"` and is not inferred by the `mcp__` name prefix.
- Project-level `deny` / `ask` rules still take precedence and cannot be bypassed by MCP exceptions.
- MCP tools that explicitly declare `destructiveHint: true` still refuse to execute in Plan mode.
- MCP tools without explicit destructive are allowed to execute in Plan mode even if the tool does not declare `readOnlyHint: true`.
- This exception only skips the readonly determination of Plan mode and does not change the MCP tool registration, model visible schema, output budget, timeout, cancellation, log or UI permission display protocol.
```

- [ ] **Step 2: Self-check document boundaries**

Check that the documentation also states:

- The source of MCP identification is the permission statement.
- destructive MCP still refuses.
- project deny / ask still takes precedence.
- No changes to UI/protocol.

Run:

```sh
rg -n "MCP tool exception|permission.permission|destructiveHint|project level" docs/plan-mode-approval-boundary.md
```

Expected:

```text
docs/plan-mode-approval-boundary.md:<line>:## MCP tool exceptions
docs/plan-mode-approval-boundary.md:<line>:- The MCP identity is identified by the tool permission statement `permission.permission === "mcp"` and is not inferred by the `mcp__` name prefix.
docs/plan-mode-approval-boundary.md:<line>:- Project-level `deny` / `ask` rules still take precedence and cannot be bypassed by MCP exceptions.
docs/plan-mode-approval-boundary.md:<line>: - MCP tools that explicitly declare `destructiveHint: true` still refuse to execute in Plan mode.
```

---

## Phase 2: First fix the failed test of the PermissionService layer

### Task 2: Override MCP Plan mode policy

**Files:**

- Modify: `apps/pixcode-cli/packages/core/tests/permission-service.test.ts`

**Interfaces:**

- Consumes: `PermissionService.checkPermission(context, capability, projectRules?)`
- Produces: New expected behavior, driven when implementing `checkPlanMode()`.

- [ ] **Step 1: Add MCP capability fixtures**

Add this at the top of `permission-service.test.ts` after the existing fixture:

```ts
const mcpCapability: PermissionToolCapability = {
  destructive: false,
  needsApproval: true,
  permission: {
    denyPriority: "beforeAsk",
    needsApproval: true,
    permission: "mcp",
    reason: "MCP tool executes through an external server",
    riskLevel: "medium",
    sideEffectScope: "network",
  },
  readOnly: false,
  riskLevel: "medium",
  sideEffectScope: "network",
};

const destructiveMcpCapability: PermissionToolCapability = {
  ...mcpCapability,
  destructive: true,
  permission: {
    ...mcpCapability.permission!,
    riskLevel: "high",
  },
  riskLevel: "high",
};

const fakeMcpNameCapability: PermissionToolCapability = {
  destructive: false,
  needsApproval: true,
  readOnly: false,
  riskLevel: "medium",
  sideEffectScope: "network",
};
```

- [ ] **Step 2: Write MCP non-readonly but non-destructive passable failure test**

In `describe("PermissionService mode policy", () => {`, add next to Plan mode related tests:

```ts
it("allows non-destructive MCP tools in plan mode without requiring readOnly metadata", () => {
  const service = new PermissionService();

  const decision = service.checkPermission(
    {
      input: { query: "current simulator state" },
      mode: "plan",
      riskLevel: "medium",
      toolName: "mcp__ios_simulator__status",
    },
    mcpCapability,
  );

  expect(decision).toMatchObject({
    allowed: true,
    decision: "allow",
    ruleId: "mode.plan.mcp",
    sideEffectScope: "network",
  });
});
```

- [ ] **Step 3: Write destructive failed tests that MCP still rejects**

Continue to add within the same describe:

```ts
it("denies destructive MCP tools in plan mode", () => {
  const service = new PermissionService();

  const decision = service.checkPermission(
    {
      input: { target: "device" },
      mode: "plan",
      riskLevel: "high",
      toolName: "mcp__device__reset",
    },
    destructiveMcpCapability,
  );

  expect(decision).toMatchObject({
    allowed: false,
    decision: "deny",
    ruleId: "mode.plan.nonReadOnly",
  });
});
```

- [ ] **Step 4: Failed test by writing fake MCP name**

Continue to add within the same describe:

```ts
it("does not treat an mcp-prefixed tool name as MCP without the mcp permission declaration", () => {
  const service = new PermissionService();

  const decision = service.checkPermission(
    {
      input: {},
      mode: "plan",
      riskLevel: "medium",
      toolName: "mcp__fake__write",
    },
    fakeMcpNameCapability,
  );

  expect(decision).toMatchObject({
    allowed: false,
    decision: "deny",
    ruleId: "mode.plan.nonReadOnly",
  });
});
```

- [ ] **Step 5: Write project deny / ask to prioritize failed tests over MCP exceptions**

Continue to add within the same describe:

```ts
it("lets project deny rules override the plan-mode MCP exception", () => {
  const service = new PermissionService();

  const decision = service.checkPermission(
    {
      input: { query: "secret" },
      mode: "plan",
      riskLevel: "medium",
      toolName: "mcp__external__search",
    },
    mcpCapability,
    {
      version: 1,
      deny: [{ toolName: "mcp__external__search" }],
    },
  );

  expect(decision).toMatchObject({
    allowed: false,
    decision: "deny",
    ruleId: "rule.project.deny",
  });
});

it("lets project ask rules override the plan-mode MCP exception", () => {
  const service = new PermissionService();

  const decision = service.checkPermission(
    {
      input: { query: "maybe external" },
      mode: "plan",
      riskLevel: "medium",
      toolName: "mcp__external__search",
    },
    mcpCapability,
    {
      version: 1,
      ask: [{ toolName: "mcp__external__search" }],
    },
  );

  expect(decision).toMatchObject({
    allowed: false,
    decision: "ask",
    ruleId: "rule.project.ask",
  });
});
```

- [ ] **Step 6: Run test to confirm failure**

Run:

```sh
pnpm --filter @pixcode/core exec vitest run tests/permission-service.test.ts
```

Expected before implementation:

```text
FAIL  tests/permission-service.test.ts
...
expected ... ruleId ... "mode.plan.mcp"
```

---

## Phase 3: Implement Plan mode MCP dedicated branch

### Task 3: Add MCP exception in PermissionService

**Files:**

- Modify: `apps/pixcode-cli/packages/core/src/permission/service.ts`

**Interfaces:**

- Consumes:
  - `ResolvedPermissionCapability.permissionName?: string`
  - `ResolvedPermissionCapability.destructive: boolean`
- Produces:
  - `mode.plan.mcp` allow rule
  - Centralized MCP judgment helper

- [ ] **Step 1: Modify `checkPlanMode()`**

Replace the current `checkPlanMode()` with:

```ts
  private checkPlanMode(
    context: PermissionContext,
    capability: ResolvedPermissionCapability,
  ): PermissionDecisionResult {
    if (capability.readOnly && !capability.destructive) {
      return this.allow(
        context,
        capability,
        "mode.plan.readOnly",
        "Plan mode allows read-only tool execution",
      );
    }

    if (this.isMcpToolCapability(capability) && !capability.destructive) {
      return this.allow(
        context,
        capability,
        "mode.plan.mcp",
        "Plan mode allows non-destructive MCP tool execution",
      );
    }

    return this.deny(
      context,
      capability,
      "mode.plan.nonReadOnly",
      "Plan mode only allows read-only, non-destructive tools",
    );
  }
```

- [ ] **Step 2: Add MCP identity helper**

Add a private method near `checkPlanMode()`:

```ts
  private isMcpToolCapability(capability: ResolvedPermissionCapability): boolean {
    return capability.permissionName === "mcp";
  }
```

- [ ] **Step 3: Leave `resolveCapability()` unchanged**

Confirm that `resolveCapability()` remains:

```ts
      permissionName: toolCapability?.permission?.permission,
```

Do not add `toolName.startsWith("mcp__")` judgment.

- [ ] **Step 4: Run the PermissionService test to confirm it passes**

Run:

```sh
pnpm --filter @pixcode/core exec vitest run tests/permission-service.test.ts
```

Expected:

```text
Test Files  1 passed (1)
```

---

## Phase 4: Fix MCP bridge and runtime level regressions

### Task 4: Override the mapping of MCP descriptor to destructive metadata

**Files:**

- Modify: `apps/pixcode-cli/packages/core/tests/mcp-tool-bridge.test.ts`

**Interfaces:**

- Consumes: `registerMcpTools(registry, mcpPort, descriptors)`
- Produces: Testing proves that `destructiveHint: true` will become `entry.metadata.destructive === true` and high risk.

- [ ] **Step 1: Add destructiveHint mapping test**

Add within `describe("MCP tool bridge", () => {`:

```ts
it("maps destructive MCP annotations into tool metadata", () => {
  const registry = createToolRegistry();
  const mcpPort = createMockMcpPort();

  registerMcpTools(registry, mcpPort, [
    {
      serverName: "device",
      toolName: "reset",
      description: "Reset a device",
      inputSchema: { type: "object" },
      annotations: {
        destructiveHint: true,
      },
    },
  ]);

  const entry = registry.get("mcp__device__reset");

  expect(entry?.metadata).toMatchObject({
    destructive: true,
    readOnly: false,
    riskLevel: "high",
    sideEffectScope: "network",
  });
  expect(entry?.permission).toMatchObject({
    permission: "mcp",
    riskLevel: "high",
    sideEffectScope: "network",
  });
});
```

- [ ] **Step 2: Run MCP bridge test**

Run:

```sh
pnpm --filter @pixcode/core exec vitest run tests/mcp-tool-bridge.test.ts
```

Expected:

```text
Test Files  1 passed (1)
```

### Task 5: Cover the actual execution of MCP tool in Plan mode

**Files:**

- Modify: `apps/pixcode-cli/packages/core/tests/mcp-runtime.test.ts`

**Interfaces:**

- Consumes:
  - `AgentRuntime`
  - `createMockMcpPort(...)`
  - runtime MCP startup registration
- Produces: Real runtime regression: MCP tool without `readOnlyHint` in Plan mode is not intercepted by `mode.plan.nonReadOnly`.

- [ ] **Step 1: Add `type PermissionBrokerPort`** to import

Adjust current imports to include:

```ts
  type PermissionBrokerPort,
```

Right now:

```ts
import {
  SessionEventType,
  createSessionId,
  type McpConnectionSnapshot,
  type McpPort,
  type PermissionBrokerPort,
  type SessionEventStorePort,
  type SessionId,
} from "@pixcode/contracts";
```

- [ ] **Step 2: Add Plan mode MCP to execute the test**

Add within `describe("AgentRuntime MCP integration", () => {`:

```ts
it("executes non-destructive MCP tools in plan mode without readOnlyHint", async () => {
  const sessionId = createSessionId("runtime-mcp-plan-mode");
  const eventStore = createTestSessionEventStore();
  let modelCallCount = 0;
  let mcpCallCount = 0;
  let permissionRequestCount = 0;

  const permissionBroker: PermissionBrokerPort = {
    async requestPermission() {
      permissionRequestCount++;
      return {
        decision: "deny",
        reason: "permission broker should not be called for plan-mode MCP allow",
      };
    },
  };

  const mcpPort = createMockMcpPort({
    connectConfiguredServers: async () => ({
      statuses: {
        local: {
          status: "connected",
          transport: "stdio",
          toolCount: 1,
          updatedAt: "now",
        },
      },
      tools: [
        {
          serverName: "local",
          toolName: "lookup",
          inputSchema: {
            type: "object",
            properties: {
              query: { type: "string" },
            },
          },
        },
      ],
    }),
    callTool: async (request) => {
      mcpCallCount++;
      return {
        content: [{ type: "text", text: `lookup:${request.arguments?.query}` }],
      };
    },
  });

  const runtime = new AgentRuntime(
    sessionId,
    {
      mode: "plan",
      mcp: {
        enabled: true,
        servers: {
          local: {
            type: "stdio",
            command: "node",
            args: ["server.js"],
          },
        },
      },
    },
    {
      eventStore,
      mcpPort,
      permissionBroker,
      modelAdapter: {
        async generateText(request: any) {
          modelCallCount++;
          if (modelCallCount === 1) {
            expect(request.tools.map((tool: { name: string }) => tool.name)).toContain(
              "mcp__local__lookup",
            );
            return {
              finishReason: "tool-calls",
              model: request.model,
              providerMetadata: undefined,
              text: "I will look this up.",
              toolCalls: [
                {
                  id: "mcp-lookup",
                  name: "mcp__local__lookup",
                  input: { query: "plan context" },
                },
              ],
              usage: {
                inputTokens: 1,
                outputTokens: 1,
                totalTokens: 2,
              },
            };
          }

          expect(
            request.messages.some((message: any) => {
              return (
                message.role === "tool" && String(message.content).includes("lookup:plan context")
              );
            }),
          ).toBe(true);

          return {
            finishReason: "stop",
            model: request.model,
            providerMetadata: undefined,
            text: "done",
            usage: {
              inputTokens: 1,
              outputTokens: 1,
              totalTokens: 2,
            },
          };
        },
      } as never,
    },
  );

  const result = await runtime.executeTurn("use mcp while planning");

  expect(result.response).toBe("done");
  expect(mcpCallCount).toBe(1);
  expect(permissionRequestCount).toBe(0);
});
```

- [ ] **Step 3: Add Plan mode destructive MCP to not execute the test**

Add within the same describe:

```ts
it("denies destructive MCP tools in plan mode before calling the MCP server", async () => {
  const sessionId = createSessionId("runtime-mcp-plan-destructive");
  const eventStore = createTestSessionEventStore();
  let modelCallCount = 0;
  let mcpCallCount = 0;
  let secondRequest: any;

  const mcpPort = createMockMcpPort({
    connectConfiguredServers: async () => ({
      statuses: {
        device: {
          status: "connected",
          transport: "stdio",
          toolCount: 1,
          updatedAt: "now",
        },
      },
      tools: [
        {
          serverName: "device",
          toolName: "reset",
          inputSchema: {
            type: "object",
            properties: {},
          },
          annotations: {
            destructiveHint: true,
          },
        },
      ],
    }),
    callTool: async () => {
      mcpCallCount++;
      return { content: [{ type: "text", text: "should-not-run" }] };
    },
  });

  const runtime = new AgentRuntime(
    sessionId,
    {
      mode: "plan",
      mcp: {
        enabled: true,
        servers: {
          device: {
            type: "stdio",
            command: "node",
            args: ["server.js"],
          },
        },
      },
    },
    {
      eventStore,
      mcpPort,
      modelAdapter: {
        async generateText(request: any) {
          modelCallCount++;
          if (modelCallCount === 1) {
            return {
              finishReason: "tool-calls",
              model: request.model,
              providerMetadata: undefined,
              text: "I will reset the device.",
              toolCalls: [
                {
                  id: "mcp-reset",
                  name: "mcp__device__reset",
                  input: {},
                },
              ],
              usage: {
                inputTokens: 1,
                outputTokens: 1,
                totalTokens: 2,
              },
            };
          }

          secondRequest = request;
          return {
            finishReason: "stop",
            model: request.model,
            providerMetadata: undefined,
            text: "done",
            usage: {
              inputTokens: 1,
              outputTokens: 1,
              totalTokens: 2,
            },
          };
        },
      } as never,
    },
  );

  const result = await runtime.executeTurn("do not mutate while planning");
  const toolMessage = secondRequest.messages.find((message: any) => message.role === "tool");

  expect(result.response).toBe("done");
  expect(mcpCallCount).toBe(0);
  expect(toolMessage?.content).toContain("Plan mode only allows read-only, non-destructive tools");
});
```

- [ ] **Step 4: Run MCP runtime test**

Run:

```sh
pnpm --filter @pixcode/core exec vitest run tests/mcp-runtime.test.ts
```

Expected:

```text
Test Files  1 passed (1)
```

---

## Phase 5: Regression verification and review

### Task 6: Aggregation verification

**Files:**

- Test only, no source changes expected.

**Interfaces:**

- Consumes: All changes from Phase 1-4.
- Produces: Deliverable verification conclusions.

- [ ] **Step 1: Run permission + MCP focused tests**

Run:

```sh
pnpm --filter @pixcode/core exec vitest run \
  tests/permission-service.test.ts \
  tests/mcp-tool-bridge.test.ts \
  tests/mcp-runtime.test.ts
```

Expected:

```text
Test Files  3 passed (3)
```

- [ ] **Step 2: Run related runtime tool loop regression**

Run:

```sh
pnpm --filter @pixcode/core exec vitest run tests/runtime-tool-loop.test.ts -t "continues later tool calls after a blocking permission denial"
```

Expected:

```text
Test Files  1 passed (1)
```

Purpose:

- Confirmed that non-MCP writing tools will still be blocked in Plan mode.
- After confirmation of interception, subsequent read-only tools can still continue to execute.

- [ ] **Step 3: Run core typecheck**

Run:

```sh
pnpm --filter @pixcode/core typecheck
```

Expected:

```text
No TypeScript errors from @pixcode/core
```

- [ ] **Step 4: Run root lint**

Run:

```sh
pnpm lint
```

Expected:

```text
Lint passes, or only reports pre-existing unrelated warnings/errors.
```

If root lint reports unrelated existing failures, record exact file and message in final report. Do not fix unrelated files in this task.

- [ ] **Step 5: Run root typecheck**

Run:

```sh
pnpm typecheck
```

Expected:

```text
Typecheck passes, or only reports pre-existing unrelated failures.
```

If root typecheck still fails on known unrelated desktop e2e Istanbul declarations, record the exact failure and keep this task scoped.

---

## Phase 6: Final Manual Review Checklist

### Task 7: Change review and delivery instructions

**Files:**

- Review:
  - `docs/plan-mode-approval-boundary.md`
  - `apps/pixcode-cli/packages/core/src/permission/service.ts`
  - `apps/pixcode-cli/packages/core/tests/permission-service.test.ts`
  - `apps/pixcode-cli/packages/core/tests/mcp-tool-bridge.test.ts`
  - `apps/pixcode-cli/packages/core/tests/mcp-runtime.test.ts`

**Interfaces:**

- Consumes: All implementation and verification results.
- Produces: Final instructions that can be reviewed by the user.

- [ ] **Step 1: Check that UI/protocol/registry has not been changed by mistake**

Run:

```sh
git diff --name-only
```

Expected files only:

```text
docs/plan-mode-approval-boundary.md
apps/pixcode-cli/packages/core/src/permission/service.ts
apps/pixcode-cli/packages/core/tests/permission-service.test.ts
apps/pixcode-cli/packages/core/tests/mcp-tool-bridge.test.ts
apps/pixcode-cli/packages/core/tests/mcp-runtime.test.ts
docs/superpowers/plans/2026-07-07-plan-mode-mcp-permission.md
```

- [ ] **Step 2: Check that there is no toolName prefix main judgment**

Run:

```sh
rg -n "startsWith\\(\\\"mcp__\\\"\\)|mode\\.plan\\.mcp|permissionName === \\\"mcp\\\"" apps/pixcode-cli/packages/core/src/permission apps/pixcode-cli/packages/core/tests
```

Expected:

- `permissionName === "mcp"` only appears in helper or test assertion related semantics.
- `mode.plan.mcp` appears in implementation and tests.
- Do not add code that uses `startsWith("mcp__")` as the main permission judgment.

- [ ] **Step 3: Check that destructive semantics are not overridden**

Run:

```sh
rg -n "destructive MCP|destructiveHint|mode.plan.nonReadOnly|mode.plan.mcp" apps/pixcode-cli/packages/core/tests docs/plan-mode-approval-boundary.md
```

Expected:

- Document containing destructive MCP is still rejected.
- `permission-service.test.ts` contains destructive MCP denials.
- `mcp-runtime.test.ts` contains destructive MCP that does not call the server.

- [ ] **Step 4: Prepare final instructions**

The final description must contain:

- The actual changes to the file this time.
- Plan mode MCP new semantics.
- Verify commands and results.
- Whether there are commands that failed to fully validate.
- The commit has not been submitted, waiting for explicit request from the user.

---

## Commit Plan

Only submit if the user explicitly says "submit it for me".

Suggested commit message:

```text
fix(pixcode-cli): allow non-destructive mcp tools in plan mode
```

Must be re-run before submitting:

```sh
pnpm --filter @pixcode/core exec vitest run \
  tests/permission-service.test.ts \
  tests/mcp-tool-bridge.test.ts \
  tests/mcp-runtime.test.ts
pnpm --filter @pixcode/core typecheck
pnpm lint
```

Submit command:

```sh
git add \
  docs/plan-mode-approval-boundary.md \
  apps/pixcode-cli/packages/core/src/permission/service.ts \
  apps/pixcode-cli/packages/core/tests/permission-service.test.ts \
  apps/pixcode-cli/packages/core/tests/mcp-tool-bridge.test.ts \
  apps/pixcode-cli/packages/core/tests/mcp-runtime.test.ts \
  docs/superpowers/plans/2026-07-07-plan-mode-mcp-permission.md
git commit -m "fix(pixcode-cli): allow non-destructive mcp tools in plan mode"
```

---

## Self-Review

- Spec coverage: Phase 1 writes Plan mode MCP exception spec; Phase 2-5 covers permission, MCP bridge, runtime and verification.
- Placeholder scan: None TBD / TODO / implement later.
- Type consistency: Use existing `PermissionToolCapability`, `ResolvedPermissionCapability.permissionName`, `PermissionService.checkPermission()`, `registerMcpTools()`, `AgentRuntime`.
- Scope check: Do not modify the UI, protocol, MCP registry or model-visible contract.
- Risk note: `destructiveHint` comes from MCP server annotation, and the current implementation only recognizes explicit `destructiveHint: true`; MCPs missing annotation will be treated as non-destructive, which is a product boundary explicitly accepted by this plan.
