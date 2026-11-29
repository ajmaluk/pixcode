import { describe, expect, it } from "vitest";
import {
  LOCAL_TOOL_SEARCH_NAME,
  ModelRequestSessionFeature,
  TOOL_SEARCH_NAME,
  createMessageId,
  createPartId,
  createSessionId,
  type MessageWithParts,
  type SessionId,
} from "@pixcode/contracts";
import {
  sessionFeatureFromToolSearchExposure,
  sessionFeaturesFromPersistedMessages,
  sessionFeaturesFromToolResult,
} from "../../src/runtime/session-features/contract.js";

// Specifications: ToolSearch tag in docs/design/v2/model/session-features-header.md; see tool-search-turn.test.ts for the main loop end-to-end.
const { ToolSearchCalled, ToolSearchLocal, ToolSearchNative } = ModelRequestSessionFeature;
const searchOutput = { query: "select:WebFetch", matches: ["WebFetch"], total_deferred_tools: 1 };

describe("sessionFeaturesFromToolResult：tool_search_called", () => {
  it("ToolSearch is executed successfully, including no matching results.", () => {
    for (const output of [searchOutput, { ...searchOutput, matches: [] }]) {
      expect(
        sessionFeaturesFromToolResult({ toolName: TOOL_SEARCH_NAME, success: true, output }),
      ).toEqual([ToolSearchCalled]);
    }
  });

  it("The original name of the local mode is also recognized by LocalToolSearch; if the execution fails, the", () => {
    expect(
      sessionFeaturesFromToolResult({
        toolName: LOCAL_TOOL_SEARCH_NAME,
        success: true,
        output: searchOutput,
      }),
    ).toEqual([ToolSearchCalled]);
    // For example, the handler throws an error when the request does not enable ToolSearch.
    expect(
      sessionFeaturesFromToolResult({ toolName: TOOL_SEARCH_NAME, success: false, output: "" }),
    ).toEqual([]);
  });
});

describe("sessionFeaturesFromPersistedMessages：tool_search_called", () => {
  const sessionId = createSessionId("session-features-tool-search-history");

  it("The completed tool part launches the label: both the canonical name and LocalToolSearch are covered", () => {
    for (const tool of [TOOL_SEARCH_NAME, LOCAL_TOOL_SEARCH_NAME]) {
      expect(sessionFeaturesFromPersistedMessages([toolMessage(sessionId, tool)])).toEqual(
        new Set([ToolSearchCalled]),
      );
    }
  });

  it("Incomplete or failed calls, other tools are not launched", () => {
    expect(
      sessionFeaturesFromPersistedMessages([
        // The original name is written in the pending/running stage; calls that stop here after interruption are not counted.
        toolMessage(sessionId, LOCAL_TOOL_SEARCH_NAME, "pending"),
        toolMessage(sessionId, LOCAL_TOOL_SEARCH_NAME, "running"),
        toolMessage(sessionId, TOOL_SEARCH_NAME, "error"),
        toolMessage(sessionId, "Read"),
      ]),
    ).toEqual(new Set());
  });
});

describe("sessionFeatureFromToolSearchExposure", () => {
  it("Get the label according to the actual effective mode; if it is not effective, do not print it.", () => {
    expect(sessionFeatureFromToolSearchExposure({ enabled: true, mode: "native" })).toBe(
      ToolSearchNative,
    );
    expect(sessionFeatureFromToolSearchExposure({ enabled: true, mode: "local" })).toBe(
      ToolSearchLocal,
    );
    // When set to native/local, but there is no deferred tool or the control tool is missing, enabled is false and mode is off.
    expect(sessionFeatureFromToolSearchExposure({ enabled: false, mode: "off" })).toBeUndefined();
  });
});

function toolMessage(
  sessionId: SessionId,
  tool: string,
  status: "pending" | "running" | "completed" | "error" = "completed",
): MessageWithParts {
  const messageId = createMessageId();
  const time = { start: 1, end: 2 };
  const state =
    status === "completed"
      ? { status, input: {}, output: "loaded", title: tool, metadata: {}, time }
      : status === "error"
        ? { status, input: {}, error: "failed", metadata: {}, time }
        : { status, input: {}, raw: "{}", time: { start: 1 } };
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
        callID: "call_search",
        tool,
        state,
      },
    ],
  } as unknown as MessageWithParts;
}
