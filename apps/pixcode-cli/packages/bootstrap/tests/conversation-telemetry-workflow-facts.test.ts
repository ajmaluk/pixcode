// Facts about dynamic workflow subagents (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Token telemetry for subagents"):
// Gate 1 releases the usage of workflow_child; DynamicWorkflowRunProgress derives workflow.lifecycle;
// The parent session tool_internal nested usage is still not sent out; the wf dimension of the turn payload is transparently transmitted.
import { describe, expect, it } from "vitest";
import { SessionEventType, type SessionEvent } from "@pixcode/contracts";
import { ConversationTelemetryFactNormalizer } from "../src/pixcode-protocol-v4/conversation-telemetry-facts.js";

function event(
  type: SessionEvent["type"],
  payload: unknown,
  seq: number,
  sessionId = "sess_dwf-run-1-worker_1",
): SessionEvent {
  return {
    id: `event-${seq}`,
    sessionId,
    turnId: "turn",
    traceId: "trace",
    sequenceNumber: seq,
    timestamp: new Date(),
    type,
    payload,
  } as SessionEvent;
}

const usage = {
  inputTokens: 120,
  outputTokens: 30,
  totalTokens: 150,
  reasoningTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};

describe("workflow_child usage points", () => {
  it("Child session ModelComplete(querySource workflow_child) changes usage.delta", () => {
    const normalizer = new ConversationTelemetryFactNormalizer();
    const fact = normalizer.normalize(
      "sess_dwf-run-1-worker_1",
      event(
        SessionEventType.ModelComplete,
        {
          content: "",
          stopReason: "end_turn",
          usage,
          toolCallCount: 0,
          querySource: "workflow_child",
        },
        1,
      ),
    );
    expect(fact).toMatchObject({ kind: "usage.delta", inputTokens: 120, totalTokens: 150 });
  });

  it("The nested usage of the parent session tool_internal and without querySource is still not sent out (the front-end sub-agent backfills, not double-counted)", () => {
    const normalizer = new ConversationTelemetryFactNormalizer();
    const fact = normalizer.normalize(
      "parent",
      event(
        SessionEventType.ModelComplete,
        { content: "", stopReason: "tool_internal", usage, toolCallCount: 0 },
        1,
        "parent",
      ),
    );
    expect(fact).toBeNull();
  });
});

describe("DynamicWorkflowRunProgress → workflow.lifecycle", () => {
  const actorCreated = (launchInputId?: string) =>
    event(
      SessionEventType.DynamicWorkflowRunProgress,
      {
        runId: "dwfrun-1",
        toolCallId: "tool-wf",
        sequence: 3,
        eventType: "actor-created",
        payload: { actor: { siteId: "worker", ordinal: 1 }, name: "worker" },
        actorSessionId: "sess_dwf-run-1-worker_1",
        ...(launchInputId === undefined ? {} : { launchInputId }),
      },
      1,
      "parent",
    );

  it("actor-created with anchor → actor-spawned, sourceCommandId is the anchor, agentId is siteId@ordinal", () => {
    const normalizer = new ConversationTelemetryFactNormalizer();
    expect(normalizer.normalize("parent", actorCreated("launch-input-1"))).toEqual(
      expect.objectContaining({
        kind: "workflow.lifecycle",
        phase: "actor-spawned",
        sourceCommandId: "launch-input-1",
        runId: "dwfrun-1",
        toolCallId: "tool-wf",
        agentId: "worker@1",
        childSessionId: "sess_dwf-run-1-worker_1",
        sessionId: "parent",
      }),
    );
  });

  it("There is no anchor point (run before upgrade) and no facts are sent.", () => {
    const normalizer = new ConversationTelemetryFactNormalizer();
    expect(normalizer.normalize("parent", actorCreated())).toBeNull();
  });

  it.each([
    ["completed", { status: "completed" }, undefined],
    ["errored", { status: "errored", error: { code: "DriverError", message: "boom" } }, "boom"],
    [
      "stopped by the user",
      { status: "stopped", stopReason: "user" },
      "Workflow run stopped (user)",
    ],
    [
      "stopped by the provider",
      {
        status: "stopped",
        stopReason: "provider",
        error: { code: "ProviderStop", message: "quota exhausted" },
      },
      "quota exhausted",
    ],
  ] as const)("run-settled(%s) → run-settled fact", (_label, payload, errorMessage) => {
    const normalizer = new ConversationTelemetryFactNormalizer();
    const fact = normalizer.normalize(
      "parent",
      event(
        SessionEventType.DynamicWorkflowRunProgress,
        {
          runId: "dwfrun-1",
          sequence: 9,
          eventType: "run-settled",
          payload,
          launchInputId: "launch-input-1",
        },
        2,
        "parent",
      ),
    );
    expect(fact).toMatchObject({
      kind: "workflow.lifecycle",
      phase: "run-settled",
      runId: "dwfrun-1",
      sourceCommandId: "launch-input-1",
      status: payload.status,
    });
    if (errorMessage === undefined) expect(fact).not.toHaveProperty("errorMessage");
    else expect(fact).toMatchObject({ errorMessage });
    // stopReason is only moved when stopped (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Terminal states").
    if ("stopReason" in payload) expect(fact).toMatchObject({ stopReason: payload.stopReason });
    else expect(fact).not.toHaveProperty("stopReason");
  });

  it("Other engine events (node-queued/usage-updated) are not hidden.", () => {
    const normalizer = new ConversationTelemetryFactNormalizer();
    for (const eventType of ["node-queued", "usage-updated", "run-started", "run-launched"]) {
      expect(
        normalizer.normalize(
          "parent",
          event(
            SessionEventType.DynamicWorkflowRunProgress,
            { runId: "dwfrun-1", sequence: 1, eventType, payload: {}, launchInputId: "x" },
            1,
            "parent",
          ),
        ),
      ).toBeNull();
    }
  });
});

describe("turn wf dimension of load", () => {
  it("TurnStarted.backgroundSource workflow transparent transmission; TurnComplete.workflowResultConsumed transparent transmission", () => {
    const normalizer = new ConversationTelemetryFactNormalizer();
    expect(
      normalizer.normalize(
        "parent",
        event(
          SessionEventType.TurnStarted,
          {
            turnNumber: 1,
            input: "notice",
            inputId: "wake-1",
            inputSource: "background_task",
            backgroundSource: "workflow",
            messageId: "msg_1",
          },
          1,
          "parent",
        ),
      ),
    ).toMatchObject({ kind: "turn.started", backgroundSource: "workflow" });
    expect(
      normalizer.normalize(
        "parent",
        event(
          SessionEventType.TurnComplete,
          {
            turnNumber: 1,
            result: { type: "complete" },
            duration: 1,
            workflowResultConsumed: true,
          },
          2,
          "parent",
        ),
      ),
    ).toMatchObject({ kind: "turn.terminal", workflowResultConsumed: true });
  });
});

describe("MCP plugin attribution", () => {
  it.each([SessionEventType.ToolCallResult, SessionEventType.ToolCallError])(
    "keeps resolved attribution on %s",
    (type) => {
      const normalizer = new ConversationTelemetryFactNormalizer();
      const fact = normalizer.normalize(
        "s",
        event(
          type,
          {
            toolCallId: "mcp-call",
            pluginId: "demo@market",
            duration: 12,
            result: { success: true, content: "do not report" },
            error: { type: "tool_error", message: "do not report" },
          },
          1,
          "s",
        ),
      );
      expect(fact).toMatchObject({
        kind: "tool.lifecycle",
        pluginId: "demo@market",
        pluginComponent: "mcp",
      });
    },
  );
});
