import { describe, expect, it, vi } from "vitest";
import { createTestModelSelection } from "./test-model-selection.js";
import {
  CoreErrorType,
  ModelErrorCode,
  ModelProtocolError,
  ModelRetryBudget,
  SessionEventType,
  createModelId,
  createModelProviderId,
  createSessionId,
  type Logger,
} from "@pixcode/contracts";
import { createTestAgentRuntime } from "./test-agent-runtime.js";
import { createTestSessionEventStore } from "./test-event-store.js";
import { createTestModelFactory } from "./test-runtime-model.js";
import { createRecordingSubagentSessionStore } from "./subagent-test-store.js";

/** Only capture logger stubs for warn: the trace of the return path itself is part of the return assertion. */
function createWarnCapturingLogger(warn: ReturnType<typeof vi.fn>): Logger {
  const logger = {
    debug: vi.fn(),
    info: vi.fn(),
    warn,
    error: vi.fn(),
    child: () => logger,
  };
  return logger as unknown as Logger;
}

/** The request on the acceleration provider fails by card expiration (3402), and other providers complete normally. */
function createCardExpiryModelFactory(
  highspeedProviderId: string,
  requests: Array<{ modelId: string; providerId: string }>,
) {
  return createTestModelFactory({
    async generateText(_request, observation) {
      requests.push({
        modelId: String(observation.model.modelId),
        providerId: String(observation.model.providerId),
      });
      if (String(observation.model.providerId) === highspeedProviderId) {
        throw Object.assign(new Error("highspeed card is invalid"), {
          code: "invalid_model_request",
          context: {
            providerCode: "3402",
            providerId: highspeedProviderId,
            modelId: "GLM-5.3",
            source: "provider",
            statusCode: 400,
          },
          name: "AiSdkModelAdapterError",
        });
      }
      return {
        finishReason: "stop",
        model: observation.model,
        text: "continued with the original model",
        usage: { inputTokens: 1, outputTokens: 2, totalTokens: 3 },
      };
    },
  });
}

const cardExpiryFallbackRules = [
  { reason: "highspeed_card_expired" as const, providerErrorCode: "3402" },
  { reason: "highspeed_request_failed" as const },
];

describe("AgentRuntime model selection event", () => {
  it("In the first round, the Context is constructed only once according to the admitted Active Model.", async () => {
    const runtime = createTestAgentRuntime(
      createSessionId("runtime-first-turn-single-context-build"),
      {
        modelSelection: createTestModelSelection("provider-a/model-a"),
        titleGeneration: { enabled: false },
        workingDirectory: "/workspace/project",
      },
      {
        eventStore: createTestSessionEventStore(),
        modelFactory: createTestModelFactory({
          async generateText(_request, observation) {
            return {
              finishReason: "stop",
              model: observation.model,
              text: "done",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            };
          },
        }),
      },
    );
    const internalRuntime = runtime as typeof runtime & {
      createContextBuilderFromSnapshot: (...args: unknown[]) => unknown;
    };
    const createContextBuilderFromSnapshot =
      internalRuntime.createContextBuilderFromSnapshot.bind(internalRuntime);
    let contextBuildCount = 0;
    internalRuntime.createContextBuilderFromSnapshot = (...args: unknown[]) => {
      contextBuildCount++;
      return createContextBuilderFromSnapshot(...args);
    };

    await runtime.executeTurn("first turn");
    expect(contextBuildCount).toBe(1);

    await runtime.executeTurn("second turn");
    expect(contextBuildCount).toBe(2);
  });

  it("uses the admitted Active Model for both Context and the provider request", async () => {
    const requests: Array<{ modelId: string; providerId: string; text: string }> = [];
    const runtime = createTestAgentRuntime(
      createSessionId("runtime-active-model-context"),
      {
        modelSelection: createTestModelSelection("provider-a/model-a"),
        titleGeneration: { enabled: false },
        workingDirectory: "/workspace/project",
      },
      {
        eventStore: createTestSessionEventStore(),
        modelFactory: createTestModelFactory({
          async generateText(request, observation) {
            requests.push({
              modelId: String(observation.model.modelId),
              providerId: String(observation.model.providerId),
              text: JSON.stringify(request.messages),
            });
            return {
              finishReason: "stop",
              model: observation.model,
              text: "done",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            };
          },
        }),
      },
    );

    await runtime.executeTurn("switch now", undefined, {
      intent: {
        kind: "sendText",
        modelSelection: {
          providerId: "provider-b",
          modelId: "model-b",
          options: { reasoningLevel: "high" },
        },
        requestedDelivery: "start-now",
        sourceCommandId: "switch-command",
      },
    });

    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ providerId: "provider-b", modelId: "model-b" });
    expect(requests[0]?.text).toContain("provider-b/model-b");
    expect(requests[0]?.text).not.toContain("provider-a/model-a");
  });

  it("uses an execution-scoped Active Model in Context without changing Session Selection", async () => {
    const requests: Array<{ modelId: string; providerId: string; text: string }> = [];
    const sessionSelection = createTestModelSelection("provider-a/model-a");
    const runtime = createTestAgentRuntime(
      createSessionId("runtime-execution-model-context"),
      {
        modelSelection: sessionSelection,
        titleGeneration: { enabled: false },
        workingDirectory: "/workspace/project",
      },
      {
        eventStore: createTestSessionEventStore(),
        modelFactory: createTestModelFactory({
          async generateText(request, observation) {
            requests.push({
              modelId: String(observation.model.modelId),
              providerId: String(observation.model.providerId),
              text: JSON.stringify(request.messages),
            });
            return {
              finishReason: "stop",
              model: observation.model,
              text: "done",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            };
          },
        }),
      },
    );

    await runtime.executeTurn("idle task", undefined, {
      intent: {
        kind: "sendText",
        modelSelection: {
          providerId: "account:pixcode-offpeak-idle-plan",
          modelId: "GLM-5.2",
          options: { reasoningLevel: "high" },
        },
        requestedDelivery: "start-now",
        sourceCommandId: "idle-command",
      },
      modelExecution: { selectionScope: "execution" },
    });

    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      providerId: "account:pixcode-offpeak-idle-plan",
      modelId: "GLM-5.2",
    });
    expect(requests[0]?.text).toContain("account:pixcode-offpeak-idle-plan/GLM-5.2");
    expect(requests[0]?.text).not.toContain("provider-a/model-a");
    expect(runtime.getSessionModelSelection()).toEqual(sessionSelection);
  });

  it("applies a Session Selection change during an active turn only to the next Active Model", async () => {
    const requests: Array<{ modelId: string; providerId: string; text: string }> = [];
    let runtime: ReturnType<typeof createTestAgentRuntime>;
    runtime = createTestAgentRuntime(
      createSessionId("runtime-active-turn-selection-change"),
      {
        modelSelection: createTestModelSelection("provider-a/model-a"),
        titleGeneration: { enabled: false },
        workingDirectory: "/workspace/project",
      },
      {
        eventStore: createTestSessionEventStore(),
        modelFactory: createTestModelFactory({
          async generateText(request, observation) {
            requests.push({
              modelId: String(observation.model.modelId),
              providerId: String(observation.model.providerId),
              text: JSON.stringify(request.messages),
            });
            if (requests.length === 1) {
              runtime.setSessionModelSelection({
                providerId: "provider-b",
                modelId: "model-b",
                options: { reasoningLevel: "high" },
              });
            }
            return {
              finishReason: "stop",
              model: observation.model,
              text: "done",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            };
          },
        }),
      },
    );

    await runtime.executeTurn("first");
    await runtime.executeTurn("second");

    expect(requests).toHaveLength(2);
    expect(requests[0]).toMatchObject({ providerId: "provider-a", modelId: "model-a" });
    expect(requests[0]?.text).toContain("provider-a/model-a");
    expect(requests[0]?.text).not.toContain("provider-b/model-b");
    expect(requests[1]).toMatchObject({ providerId: "provider-b", modelId: "model-b" });
    expect(requests[1]?.text).toContain("provider-b/model-b");
    expect(requests[1]?.text).toContain("provider-a/model-a");
    expect(requests[1]?.text.indexOf("provider-a/model-a")).toBeLessThan(
      requests[1]?.text.indexOf("provider-b/model-b") ?? -1,
    );
  });

  it("uses structured ModelSelection as the current Session model fact", () => {
    const runtime = createTestAgentRuntime(
      createSessionId("runtime-structured-session-model-selection"),
      {
        modelSelection: {
          providerId: "provider-a",
          modelId: "model-a",
          options: {
            reasoningLevel: "high",
          },
        },
      },
      { eventStore: createTestSessionEventStore() },
    );

    expect(runtime.getSessionModelSelection()).toEqual({
      providerId: "provider-a",
      modelId: "model-a",
      options: {
        reasoningLevel: "high",
      },
    });

    const nextSelection = {
      providerId: "provider-b",
      modelId: "model-b",
      options: {
        reasoningLevel: "low",
      },
    };
    runtime.setSessionModelSelection(nextSelection);
    nextSelection.options.reasoningLevel = "mutated-outside-runtime";

    expect(runtime.getSessionModelSelection()).toEqual({
      providerId: "provider-b",
      modelId: "model-b",
      options: {
        reasoningLevel: "low",
      },
    });
  });

  it("publishes the Active Model context window with ModelSelected", async () => {
    const sessionId = createSessionId("runtime-model-selection-context-window");
    const eventStore = createTestSessionEventStore();
    const runtime = createTestAgentRuntime(
      sessionId,
      {},
      {
        eventStore,
        modelFactory: createTestModelFactory({ properties: { contextWindow: 1_000_000 } }),
      },
    );

    await runtime.emitModelSelected({
      modelSelection: {
        providerId: createModelProviderId("deepseek"),
        modelId: createModelId("deepseek-v4-flash"),
      },
      supportedThoughtLevels: ["max", "high", "nothink"],
      traceContext: { traceId: "trace-runtime-model-selection" } as never,
    });

    const selected = (await eventStore.getEvents(sessionId)).find(
      (event) => event.type === SessionEventType.ModelSelected,
    );
    expect(selected?.payload).toMatchObject({
      contextWindow: 1_000_000,
      modelSelection: {
        providerId: "deepseek",
        modelId: "deepseek-v4-flash",
      },
      supportedThoughtLevels: ["max", "high", "nothink"],
    });
  });

  it("preserves the registry fallback origin in ModelSelected", async () => {
    const sessionId = createSessionId("runtime-model-selection-registry-fallback");
    const eventStore = createTestSessionEventStore();
    const runtime = createTestAgentRuntime(sessionId, {}, { eventStore });

    await runtime.emitModelSelected({
      modelSelection: {
        providerId: createModelProviderId("provider-b"),
        modelId: createModelId("model-b"),
      },
      previousModelSelection: {
        providerId: createModelProviderId("provider-a"),
        modelId: createModelId("model-a"),
      },
      origin: "registryFallback",
      traceContext: { traceId: "trace-runtime-model-selection-fallback" } as never,
    });

    const selected = (await eventStore.getEvents(sessionId)).find(
      (event) => event.type === SessionEventType.ModelSelected,
    );
    expect(selected?.payload).toMatchObject({
      origin: "registryFallback",
      previousModelSelection: {
        providerId: "provider-a",
        modelId: "model-a",
      },
    });
  });

  it("uses the execution-scoped Selection for foreground children without applying profile reasoning", async () => {
    const sessionId = createSessionId("runtime-turn-model-foreground-subagents");
    const eventStore = createTestSessionEventStore();
    const sessionModel = createTestModelSelection("user-provider/user-model");
    const childExecutions: Array<Record<string, unknown>> = [];
    const mainRequests: Array<Record<string, unknown>> = [];
    const runtime = createTestAgentRuntime(
      sessionId,
      {
        modelSelection: createTestModelSelection(sessionModel),
        subagents: {
          profiles: [
            {
              description: "Search source code",
              modelSelection: {
                providerId: "custom-provider",
                modelId: "custom-code-model",
                options: { reasoningLevel: "high" },
              },
              name: "Code Search",
              source: "user",
              systemPrompt: "Search code.",
              tools: ["Read"],
            },
          ],
        },
        titleGeneration: { enabled: false },
        workingDirectory: "/workspace/project",
      },
      {
        eventStore,
        modelFactory: createTestModelFactory({
          maxOutputTokens: (input) =>
            input.selection.providerId === "account:pixcode-offpeak-idle-plan" ? 16_000 : 32_000,
          async generateText(request, observation) {
            const metadata = observation.invocationContext?.metadata as
              | { querySource?: string; turnNumber?: number }
              | undefined;
            const capturedRequest = {
              maxOutputTokens: request.options?.maxOutputTokens,
              model: observation.model,
            };
            if (metadata?.querySource === "subagent") {
              childExecutions.push(capturedRequest);
              return {
                finishReason: "stop",
                model: observation.model,
                text: "child done",
                usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
              };
            }

            mainRequests.push(capturedRequest);
            if (metadata?.turnNumber === 0 && mainRequests.length === 1) {
              return {
                finishReason: "tool-calls",
                model: observation.model,
                text: "",
                toolCalls: [
                  {
                    id: "call_explore",
                    name: "Agent",
                    input: {
                      description: "Explore source",
                      prompt: "Explore the source.",
                      subagent_type: "Explore",
                    },
                  },
                  {
                    id: "call_code_search",
                    name: "Agent",
                    input: {
                      description: "Search source",
                      prompt: "Search the source.",
                      subagent_type: "Code Search",
                    },
                  },
                ],
                usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
              };
            }
            if (metadata?.turnNumber === 1 && mainRequests.length === 3) {
              return {
                finishReason: "tool-calls",
                model: observation.model,
                text: "",
                toolCalls: [
                  {
                    id: "call_code_search_ordinary",
                    name: "Agent",
                    input: {
                      description: "Search source with profile settings",
                      prompt: "Search the source with the configured profile.",
                      subagent_type: "Code Search",
                    },
                  },
                ],
                usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
              };
            }

            return {
              finishReason: "stop",
              model: observation.model,
              text: "turn done",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            };
          },
        } as never),
      },
    );

    await runtime.executeTurn("run foreground children", undefined, {
      intent: {
        sourceCommandId: "idle-command",
        kind: "sendText",
        requestedDelivery: "start-now",
        modelSelection: {
          providerId: "account:pixcode-offpeak-idle-plan",
          modelId: "GLM-5.2",
          options: { reasoningLevel: "high" },
        },
      },
      modelExecution: {
        selectionScope: "execution",
        subagents: { foregroundModel: "submission", background: "deny" },
      },
    });
    await runtime.executeTurn("ordinary prompt");

    expect(childExecutions).toHaveLength(3);
    expect(childExecutions.slice(0, 2).map((execution) => execution.model)).toEqual([
      expect.objectContaining({
        providerId: "account:pixcode-offpeak-idle-plan",
        modelId: "GLM-5.2",
      }),
      expect.objectContaining({
        providerId: "account:pixcode-offpeak-idle-plan",
        modelId: "GLM-5.2",
      }),
    ]);
    expect(
      childExecutions
        .slice(0, 2)
        .map(
          (execution) =>
            (execution.model as { options?: { reasoningLevel?: string } }).options?.reasoningLevel,
        ),
    ).toEqual(["high", "high"]);
    expect(childExecutions.slice(0, 2).map((execution) => execution.maxOutputTokens)).toEqual([
      16_000, 16_000,
    ]);
    expect(childExecutions[2]?.model).toEqual(
      expect.objectContaining({
        providerId: "custom-provider",
        modelId: "custom-code-model",
      }),
    );
    expect(childExecutions[2]?.model).toEqual(
      expect.objectContaining({ options: expect.objectContaining({ reasoningLevel: "high" }) }),
    );
    expect(mainRequests).toHaveLength(4);
    expect(mainRequests.at(-1)?.model).toEqual(
      expect.objectContaining({
        providerId: "user-provider",
        modelId: "user-model",
      }),
    );
    expect(runtime.getSessionModelSelection()).toEqual({
      providerId: String(sessionModel.providerId),
      modelId: String(sessionModel.modelId),
    });
  });

  it.each(["failure", "cancel"] as const)(
    "does not retain an execution-scoped Selection after %s",
    async (outcome) => {
      const sessionId = createSessionId(`runtime-turn-model-cleanup-${outcome}`);
      const abortController = new AbortController();
      const requests: Array<Record<string, unknown>> = [];
      let failFirstRequest = true;
      const runtime = createTestAgentRuntime(
        sessionId,
        {
          modelSelection: createTestModelSelection(
            createTestModelSelection("user-provider/user-model"),
          ),
          titleGeneration: { enabled: false },
          workingDirectory: "/workspace/project",
        },
        {
          eventStore: createTestSessionEventStore(),
          modelFactory: createTestModelFactory({
            async generateText(request, observation) {
              requests.push({
                model: observation.model,
                request,
              });
              if (failFirstRequest) {
                failFirstRequest = false;
                if (outcome === "cancel") {
                  abortController.abort(new Error("user cancelled idle turn"));
                }
                throw new Error(`${outcome} idle turn`);
              }
              return {
                finishReason: "stop",
                model: observation.model,
                text: "ordinary turn done",
                usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
              };
            },
          } as never),
        },
      );

      await expect(
        runtime.executeTurn("idle turn", undefined, {
          abortSignal: abortController.signal,
          intent: {
            sourceCommandId: `idle-${outcome}`,
            kind: "sendText",
            requestedDelivery: "start-now",
            modelSelection: {
              providerId: "account:pixcode-offpeak-idle-plan",
              modelId: "GLM-5.2",
            },
          },
          modelExecution: {
            selectionScope: "execution",
          },
        }),
      ).rejects.toMatchObject({
        type: outcome === "cancel" ? CoreErrorType.TurnCancelled : CoreErrorType.UnknownError,
      });

      await runtime.executeTurn("ordinary prompt");

      expect(requests).toHaveLength(2);
      expect(requests[0]?.model).toEqual(
        expect.objectContaining({
          providerId: "account:pixcode-offpeak-idle-plan",
          modelId: "GLM-5.2",
        }),
      );
      expect(requests[1]?.model).toEqual(
        expect.objectContaining({ providerId: "user-provider", modelId: "user-model" }),
      );
    },
  );

  it.each([ModelErrorCode.ProviderNotFound, ModelErrorCode.ModelNotFound])(
    "falls back before the request when execution Selection creation fails with %s",
    async (code) => {
      const sessionId = createSessionId(`runtime-execution-selection-creation-${code}`);
      const eventStore = createTestSessionEventStore();
      const highspeedProviderId = "account:pixcode-highspeed-card";
      const created: Array<{ providerId: string; modelId: string }> = [];
      const runtime = createTestAgentRuntime(
        sessionId,
        {
          modelSelection: createTestModelSelection("user-provider/user-model"),
          titleGeneration: { enabled: false },
          workingDirectory: "/workspace/project",
        },
        {
          eventStore,
          modelFactory: createTestModelFactory({
            onCreate(input) {
              created.push(input.selection);
              if (input.selection.providerId === highspeedProviderId) {
                throw new ModelProtocolError(code, "Highspeed selection is unavailable");
              }
            },
            async generateText(_request, observation) {
              return {
                finishReason: "stop",
                model: observation.model,
                text: "continued with the original model",
                usage: { inputTokens: 1, outputTokens: 2, totalTokens: 3 },
              };
            },
          }),
        },
      );

      const result = await runtime.executeTurn("continue before request", undefined, {
        inputId: `command-creation-${code}`,
        intent: {
          sourceCommandId: `command-creation-${code}`,
          kind: "sendText",
          requestedDelivery: "start-now",
          modelSelection: { providerId: highspeedProviderId, modelId: "GLM-5.3" },
        },
        modelExecution: {
          selectionScope: "execution",
          selectionFallback: {
            providerId: highspeedProviderId,
            rules: cardExpiryFallbackRules,
            target: { providerId: "user-provider", modelId: "user-model" },
          },
        },
      });

      expect(result.response).toBe("continued with the original model");
      expect(created).toEqual([
        { providerId: highspeedProviderId, modelId: "GLM-5.3" },
        { providerId: "user-provider", modelId: "user-model" },
      ]);
      const fallbackEvents = (await eventStore.getEvents(sessionId)).filter(
        (event) => event.type === SessionEventType.TurnExecutionModelFallback,
      );
      expect(fallbackEvents).toHaveLength(1);
      expect(fallbackEvents[0]?.payload).toMatchObject({
        inputId: `command-creation-${code}`,
        reason: "highspeed_selection_unavailable",
        fromModelSelection: { providerId: highspeedProviderId, modelId: "GLM-5.3" },
        toModelSelection: { providerId: "user-provider", modelId: "user-model" },
      });
    },
  );

  it("reports the ordinary model creation error when Highspeed creation and fallback both fail", async () => {
    const sessionId = createSessionId("runtime-execution-selection-creation-fallback-fails");
    const eventStore = createTestSessionEventStore();
    const sessionStore = createRecordingSubagentSessionStore();
    const highspeedProviderId = "account:pixcode-highspeed-card";
    const runtime = createTestAgentRuntime(
      sessionId,
      {
        modelSelection: createTestModelSelection("user-provider/user-model"),
        titleGeneration: { enabled: false },
        workingDirectory: "/workspace/project",
      },
      {
        eventStore,
        sessionStore,
        modelFactory: createTestModelFactory({
          onCreate(input) {
            if (input.selection.providerId === highspeedProviderId) {
              throw new ModelProtocolError(
                ModelErrorCode.ProviderNotFound,
                "Highspeed selection is unavailable",
              );
            }
            throw new ModelProtocolError(
              ModelErrorCode.ProviderNotFound,
              "Original model selection is unavailable",
            );
          },
        }),
      },
    );
    await expect(
      runtime.executeTurn("continue before request", undefined, {
        inputId: "command-creation-fallback-fails",
        intent: {
          sourceCommandId: "command-creation-fallback-fails",
          queueItemId: "input-creation-fallback-fails",
          kind: "sendText",
          requestedDelivery: "start-now",
          modelSelection: { providerId: highspeedProviderId, modelId: "GLM-5.3" },
          highspeed: {
            schemaVersion: 1,
            cardId: "card-creation-fallback-fails",
            taskId: String(sessionId),
            provider: "builtin:pixcode-coding-plan",
            model: "GLM-5.3",
            issuedAt: 1_700_000_000_000,
            expiresAt: 1_700_000_060_000,
          },
        },
        modelExecution: {
          selectionScope: "execution",
          selectionFallback: {
            providerId: highspeedProviderId,
            rules: cardExpiryFallbackRules,
            target: { providerId: "user-provider", modelId: "user-model" },
          },
        },
      }),
    ).rejects.toMatchObject({
      message: "Model creation failed",
      cause: expect.objectContaining({ message: "Original model selection is unavailable" }),
    });

    const events = await eventStore.getEvents(sessionId);
    const turnStartedIndex = events.findIndex(
      (event) => event.type === SessionEventType.TurnStarted,
    );
    const turnErrorIndex = events.findIndex((event) => event.type === SessionEventType.TurnError);
    expect(turnStartedIndex).toBeGreaterThanOrEqual(0);
    expect(turnErrorIndex).toBeGreaterThan(turnStartedIndex);
    expect(events[turnStartedIndex]?.payload).toMatchObject({
      input: "continue before request",
      inputId: "command-creation-fallback-fails",
    });
    const [persistedUser] = await sessionStore.messages({ sessionID: sessionId });
    expect(persistedUser).toMatchObject({
      info: {
        role: "user",
        anchor: { sourceCommandId: "command-creation-fallback-fails" },
        metadata: {
          inputIntent: {
            queueItemId: "input-creation-fallback-fails",
            sourceCommandId: "command-creation-fallback-fails",
          },
        },
      },
      parts: [{ type: "text", text: "continue before request" }],
    });
    expect(
      events.filter((event) => event.type === SessionEventType.TurnExecutionModelFallback),
    ).toHaveLength(0);
    expect(
      events.find((event) => event.type === SessionEventType.TurnError)?.payload,
    ).toMatchObject({
      error: {
        message: "Original model selection is unavailable",
        // There is also no fallback event when all candidates fail during the creation period; the Renderer invalidates the matching card based on this fact.
        attribution: {
          highspeedCardId: "card-creation-fallback-fails",
          highspeedFallbackUnavailable: true,
        },
      },
    });
  });

  it("falls back to the Session Selection inside the same turn when the declared provider error hits", async () => {
    const sessionId = createSessionId("runtime-execution-selection-fallback");
    const eventStore = createTestSessionEventStore();
    const highspeedProviderId = "account:pixcode-highspeed-card";
    const requests: Array<{ modelId: string; providerId: string }> = [];
    const runtime = createTestAgentRuntime(
      sessionId,
      {
        modelSelection: createTestModelSelection("user-provider/user-model"),
        titleGeneration: { enabled: false },
        workingDirectory: "/workspace/project",
      },
      {
        eventStore,
        modelFactory: createTestModelFactory({
          async generateText(_request, observation) {
            requests.push({
              modelId: String(observation.model.modelId),
              providerId: String(observation.model.providerId),
            });
            if (String(observation.model.providerId) === highspeedProviderId) {
              throw Object.assign(new Error("highspeed card is invalid"), {
                code: "invalid_model_request",
                context: {
                  providerCode: "3402",
                  providerId: highspeedProviderId,
                  modelId: "GLM-5.3",
                  source: "provider",
                },
                name: "AiSdkModelAdapterError",
              });
            }
            return {
              finishReason: "stop",
              model: observation.model,
              text: "continued with the session model",
              usage: { inputTokens: 1, outputTokens: 2, totalTokens: 3 },
            };
          },
        }),
      },
    );

    const result = await runtime.executeTurn("continue after expiry", undefined, {
      inputId: "command-highspeed-expired",
      intent: {
        sourceCommandId: "command-highspeed-expired",
        kind: "sendText",
        requestedDelivery: "start-now",
        modelSelection: { providerId: highspeedProviderId, modelId: "GLM-5.3" },
      },
      modelExecution: {
        selectionScope: "execution",
        selectionFallback: {
          providerId: highspeedProviderId,
          rules: [
            { reason: "highspeed_card_expired", providerErrorCode: "3402" },
            { reason: "highspeed_request_failed" },
          ],
        },
      },
    });

    expect(result.response).toBe("continued with the session model");
    expect(requests).toEqual([
      { providerId: highspeedProviderId, modelId: "GLM-5.3" },
      { providerId: "user-provider", modelId: "user-model" },
    ]);
    const fallbackEvent = (await eventStore.getEvents(sessionId)).find(
      (event) => event.type === SessionEventType.TurnExecutionModelFallback,
    );
    expect(fallbackEvent?.payload).toMatchObject({
      inputId: "command-highspeed-expired",
      reason: "highspeed_card_expired",
      fromModelSelection: { providerId: highspeedProviderId, modelId: "GLM-5.3" },
      toModelSelection: { providerId: "user-provider", modelId: "user-model" },
    });
    // The execution scope never overrides the Session Selection: the fallback target is itself.
    expect(runtime.getSessionModelSelection()).toMatchObject({
      providerId: "user-provider",
      modelId: "user-model",
    });
  });

  it("rebuilds the context prefix with the fallback model's Harness wording", async () => {
    const sessionId = createSessionId("runtime-execution-selection-fallback-harness");
    const highspeedProviderId = "account:pixcode-highspeed-card";
    const requests: Array<{ providerId: string; messages: string }> = [];
    const runtime = createTestAgentRuntime(
      sessionId,
      {
        modelSelection: createTestModelSelection("user-provider/user-model"),
        titleGeneration: { enabled: false },
        workingDirectory: "/workspace/project",
      },
      {
        eventStore: createTestSessionEventStore(),
        modelFactory: createTestModelFactory({
          // The execution model supports mid-conversation system, the fallback session model does not.
          properties: (input) => ({
            supportsMidConversationSystem: input.selection.providerId === highspeedProviderId,
          }),
          async generateText(request, observation) {
            const providerId = String(observation.model.providerId);
            requests.push({ providerId, messages: JSON.stringify(request.messages) });
            if (providerId === highspeedProviderId) {
              throw Object.assign(new Error("highspeed card is invalid"), {
                code: "invalid_model_request",
                context: {
                  providerCode: "3402",
                  providerId: highspeedProviderId,
                  modelId: "GLM-5.3",
                  source: "provider",
                },
                name: "AiSdkModelAdapterError",
              });
            }
            return {
              finishReason: "stop",
              model: observation.model,
              text: "continued with the session model",
              usage: { inputTokens: 1, outputTokens: 2, totalTokens: 3 },
            };
          },
        }),
      },
    );

    await runtime.executeTurn("continue after expiry", undefined, {
      inputId: "command-highspeed-harness",
      intent: {
        sourceCommandId: "command-highspeed-harness",
        kind: "sendText",
        requestedDelivery: "start-now",
        modelSelection: { providerId: highspeedProviderId, modelId: "GLM-5.3" },
      },
      modelExecution: {
        selectionScope: "execution",
        selectionFallback: {
          providerId: highspeedProviderId,
          rules: [{ reason: "highspeed_card_expired", providerErrorCode: "3402" }],
        },
      },
    });

    expect(requests.map((request) => request.providerId)).toEqual([
      highspeedProviderId,
      "user-provider",
    ]);
    expect(requests[0]?.messages).toContain("mid-conversation system turns");
    // The return request is projected according to the return model: the system cannot continue to claim that the reminder goes mid-conversation system.
    expect(requests[1]?.messages).toContain(
      "tags in messages and tool results are injected by the harness",
    );
    expect(requests[1]?.messages).not.toContain("mid-conversation system turns");
  });

  it("falls back to the Session Selection on any execution provider failure with a single-attempt budget", async () => {
    // docs/highspeed/highspeed-card-spec.md §2.2: Any failure of the acceleration request (here is gateway 401, no business code) will be returned;
    // The acceleration handle retries 0 times (single-attempt), and the session model returns to the default budget after being returned.
    const sessionId = createSessionId("runtime-execution-selection-any-failure-fallback");
    const eventStore = createTestSessionEventStore();
    const highspeedProviderId = "account:pixcode-highspeed-card";
    const requests: Array<{ modelId: string; providerId: string; retryBudget: unknown }> = [];
    const runtime = createTestAgentRuntime(
      sessionId,
      {
        modelSelection: createTestModelSelection("user-provider/user-model"),
        titleGeneration: { enabled: false },
        workingDirectory: "/workspace/project",
      },
      {
        eventStore,
        modelFactory: createTestModelFactory({
          async generateText(_request, observation) {
            requests.push({
              modelId: String(observation.model.modelId),
              providerId: String(observation.model.providerId),
              retryBudget: observation.invocationContext?.modelRetryBudget,
            });
            if (String(observation.model.providerId) === highspeedProviderId) {
              throw Object.assign(new Error("Provider authentication failed."), {
                code: "provider_not_configured",
                context: {
                  providerId: highspeedProviderId,
                  modelId: "GLM-5.3",
                  reason: "auth_failed",
                  retryable: false,
                  source: "provider",
                  statusCode: 401,
                },
                name: "AiSdkModelAdapterError",
              });
            }
            return {
              finishReason: "stop",
              model: observation.model,
              text: "continued with the session model",
              usage: { inputTokens: 1, outputTokens: 2, totalTokens: 3 },
            };
          },
        }),
      },
    );

    const result = await runtime.executeTurn("continue after gateway failure", undefined, {
      inputId: "command-highspeed-401",
      intent: {
        sourceCommandId: "command-highspeed-401",
        kind: "sendText",
        requestedDelivery: "start-now",
        modelSelection: { providerId: highspeedProviderId, modelId: "GLM-5.3" },
      },
      modelExecution: {
        selectionScope: "execution",
        selectionFallback: {
          providerId: highspeedProviderId,
          rules: [
            { reason: "highspeed_card_expired", providerErrorCode: "3402" },
            { reason: "highspeed_request_failed" },
          ],
        },
      },
    });

    expect(result.response).toBe("continued with the session model");
    expect(requests).toEqual([
      {
        providerId: highspeedProviderId,
        modelId: "GLM-5.3",
        retryBudget: ModelRetryBudget.SingleAttempt,
      },
      { providerId: "user-provider", modelId: "user-model", retryBudget: ModelRetryBudget.Default },
    ]);
    const fallbackEvent = (await eventStore.getEvents(sessionId)).find(
      (event) => event.type === SessionEventType.TurnExecutionModelFallback,
    );
    expect(fallbackEvent?.payload).toMatchObject({
      inputId: "command-highspeed-401",
      reason: "highspeed_request_failed",
      fromModelSelection: { providerId: highspeedProviderId, modelId: "GLM-5.3" },
      toModelSelection: { providerId: "user-provider", modelId: "user-model" },
    });
  });

  it("falls back to the declared target when the runtime has no resident Session Selection", async () => {
    // Regression (2026-10-09 log review): When cold recovery falls in the window where the Registry is just ready and the account rights are not resolved, persistent session selection
    // If the verification fails, it will not be bound; after that, only the acceleration wheel will be sent and will not be bound again. The return target will be empty at 3402, and "highspeed card is invalid" will be pressed for the whole round.
    // Failed to play incorrectly. The initiator knows the original model when drawing cards, and now it is delivered with selectionFallback.target, and the fallback no longer relies on the runtime resident selection.
    const sessionId = createSessionId("runtime-execution-selection-fallback-declared-target");
    const eventStore = createTestSessionEventStore();
    const highspeedProviderId = "account:pixcode-highspeed-card";
    const target = { providerId: "account:pixcode-team-coding-plan", modelId: "GLM-5.3" };
    const requests: Array<{ modelId: string; providerId: string }> = [];
    const warn = vi.fn();
    const runtime = createTestAgentRuntime(
      sessionId,
      {
        modelSelection: createTestModelSelection("user-provider/user-model"),
        titleGeneration: { enabled: false },
        workingDirectory: "/workspace/project",
      },
      {
        eventStore,
        logger: createWarnCapturingLogger(warn),
        modelFactory: createCardExpiryModelFactory(highspeedProviderId, requests),
      },
    );
    // Replicate the runtime after race recovery: no permanent option.
    runtime.setSessionModelSelection(undefined);

    const result = await runtime.executeTurn("continue after expiry", undefined, {
      inputId: "command-highspeed-expired-unbound",
      intent: {
        sourceCommandId: "command-highspeed-expired-unbound",
        kind: "sendText",
        requestedDelivery: "start-now",
        modelSelection: { providerId: highspeedProviderId, modelId: "GLM-5.3" },
      },
      modelExecution: {
        selectionScope: "execution",
        selectionFallback: {
          providerId: highspeedProviderId,
          rules: cardExpiryFallbackRules,
          target,
        },
      },
    });

    expect(result.response).toBe("continued with the original model");
    expect(requests).toEqual([{ providerId: highspeedProviderId, modelId: "GLM-5.3" }, target]);
    const fallbackEvent = (await eventStore.getEvents(sessionId)).find(
      (event) => event.type === SessionEventType.TurnExecutionModelFallback,
    );
    expect(fallbackEvent?.payload).toMatchObject({
      inputId: "command-highspeed-expired-unbound",
      reason: "highspeed_card_expired",
      fromModelSelection: { providerId: highspeedProviderId, modelId: "GLM-5.3" },
      toModelSelection: target,
    });
    // Preserves the user's normal selections when accepting messages; execution and rollback do not write accelerated endpoints to the Session.
    expect(runtime.getSessionModelSelection()).toEqual(target);
    expect(warn).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        event: "model.execution_selection.fallback",
        toSource: "declared_target",
        toProviderId: target.providerId,
        providerErrorCode: "3402",
      }),
    );
  });

  it("prefers the declared target over the resident Session Selection", async () => {
    // The target is Composer's submission choice when the initiator draws a card, which is closer to the user's intention at the moment than the resident choice in the runtime memory;
    // Under normal circumstances, the two are the same. If they differ, the initiator shall prevail.
    const sessionId = createSessionId("runtime-execution-selection-fallback-target-first");
    const eventStore = createTestSessionEventStore();
    const highspeedProviderId = "account:pixcode-highspeed-card";
    const target = { providerId: "account:pixcode-team-coding-plan", modelId: "GLM-5.3" };
    const requests: Array<{ modelId: string; providerId: string }> = [];
    const runtime = createTestAgentRuntime(
      sessionId,
      {
        modelSelection: createTestModelSelection("user-provider/user-model"),
        titleGeneration: { enabled: false },
        workingDirectory: "/workspace/project",
      },
      { eventStore, modelFactory: createCardExpiryModelFactory(highspeedProviderId, requests) },
    );

    await runtime.executeTurn("continue after expiry", undefined, {
      intent: {
        sourceCommandId: "command-highspeed-expired-target-first",
        kind: "sendText",
        requestedDelivery: "start-now",
        modelSelection: { providerId: highspeedProviderId, modelId: "GLM-5.3" },
      },
      modelExecution: {
        selectionScope: "execution",
        selectionFallback: {
          providerId: highspeedProviderId,
          rules: cardExpiryFallbackRules,
          target,
        },
      },
    });

    expect(requests).toEqual([{ providerId: highspeedProviderId, modelId: "GLM-5.3" }, target]);
    expect(runtime.getSessionModelSelection()).toEqual(target);
  });

  it("skips a declared target the model factory cannot resolve and falls back to the Session Selection", async () => {
    const sessionId = createSessionId("runtime-execution-selection-fallback-target-unresolvable");
    const eventStore = createTestSessionEventStore();
    const highspeedProviderId = "account:pixcode-highspeed-card";
    const requests: Array<{ modelId: string; providerId: string }> = [];
    const warn = vi.fn();
    const baseFactory = createCardExpiryModelFactory(highspeedProviderId, requests);
    const runtime = createTestAgentRuntime(
      sessionId,
      {
        modelSelection: createTestModelSelection("user-provider/user-model"),
        titleGeneration: { enabled: false },
        workingDirectory: "/workspace/project",
      },
      {
        eventStore,
        logger: createWarnCapturingLogger(warn),
        modelFactory: (factoryInput) => {
          // The simulation target provider is not in the current Registry: If a modeling error occurs, the candidate can only be skipped and the real cause of the acceleration failure cannot be replaced.
          if (factoryInput.selection.providerId === "ghost-provider") {
            throw new Error("Provider not found in Provider Registry: ghost-provider");
          }
          return baseFactory(factoryInput);
        },
      },
    );

    const result = await runtime.executeTurn("continue after expiry", undefined, {
      intent: {
        sourceCommandId: "command-highspeed-expired-ghost-target",
        kind: "sendText",
        requestedDelivery: "start-now",
        modelSelection: { providerId: highspeedProviderId, modelId: "GLM-5.3" },
      },
      modelExecution: {
        selectionScope: "execution",
        selectionFallback: {
          providerId: highspeedProviderId,
          rules: cardExpiryFallbackRules,
          target: { providerId: "ghost-provider", modelId: "GLM-5.3" },
        },
      },
    });

    expect(result.response).toBe("continued with the original model");
    expect(requests).toEqual([
      { providerId: highspeedProviderId, modelId: "GLM-5.3" },
      { providerId: "user-provider", modelId: "user-model" },
    ]);
    expect(warn).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        event: "model.execution_selection.fallback",
        toSource: "session_selection",
        skippedCandidates: [
          expect.objectContaining({ source: "declared_target", providerId: "ghost-provider" }),
        ],
      }),
    );
  });

  it("fails with the real execution error when neither a declared target nor a resident Session Selection resolves", async () => {
    // When there is nowhere to retreat, you cannot bury the root cause with modeling errors or generalized copywriting, but you must leave traces: in the past, this branch was completely silent.
    const sessionId = createSessionId("runtime-execution-selection-fallback-unavailable");
    const eventStore = createTestSessionEventStore();
    const highspeedProviderId = "account:pixcode-highspeed-card";
    const requests: Array<{ modelId: string; providerId: string }> = [];
    const warn = vi.fn();
    const runtime = createTestAgentRuntime(
      sessionId,
      {
        modelSelection: createTestModelSelection("user-provider/user-model"),
        titleGeneration: { enabled: false },
        workingDirectory: "/workspace/project",
      },
      {
        eventStore,
        logger: createWarnCapturingLogger(warn),
        modelFactory: createCardExpiryModelFactory(highspeedProviderId, requests),
      },
    );
    runtime.setSessionModelSelection(undefined);

    const failure = (await runtime
      .executeTurn("continue after expiry", undefined, {
        intent: {
          sourceCommandId: "command-highspeed-expired-nowhere",
          kind: "sendText",
          requestedDelivery: "start-now",
          modelSelection: { providerId: highspeedProviderId, modelId: "GLM-5.3" },
          highspeed: {
            schemaVersion: 1,
            cardId: "card-request-fallback-unavailable",
            taskId: String(sessionId),
            provider: "builtin:account-provider-coding-plan",
            model: "GLM-5.3",
            issuedAt: 1_700_000_000_000,
            expiresAt: 1_700_000_060_000,
          },
        },
        modelExecution: {
          selectionScope: "execution",
          selectionFallback: { providerId: highspeedProviderId, rules: cardExpiryFallbackRules },
        },
      })
      .then(
        () => undefined,
        (error: unknown) => error,
      )) as (Error & { cause?: unknown }) | undefined;

    expect(failure).toBeInstanceOf(Error);
    const causeMessage = failure?.cause instanceof Error ? failure.cause.message : undefined;
    expect([failure?.message, causeMessage]).toContain("highspeed card is invalid");
    expect(requests).toEqual([{ providerId: highspeedProviderId, modelId: "GLM-5.3" }]);
    const events = await eventStore.getEvents(sessionId);
    const fallbackEvents = events.filter(
      (event) => event.type === SessionEventType.TurnExecutionModelFallback,
    );
    expect(fallbackEvents).toHaveLength(0);
    // There is no fallback event when there is nowhere to fallback, and the Renderer can only rely on TurnError to fallback; 3402 is the provider error code.
    // Not on the directory error whitelist, so Core must explicitly publish the fact that it is "attributed and has no way to fall back" (spec §2.2).
    const turnError = events.find((event) => event.type === SessionEventType.TurnError);
    expect(turnError?.payload).toMatchObject({
      error: {
        code: "3402",
        attribution: {
          source: "provider",
          providerErrorCode: "3402",
          highspeedCardId: "card-request-fallback-unavailable",
          highspeedFallbackUnavailable: true,
        },
      },
    });
    expect(warn).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        event: "model.execution_selection.fallback_unavailable",
        hasDeclaredTarget: false,
        hasSessionSelection: false,
        providerErrorCode: "3402",
      }),
    );
  });

  it("does not fall back when local streaming event persistence fails", async () => {
    // Root cause of the bug: The error-free code rule of selectionFallback once treated local dropout exceptions during stream consumption as provider failures.
    // Not only does it bury the real storage failure, but it also mistakenly sends another request to the original model.
    const sessionId = createSessionId("runtime-execution-selection-local-persistence-failure");
    const eventStore = createTestSessionEventStore();
    const appendEvent = eventStore.append.bind(eventStore);
    eventStore.append = vi.fn(async (event) => {
      if (event.type === SessionEventType.ModelStreaming) {
        throw new Error("event store append failed");
      }
      return appendEvent(event);
    });
    const highspeedProviderId = "account:pixcode-highspeed-card";
    const streamedProviders: string[] = [];
    const runtime = createTestAgentRuntime(
      sessionId,
      {
        modelSelection: createTestModelSelection("user-provider/user-model"),
        modelStreaming: "on",
        titleGeneration: { enabled: false },
        workingDirectory: "/workspace/project",
      },
      {
        eventStore,
        modelFactory: createTestModelFactory({
          async *streamText(_request, observation) {
            streamedProviders.push(String(observation.model.providerId));
            yield { id: "text-1", type: "text_start" };
            yield { id: "text-1", text: "provider output", type: "text_delta" };
            yield { id: "text-1", type: "text_end" };
            yield {
              finishReason: "stop",
              type: "finish",
              usage: { inputTokens: 1, outputTokens: 2, totalTokens: 3 },
            };
          },
        }),
      },
    );

    const failure = (await runtime
      .executeTurn("persist this stream", undefined, {
        inputId: "command-highspeed-local-persistence-failure",
        intent: {
          sourceCommandId: "command-highspeed-local-persistence-failure",
          kind: "sendText",
          requestedDelivery: "start-now",
          modelSelection: { providerId: highspeedProviderId, modelId: "GLM-5.3" },
        },
        modelExecution: {
          selectionScope: "execution",
          selectionFallback: {
            providerId: highspeedProviderId,
            rules: [{ reason: "highspeed_request_failed" }],
          },
        },
      })
      .then(
        () => undefined,
        (error: unknown) => error,
      )) as (Error & { cause?: unknown }) | undefined;

    expect(failure).toBeInstanceOf(Error);
    const causeMessage = failure?.cause instanceof Error ? failure.cause.message : undefined;
    expect([failure?.message, causeMessage]).toContain("event store append failed");
    expect(streamedProviders).toEqual([highspeedProviderId]);
    const fallbackEvents = (await eventStore.getEvents(sessionId)).filter(
      (event) => event.type === SessionEventType.TurnExecutionModelFallback,
    );
    expect(fallbackEvents).toHaveLength(0);
  });

  it("does not retry the accelerated stream when a matched fallback has no resolvable target", async () => {
    // Nowhere to retreat is the termination boundary; if you continue to enter the general stream recovery, the request will be repeated at the same failed acceleration endpoint.
    const sessionId = createSessionId("runtime-execution-selection-stream-fallback-unavailable");
    const eventStore = createTestSessionEventStore();
    const highspeedProviderId = "account:pixcode-highspeed-card";
    const streamedProviders: string[] = [];
    const runtime = createTestAgentRuntime(
      sessionId,
      {
        modelSelection: createTestModelSelection("user-provider/user-model"),
        modelStreaming: "on",
        titleGeneration: { enabled: false },
        workingDirectory: "/workspace/project",
      },
      {
        eventStore,
        modelFactory: createTestModelFactory({
          async *streamText(_request, observation) {
            const providerId = String(observation.model.providerId);
            streamedProviders.push(providerId);
            yield { id: "text-1", type: "text_start" };
            yield { id: "text-1", text: "partial accelerated output", type: "text_delta" };
            throw Object.assign(new Error("accelerated stream failed"), {
              code: "model_request_failed",
              context: {
                providerId,
                modelId: "GLM-5.3",
                reason: "network_error",
                retryable: true,
                source: "network",
              },
              name: "AiSdkModelAdapterError",
            });
          },
        }),
      },
    );
    runtime.setSessionModelSelection(undefined);

    const failure = (await runtime
      .executeTurn("stream without fallback target", undefined, {
        inputId: "command-highspeed-stream-no-target",
        intent: {
          sourceCommandId: "command-highspeed-stream-no-target",
          kind: "sendText",
          requestedDelivery: "start-now",
          modelSelection: { providerId: highspeedProviderId, modelId: "GLM-5.3" },
        },
        modelExecution: {
          selectionScope: "execution",
          selectionFallback: {
            providerId: highspeedProviderId,
            rules: [{ reason: "highspeed_request_failed" }],
          },
        },
      })
      .then(
        () => undefined,
        (error: unknown) => error,
      )) as (Error & { cause?: unknown }) | undefined;

    expect(failure).toBeInstanceOf(Error);
    const causeMessage = failure?.cause instanceof Error ? failure.cause.message : undefined;
    expect([failure?.message, causeMessage]).toContain("accelerated stream failed");
    expect(streamedProviders).toEqual([highspeedProviderId]);
    const fallbackEvents = (await eventStore.getEvents(sessionId)).filter(
      (event) => event.type === SessionEventType.TurnExecutionModelFallback,
    );
    expect(fallbackEvents).toHaveLength(0);
  });

  it("falls back only once: a session model failure after the fallback fails the turn", async () => {
    const sessionId = createSessionId("runtime-execution-selection-fallback-once");
    const eventStore = createTestSessionEventStore();
    const highspeedProviderId = "account:pixcode-highspeed-card";
    const providers: string[] = [];
    const runtime = createTestAgentRuntime(
      sessionId,
      {
        modelSelection: createTestModelSelection("user-provider/user-model"),
        titleGeneration: { enabled: false },
        workingDirectory: "/workspace/project",
      },
      {
        eventStore,
        modelFactory: createTestModelFactory({
          async generateText(_request, observation) {
            const providerId = String(observation.model.providerId);
            providers.push(providerId);
            throw Object.assign(new Error("Provider returned a server error."), {
              code: "model_request_failed",
              context: {
                providerId,
                modelId: String(observation.model.modelId),
                reason: "server_error",
                retryable: true,
                source: "provider",
                statusCode: 503,
              },
              name: "AiSdkModelAdapterError",
            });
          },
        }),
      },
    );

    await expect(
      runtime.executeTurn("both models fail", undefined, {
        inputId: "command-highspeed-503",
        intent: {
          sourceCommandId: "command-highspeed-503",
          kind: "sendText",
          requestedDelivery: "start-now",
          modelSelection: { providerId: highspeedProviderId, modelId: "GLM-5.3" },
        },
        modelExecution: {
          selectionScope: "execution",
          selectionFallback: {
            providerId: highspeedProviderId,
            rules: [{ reason: "highspeed_request_failed" }],
          },
        },
      }),
    ).rejects.toThrow();

    // If the accelerated model fails once, it will be returned; if the session model fails again after the return, it will fail in the whole round according to the real error and will not be degraded twice.
    expect(providers).toEqual([highspeedProviderId, "user-provider"]);
    const events = await eventStore.getEvents(sessionId);
    const fallbackEvents = events.filter(
      (event) => event.type === SessionEventType.TurnExecutionModelFallback,
    );
    expect(fallbackEvents).toHaveLength(1);
    // The fallback has occurred, and the card is invalidated by the fallback event; the final error belongs to the session model and must no longer be marked as "Nowhere to return".
    const turnError = events.find((event) => event.type === SessionEventType.TurnError);
    expect(turnError?.payload).toMatchObject({
      error: { attribution: { providerId: "user-provider" } },
    });
    expect(
      (turnError?.payload as { error: { attribution: Record<string, unknown> } }).error.attribution,
    ).not.toHaveProperty("highspeedFallbackUnavailable");
  });

  it("falls back before same-model stream recovery when the execution stream fails after visible output", async () => {
    // Fallback must precede stream recovery: otherwise transient failures after visible output will be retried on the accelerated model until budget is exhausted.
    const sessionId = createSessionId("runtime-execution-selection-stream-fallback");
    const eventStore = createTestSessionEventStore();
    const highspeedProviderId = "account:pixcode-highspeed-card";
    const streamedProviders: string[] = [];
    const runtime = createTestAgentRuntime(
      sessionId,
      {
        modelSelection: createTestModelSelection("user-provider/user-model"),
        modelStreaming: "on",
        titleGeneration: { enabled: false },
        workingDirectory: "/workspace/project",
      },
      {
        eventStore,
        modelFactory: createTestModelFactory({
          async generateText() {
            throw new Error("streaming runtime must not call generateText");
          },
          async *streamText(_request, observation) {
            const providerId = String(observation.model.providerId);
            streamedProviders.push(providerId);
            yield { id: "text-1", type: "text_start" };
            if (providerId === highspeedProviderId) {
              yield { id: "text-1", text: "partial accelerated output", type: "text_delta" };
              throw Object.assign(
                new Error("Network connection failed for the provider request."),
                {
                  code: "model_request_failed",
                  context: {
                    providerId,
                    modelId: "GLM-5.3",
                    reason: "network_error",
                    retryable: true,
                    source: "network",
                  },
                  name: "AiSdkModelAdapterError",
                },
              );
            }
            yield { id: "text-1", text: "continued with the session model", type: "text_delta" };
            yield { id: "text-1", type: "text_end" };
            yield {
              finishReason: "stop",
              type: "finish",
              usage: { inputTokens: 1, outputTokens: 2, totalTokens: 3 },
            };
          },
        }),
      },
    );

    const result = await runtime.executeTurn("stream fails mid-way", undefined, {
      inputId: "command-highspeed-stream",
      intent: {
        sourceCommandId: "command-highspeed-stream",
        kind: "sendText",
        requestedDelivery: "start-now",
        modelSelection: { providerId: highspeedProviderId, modelId: "GLM-5.3" },
      },
      modelExecution: {
        selectionScope: "execution",
        selectionFallback: {
          providerId: highspeedProviderId,
          rules: [{ reason: "highspeed_request_failed" }],
        },
      },
    });

    expect(result.response).toBe("continued with the session model");
    // The acceleration model only opens the stream once, without retrying with the same model; then the session model takes over directly.
    expect(streamedProviders).toEqual([highspeedProviderId, "user-provider"]);
    const events = await eventStore.getEvents(sessionId);
    expect(
      events.filter((event) => event.type === SessionEventType.TurnExecutionModelFallback),
    ).toHaveLength(1);
  });

  it("preserves an explicit source-less model boundary in ModelSelected", async () => {
    const sessionId = createSessionId("runtime-model-selection-source-less-boundary");
    const eventStore = createTestSessionEventStore();
    const runtime = createTestAgentRuntime(sessionId, {}, { eventStore });

    await runtime.emitModelSelected({
      modelSelection: {
        providerId: createModelProviderId("child-provider"),
        modelId: createModelId("child-model"),
      },
      previousModelSelection: null,
      traceContext: { traceId: "trace-runtime-model-selection-source-less" } as never,
    });

    const selected = (await eventStore.getEvents(sessionId)).find(
      (event) => event.type === SessionEventType.ModelSelected,
    );
    expect(selected?.payload).toMatchObject({
      previousModelSelection: null,
      modelSelection: {
        providerId: "child-provider",
        modelId: "child-model",
      },
    });
  });
  it.each([false, true])(
    "keeps the highspeed fallback fixed when Session changes (explicit=%s)",
    async (explicit) => {
      const sessionId = createSessionId("runtime-execution-selection-fallback");
      const eventStore = createTestSessionEventStore();
      const highspeedProviderId = "account:pixcode-highspeed-card";
      const requests: Array<{ modelId: string; providerId: string }> = [];
      const runtime = createTestAgentRuntime(
        sessionId,
        {
          modelSelection: createTestModelSelection(
            explicit ? "idle-provider/idle-model" : "user-provider/user-model",
          ),
          titleGeneration: { enabled: false },
          workingDirectory: "/workspace/project",
        },
        {
          eventStore,
          modelFactory: createTestModelFactory({
            async generateText(_request, observation) {
              requests.push({
                modelId: String(observation.model.modelId),
                providerId: String(observation.model.providerId),
              });
              if (String(observation.model.providerId) === highspeedProviderId) {
                // Simulates that newer user input has taken over the continue selection; the old speed wheel cannot follow this selection back.
                runtime.setSessionModelSelection(
                  createTestModelSelection("new-provider/new-model"),
                );
                throw Object.assign(new Error("highspeed card is invalid"), {
                  code: "invalid_model_request",
                  context: {
                    providerCode: "3402",
                    providerId: highspeedProviderId,
                    modelId: "GLM-5.3",
                    source: "provider",
                  },
                  name: "AiSdkModelAdapterError",
                });
              }
              return {
                finishReason: "stop",
                model: observation.model,
                text: "continued with the session model",
                usage: { inputTokens: 1, outputTokens: 2, totalTokens: 3 },
              };
            },
          }),
        },
      );

      const result = await runtime.executeTurn("continue after expiry", undefined, {
        inputId: "command-highspeed-expired",
        intent: {
          sourceCommandId: "command-highspeed-expired",
          kind: "sendText",
          requestedDelivery: "start-now",
          modelSelection: { providerId: highspeedProviderId, modelId: "GLM-5.3" },
        },
        modelExecution: {
          selectionScope: "execution",
          selectionFallback: {
            providerId: highspeedProviderId,
            ...(explicit ? { target: createTestModelSelection("user-provider/user-model") } : {}),
            rules: [{ reason: "highspeed_card_expired", providerErrorCode: "3402" }],
          },
        },
      });

      expect(result.response).toBe("continued with the session model");
      expect(requests).toEqual([
        { providerId: highspeedProviderId, modelId: "GLM-5.3" },
        { providerId: "user-provider", modelId: "user-model" },
      ]);
      const fallbackEvent = (await eventStore.getEvents(sessionId)).find(
        (event) => event.type === SessionEventType.TurnExecutionModelFallback,
      );
      expect(fallbackEvent?.payload).toMatchObject({
        inputId: "command-highspeed-expired",
        reason: "highspeed_card_expired",
        fromModelSelection: { providerId: highspeedProviderId, modelId: "GLM-5.3" },
        toModelSelection: { providerId: "user-provider", modelId: "user-model" },
      });
      // Rollback only affects the current round and cannot overwrite newer user selections.
      expect(runtime.getSessionModelSelection()).toMatchObject({
        providerId: "new-provider",
        modelId: "new-model",
      });
    },
  );
});
