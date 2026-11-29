import { describe, expect, it } from "vitest";
import {
  CREATE_WORKFLOW_TOOL_NAME,
  CoreErrorType,
  ModelRequestSessionFeature,
  createCoreError,
  createMessageId,
  createPartId,
  createSessionId,
  type MessageWithParts,
  type SessionId,
} from "@pixcode/contracts";
import {
  sessionFeaturesFromPersistedMessages,
  sessionFeaturesFromToolResult,
} from "../../src/runtime/session-features/contract.js";
import { createErrorResult, createPermissionErrorResult } from "../../src/tool/executor/errors.js";

// Specifications: docs/design/v2/model/session-features-header.md "Supplementary rules for CreateWorkflow trial caliber".
// The failure result is generated using the executor's own constructor, and the error type has the same origin as the online result.
const { WorkflowAuto, WorkflowAutoAttempt } = ModelRequestSessionFeature;
const call = { id: "call_workflow", name: CREATE_WORKFLOW_TOOL_NAME, input: {} };

function failed(type: CoreErrorType, message = "failed") {
  return createErrorResult(call, createCoreError(type, message));
}

describe("sessionFeaturesFromToolResult:CreateWorkflow try caliber", () => {
  it("Appears simultaneously with workflow_auto when started successfully", () => {
    expect(
      sessionFeaturesFromToolResult({
        toolName: CREATE_WORKFLOW_TOOL_NAME,
        success: true,
        output: { ok: true, diagnostics: [], response: "started", status: "backgrounded" },
      }),
    ).toEqual([WorkflowAuto, WorkflowAutoAttempt]);
  });

  it("Compilation failed, no run port: just call workflow_auto_attempt", () => {
    for (const output of [
      { ok: false, diagnostics: [], response: "errors" },
      { ok: true, diagnostics: [], response: "compiled cleanly" },
    ]) {
      expect(
        sessionFeaturesFromToolResult({
          toolName: CREATE_WORKFLOW_TOOL_NAME,
          success: true,
          output,
        }),
      ).toEqual([WorkflowAutoAttempt]);
    }
  });

  it("Parameter verification fails, handler throws an error, infrastructure fails in the permission phase, and cancels: all are hit", () => {
    for (const type of [
      // Schema verification and semantic verification of validateInput/resolveInput all report tool_execution_failed.
      CoreErrorType.ToolExecutionFailed,
      CoreErrorType.InvalidInput,
      CoreErrorType.UnknownError,
      // In guarded mode, the broker fails and the broker times out.
      CoreErrorType.PermissionTimeout,
      CoreErrorType.ConfigurationError,
      // Wait for confirmation or user stop before execution.
      CoreErrorType.ToolCancelled,
      CoreErrorType.ToolTimeout,
    ]) {
      expect(sessionFeaturesFromToolResult(failed(type)), type).toEqual([WorkflowAutoAttempt]);
    }
    // Ordinary Error thrown by handler: the type is error.name.
    expect(sessionFeaturesFromToolResult(createErrorResult(call, new Error("boom")))).toEqual([
      WorkflowAutoAttempt,
    ]);
  });

  it("Permission denial (including hook, rule interception) and tool not registered: do not fight", () => {
    expect(
      sessionFeaturesFromToolResult(
        createPermissionErrorResult(call, "The user denied this", { source: "broker" }),
      ),
    ).toEqual([]);
    expect(
      sessionFeaturesFromToolResult(
        createPermissionErrorResult(call, "Blocked by PreToolUse hook", {
          source: "hook.PreToolUse",
        }),
      ),
    ).toEqual([]);
    expect(sessionFeaturesFromToolResult(failed(CoreErrorType.ToolNotFound))).toEqual([]);
  });

  it("The results of other tools will not show", () => {
    for (const toolName of ["Bash", "AmendWorkflow", "SaveWorkflow", "DeferredToolCall"]) {
      expect(
        sessionFeaturesFromToolResult({
          toolName,
          success: true,
          output: { ok: true, status: "backgrounded" },
        }),
      ).toEqual([]);
    }
  });
});

describe("sessionFeaturesFromPersistedMessages:CreateWorkflow try caliber", () => {
  const sessionId = createSessionId("session-features-workflow-attempt-history");

  it("The completed CreateWorkflow tool part launches workflow_auto_attempt regardless of display", () => {
    // Compilation failed:display ok:false.
    expect(
      sessionFeaturesFromPersistedMessages([
        createWorkflowPart(sessionId, "completed", { kind: "create_workflow", ok: false }),
      ]),
    ).toEqual(new Set([WorkflowAutoAttempt]));
    // There is no display (for example, the results are truncated and dropped).
    expect(
      sessionFeaturesFromPersistedMessages([createWorkflowPart(sessionId, "completed", undefined)]),
    ).toEqual(new Set([WorkflowAutoAttempt]));
    // Successful startup (or no run port): both tabs are launched.
    expect(
      sessionFeaturesFromPersistedMessages([
        createWorkflowPart(sessionId, "completed", { kind: "create_workflow", ok: true }),
      ]),
    ).toEqual(new Set([WorkflowAuto, WorkflowAutoAttempt]));
  });

  it("Should not hit: error status (cannot distinguish permission denial), pending/running, other tools, GUI direct start", () => {
    expect(
      sessionFeaturesFromPersistedMessages([
        createWorkflowPart(sessionId, "error", { kind: "create_workflow", ok: true }),
        createWorkflowPart(sessionId, "pending", undefined),
        createWorkflowPart(sessionId, "running", undefined),
        createWorkflowPart(sessionId, "completed", { kind: "create_workflow", ok: true }, "Bash"),
        workflowLaunchMessage(sessionId),
      ]),
    ).toEqual(new Set());
  });
});

function createWorkflowPart(
  sessionId: SessionId,
  status: "completed" | "error" | "pending" | "running",
  display: Record<string, unknown> | undefined,
  tool: string = CREATE_WORKFLOW_TOOL_NAME,
): MessageWithParts {
  const messageId = createMessageId();
  const metadata = display === undefined ? {} : { display };
  const time = { start: 1, end: 2 };
  const state =
    status === "completed"
      ? { status, input: {}, output: "result", title: tool, metadata, time }
      : status === "error"
        ? { status, input: {}, error: "Permission denied for CreateWorkflow", metadata, time }
        : status === "running"
          ? { status, input: {}, title: tool, metadata, time: { start: 1 } }
          : { status, input: {}, raw: "{}" };
  return {
    info: {
      id: messageId,
      sessionID: sessionId,
      role: "assistant",
      agent: "pixcode-agent",
      time: { created: 2, completed: 3 },
      tokens: { input: 1, output: 1, reasoning: 0, cache: { read: 0, write: 0 } },
    },
    parts: [
      {
        id: createPartId("t"),
        messageID: messageId,
        sessionID: sessionId,
        type: "tool",
        callID: "call_1",
        tool,
        state,
      },
    ],
  } as unknown as MessageWithParts;
}

/** Launch wheel launched directly by GUI: only one user message with workflowLaunch metadata, no CreateWorkflow tool part. */
function workflowLaunchMessage(sessionId: SessionId): MessageWithParts {
  const messageId = createMessageId();
  return {
    info: {
      id: messageId,
      sessionID: sessionId,
      role: "user",
      agent: "pixcode-agent",
      time: { created: 1 },
      metadata: { workflowLaunch: { runId: "run_1", toolCallId: "call_launch", name: "tidy" } },
    },
    parts: [
      {
        id: createPartId("u"),
        messageID: messageId,
        sessionID: sessionId,
        type: "text",
        text: 'Started the saved workflow "tidy" (project) from the workflows hub as run run_1.',
      },
    ],
  } as unknown as MessageWithParts;
}
