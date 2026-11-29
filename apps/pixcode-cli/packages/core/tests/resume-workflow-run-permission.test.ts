import { describe, expect, it } from "vitest";
import {
  HookEventName,
  SessionEventType,
  createRootTraceContext,
  createSessionId,
  createToolCallId,
  createTurnId,
  type CollaborationMode,
  type DynamicWorkflowRunPort,
  type PermissionBrokerPort,
  type PermissionBrokerRequest,
  type PermissionRequestedPayload,
  type SessionEvent,
  type ToolExecutionResult,
} from "@pixcode/contracts";
import { PermissionService, defaultPermissionConfig } from "../src/permission/service.js";
import { createToolExecutor } from "../src/tool/executor.js";
import { resumeWorkflowRunToolEntry } from "../src/tool/handlers/resume-workflow-run.js";
import { createToolRegistry } from "../src/tool/registry.js";
import type { HookRunner } from "../src/hooks/index.js";

/**
 * The stub port where resume requests are logged. Only resume (the only method reached by handler) is implemented, and the other methods are called when
 * Throw an error - this document tests the permission gate. Any access to getTask/waitForTask indicates that the wiring is deviated.
 */
function stubResumePort(runId: string): DynamicWorkflowRunPort {
  const unreachable = (name: string) => () => {
    throw new Error(`stubResumePort.${name} must not be touched by the ResumeWorkflowRun permission path`);
  };
  return {
    async resume() {
      return { ok: true, runId };
    },
    submit: unreachable("submit"),
    waitForTask: unreachable("waitForTask"),
    cancel: unreachable("cancel"),
    listEvents: unreachable("listEvents"),
  } as unknown as DynamicWorkflowRunPort;
}

interface RunOptions {
  broker?: PermissionBrokerPort;
  hookRunner?: HookRunner;
  mode?: CollaborationMode;
  name: string;
  runId: string;
}

interface RunOutcome {
  brokerRequests: PermissionBrokerRequest[];
  events: SessionEvent[];
  permissionRequested: PermissionRequestedPayload[];
  result: ToolExecutionResult;
}

/**
 * run() full-link harness (according to create-workflow-permission.test.ts): confirmation-free behavior only in executor
 * It can be proved in the real link - manually spelling the handler context cannot prove "no permission requests are sent in each mode".
 */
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
  registry.register(resumeWorkflowRunToolEntry);
  const executor = createToolExecutor({
    dynamicWorkflowRunPort: stubResumePort(options.runId),
    emitEvent: async (event) => {
      events.push(event);
    },
    ...(options.hookRunner ? { hookRunner: options.hookRunner } : {}),
    mode: options.mode ?? "build",
    permissionBroker,
    permissionService: new PermissionService(defaultPermissionConfig),
    registry,
    sessionId,
    turnId,
    traceContext,
  });

  const result = await executor.execute(
    {
      id: createToolCallId(options.name),
      input: { run_id: options.runId },
      name: "ResumeWorkflowRun",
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

// Ruling (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Cancel and resume", 2026-08-30):
// resume is nailed by scriptHash to the same script that was approved when submitting, and is in the same risk profile as the UI button - no confirmation required
// Go straight, there will be no pop-up windows in any permission mode; the interception surface converges to PreToolUse deny and project deny rules.
describe("ResumeWorkflowRun prompt-less execution", () => {
  for (const mode of ["build", "yolo"] as const) {
    it(`${mode} mode proceeds without confirmation: no permission request and no broker call`, async () => {
      const outcome = await run({ mode, name: `resume-run-${mode}`, runId: "dwfrun-gate" });

      // Confirmation-free core assertion: There is neither a PermissionRequested event nor a walk to the broker - if only in the event
      // Assert that an implementation that "asked but did not send an event" will slip through the cracks.
      expect(outcome.permissionRequested).toHaveLength(0);
      expect(outcome.brokerRequests).toHaveLength(0);
      expect(outcome.result.success).toBe(true);
      expect(outcome.result.output).toMatchObject({
        ok: true,
        runId: "dwfrun-gate",
        status: "backgrounded",
        backgroundTaskId: "dwfrun-gate",
      });
    });
  }

  it("The plan mode is directly rejected according to the read-only contract (not a confirmation window)", async () => {
    const outcome = await run({ mode: "plan", name: "resume-run-plan", runId: "dwfrun-plan" });

    // The plan mode only releases the readOnly tool (mode.plan.nonReadOnly of checkPlanMode), resume is
    // Execution surface tool - changes from "Ask First" to "Mode Level Deny" without confirmation, and also does not generate permission requests.
    expect(outcome.permissionRequested).toHaveLength(0);
    expect(outcome.brokerRequests).toHaveLength(0);
    expect(outcome.result.success).toBe(false);
    expect(outcome.result.error?.type).toBe("permission_denied");
    expect(outcome.result.error?.message).toContain(
      "Plan mode only allows read-only, non-destructive tools",
    );
    expect(outcome.events.some((event) => event.type === SessionEventType.ToolCallResult)).toBe(
      false,
    );
  });

  it("The deny of PreToolUse hook can still intercept (the interception surface will not disappear with the confirmation)", async () => {
    const hookRunner: HookRunner = {
      async run(input) {
        return input.hookEventName === HookEventName.PreToolUse
          ? { additionalContexts: [], permissionBehavior: "deny" }
          : { additionalContexts: [] };
      },
    };

    const outcome = await run({
      hookRunner,
      mode: "yolo",
      name: "resume-run-pretooluse-deny",
      runId: "dwfrun-hook-deny",
    });

    // deny intercepts before execution (preToolUse branch of call-runner, independent of needsApproval):
    // Return permission_denied, the handler is not executed (no ToolCallResult event), and there is no permission request in the whole process.
    expect(outcome.permissionRequested).toHaveLength(0);
    expect(outcome.result.success).toBe(false);
    expect(outcome.result.error?.type).toBe("permission_denied");
    expect(outcome.result.error?.message).toBe(
      "Hook PreToolUse:ResumeWorkflowRun denied this tool",
    );
    expect(outcome.events.some((event) => event.type === SessionEventType.ToolCallResult)).toBe(
      false,
    );
  });
});
