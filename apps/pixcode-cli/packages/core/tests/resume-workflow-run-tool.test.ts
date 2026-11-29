import { describe, expect, it } from "vitest";
import {
  RESUME_WORKFLOW_RUN_TOOL_NAME,
  ResumeWorkflowRunOutputSchema,
  type DynamicWorkflowRunPort,
  type DynamicWorkflowRunResumeResult,
} from "@pixcode/contracts";
import { registerBuiltInTools } from "../src/tool/handlers/index.js";
import { resumeWorkflowRunToolEntry } from "../src/tool/handlers/resume-workflow-run.js";
import { createToolRegistry } from "../src/tool/registry.js";
import { expectV2CommonContract } from "./tool-contract-assertions.js";
import type { ToolExecutionContext, ToolHandlerFailure } from "../src/tool/types.js";

/**
 * Only the stub port of `resume` is implemented; if other members are touched, it means the wiring is misaligned. The success/failure pattern is determined by parameters,
 * If the restored runId is different from the requested run_id, it will also be transparently transmitted based on the port return value (the port is the identity authority).
 */
function stubResumePort(
  resume: (runId: string) => Promise<DynamicWorkflowRunResumeResult>,
): DynamicWorkflowRunPort {
  const unreachable = (name: string) => () => {
    throw new Error(`stubResumePort.${name} must not be touched by the ResumeWorkflowRun handler`);
  };
  return {
    submit: unreachable("submit"),
    getTask: unreachable("getTask"),
    waitForTask: unreachable("waitForTask"),
    cancel: unreachable("cancel"),
    listEvents: unreachable("listEvents"),
    listRuns: unreachable("listRuns"),
    getRunDetail: unreachable("getRunDetail"),
    resume,
  } as unknown as DynamicWorkflowRunPort;
}

function contextWith(port?: DynamicWorkflowRunPort): ToolExecutionContext {
  return {
    abortSignal: new AbortController().signal,
    sessionId: "sess_resume_run" as never,
    toolCallId: "toolu_resume_run",
    traceId: "trace_resume_run" as never,
    workingDirectory: "/workspace/project",
    workspaceRoot: "/workspace/project",
    ...(port === undefined ? {} : { dynamicWorkflowRunPort: port }),
  } as ToolExecutionContext;
}

async function call(
  runId: string,
  port?: DynamicWorkflowRunPort,
): Promise<Record<string, unknown>> {
  return (await resumeWorkflowRunToolEntry.handler({ run_id: runId }, contextWith(port))) as Record<
    string,
    unknown
  >;
}

function asFailure(output: unknown): ToolHandlerFailure {
  const failure = output as ToolHandlerFailure;
  expect(failure.result).toBe(false);
  return failure;
}

describe("ResumeWorkflowRun handler — capability", () => {
  // "Port is absent" (journal is not available → run service is not constructed at all) and "port is present but method is absent"
  // (stub without resume) is the same thing for models: this session does not have this capability.
  it("returns the same business failure for an absent port and an absent method", async () => {
    const portWithoutMethod = {
      async submit() {
        throw new Error("unreachable");
      },
    } as unknown as DynamicWorkflowRunPort;

    const withoutPort = asFailure(await call("dwfrun-x"));
    const withoutMethod = asFailure(await call("dwfrun-x", portWithoutMethod));

    expect(withoutPort.message).toContain("workflow_resume_unavailable");
    expect(withoutMethod).toEqual(withoutPort);
  });
});

describe("ResumeWorkflowRun handler — success", () => {
  it("passes run_id to port.resume and returns the backgrounded shape", async () => {
    const resumed: string[] = [];
    const output = await call(
      "dwfrun-1",
      stubResumePort(async (runId) => {
        resumed.push(runId);
        return { ok: true, runId };
      }),
    );

    expect(resumed).toEqual(["dwfrun-1"]);
    // runId ≡ taskId ≡ workId: backgroundTaskId is runId, and the three paths share one key.
    expect(output.backgroundTaskId).toBe("dwfrun-1");
    expect(output.status).toBe("backgrounded");
    expect(output.ok).toBe(true);
    expect(ResumeWorkflowRunOutputSchema.parse(output)).toEqual({
      ok: true,
      runId: "dwfrun-1",
      response: output.response,
      status: "backgrounded",
      backgroundTaskId: "dwfrun-1",
    });
  });

  // Asynchronous guidance (according to the backgrounded copywriting of CreateWorkflow): the model must not TaskOutput immediately after getting the output
  // Blocking wait or polling - it has been tested on the desktop that it will turn asynchronous run into synchronous wait. Pin key words, not every word.
  it("steers the model away from polling and towards the completion notification", async () => {
    const output = await call(
      "dwfrun-1",
      stubResumePort(async () => ({ ok: true, runId: "dwfrun-1" })),
    );
    const response = String(output.response);

    expect(response).toContain("dwfrun-1");
    expect(response).toMatch(/background/i);
    expect(response).toMatch(/notified/i);
    expect(response).toMatch(/do not wait/i);
    expect(response).toContain("TaskOutput");
  });
});

describe("ResumeWorkflowRun handler — structured failures", () => {
  const REASONS = [
    "not_found",
    "not_resumable",
    "already_running",
    "script_missing",
    "script_mismatch",
    "compile_failed",
  ] as const;

  it.each(REASONS)("maps port reason %s to a prefixed, actionable failure", async (reason) => {
    const failure = asFailure(
      await call(
        "dwfrun-1",
        stubResumePort(async () => ({ ok: false, reason })),
      ),
    );

    // The discriminant key is the message prefix (the errorCode value is not entered into the model, and the executor is projected into the code: "N" string).
    // not_found reuses the run_not_found key of the introspection tool (same key, same code).
    const expectedPrefix = reason === "not_found" ? "run_not_found" : `workflow_run_${reason}`;
    expect(failure.message.startsWith(`${expectedPrefix}:`)).toBe(true);
    // Operability: If it fails, please explain the next step (not_found points to ListWorkflowRuns, and the others will explain their reasons respectively).
    expect(failure.message.length).toBeGreaterThan(expectedPrefix.length + 1);
  });

  it("compile_failed points to AmendWorkflow with diagnostics for the port", async () => {
    const failure = asFailure(
      await call(
        "dwfrun-1",
        stubResumePort(async () => ({
          ok: false,
          reason: "compile_failed",
          message: "L3:C1 Property 'askWithOldFacade' does not exist",
        })),
      ),
    );
    expect(failure.message.startsWith("workflow_run_compile_failed:")).toBe(true);
    expect(failure.message).toContain("AmendWorkflow");
    expect(failure.message).toContain("askWithOldFacade");
  });

  it("keeps not_found key and code identical to the introspection tool's failure", async () => {
    const failure = asFailure(
      await call(
        "dwfrun-nope",
        stubResumePort(async () => ({ ok: false, reason: "not_found" })),
      ),
    );
    expect(failure.message).toContain("dwfrun-nope");
    expect(failure.message).toContain("ListWorkflowRuns");
  });
});

describe("ResumeWorkflowRun model content", () => {
  it("renders the response text for a valid output", () => {
    const content = String(
      resumeWorkflowRunToolEntry.formatModelContent?.({
        ok: true,
        runId: "dwfrun-1",
        response: "resumed in the background",
        status: "backgrounded",
        backgroundTaskId: "dwfrun-1",
      }),
    );
    expect(content).toContain("resumed in the background");
  });

  it("reports an invalid result instead of throwing", () => {
    expect(String(resumeWorkflowRunToolEntry.formatModelContent?.({ runId: 42 }))).toContain(
      "invalid result",
    );
  });
});

describe("ResumeWorkflowRun declaration", () => {
  it("declares an executing, prompt-less capability consistently on both faces", () => {
    expect(resumeWorkflowRunToolEntry.metadata).toMatchObject({
      name: RESUME_WORKFLOW_RUN_TOOL_NAME,
      // Recovery = Restart the execution child process and actor session, the same file as CreateWorkflow, the read-only declaration is not established.
      readOnly: false,
      destructive: false,
      concurrentSafe: true,
      // Confirmation-free (2026-08-30 user ruling): Resume is nailed to the same script that has been approved and does not pop up.
      needsApproval: false,
      sideEffectScope: "none",
      riskLevel: "low",
      timeoutMs: 15_000,
    });
    expect(resumeWorkflowRunToolEntry.permission).toMatchObject({
      permission: "resumeWorkflowRun",
      needsApproval: false,
      sideEffectScope: "none",
      riskLevel: "low",
      denyPriority: "beforeAsk",
      patternSources: ["toolName", "input"],
      alwaysAllowPatternSources: ["toolName"],
    });
    // The negative nail in the no-confirmation ruling: alwaysAsk If it is added back easily, it must be red here.
    expect(resumeWorkflowRunToolEntry.permission).not.toHaveProperty("alwaysAsk");
    expect(resumeWorkflowRunToolEntry.permission).not.toHaveProperty("askOptions");
  });

  it("budgets and times the result like the sibling run tools", () => {
    expect(resumeWorkflowRunToolEntry.resultBudget).toMatchObject({
      maxInlineBytes: 24_000,
      maxModelBytes: 24_000,
      strategy: "truncate",
    });
    // timeout is consistent with metadata.timeoutMs (in addition to v2 common contract assertions, they are nailed again).
    expect(resumeWorkflowRunToolEntry.timeout).toMatchObject({
      kind: "timed",
      defaultMs: 15_000,
      maxMs: 15_000,
      allowCallOverride: false,
    });
  });

  // The v2 full loop of tool-contracts.test.ts aborts at the first inconsistency; the new tools will be nailed here again.
  it("declares the v2 common contract", () => {
    expectV2CommonContract(resumeWorkflowRunToolEntry);
  });

  it("describes the resumable set and the do-not-poll steering", () => {
    const description = resumeWorkflowRunToolEntry.metadata.description ?? "";
    expect(description).toMatch(/cancel/i);
    expect(description).toContain("interrupted");
    expect(description).toMatch(/errored/);
    expect(description).toMatch(/do not wait|do not poll/i);
    expect(description).toContain("TaskOutput");
    expect(description).toContain("GetWorkflowRun");
  });

  // The main agent must not resume itself after the user cancels (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Cancel and resume" 2026-09-09):
  // The description should say "cancelled was stopped intentionally and will only be restored when the user requests it." Pin key words, not every word.
  it("tells the model a cancelled run is resumed only when the user asks", () => {
    const description = resumeWorkflowRunToolEntry.metadata.description ?? "";
    expect(description).toMatch(/stopped it on purpose/i);
    expect(description).toMatch(/only when the user asks/i);
    expect(description).toContain("TaskStop");
  });
});

describe("ResumeWorkflowRun registration", () => {
  it("is always on, with no gate option", () => {
    const registry = createToolRegistry();
    registerBuiltInTools(registry);

    expect(registry.has(RESUME_WORKFLOW_RUN_TOOL_NAME)).toBe(true);
    expect(registry.toContracts().map((tool) => tool.name)).toContain(
      RESUME_WORKFLOW_RUN_TOOL_NAME,
    );
  });
});
