import { describe, expect, it } from "vitest";
import { createSessionId, type TurnInputIntentMetadata } from "@pixcode/contracts";
import { createTestAgentRuntime } from "./test-agent-runtime.js";
import { createTestSessionEventStore } from "./test-event-store.js";
import { createTestModelFactory } from "./test-runtime-model.js";
import { createTestModelSelection } from "./test-model-selection.js";
import { acceptSubmissionModelSelection } from "../src/runtime/methods/turn-model.js";

function intent(sequence: number, model: string): TurnInputIntentMetadata {
  return {
    sourceCommandId: `input-${sequence}`,
    queueItemId: `input-${sequence}`,
    clientId: "test",
    kind: "sendText",
    admissionSeq: sequence,
    admittedAt: sequence,
    requestedDelivery: "queue",
    admittedDelivery: "queue",
    modelSelection: createTestModelSelection(`provider/${model}`),
  };
}

describe("Session selection admission", () => {
  it("The accelerator card allows you to save this normal selection, neither the acceleration endpoint nor the temporary idle selection.", async () => {
    const runtime = createTestAgentRuntime(
      createSessionId("highspeed-takeover"),
      {
        modelSelection: createTestModelSelection("idle/idle"),
      },
      { eventStore: createTestSessionEventStore() },
    );
    const fallback = createTestModelSelection("user/normal");
    await acceptSubmissionModelSelection(
      runtime,
      intent(1, "accelerated"),
      runtime.rootTraceContext,
      {
        selectionScope: "execution",
        selectionFallback: {
          providerId: "provider",
          target: fallback,
          rules: [{ reason: "highspeed_card_expired", providerErrorCode: "3102" }],
        },
      },
    );
    expect(runtime.getSessionModelSelection()).toEqual(fallback);
  });
  it("Accept the queued input and immediately update the continuation selection. The old input execution still uses your own selection and does not overwrite the new selection.", async () => {
    const requests: string[] = [];
    const runtime = createTestAgentRuntime(
      createSessionId("selection-admission"),
      {
        modelSelection: createTestModelSelection("provider/initial"),
        workingDirectory: "/workspace",
        titleGeneration: { enabled: false },
      },
      {
        eventStore: createTestSessionEventStore(),
        modelFactory: createTestModelFactory({
          async generateText(_request, observation) {
            requests.push(String(observation.model.modelId));
            return {
              finishReason: "stop",
              text: "done",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            };
          },
        }),
      },
    );
    const first = intent(1, "first");
    const second = intent(2, "second");
    await runtime.enqueueDeferredInput({ input: "first", intent: first });
    expect(runtime.getSessionModelSelection()).toEqual(first.modelSelection);
    await runtime.enqueueDeferredInput({ input: "second", intent: second });
    expect(runtime.getSessionModelSelection()).toEqual(second.modelSelection);
    await runtime.executeTurn("consume first", undefined, { intent: first });
    expect(requests[0]).toBe("first");
    expect(runtime.getSessionModelSelection()).toEqual(second.modelSelection);
  });

  it("Rejected queue input does not take over continue selection", async () => {
    const initial = createTestModelSelection("provider/initial");
    const runtime = createTestAgentRuntime(
      createSessionId("selection-rejected"),
      { modelSelection: initial },
      { eventStore: createTestSessionEventStore() },
    );
    const result = await runtime.enqueueDeferredInput({ input: "", intent: intent(1, "rejected") });
    expect(result.kind).toBe("rejected");
    expect(runtime.getSessionModelSelection()).toEqual(initial);
  });
});
