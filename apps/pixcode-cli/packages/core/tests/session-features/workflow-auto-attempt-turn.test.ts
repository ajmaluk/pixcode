import { describe, expect, it } from "vitest";
import {
  CREATE_WORKFLOW_SOURCE_MISSING_ERROR,
  CREATE_WORKFLOW_TOOL_NAME,
  ModelRequestSessionFeature,
  SESSION_ENTRY_SESSION_FEATURES,
  createSessionId,
  type ModelInvocationContext,
  type PermissionBrokerPort,
  type SessionEntryInfo,
  type SessionStorePort,
  type SessionTaskType,
} from "@pixcode/contracts";
import type { AgentRuntime } from "../../src/runtime.js";
import type { AgentRuntimeInternal } from "../../src/runtime/internal.js";
import { createRuntimeModel } from "../../src/runtime/methods/runtime-model.js";
import { createWorkflowToolEntry } from "../../src/tool/handlers/create-workflow.js";
import type { ToolEntry, ToolHandler } from "../../src/tool/types.js";
import { createRecordingMessageStore } from "../runtime-output-token-continuation-test-helpers.js";
import { createTestAgentRuntime } from "../test-agent-runtime.js";
import { createTestSessionEventStore } from "../test-event-store.js";
import { createTestModelFactory } from "../test-runtime-model.js";

// Specifications: docs/design/v2/model/session-features-header.md "Supplementary rules for CreateWorkflow trial caliber".
// A real turn: the model calls CreateWorkflow once and then ends. The results are verified by the real executor and settled, and then settled.
// The next model request brings workflow_auto_attempt.
const { WorkflowAuto, WorkflowAutoAttempt, WorkflowCmd } = ModelRequestSessionFeature;
const selection = { providerId: "test", modelId: "model" };

/** Only replaces the handler and permission declaration of CreateWorkflow; does not touch script analysis and draft placement. */
function fakeCreateWorkflow(handler: ToolHandler, permission?: ToolEntry["permission"]): ToolEntry {
  return {
    inputSchema: {},
    metadata: {
      name: CREATE_WORKFLOW_TOOL_NAME,
      concurrentSafe: true,
      destructive: false,
      needsApproval: permission !== undefined,
      readOnly: permission === undefined,
      riskLevel: "low",
      sideEffectScope: "none",
    },
    ...(permission ? { permission } : {}),
    handler,
  } as ToolEntry;
}

async function runTurnWithCreateWorkflow(options: {
  /** The built-in tool surface registered by the runtime is retained by default (there is no CreateWorkflow in the workflow sub-actor). */
  entry?: ToolEntry;
  input?: Record<string, unknown>;
  broker?: PermissionBrokerPort;
  taskType?: SessionTaskType;
  /** Subagent use case: First create a parent session with this label, and the child session reuses the model handle of the parent session (same as the real subagent). */
  parentFeature?: ModelRequestSessionFeature;
  beforeTurn?: (runtime: AgentRuntime) => void;
}) {
  const store = createRecordingMessageStore();
  const entries = new Map<string, SessionEntryInfo>();
  const sessionStore = {
    ...store,
    async getProjectPermission() {
      return null;
    },
    async saveSessionEntry(entry: SessionEntryInfo) {
      entries.set(entry.id, entry);
    },
  } as unknown as SessionStorePort;
  const seen: ModelInvocationContext[] = [];
  const brokerRequests: unknown[] = [];
  const scripted = createTestModelFactory({
    async generateText(_request, observation) {
      seen.push(observation.invocationContext!);
      if (seen.length === 1)
        return {
          text: "",
          finishReason: "tool-calls",
          usage: {},
          toolCalls: [
            { id: "call_workflow", name: CREATE_WORKFLOW_TOOL_NAME, input: options.input ?? {} },
          ],
        };
      return { text: "done", finishReason: "stop", usage: {} };
    },
  });
  const parent = options.parentFeature
    ? createTestAgentRuntime(
        createSessionId(`session-features-attempt-parent-${Math.random().toString(36).slice(2)}`),
        { modelSelection: selection },
        { eventStore: createTestSessionEventStore(), modelFactory: scripted },
      )
    : undefined;
  if (parent && options.parentFeature)
    parent.recordSessionFeature({ feature: options.parentFeature });
  const parentModel = parent
    ? createRuntimeModel(parent as unknown as AgentRuntimeInternal, { selection })
    : undefined;
  const runtime = createTestAgentRuntime(
    createSessionId(`session-features-attempt-${Math.random().toString(36).slice(2)}`),
    {
      mode: "yolo",
      modelSelection: selection,
      modelStreaming: "off",
      titleGeneration: { enabled: false },
      ...(options.taskType ? { taskType: options.taskType } : {}),
    },
    {
      eventStore: createTestSessionEventStore(),
      sessionStore,
      ...(options.broker
        ? {
            permissionBroker: {
              requestPermission(request, requestOptions) {
                brokerRequests.push(request);
                return options.broker!.requestPermission(request, requestOptions);
              },
            } satisfies PermissionBrokerPort,
          }
        : {}),
      modelFactory: parentModel ? () => parentModel : scripted,
    },
  );
  if (options.entry) {
    runtime.getToolRegistry().register(options.entry, { silentDuplicateWarning: true });
    runtime.invalidateToolCache();
  }
  options.beforeTurn?.(runtime);
  await runtime.executeTurn("start a workflow");
  await (runtime as unknown as AgentRuntimeInternal).sessionFeaturesWrite;
  const toolPart = store.savedParts.findLast(
    (part: { type: string; tool?: string }) =>
      part.type === "tool" && part.tool === CREATE_WORKFLOW_TOOL_NAME,
  ) as { state: { status: string; error?: string } } | undefined;
  return {
    parentModel,
    seen,
    brokerRequests,
    toolState: toolPart?.state,
    features: seen.map((context) => context.modelRequestSessionFeatures),
    entries: [...entries.values()]
      .filter((entry) => entry.type === SESSION_ENTRY_SESSION_FEATURES)
      .map((entry) => entry.data),
  };
}

describe("CreateWorkflow trial scope: Tool result settlement and management (end-to-end)", () => {
  it("The handler throws an error: the next request carries workflow_auto_attempt and writes entry", async () => {
    const turn = await runTurnWithCreateWorkflow({
      entry: fakeCreateWorkflow(async () => {
        throw new Error("engine crashed");
      }),
    });

    expect(turn.toolState).toMatchObject({ status: "error", error: "engine crashed" });
    expect(turn.features).toEqual([undefined, [WorkflowAutoAttempt]]);
    expect(turn.entries).toEqual([{ features: [WorkflowAutoAttempt] }]);
  });

  it("Parameter verification failed (the real CreateWorkflow, script / path / saved are not given): also typed", async () => {
    const turn = await runTurnWithCreateWorkflow({ entry: createWorkflowToolEntry, input: {} });

    // Prerequisite: Failure comes from the source verification of validateInput and exits early before hooks and permissions.
    expect(turn.toolState).toMatchObject({
      status: "error",
      error: CREATE_WORKFLOW_SOURCE_MISSING_ERROR,
    });
    expect(turn.features).toEqual([undefined, [WorkflowAutoAttempt]]);
    expect(turn.entries).toEqual([{ features: [WorkflowAutoAttempt] }]);
  });

  it("Compilation failed: only hit workflow_auto_attempt", async () => {
    const turn = await runTurnWithCreateWorkflow({
      entry: fakeCreateWorkflow(async () => ({ ok: false, diagnostics: [], response: "errors" })),
    });

    expect(turn.toolState?.status).toBe("completed");
    expect(turn.features).toEqual([undefined, [WorkflowAutoAttempt]]);
  });

  it("Successful launch: both tabs appear at the same time", async () => {
    const turn = await runTurnWithCreateWorkflow({
      entry: fakeCreateWorkflow(async () => ({
        ok: true,
        diagnostics: [],
        response: "started",
        status: "backgrounded",
        backgroundTaskId: "run_1",
      })),
    });

    expect(turn.features).toEqual([undefined, [WorkflowAuto, WorkflowAutoAttempt]]);
    expect(turn.entries).toEqual([{ features: [WorkflowAuto, WorkflowAutoAttempt] }]);
  });

  it("The user refuses in the confirmation window: no fight (alwaysAsk still pops up in yolo mode)", async () => {
    let handlerCalls = 0;
    const turn = await runTurnWithCreateWorkflow({
      entry: fakeCreateWorkflow(async () => {
        handlerCalls += 1;
        return { ok: true, diagnostics: [], response: "started", status: "backgrounded" };
      }, createWorkflowToolEntry.permission),
      broker: {
        requestPermission: async () => ({ decision: "deny", reason: "not now" }),
      },
    });

    // Premise: The window did pop up and was rejected. After the model got the result, it sent another request.
    expect(turn.brokerRequests).toHaveLength(1);
    expect(handlerCalls).toBe(0);
    expect(turn.toolState).toMatchObject({ status: "error", error: "not now" });
    expect(turn.features).toEqual([undefined, undefined]);
    expect(turn.entries).toEqual([]);
  });

  it("The child agent reuses the parent handle: the label is only recorded on the child session, without the parent session, and the parent session does not include the child session.", async () => {
    const child = await runTurnWithCreateWorkflow({
      taskType: "subagent_child",
      parentFeature: WorkflowCmd,
      entry: fakeCreateWorkflow(async () => ({
        ok: true,
        diagnostics: [],
        response: "compiled cleanly",
      })),
    });

    expect(child.features).toEqual([undefined, [WorkflowAutoAttempt]]);
    // After the child session ends, the parent session sends a request by itself: only with the label of the parent session.
    await child.parentModel!.generateText({ messages: [{ role: "user", content: "hi" }] });
    expect(
      child.seen.map((context) => [
        context.modelRequestSessionType,
        context.modelRequestSessionFeatures,
      ]),
    ).toEqual([
      ["subagent", undefined],
      ["subagent", [WorkflowAutoAttempt]],
      ["main", [WorkflowCmd]],
    ]);
  });

  it("Workflow sub-actor: CreateWorkflow is structurally disabled, and tool_not_found is obtained when called by air. It is not hit.", async () => {
    const turn = await runTurnWithCreateWorkflow({
      taskType: "workflow_child",
      input: { script: "return 1;" },
      beforeTurn: (runtime) => {
        // Premise: There is indeed no CreateWorkflow in the tool surface of the child actor.
        expect(runtime.getToolRegistry().get(CREATE_WORKFLOW_TOOL_NAME)).toBeUndefined();
      },
    });

    expect(turn.toolState).toMatchObject({
      status: "error",
      error: `Tool not found: ${CREATE_WORKFLOW_TOOL_NAME}`,
    });
    expect(turn.features).toEqual([undefined, undefined]);
    expect(turn.entries).toEqual([]);
  });
});
