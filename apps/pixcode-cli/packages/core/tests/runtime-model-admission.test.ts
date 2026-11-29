import { describe, expect, it } from "vitest";
import {
  createSessionId,
  runWithModelInvocationContext,
  type Model,
  type ModelInvocationContext,
  type ModelRequest,
  type ModelRequestAdmission,
  type ModelRequestAdmissionTicket,
  type ModelSelection,
} from "@pixcode/contracts";
import { createRuntimeModel } from "../src/runtime/methods/runtime-model.js";
import { createTestAgentRuntime } from "./test-agent-runtime.js";
import { createTestSessionEventStore } from "./test-event-store.js";
import { createTestModelFactory } from "./test-runtime-model.js";

// docs/dynamic-workflow/concurrency.md "Where the port is bound": The admission port and retry budget are bound to the runtime model factory.
// Every handle handed over by the runtime - turn steps and model calls within the tool - carries them; nothing can override it in the call layer.
// The root cause of the design gap: Previously it was only injected in the turn step, and all side requests from tools such as WebSearch bypassed the gate.

const modelSelection: ModelSelection = { providerId: "deepseek", modelId: "deepseek-chat" };

function admissionStub(): ModelRequestAdmission {
  const ticket: ModelRequestAdmissionTicket = { publish() {}, release() {} };
  return { acquire: async () => ticket };
}

/** The request seen by the adapter: runner puts the entire calling context into the request (adapters/src/model/runner.ts), which is still recorded here. */
type SeenRequest = Record<string, unknown> & Partial<ModelInvocationContext>;

/** One round: The main request sends a WebSearch request, the tool internally sends a streaming web_search request, and then closes it. */
function modelFactoryWithWebSearch(requests: SeenRequest[]) {
  let mainRequestCount = 0;
  return createTestModelFactory({
    properties: { supportsNativeWebSearch: true },
    async generateText(request, observation) {
      requests.push({ ...request, ...observation.invocationContext });
      mainRequestCount += 1;
      if (mainRequestCount === 1) {
        return {
          finishReason: "tool-calls",
          model: request.model,
          providerMetadata: undefined,
          text: "",
          toolCalls: [
            { id: "call_websearch", input: { query: "latest pixcode" }, name: "WebSearch" },
          ],
          usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
        };
      }
      return {
        finishReason: "stop",
        model: request.model,
        providerMetadata: undefined,
        text: "done",
        usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
      };
    },
    async *streamText(request, observation) {
      requests.push({ ...request, ...observation.invocationContext });
      yield { type: "start" };
      yield { id: "t", type: "text_start" };
      yield { id: "t", text: "summary", type: "text_delta" };
      yield { id: "t", type: "text_end" };
      yield {
        finishReason: "stop",
        providerMetadata: { rawFinishReason: "end_turn" },
        type: "finish",
        usage: {
          inputTokens: 1,
          outputTokens: 1,
          serverToolUse: { webSearchRequests: 1 },
          totalTokens: 2,
        },
      };
    },
  } as never);
}

describe("runtime model factory binds admission and retry budget (v3 decision 42)", () => {
  it("The model request inside the WebSearch tool has an admission port of runtime and an unlimited budget of workflow_child", async () => {
    const admission = admissionStub();
    const requests: SeenRequest[] = [];
    const runtime = createTestAgentRuntime(
      createSessionId("runtime-admission-websearch"),
      { modelSelection, modelStreaming: "off", taskType: "workflow_child" },
      {
        eventStore: createTestSessionEventStore(),
        modelRequestAdmission: admission,
        modelFactory: modelFactoryWithWebSearch(requests),
      },
    );
    await runtime.executeTurn("search");

    const tool = requests.find(
      (request) =>
        (request.metadata as { querySource?: string })?.querySource === "web_search_tool",
    );
    const turn = requests.find(
      (request) =>
        (request.metadata as { querySource?: string })?.querySource !== "web_search_tool",
    );
    expect(tool).toBeDefined();
    expect(turn).toBeDefined();
    expect(tool!.modelRequestAdmission).toBe(admission);
    expect(tool!.modelRetryBudget).toBe("unbounded");
    expect(turn!.modelRequestAdmission).toBe(admission);
    expect(turn!.modelRetryBudget).toBe("unbounded");
  });

  it.each([
    ["interactive", "main"],
    ["subagent_child", "subagent"],
    ["selection_side_chat", "side_chat"],
  ] as const)(
    "%s tool requests inherit the host type, keep the default retry budget, and have no admission port",
    async (taskType, expectedSessionType) => {
      const requests: SeenRequest[] = [];
      const runtime = createTestAgentRuntime(
        createSessionId("runtime-admission-websearch-absent"),
        { modelSelection, modelStreaming: "off", taskType },
        {
          eventStore: createTestSessionEventStore(),
          modelFactory: modelFactoryWithWebSearch(requests),
        },
      );
      await runtime.executeTurn("search");
      const tool = requests.find(
        (request) =>
          (request.metadata as { querySource?: string })?.querySource === "web_search_tool",
      );
      expect(tool).toBeDefined();
      expect(tool!.modelRequestAdmission).toBeUndefined();
      expect(tool!.modelRetryBudget).toBe("default");
      expect(tool!.modelRequestSessionType).toBe(expectedSessionType);
    },
  );

  it("The runtime layer overlays the call layer: the modelRequestAdmission blocked at the call point cannot reach the adapter.", async () => {
    const admission = admissionStub();
    const other = admissionStub();
    const seen: unknown[] = [];
    const runtime = createTestAgentRuntime(
      createSessionId("runtime-admission-layer-precedence"),
      { modelSelection, modelStreaming: "off", taskType: "workflow_child" },
      {
        eventStore: createTestSessionEventStore(),
        modelRequestAdmission: admission,
        modelFactory: createTestModelFactory({
          async generateText(_request, observation) {
            const context = observation.invocationContext;
            seen.push([context?.modelRequestAdmission, context?.modelRetryBudget]);
            return {
              finishReason: "stop",
              providerMetadata: undefined,
              text: "ok",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            } as never;
          },
        }),
      },
    );
    const model = createRuntimeModel(runtime as never, { selection: modelSelection });
    await runWithModelInvocationContext(
      {
        modelRequestAdmission: other,
        modelRetryBudget: "default",
        metadata: { querySource: "probe" },
      },
      () => model.generateText({ messages: [{ role: "user", content: "hi" }] } as never),
    );
    expect(seen).toEqual([[admission, "unbounded"]]);
  });

  // Reason for repair: When subagent inherits the parent model, it reuses the handle of the parent runtime. The parent runtime layer on the handle once covered the child runtime layer.
  // The subagent request holds the parent's observer, and the session type is marked as main.
  it("When runtime layers are superimposed, the outer layer takes precedence: the child runtime contains the handle of the parent runtime, and what the adapter sees is the port and session type of the child runtime.", async () => {
    const parentAdmission = admissionStub();
    const childAdmission = admissionStub();
    const seen: unknown[] = [];
    const parent = createTestAgentRuntime(
      createSessionId("runtime-admission-nested-parent"),
      { modelSelection, modelStreaming: "off" },
      {
        eventStore: createTestSessionEventStore(),
        modelRequestAdmission: parentAdmission,
        modelFactory: createTestModelFactory({
          async generateText(_request, observation) {
            const context = observation.invocationContext;
            seen.push([context?.modelRequestAdmission, context?.modelRequestSessionType]);
            return {
              finishReason: "stop",
              providerMetadata: undefined,
              text: "ok",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            } as never;
          },
        }),
      },
    );
    const parentModel = createRuntimeModel(parent as never, { selection: modelSelection });
    const child = createTestAgentRuntime(
      createSessionId("runtime-admission-nested-child"),
      { modelSelection, modelStreaming: "off", taskType: "subagent_child" },
      {
        eventStore: createTestSessionEventStore(),
        modelRequestAdmission: childAdmission,
        modelFactory: () => parentModel,
      },
    );
    const childModel = createRuntimeModel(child as never, { selection: modelSelection });
    const request = { messages: [{ role: "user", content: "hi" }] } as never;

    await childModel.generateText(request);
    await childModel.bind({}).generateText(request);
    // When the parent handle is used alone, it is still the parent's own layer.
    await parentModel.generateText(request);

    expect(seen).toEqual([
      [childAdmission, "subagent"],
      [childAdmission, "subagent"],
      [parentAdmission, "main"],
    ]);
  });

  // Reason for fix (MR !3127 review CR-01): off-peak wrapped streamText is an async generator, until first
  // The inner parent runtime layer is called after next() and await are exchanged. Outer-first markers are not traversed by the calling context
  // next() boundary, the parent layer will cover the child layer again at that moment.
  it("The outer layer first crosses the async generator boundary: outside the parent handle, there is a flow wrapper that first awaits and then calls the inner layer (such as off-peak)", async () => {
    const parentAdmission = admissionStub();
    const childAdmission = admissionStub();
    const seen: unknown[] = [];
    const parent = createTestAgentRuntime(
      createSessionId("runtime-admission-deferred-parent"),
      { modelSelection, modelStreaming: "on" },
      {
        eventStore: createTestSessionEventStore(),
        modelRequestAdmission: parentAdmission,
        modelFactory: createTestModelFactory({
          async *streamText(_request, observation) {
            const context = observation.invocationContext;
            seen.push([
              context?.modelRequestAdmission,
              context?.modelRequestSessionType,
              context?.modelRetryBudget,
            ]);
            yield { type: "start" };
          },
        } as never),
      },
    );
    const parentModel = createRuntimeModel(parent as never, { selection: modelSelection });
    // Isomorphic to off-peak wrap: async generator, first await, and then call the inner layer in next().
    const deferredParent: Model = Object.freeze({
      ...parentModel,
      async *streamText(request: ModelRequest) {
        await Promise.resolve();
        yield* parentModel.streamText(request);
      },
    });
    const child = createTestAgentRuntime(
      createSessionId("runtime-admission-deferred-child"),
      { modelSelection, modelStreaming: "on", taskType: "workflow_child" },
      {
        eventStore: createTestSessionEventStore(),
        modelRequestAdmission: childAdmission,
        modelFactory: () => deferredParent,
      },
    );
    const childModel = createRuntimeModel(child as never, { selection: modelSelection });

    for await (const _event of childModel.streamText({
      messages: [{ role: "user", content: "hi" }],
    } as never)) {
      // Consumption to the end
    }

    expect(seen).toEqual([[childAdmission, "other", "unbounded"]]);
  });
});
