import { describe, expect, it } from "vitest";
import {
  LOCAL_TOOL_SEARCH_NAME,
  ModelRequestSessionFeature,
  SESSION_ENTRY_SESSION_FEATURES,
  TOOL_SEARCH_NAME,
  createRootTraceContext,
  createSessionId,
  type Model,
  type ModelInvocationContext,
  type ModelRequest,
  type ModelResult,
  type SessionEntryInfo,
  type SessionStorePort,
  type ToolSearchMode,
} from "@pixcode/contracts";
import type { AgentRuntimeInternal } from "../../src/runtime/internal.js";
import { readSessionFeatures } from "../../src/runtime/session-features/contract.js";
import { createToolRegistry } from "../../src/tool/registry.js";
import { createRecordingMessageStore } from "../runtime-output-token-continuation-test-helpers.js";
import { createTestAgentRuntime } from "../test-agent-runtime.js";
import { createTestSessionEventStore } from "../test-event-store.js";
import { createTestModelFactory } from "../test-runtime-model.js";

// Specifications: ToolSearch tags in docs/design/v2/model/session-features-header.md: Main loop management and bypass requests.
const { ToolSearchCalled, ToolSearchLocal, ToolSearchNative } = ModelRequestSessionFeature;

describe("Main loop management (end-to-end)", () => {
  /** One round: The model searches once and then ends; the tags attached to each model request and the final written entry are returned. */
  async function runSearchTurn(mode: ToolSearchMode, searchName = TOOL_SEARCH_NAME) {
    const entries = new Map<string, SessionEntryInfo>();
    const seen: ModelInvocationContext[] = [];
    const runtime = createTestAgentRuntime(
      createSessionId(`session-features-tool-search-${Math.random().toString(36).slice(2)}`),
      {
        mode: "yolo",
        modelStreaming: "off",
        titleGeneration: { enabled: false },
        toolSearch: { mode },
        // TaskOutput is a built-in deferred tool; local also requires DeferredToolCall as a control tool.
        toolAllowlist: [TOOL_SEARCH_NAME, "DeferredToolCall", "Read", "TaskOutput"],
      },
      {
        eventStore: createTestSessionEventStore(),
        sessionStore: recordingSessionStore(entries),
        modelFactory: withToolSearchCapability(
          createTestModelFactory({
            async generateText(_request, observation) {
              seen.push(observation.invocationContext!);
              if (seen.length === 1)
                return {
                  text: "",
                  finishReason: "tool-calls",
                  usage: {},
                  toolCalls: [
                    { id: "call_search", name: searchName, input: { query: "select:TaskOutput" } },
                  ],
                };
              return { text: "done", finishReason: "stop", usage: {} };
            },
          }),
        ),
      },
    );
    await runtime.executeTurn("load the task output tool");
    await (runtime as unknown as AgentRuntimeInternal).sessionFeaturesWrite;
    return {
      features: seen.map((context) => context.modelRequestSessionFeatures),
      entries: [...entries.values()]
        .filter((entry) => entry.type === SESSION_ENTRY_SESSION_FEATURES)
        .map((entry) => entry.data),
    };
  }

  it("native: The first request will have the mode tag, and the request after the search will have tool_search_called, and write entry", async () => {
    const { features, entries } = await runSearchTurn("native");
    expect(features).toEqual([[ToolSearchNative], [ToolSearchCalled, ToolSearchNative]]);
    expect(entries).toEqual([{ features: [ToolSearchCalled, ToolSearchNative] }]);
  });

  it("local: The model calls LocalToolSearch, and the label is symmetrical with native", async () => {
    const { features, entries } = await runSearchTurn("local", LOCAL_TOOL_SEARCH_NAME);
    expect(features).toEqual([[ToolSearchLocal], [ToolSearchCalled, ToolSearchLocal]]);
    expect(entries).toEqual([{ features: [ToolSearchCalled, ToolSearchLocal] }]);
  });

  it("off: Do not print the mode tag; do not print tool_search_called if the search call execution fails.", async () => {
    const { features, entries } = await runSearchTurn("off");
    expect(features).toEqual([undefined, undefined]);
    expect(entries).toEqual([]);
  });
});

describe("Bypass requests are not marked with mode tags", () => {
  it("compact request is not tagged even if ToolSearch is enabled", async () => {
    const registry = createToolRegistry();
    // compact only retains Read, ToolSearch and MCP tools; a deferred MCP tool can make ToolSearch effective.
    registry.register({
      inputSchema: { type: "object", properties: {} },
      metadata: {
        name: "mcp__demo__lookup",
        mcpPresentation: { serverName: "demo", toolName: "lookup" },
        readOnly: true,
        concurrentSafe: true,
        destructive: false,
        needsApproval: false,
        riskLevel: "low",
        sideEffectScope: "none",
      },
      handler: async () => "done",
    });
    const compactRequests: Array<{ request: ModelRequest; context: ModelInvocationContext }> = [];
    const runtime = createTestAgentRuntime(
      createSessionId("session-features-tool-search-compact"),
      {
        modelStreaming: "off",
        titleGeneration: { enabled: false },
        toolAllowlist: ["Read", TOOL_SEARCH_NAME],
        toolSearch: { mode: "native" },
      },
      {
        toolRegistry: registry,
        eventStore: createTestSessionEventStore(),
        modelFactory: withToolSearchCapability(
          createTestModelFactory({
            async generateText(request, observation): Promise<ModelResult> {
              compactRequests.push({ request, context: observation.invocationContext! });
              return {
                text: "<summary>Continue the task.</summary>",
                finishReason: "stop",
                usage: {},
              };
            },
          }),
        ),
      },
    );
    const internal = runtime as unknown as AgentRuntimeInternal;
    // Directly fill the history and then compress it: without going through the main loop, there are no tags in the session.
    internal.messageHistory.addUser("first setup turn");
    internal.messageHistory.addAssistant("first response");
    internal.messageHistory.addUser("second setup turn");
    internal.messageHistory.addAssistant("second response");
    await internal.compactActiveConversation(undefined, createRootTraceContext(), [], {});

    expect(compactRequests).toHaveLength(1);
    expect(compactRequests[0]!.request.toolSearchEnabled).toBe(true);
    expect(compactRequests[0]!.context.modelRequestSessionFeatures).toBeUndefined();
    expect(readSessionFeatures(internal)).toEqual([]);
  });
});

/** Let the test model declare that it supports tool search of the Anthropic protocol so that native can take effect (resolveToolSearchMode). */
function withToolSearchCapability(
  factory: ReturnType<typeof createTestModelFactory>,
): ReturnType<typeof createTestModelFactory> {
  const wrap = (model: Model): Model => ({
    ...model,
    requestCapabilities: { toolSearch: { protocolSupported: true, defaultEnabled: true } },
    bind: (options) => wrap(model.bind(options)),
  });
  return (input) => wrap(factory(input));
}

function recordingSessionStore(entries: Map<string, SessionEntryInfo>): SessionStorePort {
  return {
    ...createRecordingMessageStore(),
    async getProjectPermission() {
      return null;
    },
    async saveSessionEntry(entry: SessionEntryInfo) {
      entries.set(entry.id, entry);
    },
  } as unknown as SessionStorePort;
}
