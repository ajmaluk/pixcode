import { describe, expect, it, vi } from "vitest";
import { getTurnTools } from "../src/runtime/methods/turn-tool-visibility.js";
import type { AgentRuntimeInternal } from "../src/runtime/internal.js";
import { createToolRegistry, registerBuiltInTools } from "../src/tool/index.js";
import {
  offPeakCreateHandler,
  offPeakCreateToolEntry,
  offPeakListHandler,
} from "../src/tool/handlers/off-peak.js";
import {
  OFF_PEAK_MUTATION_TOOL_NAMES,
  isOffPeakCreateRestrictedTurn,
  type RegularTurnLoopState,
} from "../src/runtime/methods/turn-loop-state.js";
import { sendMessageToolEntry } from "../src/tool/handlers/send-message.js";
import { workflowToolEntry } from "../src/tool/handlers/workflow.js";
import { CoreErrorType, type OffPeakPort, type TraceId } from "@pixcode/contracts";
import type { ToolExecutionContext } from "../src/tool/types.js";

function createContext(port?: OffPeakPort): ToolExecutionContext {
  return {
    toolCallId: "tool-offpeak",
    traceId: "trace-offpeak" as TraceId,
    abortSignal: new AbortController().signal,
    offPeakPort: port,
    workingDirectory: "/workspace",
    workspaceRoot: "/workspace",
    sessionId: "sess-offpeak" as never,
  };
}

const task = {
  offPeakTaskId: "offpeak-1",
  title: "Refactor utils",
  status: "queued" as const,
  queuePosition: 3,
  createdAt: 1_700_000_000_000,
};

function createPort(overrides?: Partial<OffPeakPort>): OffPeakPort {
  return {
    create: vi.fn(async () => ({ ok: true as const, task })),
    list: vi.fn(async () => [task]),
    ...overrides,
  };
}

describe("off-peak tools", () => {
  it("OffPeakCreate explains to the model idle time semantics, division of labor with CronCreate, and prohibition of recursion", () => {
    expect(offPeakCreateToolEntry.metadata.description).toContain("unattended");
    expect(offPeakCreateToolEntry.metadata.description).toContain("THIS session");
    expect(offPeakCreateToolEntry.metadata.description).not.toContain("fresh session");
    expect(offPeakCreateToolEntry.metadata.modelInstructions.join("\n")).not.toMatch(
      /NEW session|self-contained/,
    );
    expect(offPeakCreateToolEntry.metadata.description).toContain("no guaranteed start time");
    expect(offPeakCreateToolEntry.metadata.description).toContain(
      "must never ask the run to create",
    );
    expect(offPeakCreateToolEntry.metadata.modelInstructions).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Choose CronCreate instead"),
        // D50: Bound session execution, copywriters must no longer claim new sessions/self-contained (machine review CR-01).
        expect.stringContaining("continues THIS conversation"),
        expect.stringContaining("full-automatic mode"),
        expect.stringContaining("Never call OffPeakCreate from within an idle-time task run"),
      ]),
    );
    // D49-7: To create a consumption quota, you must go through the approval gate (same as cron).
    expect(offPeakCreateToolEntry.metadata.needsApproval).toBe(true);
  });

  it("registerBuiltInTools: Expose OffPeak tools only when includeOffPeak (independent of automation gate)", () => {
    const withoutFlag = createToolRegistry();
    registerBuiltInTools(withoutFlag, { includeAutomation: true });
    expect(withoutFlag.has("OffPeakCreate")).toBe(false);
    expect(withoutFlag.has("OffPeakList")).toBe(false);

    const withFlag = createToolRegistry();
    registerBuiltInTools(withFlag, { includeOffPeak: true });
    expect(withFlag.has("OffPeakCreate")).toBe(true);
    expect(withFlag.has("OffPeakList")).toBe(true);
    expect(withFlag.has("CronCreate")).toBe(false);
  });

  it("OffPeakCreate: transparently transmits optional parameters and only carries sessionId attribution context", async () => {
    const port = createPort();
    const result = await offPeakCreateHandler(
      {
        title: "Refactor utils",
        prompt: "Refactor the utils directory and keep tests green.",
        permissionMode: "build",
        model: "GLM-5.2",
        thoughtLevel: "high",
      },
      createContext(port),
    );

    expect(port.create).toHaveBeenCalledWith(
      {
        title: "Refactor utils",
        prompt: "Refactor the utils directory and keep tests green.",
        permissionMode: "build",
        model: "GLM-5.2",
        thoughtLevel: "high",
      },
      { sessionId: "sess-offpeak" },
    );
    expect(result).toMatchObject({
      task: { offPeakTaskId: "offpeak-1", queuePosition: 3 },
      message: expect.stringContaining("#3 in queue"),
    });
  });

  it("OffPeakCreate is rejected by the idle dispatch wheel, but OffPeakList is retained read-only (D49-2)", async () => {
    const port = createPort();
    const context = { ...createContext(port), offPeakTurn: true };

    await expect(offPeakCreateHandler({ title: "t", prompt: "p" }, context)).rejects.toMatchObject({
      type: CoreErrorType.PermissionDenied,
    });
    expect(port.create).not.toHaveBeenCalled();
    await expect(offPeakListHandler({}, context)).resolves.toEqual({ tasks: [task] });
  });

  it("automation dispatches rounds to release OffPeakCreate (D49-3 combination gameplay, do not copy cron’s defense direction)", async () => {
    const port = createPort();
    const context = { ...createContext(port), automationTurn: true };

    await expect(
      offPeakCreateHandler({ title: "scheduled derivation", prompt: "run nightly digest" }, context),
    ).resolves.toMatchObject({ task: { offPeakTaskId: "offpeak-1" } });
    expect(port.create).toHaveBeenCalledTimes(1);
  });

  it("ok:false The discriminant union is translated into stable errors by classification, and the classification enters the error context.", async () => {
    const port = createPort({
      create: vi.fn(async () => ({
        ok: false as const,
        failureStage: "ticket_request" as const,
        errorCategory: "quota_3103" as const,
        errorCode: "3103",
      })),
    });

    await expect(
      offPeakCreateHandler({ title: "t", prompt: "p" }, createContext(port)),
    ).rejects.toMatchObject({
      type: CoreErrorType.ToolExecutionFailed,
      recoverable: false,
      context: expect.objectContaining({ errorCategory: "quota_3103", errorCode: "3103" }),
    });
  });

  it("ConfigurationError when offPeakPort is missing", async () => {
    await expect(
      offPeakCreateHandler({ title: "t", prompt: "p" }, createContext()),
    ).rejects.toMatchObject({ type: CoreErrorType.ConfigurationError });
    await expect(offPeakListHandler({}, createContext())).rejects.toMatchObject({
      type: CoreErrorType.ConfigurationError,
    });
  });
});

describe("The idle wheel supports SendMessage and retains Workflow and recursive dispatch restrictions.", () => {
  const sendMessageInput = { to: "agent_1", summary: "s", message: "continue" };
  const workflowInput = { scriptPath: "review.workflow.js" };

  it("denylist retains OffPeakCreate, Workflow, and the sentinel is still OffPeakCreate", () => {
    expect([...OFF_PEAK_MUTATION_TOOL_NAMES]).toEqual([
      "OffPeakCreate",
      "Workflow",
      "CreateWorkflow",
      "AmendWorkflow",
      "ResumeWorkflowRun",
      "EvalWorkflowSnippet",
    ]);
  });

  it("SendMessage transmits the current execution model to the port in idle time and supports the continuation of the final sub-Agent.", async () => {
    const sendMessage = vi.fn(async () => ({ success: true, message: "queued" }));
    const modelOverride = {
      selection: { providerId: "idle", modelId: "model" },
      background: "allow" as const,
    };
    const context = {
      ...createContext(),
      offPeakTurn: true,
      subagentModelOverride: modelOverride,
      subagentPort: { sendMessage } as never,
    };
    await expect(sendMessageToolEntry.handler(sendMessageInput, context)).resolves.toBeDefined();
    expect(sendMessage).toHaveBeenCalledWith(
      expect.objectContaining(sendMessageInput),
      expect.objectContaining({ modelOverride }),
    );
  });

  it("Workflow rotates PermissionDenied at idle time and does not reach WorkflowPort", async () => {
    const start = vi.fn();
    const context = {
      ...createContext(),
      offPeakTurn: true,
      workflowPort: { start } as never,
    };
    await expect(workflowToolEntry.handler(workflowInput, context)).rejects.toMatchObject({
      type: CoreErrorType.PermissionDenied,
      recoverable: true,
    });
    expect(start).not.toHaveBeenCalled();
  });

  it("Ordinary wheels and automation wheels are not affected (D49-3 direction: cron wheels are still allowed)", async () => {
    const sendMessage = vi.fn(async () => ({ status: "success", messageId: "m1" }));
    const start = vi.fn(async () => ({ status: "backgrounded", runId: "wf_1", response: "ok" }));
    for (const extra of [{}, { automationTurn: true }]) {
      const context = {
        ...createContext(),
        ...extra,
        subagentPort: { sendMessage } as never,
        workflowPort: { start } as never,
      };
      await expect(sendMessageToolEntry.handler(sendMessageInput, context)).resolves.toBeDefined();
      await expect(workflowToolEntry.handler(workflowInput, context)).resolves.toBeDefined();
    }
    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(start).toHaveBeenCalledTimes(2);
  });
});

describe("isOffPeakCreateRestrictedTurn", () => {
  function stateOf(partial: {
    offPeakTaskId?: string;
    automationId?: string;
    queryId?: string;
    toolDisallowlist?: readonly string[];
  }): RegularTurnLoopState {
    return {
      ...(partial.offPeakTaskId ? { offPeakTaskId: partial.offPeakTaskId } : {}),
      ...(partial.automationId ? { automationId: partial.automationId } : {}),
      toolDisallowlist: partial.toolDisallowlist,
      turnTraceContext: { queryId: partial.queryId },
    } as unknown as RegularTurnLoopState;
  }

  it("Explicit offPeakTaskId is the main signal", () => {
    const state = stateOf({ offPeakTaskId: "offpeak-1" });
    expect(isOffPeakCreateRestrictedTurn(state)).toBe(true);
    const tools = ["OffPeakCreate", "OffPeakList", "Agent"].map((name) => ({ name }));
    const runtime = { getTools: () => tools } as unknown as AgentRuntimeInternal;
    expect(getTurnTools(runtime, state).map((tool) => tool.name)).toEqual(["OffPeakList", "Agent"]);
  });

  it("The queryId prefix of the resume segment is a back-up signal (the traceId of the first segment has no fixed prefix)", () => {
    expect(isOffPeakCreateRestrictedTurn(stateOf({ queryId: "offpeak-1:resume:abc" }))).toBe(true);
  });

  it("The same restrictions apply when turn denylist contains OffPeakCreate (busy merge path)", () => {
    expect(isOffPeakCreateRestrictedTurn(stateOf({ toolDisallowlist: ["OffPeakCreate"] }))).toBe(
      true,
    );
  });

  it("The automation round does not trigger the idle time limit (D49-3 reverse assertion)", () => {
    expect(
      isOffPeakCreateRestrictedTurn(
        stateOf({
          automationId: "automation-1",
          queryId: "automation-1:run:abc",
          toolDisallowlist: ["CronCreate", "CronUpdate", "CronDelete"],
        }),
      ),
    ).toBe(false);
  });

  it("Ordinary user wheel is not restricted", () => {
    expect(isOffPeakCreateRestrictedTurn(stateOf({ queryId: "user-input-1" }))).toBe(false);
  });
});
