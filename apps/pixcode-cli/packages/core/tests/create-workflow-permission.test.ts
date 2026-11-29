import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import {
  HookEventName,
  SessionEventType,
  createRootTraceContext,
  createSessionId,
  createToolCallId,
  createTurnId,
  type CollaborationMode,
  type CreateWorkflowOutput,
  type DynamicWorkflowRunPort,
  type DynamicWorkflowRunSubmitRequest,
  type ModelCatalogEntry,
  type ModelCatalogPort,
  type PermissionBrokerPort,
  type PermissionBrokerRequest,
  type PermissionRequestedPayload,
  type SessionEvent,
  type SessionStorePort,
  type ToolExecutionResult,
} from "@pixcode/contracts";
import { PermissionService, defaultPermissionConfig } from "../src/permission/service.js";
import { createToolExecutor } from "../src/tool/executor.js";
import { createWorkflowToolEntry } from "../src/tool/handlers/create-workflow.js";
import { createToolRegistry } from "../src/tool/registry.js";
import type { HookRunner } from "../src/hooks/index.js";
import type { ToolEntry } from "../src/tool/types.js";

// Count the actual number of compilations and make the memory slot of "folding the pre-gate analysis into the handler's own analysis" assertable.
// Use importOriginal to keep the analysis itself true - the display assertion below relies on the true causal graph.
const { analyzedScripts } = vi.hoisted(() => ({ analyzedScripts: [] as string[] }));

vi.mock("@pixcode/dynamic-workflow", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@pixcode/dynamic-workflow")>();
  return {
    ...actual,
    analyzeWorkflowScript: (script: string) => {
      analyzedScripts.push(script);
      return actual.analyzeWorkflowScript(script);
    },
  };
});

// The memory slot is a single slot and is keyed according to the original text of the script, so each use case uses its own script; otherwise, the analysis of the previous use case is saved.
// Will directly satisfy the assertion of the next use case.
function cleanScript(actor: string): string {
  return [
    "interface R { done: boolean }",
    `const r = await agent("${actor}").ask<R>("do");`,
    "return r.done;",
  ].join("\n");
}

/** The script in the analyzer corpus (the same corpus and the same reading method as create-workflow-tool.test.ts). */
function fixture(name: string): string {
  return readFileSync(
    new URL(`../../dynamic-workflow/tests/graphs/${name}`, import.meta.url),
    "utf8",
  );
}

const BROKEN_SCRIPT = 'const x: number = "s";';

// Each call to CreateWorkflow will complete the script into a draft under `<cwd>/.pixcode/workflow-drafts/` (can be edited or written).
// The default working directory of the executor is ".", which will resolve to the cwd of the vitest process - which is the directory of this package - so every time it is run
// Just dozens of drafts are leaked into the source tree (this directory comes with `*` .gitignore, which is invisible to git status). So every call
// If it falls in this temporary directory, delete it after running.
const TEST_CWD = mkdtempSync(join(tmpdir(), "pixcode-create-workflow-permission-"));

afterAll(() => {
  rmSync(TEST_CWD, { recursive: true, force: true });
});

interface RunOptions {
  broker?: PermissionBrokerPort;
  dynamicWorkflowRunPort?: DynamicWorkflowRunPort;
  entry?: ToolEntry;
  hookRunner?: HookRunner;
  /** Concurrency upper bound in tool input (model surface field `max_concurrency`). */
  maxConcurrency?: number;
  /** The model directory of the host; its absence means "this machine cannot select subagent models". */
  modelCatalogPort?: ModelCatalogPort;
  mode?: CollaborationMode;
  /** The subagent model in the tool input (model surface field `subagent_model`) is passed as the user says. */
  subagentModel?: string;
  name: string;
  /** Permission service instance shared across calls (confirmation-free carrier for sessions, see Round 7 use case). */
  permissionService?: PermissionService;
  script: string;
  /** session store stub: used to assert that session authorization never falls under project-level rules. */
  sessionStore?: SessionStorePort;
  /** Optional display name in tool input (`options.name` is already taken by session/invocation id). */
  workflowName?: string;
  workingDirectory?: string;
}

interface RunOutcome {
  brokerRequests: PermissionBrokerRequest[];
  events: SessionEvent[];
  permissionRequested: PermissionRequestedPayload[];
  result: ToolExecutionResult;
}

/**
 * Record the stub port for submit requests. Only implement submit (the only method reached by handler), and other methods will be called when they are called.
 * Throwing an error - This file tests the submission path. Any access to getTask/cancel indicates that the wiring is off track.
 *
 * `defaultConcurrency` `defaultConcurrency` does not provide a port by default: that is exactly the shape of "the port of the old host does not have this method",
 * It is also true that most use cases should not care about concurrency.
 */
function stubRunPort(
  runId: string,
  defaultConcurrency?: number,
): {
  port: DynamicWorkflowRunPort;
  submits: DynamicWorkflowRunSubmitRequest[];
} {
  const submits: DynamicWorkflowRunSubmitRequest[] = [];
  const unreachable = (name: string) => () => {
    throw new Error(`stubRunPort.${name} must not be touched by the CreateWorkflow handler`);
  };
  return {
    port: {
      async submit(request) {
        submits.push(request);
        return { ok: true, runId };
      },
      ...(defaultConcurrency === undefined ? {} : { defaultConcurrency: () => defaultConcurrency }),
      getTask: unreachable("getTask"),
      waitForTask: unreachable("waitForTask"),
      cancel: unreachable("cancel"),
      listEvents: unreachable("listEvents"),
    } as unknown as DynamicWorkflowRunPort,
    submits,
  };
}

async function run(options: RunOptions): Promise<RunOutcome> {
  const sessionId = createSessionId(options.name);
  const turnId = createTurnId(options.name);
  const traceContext = createRootTraceContext({ sessionId, turnId });
  const events: SessionEvent[] = [];
  const brokerRequests: PermissionBrokerRequest[] = [];
  const permissionBroker: PermissionBrokerPort = {
    async requestPermission(request, requestOptions) {
      brokerRequests.push(request);
      return (
        options.broker?.requestPermission(request, requestOptions) ?? { decision: "allow" as const }
      );
    },
  };

  const registry = createToolRegistry();
  registry.register(options.entry ?? createWorkflowToolEntry);
  const executor = createToolExecutor({
    emitEvent: async (event) => {
      events.push(event);
    },
    ...(options.dynamicWorkflowRunPort
      ? { dynamicWorkflowRunPort: options.dynamicWorkflowRunPort }
      : {}),
    ...(options.hookRunner ? { hookRunner: options.hookRunner } : {}),
    ...(options.modelCatalogPort ? { modelCatalogPort: options.modelCatalogPort } : {}),
    mode: options.mode ?? "build",
    permissionBroker,
    permissionService: options.permissionService ?? new PermissionService(defaultPermissionConfig),
    registry,
    sessionId,
    ...(options.sessionStore ? { sessionStore: options.sessionStore } : {}),
    turnId,
    traceContext,
    workingDirectory: options.workingDirectory ?? TEST_CWD,
  });

  const result = await executor.execute(
    {
      id: createToolCallId(options.name),
      input: {
        script: options.script,
        ...(options.workflowName === undefined ? {} : { name: options.workflowName }),
        ...(options.maxConcurrency === undefined
          ? {}
          : { max_concurrency: options.maxConcurrency }),
        ...(options.subagentModel === undefined ? {} : { subagent_model: options.subagentModel }),
      },
      name: "CreateWorkflow",
    },
    { traceContext },
  );

  return {
    brokerRequests,
    events,
    permissionRequested: events
      .filter((event) => event.type === SessionEventType.PermissionRequested)
      .map((event) => event.payload as PermissionRequestedPayload),
    result,
  };
}

describe("CreateWorkflow run confirmation", () => {
  it("asks with a causality-graph preview and the session-scoped always-allow policy for a clean script", async () => {
    const script = cleanScript("preview");
    analyzedScripts.length = 0;

    const outcome = await run({ name: "create-workflow-ask", script });

    expect(outcome.permissionRequested).toHaveLength(1);
    const payload = outcome.permissionRequested[0]!;
    // Round 7: The project-level always allow is still being cut and replaced with a session-scoped confirmation-free option.
    expect(payload.optionsPolicy).toBe("session-always-allow");
    expect(payload.display?.kind).toBe("create_workflow");
    const display = payload.display as { causalityGraph?: { steps: unknown[] }; ok?: boolean };
    expect(display.ok).toBe(true);
    expect(display.causalityGraph?.steps).toHaveLength(1);

    // The broker request must also carry a policy: legacy reverse RPC synthesizes the option list by itself, and will still be given without it.
    // "Always allow this item".
    expect(outcome.brokerRequests).toHaveLength(1);
    expect(outcome.brokerRequests[0]!.optionsPolicy).toBe("session-always-allow");

    expect(outcome.result.success).toBe(true);
    const output = outcome.result.output as CreateWorkflowOutput;
    expect(output.ok).toBe(true);
    expect(output.causalityGraph?.steps).toHaveLength(1);

    // Gate and handler share one compilation.
    expect(analyzedScripts.filter((entry) => entry === script)).toHaveLength(1);
  });

  it("skips the confirmation for a script that does not typecheck and returns diagnostics", async () => {
    const outcome = await run({ name: "create-workflow-broken", script: BROKEN_SCRIPT });

    expect(outcome.permissionRequested).toHaveLength(0);
    expect(outcome.events.map((event) => event.type)).toEqual([
      SessionEventType.ToolCallStarted,
      SessionEventType.ToolCallResult,
    ]);
    expect(outcome.result.success).toBe(true);
    const output = outcome.result.output as CreateWorkflowOutput;
    expect(output.ok).toBe(false);
    expect(output.diagnostics.length).toBeGreaterThan(0);
    expect(output.causalityGraph).toBeUndefined();
  });

  // The second round of user review: workflow is a large block of execution + model invocation, and any model must be asked. yolo direct
  // Neither release nor plan's readOnly release can beat alwaysAsk.
  for (const mode of ["yolo", "plan", "edit"] as const) {
    it(`${mode} mode also shows a dialog with the preview`, async () => {
      const script = cleanScript(`mode-${mode}`);
      analyzedScripts.length = 0;

      const outcome = await run({ mode, name: `create-workflow-${mode}`, script });

      expect(outcome.permissionRequested).toHaveLength(1);
      const payload = outcome.permissionRequested[0]!;
      expect(payload.display?.kind).toBe("create_workflow");
      expect(payload.optionsPolicy).toBe("session-always-allow");
      expect(outcome.brokerRequests).toHaveLength(1);
      // Since the pop-up window is going to appear, the pre-gate analysis must also be run in these modes; it is still only compiled once.
      expect(analyzedScripts.filter((entry_) => entry_ === script)).toHaveLength(1);
      expect(outcome.result.success).toBe(true);
      expect((outcome.result.output as CreateWorkflowOutput).ok).toBe(true);
    });
  }

  // Deliberately reserved exceptions, regardless of mode: there is nothing confirmable in scripts that cannot be compiled, so return to diagnosis directly.
  it("In yolo mode, the bad script still does not pop up, and returns directly to diagnosis", async () => {
    const outcome = await run({
      mode: "yolo",
      name: "create-workflow-broken-yolo",
      script: 'const y: number = "still broken";',
    });

    expect(outcome.permissionRequested).toHaveLength(0);
    expect(outcome.brokerRequests).toHaveLength(0);
    expect(outcome.result.success).toBe(true);
    const output = outcome.result.output as CreateWorkflowOutput;
    expect(output.ok).toBe(false);
    expect(output.diagnostics.length).toBeGreaterThan(0);
  });

  it("PreToolUse hook's allow cannot erase this confirmation", async () => {
    const hookRunner: HookRunner = {
      async run(input) {
        return input.hookEventName === HookEventName.PreToolUse
          ? { additionalContexts: [], permissionBehavior: "allow" }
          : { additionalContexts: [] };
      },
    };

    const outcome = await run({
      hookRunner,
      mode: "yolo",
      name: "create-workflow-pretooluse-allow",
      script: cleanScript("pretooluse"),
    });

    // For ordinary tools, this hook will raise ask to allow; alwaysAsk tools will not be affected.
    expect(outcome.permissionRequested).toHaveLength(1);
    expect(outcome.brokerRequests).toHaveLength(1);
    expect(outcome.result.success).toBe(true);
  });

  it("The PermissionRequest hook can still automatically answer this confirmation", async () => {
    const hookRunner: HookRunner = {
      async run(input) {
        return input.hookEventName === HookEventName.PermissionRequest
          ? {
              additionalContexts: [],
              permissionRequestResult: { behavior: "allow" },
            }
          : { additionalContexts: [] };
      },
    };

    const outcome = await run({
      // rebase semantic correction (2026-08-27): After staging introduces responder race, broker requests are always the same as
      // The hook chain is initiated concurrently (docs/design/v2/permission-responder-race.md), no longer "hook answers first"
      // Then the broker is not reached." Here, the broker is suspended and does not respond. Success can only come from the automatic response of the hook.
      // The use case still proves that hooks are valid automation exits.
      broker: {
        requestPermission: () => new Promise<never>(() => {}),
      },
      hookRunner,
      name: "create-workflow-permissionrequest-hook",
      script: cleanScript("auto-answer"),
    });

    // Regular automation exit: pop-up events are sent as usual (the UI will see it and close it with resolved),
    // The broker request is also initiated as usual, but the user does not need to respond - the hook wins the race.
    expect(outcome.permissionRequested).toHaveLength(1);
    expect(outcome.brokerRequests).toHaveLength(1);
    expect(outcome.events.some((event) => event.type === SessionEventType.PermissionResolved)).toBe(
      true,
    );
    expect(outcome.result.success).toBe(true);
    expect((outcome.result.output as CreateWorkflowOutput).ok).toBe(true);
  });

  it("still asks, without a preview, when the approval hook throws", async () => {
    const entry: ToolEntry = {
      ...createWorkflowToolEntry,
      prepareApproval: () => {
        throw new Error("preview build failed");
      },
    };

    const outcome = await run({
      entry,
      name: "create-workflow-hook-throws",
      script: cleanScript("throws"),
    });

    expect(outcome.permissionRequested).toHaveLength(1);
    const payload = outcome.permissionRequested[0]!;
    expect(payload.display).toBeUndefined();
    // The strategy comes from the tool declaration rather than the hook, so it still exists after the hook throws an error.
    expect(payload.optionsPolicy).toBe("session-always-allow");
    expect(outcome.brokerRequests).toHaveLength(1);
    expect(outcome.result.success).toBe(true);
  });

  // Control group: alwaysAsk is declared on a tool-by-tool basis and cannot easily change the pattern semantics of other tools.
  // Ordinary read-only tools should still be silently released under yolo.
  it("Does not affect other tools: ordinary read-only tools are still silently released under yolo", async () => {
    const sessionId = createSessionId("control-readonly");
    const turnId = createTurnId("control-readonly");
    const traceContext = createRootTraceContext({ sessionId, turnId });
    const events: SessionEvent[] = [];
    const requestPermission = vi.fn(async () => ({ decision: "allow" as const }));
    const registry = createToolRegistry();
    registry.register({
      capability: "Echo a value back without touching the outside world",
      metadata: {
        name: "ControlEcho",
        description: "Echo for permission-mode regression",
        readOnly: true,
        destructive: false,
        concurrentSafe: true,
        timeoutMs: 1_000,
        maxOutputBytes: 1_000,
        sideEffectScope: "none",
        riskLevel: "low",
        needsApproval: false,
      },
      handler: async (input) => input,
      inputSchema: { type: "object" },
      outputSchema: { type: "object" },
      permission: {
        permission: "read",
        reason: "ControlEcho has no side effects",
        riskLevel: "low",
        sideEffectScope: "none",
        needsApproval: false,
        patternSources: ["toolName"],
        denyPriority: "beforeAsk",
      },
      resultBudget: { maxInlineBytes: 1_000, maxModelBytes: 1_000, strategy: "truncate" },
      timeout: { defaultMs: 1_000, maxMs: 1_000, allowCallOverride: false },
      cancellation: { supported: false, cleanup: "none", userVisibleMessage: "n/a" },
      trace: {
        required: true,
        propagateToAdapters: false,
        recordInput: "summary",
        recordOutput: "summary",
      },
    });
    const executor = createToolExecutor({
      emitEvent: async (event) => {
        events.push(event);
      },
      mode: "yolo",
      permissionBroker: { requestPermission },
      permissionService: new PermissionService(defaultPermissionConfig),
      registry,
      sessionId,
      turnId,
      traceContext,
    });

    const result = await executor.execute(
      { id: createToolCallId("control-echo"), input: { ok: true }, name: "ControlEcho" },
      { traceContext },
    );

    expect(result.success).toBe(true);
    expect(requestPermission).not.toHaveBeenCalled();
    expect(events.some((event) => event.type === SessionEventType.PermissionRequested)).toBe(false);
  });

  it("returns a permission error when the confirmation is denied", async () => {
    const outcome = await run({
      broker: {
        async requestPermission() {
          return { decision: "deny", reason: "User declined to run the workflow" };
        },
      },
      name: "create-workflow-deny",
      script: cleanScript("deny"),
    });

    expect(outcome.permissionRequested).toHaveLength(1);
    expect(outcome.result.success).toBe(false);
    expect(outcome.result.error?.type).toBe("permission_denied");
    expect(outcome.result.error?.message).toContain("User declined to run the workflow");
    expect(outcome.events.some((event) => event.type === SessionEventType.ToolCallResult)).toBe(
      false,
    );
  });
});

// Confirmation-free session (docs/dynamic-workflow/launch.md "Always allow in this session"): broker response zone
// sessionPermissionUpdates → Subsequent CreateWorkflow within the same PermissionService instance will no longer ask;
// Authorize pure memory and never drop project rules; new instances (restart/cold recovery//new) start from scratch.
describe("CreateWorkflow always allow in this session", () => {
  const sessionAllow: PermissionBrokerPort = {
    async requestPermission(request) {
      return {
        decision: "allow",
        reason: "Approved for this session",
        sessionPermissionUpdates: [
          { behavior: "allow", rules: [{ toolName: request.toolName }], type: "addRules" },
        ],
      };
    },
  };

  function projectStoreSpy(): { sessionStore: SessionStorePort; saves: unknown[] } {
    const saves: unknown[] = [];
    const sessionStore = {
      async getSession() {
        return { projectID: "proj-1" };
      },
      async getProjectPermission() {
        return null;
      },
      async saveProjectPermission(input: unknown) {
        saves.push(input);
      },
    } as unknown as SessionStorePort;
    return { sessionStore, saves };
  }

  it("After the first pop-up window selects a session without confirmation, the second CreateWorkflow of the same session does not ask again and does not send a permission event.", async () => {
    const permissionService = new PermissionService(defaultPermissionConfig);
    const { sessionStore, saves } = projectStoreSpy();

    const first = await run({
      broker: sessionAllow,
      name: "session-allow-first",
      permissionService,
      script: cleanScript("first"),
      sessionStore,
    });
    expect(first.permissionRequested).toHaveLength(1);
    expect(first.brokerRequests).toHaveLength(1);
    expect(first.result.success).toBe(true);

    // No need to confirm if the script is different: it is this tool that is authorized, not a certain script.
    const second = await run({
      broker: {
        async requestPermission() {
          throw new Error("the second time must not ask the broker for confirmation again");
        },
      },
      mode: "plan",
      name: "session-allow-second",
      permissionService,
      script: cleanScript("second"),
      sessionStore,
    });
    expect(second.permissionRequested).toHaveLength(0);
    expect(second.brokerRequests).toHaveLength(0);
    expect(second.events.map((event) => event.type)).toEqual([
      SessionEventType.ToolCallStarted,
      SessionEventType.ToolCallResult,
    ]);
    expect(second.result.success).toBe(true);
    expect((second.result.output as CreateWorkflowOutput).ok).toBe(true);

    // Session authorization never falls under project-level rules.
    expect(saves).toHaveLength(0);
  });

  it("Authorization does not cross PermissionService instances: the first time a new instance (restart/cold recovery) pops up as usual", async () => {
    const granted = new PermissionService(defaultPermissionConfig);
    await run({
      broker: sessionAllow,
      name: "session-allow-restart-a",
      permissionService: granted,
      script: cleanScript("restart-a"),
    });

    const fresh = await run({
      name: "session-allow-restart-b",
      permissionService: new PermissionService(defaultPermissionConfig),
      script: cleanScript("restart-b"),
    });
    expect(fresh.permissionRequested).toHaveLength(1);
    expect(fresh.brokerRequests).toHaveLength(1);
  });

  it("Bad scripts still take the diagnostic path after authorization (proceed before gate, regardless of authorization)", async () => {
    const permissionService = new PermissionService(defaultPermissionConfig);
    await run({
      broker: sessionAllow,
      name: "session-allow-broken-a",
      permissionService,
      script: cleanScript("broken-a"),
    });

    const outcome = await run({
      name: "session-allow-broken-b",
      permissionService,
      script: BROKEN_SCRIPT,
    });
    expect(outcome.permissionRequested).toHaveLength(0);
    expect((outcome.result.output as CreateWorkflowOutput).ok).toBe(false);
  });
});

// Refine response (docs/dynamic-workflow/launch.md "Refine"): deny + workflow_refine_feedback
// Feedback needs to be upgraded to followUpUserInput (steer becomes a real user message), and tool_result only retains the bridging copy.
describe("CreateWorkflow Refine feedback", () => {
  it("Refine deny Upgrade the feedback to followUpUserInput, tool_result changes the bridge copy", async () => {
    const { port, submits } = stubRunPort("dwfrun-refine");
    const outcome = await run({
      broker: {
        async requestPermission() {
          return {
            decision: "deny",
            reason: "keep only three finders and remove the verify phase",
            reasonSource: "workflow_refine_feedback",
          };
        },
      },
      dynamicWorkflowRunPort: port,
      name: "create-workflow-refine",
      script: cleanScript("refine"),
    });

    expect(outcome.result.success).toBe(false);
    expect(outcome.result.error?.type).toBe("permission_denied");
    // The full text of the feedback is both in error.message (errors.ts is not truncated for this source) and followUpUserInput.
    expect(outcome.result.error?.reasonSource).toBe("workflow_refine_feedback");
    expect(outcome.result.error?.message).toBe("keep only three finders and remove the verify phase");
    expect(outcome.result.followUpUserInput).toEqual({
      input: "keep only three finders and remove the verify phase",
      reasonSource: "workflow_refine_feedback",
    });
    // The bridging copy does not promise that the feedback will be followed (steer may be rejected), it only expresses that it has not been approved.
    expect(outcome.result.modelContent).toBe("The workflow run was not approved by the user.");
    // Refine is deny: the port must not be reached.
    expect(submits).toHaveLength(0);
    // Refine non-stop turn: feedback guides model revision and re-presentation within the same turn.
    expect(outcome.result.turnControl).toBeUndefined();
  });

  it("Ordinary deny does not include followUpUserInput and does not change the bridge copy.", async () => {
    const outcome = await run({
      broker: {
        async requestPermission() {
          return { decision: "deny", reason: "User declined to run the workflow" };
        },
      },
      name: "create-workflow-plain-deny",
      script: cleanScript("plain-deny"),
    });

    expect(outcome.result.success).toBe(false);
    expect(outcome.result.followUpUserInput).toBeUndefined();
    expect(outcome.result.modelContent).toBeUndefined();
  });

  it("Blank feedback is not upgraded (the broker should not send it, but the turn-control trims it)", async () => {
    const outcome = await run({
      broker: {
        async requestPermission() {
          return {
            decision: "deny",
            reason: "   ",
            reasonSource: "workflow_refine_feedback",
          };
        },
      },
      name: "create-workflow-blank-refine",
      script: cleanScript("blank-refine"),
    });

    expect(outcome.result.followUpUserInput).toBeUndefined();
  });

  // Upgrade by toolName type: deny of other tools must not become user messages even if the source is forged.
  it("The deny of non-CreateWorkflow tools with this source will not be upgraded.", async () => {
    const sessionId = createSessionId("refine-other-tool");
    const turnId = createTurnId("refine-other-tool");
    const traceContext = createRootTraceContext({ sessionId, turnId });
    const registry = createToolRegistry();
    registry.register({
      capability: "Write a marker file",
      metadata: {
        name: "ControlWrite",
        description: "Ask-gated control tool for refine-source regression",
        readOnly: false,
        destructive: false,
        concurrentSafe: true,
        timeoutMs: 1_000,
        maxOutputBytes: 1_000,
        sideEffectScope: "workspace",
        riskLevel: "high",
        needsApproval: true,
      },
      handler: async (input) => input,
      inputSchema: { type: "object" },
      outputSchema: { type: "object" },
      permission: {
        permission: "write",
        reason: "ControlWrite mutates the workspace",
        riskLevel: "high",
        sideEffectScope: "workspace",
        needsApproval: true,
        patternSources: ["toolName"],
        denyPriority: "beforeAsk",
      },
      resultBudget: { maxInlineBytes: 1_000, maxModelBytes: 1_000, strategy: "truncate" },
      timeout: { defaultMs: 1_000, maxMs: 1_000, allowCallOverride: false },
      cancellation: { supported: false, cleanup: "none", userVisibleMessage: "n/a" },
      trace: {
        required: true,
        propagateToAdapters: false,
        recordInput: "summary",
        recordOutput: "summary",
      },
    });
    const executor = createToolExecutor({
      emitEvent: async () => {},
      mode: "build",
      permissionBroker: {
        async requestPermission() {
          return {
            decision: "deny" as const,
            reason: "spoofed refine feedback",
            reasonSource: "workflow_refine_feedback" as const,
          };
        },
      },
      permissionService: new PermissionService(defaultPermissionConfig),
      registry,
      sessionId,
      turnId,
      traceContext,
    });

    const result = await executor.execute(
      { id: createToolCallId("control-write"), input: { ok: true }, name: "ControlWrite" },
      { traceContext },
    );

    expect(result.success).toBe(false);
    expect(result.followUpUserInput).toBeUndefined();
  });
});

// Submission path after engine wiring. After gate's Allow, the handler no longer returns to the placeholder, but starts a background run through the narrow port.
describe("CreateWorkflow backgrounded submit", () => {
  it("After Allow, run is started through the port, outputs backgrounded + runId and notifies the model and other notifications", async () => {
    const { port, submits } = stubRunPort("dwfrun-alpha");
    const script = cleanScript("submit-allow");

    const outcome = await run({
      dynamicWorkflowRunPort: port,
      name: "create-workflow-submit-allow",
      script,
      workingDirectory: TEST_CWD,
    });

    // The pop-up window remains as usual: the submission path is hung after Allow and does not bypass confirmation.
    expect(outcome.permissionRequested).toHaveLength(1);
    expect(outcome.result.success).toBe(true);

    const output = outcome.result.output as CreateWorkflowOutput;
    expect(output.ok).toBe(true);
    expect(output.status).toBe("backgrounded");
    // runId ≡ backgroundTaskId ≡ workId: three paths have the same key.
    expect(output.backgroundTaskId).toBe("dwfrun-alpha");
    // The cause and effect diagram still follows the output (the entry and summary of the tool card depend on it).
    expect(output.causalityGraph?.steps).toHaveLength(1);

    // Model-oriented copywriting: The notification has been started in the background, and the results are returned in the form of notifications; the placeholder prompt must disappear,
    // Otherwise the model will be resubmitted as if nothing happened.
    expect(output.response).toContain("dwfrun-alpha");
    expect(output.response).toMatch(/background/i);
    expect(output.response).toMatch(/notified/i);
    // Asynchronous boot (desktop actual test: after the model gets the backgrounded output, TaskOutput blocks and waits immediately):
    // Copywriting must discourage waiting/polling and call out TaskOutput. Pin the existential, not the literal.
    expect(output.response).toMatch(/do not wait/i);
    expect(output.response).toContain("TaskOutput");
    expect(output.response).not.toContain("NOT executed");
    expect(output.response).not.toContain("still under development");

    // What the port gets is the original script text and execution context, with trace (the port contract requires trace to be non-optional).
    expect(submits).toHaveLength(1);
    const request = submits[0]!;
    expect(request.scriptText).toBe(script);
    expect(request.cwd).toBe(TEST_CWD);
    expect(request.parentSessionId).toBe(createSessionId("create-workflow-submit-allow"));
    expect(request.toolCallId).toBe(createToolCallId("create-workflow-submit-allow"));
    expect(request.trace?.traceId).toBeTruthy();
  });

  // The persistence path of input.name: handler → port.submit → EngineConfig → createRun → dwf_run.name.
  // Previously, this field only existed in the link between the tool line and the task title, so the run enumerated across sessions could only be a string of bare
  // runId (docs/dynamic-workflow/launch.md "`ListWorkflowRuns`").
  it("Pass input.name to the port (the only source of the run tag)", async () => {
    const { port, submits } = stubRunPort("dwfrun-named");

    await run({
      dynamicWorkflowRunPort: port,
      name: "create-workflow-submit-named",
      script: cleanScript("submit-named"),
      workflowName: "nightly triage",
    });

    expect(submits).toHaveLength(1);
    expect(submits[0]!.name).toBe("nightly triage");
  });

  // Two tables of sidebar mini-tracks (docs/dynamic-workflow/presentation.md "The sidebar run line"):
  // The site name and "Which two sites are parallel" must come from the same analysis and the same picture, otherwise the subscript will point to the wrong site.
  it("The declaration stage table and the \"running at the same time\" table are delivered to the port in the same car", async () => {
    const { port, submits } = stubRunPort("dwfrun-alongside");

    await run({
      dynamicWorkflowRunPort: port,
      name: "create-workflow-submit-alongside",
      script: fixture("strand-fanout-two-phases-join.ts"),
    });

    expect(submits).toHaveLength(1);
    expect(submits[0]!.phaseNames).toEqual(["A", "B", "C"]);
    // B is entered while A's strand is still running; the subscript points to the phaseNames above.
    expect(submits[0]!.phaseAlongside).toEqual([[], [0], []]);
  });

  it("Scripts without phase parallelism do not create phaseAlongside keys for ports (absent = a straight line)", async () => {
    const { port, submits } = stubRunPort("dwfrun-straight");

    await run({
      dynamicWorkflowRunPort: port,
      name: "create-workflow-submit-straight",
      script: fixture("strand-fanout-awaited-per-phase.ts"),
    });

    expect(submits).toHaveLength(1);
    expect(submits[0]!.phaseNames).toEqual(["A", "B", "C"]);
    expect("phaseAlongside" in submits[0]!).toBe(false);
  });

  it("Unnamed calls do not create a name key for the port (readers will follow the first line of the script accordingly)", async () => {
    const { port, submits } = stubRunPort("dwfrun-unnamed");

    await run({
      dynamicWorkflowRunPort: port,
      name: "create-workflow-submit-unnamed",
      script: cleanScript("submit-unnamed"),
    });

    expect(submits).toHaveLength(1);
    expect("name" in submits[0]!).toBe(false);
  });

  /**
   * Downgrade path for missing ports (unwired host/single test). This nail was originally called "The placeholder behavior remains unchanged verbatim" and was nailed byte by byte.
   * Copywriting; after the placeholder copy is realized, change it to **Semantics**: The field will remain absent as usual, and the copywriting should make it clear that "this session has no execution ability" and no longer
   * Readme is a placeholder implementation under development.
   */ it("The downgrade semantics remain unchanged when the port is absent, but the copy is changed to say that this session has no execution capability", async () => {
    const outcome = await run({
      name: "create-workflow-submit-no-port",
      script: cleanScript("submit-no-port"),
    });

    expect(outcome.result.success).toBe(true);
    const output = outcome.result.output as CreateWorkflowOutput;
    expect(output.ok).toBe(true);
    // There is no run without ports: the two new fields must be entirely absent (the output of .strict() does not have empty shell keys).
    expect(output.status).toBeUndefined();
    expect(output.backgroundTaskId).toBeUndefined();
    expect(output.response).toContain("The workflow script compiled cleanly.");
    expect(output.response).toContain("NOT executed");
    // The sentence that makes this path true after being true: The absence of ability is a fact of this conversation, not that the tool has not been completed yet.
    expect(output.response).toContain("not available in this session");
    expect(output.response).not.toContain("under development");
    expect(output.response).not.toContain("placeholder");
  });

  // The bad script path remains completely unchanged: no pop-up window, no startup, and no run. The presence of the port does not change this.
  it("The bad script is not submitted even if the port is present, and only returns diagnosis.", async () => {
    const { port, submits } = stubRunPort("dwfrun-should-not-start");

    const outcome = await run({
      dynamicWorkflowRunPort: port,
      name: "create-workflow-submit-broken",
      script: 'const broken: number = "not a number";',
    });

    expect(outcome.permissionRequested).toHaveLength(0);
    expect(submits).toHaveLength(0);
    expect(outcome.result.success).toBe(true);
    const output = outcome.result.output as CreateWorkflowOutput;
    expect(output.ok).toBe(false);
    expect(output.diagnostics.length).toBeGreaterThan(0);
    expect(output.status).toBeUndefined();
    expect(output.backgroundTaskId).toBeUndefined();
  });

  // Deny is older than handler: the port must not be started even if it is present.
  it("When Deny is used, the port is not reachable.", async () => {
    const { port, submits } = stubRunPort("dwfrun-denied");

    const outcome = await run({
      broker: {
        async requestPermission() {
          return { decision: "deny", reason: "User declined to run the workflow" };
        },
      },
      dynamicWorkflowRunPort: port,
      name: "create-workflow-submit-deny",
      script: cleanScript("submit-deny"),
    });

    expect(outcome.result.success).toBe(false);
    expect(outcome.result.error?.type).toBe("permission_denied");
    expect(submits).toHaveLength(0);
  });

  // Submission failures are first-class failures: port errors cannot be swallowed into "looks like it started" success output.
  it("When the port submit throws an error, the tool call fails and does not forge backgrounded", async () => {
    const failing = {
      async submit() {
        throw new Error("journal unavailable");
      },
    } as unknown as DynamicWorkflowRunPort;

    const outcome = await run({
      dynamicWorkflowRunPort: failing,
      name: "create-workflow-submit-throws",
      script: cleanScript("submit-throws"),
    });

    expect(outcome.result.success).toBe(false);
    expect(outcome.result.error?.message).toContain("journal unavailable");
  });

  // Read-only declarations of metadata are flipped with execution semantics (a legacy of prepended spec).
  it("Tools no longer declare readOnly", () => {
    expect(createWorkflowToolEntry.metadata.readOnly).toBe(false);
  });
});

// The concurrency upper bound on each run (docs/dynamic-workflow/concurrency.md "Two bounds on a run"). Complete walk here
// executor, so the key is the wiring itself: rounding occurs before the confirmation window, and the handler passes the normalized number to the port.
// The default concurrency is the starting point, not the upper limit: numbers above it take effect as is.
describe("CreateWorkflow max_concurrency", () => {
  it("Pass the upper bound to the port and state the effective number in the copy.", async () => {
    const { port, submits } = stubRunPort("dwfrun-capped", 8);

    const outcome = await run({
      dynamicWorkflowRunPort: port,
      maxConcurrency: 3,
      name: "create-workflow-maxconc",
      script: cleanScript("maxconc"),
    });

    expect(submits).toHaveLength(1);
    expect(submits[0]!.maxConcurrency).toBe(3);
    const output = outcome.result.output as CreateWorkflowOutput;
    expect(output.response).toContain("At most 3 subagents run at once.");
    // If it doesn't mean default, don't mention default - that will make the model think that 3 is the same as no setting.
    expect(output.response).not.toContain("(the default)");
  });

  it("Requests that are higher than the default concurrency take effect as is, and the confirmation window and port see the same number.", async () => {
    const { port, submits } = stubRunPort("dwfrun-raised", 8);

    const outcome = await run({
      dynamicWorkflowRunPort: port,
      maxConcurrency: 32,
      name: "create-workflow-maxconc-raised",
      script: cleanScript("maxconc-raised"),
    });

    // What the user approves must be the number that will take effect: the confirmation window reads the normalized input parameters.
    expect(outcome.permissionRequested[0]!.input).toMatchObject({ max_concurrency: 32 });
    expect(submits[0]!.maxConcurrency).toBe(32);
    const output = outcome.result.output as CreateWorkflowOutput;
    expect(output.response).toContain("At most 32 subagents run at once.");
  });

  it("When it is exactly equal to the default concurrency, indicate \"(default)\"", async () => {
    const { port } = stubRunPort("dwfrun-at-default", 8);

    const outcome = await run({
      dynamicWorkflowRunPort: port,
      maxConcurrency: 8,
      name: "create-workflow-maxconc-default",
      script: cleanScript("maxconc-default"),
    });

    expect((outcome.result.output as CreateWorkflowOutput).response).toContain(
      "At most 8 subagents run at once (the default).",
    );
  });

  it("No key is created without an upper bound, and no extra sentence is added out of thin air in the copy.", async () => {
    const { port, submits } = stubRunPort("dwfrun-default", 8);

    const outcome = await run({
      dynamicWorkflowRunPort: port,
      name: "create-workflow-maxconc-absent",
      script: cleanScript("maxconc-absent"),
    });

    expect("maxConcurrency" in submits[0]!).toBe(false);
    expect((outcome.result.output as CreateWorkflowOutput).response).not.toContain("At most");
  });

  it("When the port cannot specify the default concurrency, it will be downloaded as it is.", async () => {
    const { port, submits } = stubRunPort("dwfrun-no-default");

    await run({
      dynamicWorkflowRunPort: port,
      maxConcurrency: 32,
      name: "create-workflow-maxconc-no-default",
      script: cleanScript("maxconc-no-default"),
    });

    expect(submits[0]!.maxConcurrency).toBe(32);
  });
});

// Per-run subagent model (docs/dynamic-workflow/launch.md). Also go through the complete executor: the wiring is nailed
// ——The directory is read through the context of resolveInput. The parsing occurs before the confirmation window. The handler then splits the specification into a structured form.
// The selection is handed over to the port.
describe("CreateWorkflow subagent_model", () => {
  function entry(
    providerId: string,
    modelId: string,
    extra: Partial<ModelCatalogEntry> = {},
  ): ModelCatalogEntry {
    return { providerId, modelId, reasoningLevels: [], current: false, ...extra };
  }

  const CATALOG: ModelCatalogPort = {
    listModels: () => [
      entry("account-provider", "GLM-4.6", {
        reasoningLevels: ["low", "high"],
        defaultReasoningLevel: "high",
        current: true,
      }),
      entry("openai", "gpt-5"),
    ],
  };

  it("Pass the parsed selection to the port, and the confirmation window displays the same standard form.", async () => {
    const { port, submits } = stubRunPort("dwfrun-model");

    const outcome = await run({
      dynamicWorkflowRunPort: port,
      modelCatalogPort: CATALOG,
      name: "create-workflow-subagent-model",
      script: cleanScript("subagent-model"),
      // The user spoke his or her naked name, with different capitalization.
      subagentModel: "glm-4.6",
    });

    // What the user approves must be the model that will take effect: the confirmation window reads the normalized input parameters.
    expect(outcome.permissionRequested[0]!.input).toMatchObject({
      subagent_model: "account-provider/GLM-4.6$high",
    });
    expect(submits).toHaveLength(1);
    expect(submits[0]!.subagentModel).toEqual({
      providerId: "account-provider",
      modelId: "GLM-4.6",
      options: { reasoningLevel: "high" },
    });

    const output = outcome.result.output as CreateWorkflowOutput;
    // The half sentence in brackets is for the model itself: it is easiest to read "the subagent changed the model" as "I also changed it."
    expect(output.response).toContain(
      "Subagents run on account-provider/GLM-4.6$high (the main agent stays on the session model).",
    );
  });

  it("If you don’t select a model, you won’t create a key, and you won’t add a sentence out of thin air in the copy.", async () => {
    const { port, submits } = stubRunPort("dwfrun-model-absent");

    const outcome = await run({
      dynamicWorkflowRunPort: port,
      modelCatalogPort: CATALOG,
      name: "create-workflow-subagent-model-absent",
      script: cleanScript("subagent-model-absent"),
    });

    expect("subagentModel" in submits[0]!).toBe(false);
    expect((outcome.result.output as CreateWorkflowOutput).response).not.toContain(
      "Subagents run on",
    );
  });

  it("The model name that cannot be solved is returned before the confirmation window: no pop-up window, no startup", async () => {
    const { port, submits } = stubRunPort("dwfrun-model-unresolved");

    const outcome = await run({
      dynamicWorkflowRunPort: port,
      modelCatalogPort: CATALOG,
      name: "create-workflow-subagent-model-miss",
      script: cleanScript("subagent-model-miss"),
      subagentModel: "gemini-3",
    });

    expect(outcome.result.success).toBe(false);
    expect(outcome.permissionRequested).toHaveLength(0);
    expect(submits).toHaveLength(0);
  });

  it("When the host does not have a directory, it will be rejected if the field is given, and there will be no pop-up window or startup.", async () => {
    const { port, submits } = stubRunPort("dwfrun-model-no-catalog");

    const outcome = await run({
      dynamicWorkflowRunPort: port,
      name: "create-workflow-subagent-model-no-catalog",
      script: cleanScript("subagent-model-no-catalog"),
      subagentModel: "gpt-5",
    });

    expect(outcome.result.success).toBe(false);
    expect(outcome.permissionRequested).toHaveLength(0);
    expect(submits).toHaveLength(0);
  });
});

// docs/dynamic-workflow/launch.md「Adjusting the settings in the window」
describe("CreateWorkflow settings adjusted in the confirmation window", () => {
  const CATALOG: ModelCatalogPort = {
    listModels: () => [
      {
        providerId: "account-provider",
        modelId: "GLM-4.6",
        reasoningLevels: ["low", "high"],
        defaultReasoningLevel: "high",
        current: true,
      },
      { providerId: "openai", modelId: "gpt-5", reasoningLevels: [], current: false },
    ],
  };

  /** Release responses with modified fields in the window (shape harvested by broker from v4 answer.content). */
  function allowWith(inputAdjustments: Record<string, unknown>): PermissionBrokerPort {
    return {
      async requestPermission() {
        return { decision: "allow", reason: "Approved once", inputAdjustments };
      },
    };
  }

  it("Backfill adjustable_settings: The confirmation window reads whether the directory exists and what the default concurrency is.", async () => {
    const { port } = stubRunPort("dwfrun-adjustable", 13);
    const outcome = await run({
      dynamicWorkflowRunPort: port,
      modelCatalogPort: CATALOG,
      name: "create-workflow-adjustable-block",
      script: cleanScript("adjustable-block"),
    });
    expect(outcome.permissionRequested[0]!.input).toMatchObject({
      adjustable_settings: { subagent_model: true, concurrency_ceiling: 13 },
    });
  });

  it("When there is no directory, the block says that the model is not adjustable; the port cannot say that the default concurrency does not create a key.", async () => {
    const { port } = stubRunPort("dwfrun-adjustable-no-catalog");
    const outcome = await run({
      dynamicWorkflowRunPort: port,
      name: "create-workflow-adjustable-no-catalog",
      script: cleanScript("adjustable-no-catalog"),
    });
    const input = outcome.permissionRequested[0]!.input as Record<string, unknown>;
    expect(input.adjustable_settings).toEqual({ subagent_model: false });
  });

  it("Without a run port there is no block: nothing will run and there will be nothing to adjust in the window", async () => {
    const outcome = await run({
      name: "create-workflow-adjustable-no-port",
      script: cleanScript("adjustable-no-port"),
    });
    const input = outcome.permissionRequested[0]!.input as Record<string, unknown>;
    expect("adjustable_settings" in input).toBe(false);
  });

  it.each(["build", "guarded"] as const)(
    "%s: models and upper bounds changed in the window land in the arguments before the handler; the port receives them, and the message states the adjustments first",
    async (mode) => {
      const { port, submits } = stubRunPort("dwfrun-adjusted", 13);
      const outcome = await run({
        broker: allowWith({ subagent_model: "openai/gpt-5", max_concurrency: 4 }),
        dynamicWorkflowRunPort: port,
        modelCatalogPort: CATALOG,
        name: "create-workflow-adjusted",
        mode,
        script: cleanScript("adjusted"),
      });

      expect(outcome.result.success).toBe(true);
      expect(submits).toHaveLength(1);
      expect(submits[0]!.subagentModel).toEqual({ providerId: "openai", modelId: "gpt-5" });
      expect(submits[0]!.maxConcurrency).toBe(4);
      const response = (outcome.result.output as CreateWorkflowOutput).response;
      expect(response).toContain(
        "Before approving, the user adjusted the settings in the confirmation window: subagents run on openai/gpt-5 (the main agent stays on the session model); at most 4 subagents run at once (the default is 13).",
      );
      // The adjustment sentences have already been said for the two items: the ordinary setting sentences will not be repeated again.
      expect(response).not.toContain("At most 4 subagents run at once.");
      expect(response).not.toContain("Subagents run on");
    },
  );

  it("Two nulls clear the values ​​proposed by the model: session model, default concurrency", async () => {
    const { port, submits } = stubRunPort("dwfrun-adjusted-null", 13);
    const outcome = await run({
      broker: allowWith({ subagent_model: null, max_concurrency: null }),
      dynamicWorkflowRunPort: port,
      maxConcurrency: 8,
      modelCatalogPort: CATALOG,
      name: "create-workflow-adjusted-null",
      script: cleanScript("adjusted-null"),
      subagentModel: "glm-4.6",
    });

    expect("subagentModel" in submits[0]!).toBe(false);
    expect("maxConcurrency" in submits[0]!).toBe(false);
    expect((outcome.result.output as CreateWorkflowOutput).response).toContain(
      "Before approving, the user adjusted the settings in the confirmation window: subagents are back on the session model; the limit on subagents at once is back to the default.",
    );
  });

  it("Window values ​​higher than the default concurrency upper bound take effect as is: the default is not an upper bound.", async () => {
    const { port, submits } = stubRunPort("dwfrun-adjusted-raise", 13);
    const outcome = await run({
      broker: allowWith({ max_concurrency: 50 }),
      dynamicWorkflowRunPort: port,
      name: "create-workflow-adjusted-raise",
      script: cleanScript("adjusted-raise"),
    });
    expect(submits[0]!.maxConcurrency).toBe(50);
    expect((outcome.result.output as CreateWorkflowOutput).response).toContain(
      "at most 50 subagents run at once (the default is 13).",
    );
  });

  it("The item that the user did not move retains its own sentence", async () => {
    const { port } = stubRunPort("dwfrun-adjusted-model-only", 13);
    const outcome = await run({
      broker: allowWith({ subagent_model: "openai/gpt-5" }),
      dynamicWorkflowRunPort: port,
      maxConcurrency: 8,
      modelCatalogPort: CATALOG,
      name: "create-workflow-adjusted-model-only",
      script: cleanScript("adjusted-model-only"),
    });
    const response = (outcome.result.output as CreateWorkflowOutput).response;
    expect(response).toContain(
      "Before approving, the user adjusted the settings in the confirmation window: subagents run on openai/gpt-5 (the main agent stays on the session model).",
    );
    expect(response).toContain("At most 8 subagents run at once.");
  });

  it("\"Changes\" that are the same as the proposal are not considered adjustments, and the copywriting does not make empty words", async () => {
    const { port, submits } = stubRunPort("dwfrun-adjusted-same", 13);
    const outcome = await run({
      broker: allowWith({ max_concurrency: 8 }),
      dynamicWorkflowRunPort: port,
      maxConcurrency: 8,
      name: "create-workflow-adjusted-same",
      script: cleanScript("adjusted-same"),
    });
    expect(submits[0]!.maxConcurrency).toBe(8);
    const response = (outcome.result.output as CreateWorkflowOutput).response;
    expect(response).not.toContain("Before approving");
    expect(response).toContain("At most 8 subagents run at once.");
  });

  it("The model selected in the window cannot be solved at the moment: the entire call failed and nothing is started.", async () => {
    const { port, submits } = stubRunPort("dwfrun-adjusted-miss", 13);
    const outcome = await run({
      broker: allowWith({ subagent_model: "gemini-3" }),
      dynamicWorkflowRunPort: port,
      modelCatalogPort: CATALOG,
      name: "create-workflow-adjusted-miss",
      script: cleanScript("adjusted-miss"),
    });
    expect(outcome.result.success).toBe(false);
    expect(outcome.result.error?.message).toContain("workflow_subagent_model_unresolved");
    expect(submits).toHaveLength(0);
  });

  it("This session always allows + adjustments: authorization is written into the session rules as usual, and adjustments only belong to this time", async () => {
    const permissionService = new PermissionService(defaultPermissionConfig);
    const { port, submits } = stubRunPort("dwfrun-adjusted-session", 13);
    await run({
      broker: {
        async requestPermission(request) {
          return {
            decision: "allow",
            reason: "Approved for this session",
            sessionPermissionUpdates: [
              { behavior: "allow", rules: [{ toolName: request.toolName }], type: "addRules" },
            ],
            inputAdjustments: { max_concurrency: 2 },
          };
        },
      },
      dynamicWorkflowRunPort: port,
      name: "create-workflow-adjusted-session-a",
      permissionService,
      script: cleanScript("adjusted-session-a"),
    });
    const second = await run({
      broker: {
        async requestPermission() {
          throw new Error("the second time must not ask the broker for confirmation again");
        },
      },
      dynamicWorkflowRunPort: port,
      name: "create-workflow-adjusted-session-b",
      permissionService,
      script: cleanScript("adjusted-session-b"),
    });
    expect(submits.map((submit) => submit.maxConcurrency)).toEqual([2, undefined]);
    expect((second.result.output as CreateWorkflowOutput).response).not.toContain(
      "Before approving",
    );
  });
});
