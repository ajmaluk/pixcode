import { describe, expect, it, vi } from "vitest";
import { SessionEventType, type SessionEvent } from "@pixcode/contracts";
import { ConversationV4Gateway } from "../src/pixcode-protocol-v4/index.js";

const ui = { pluginId: "editor@example", resourceUri: "ui://editor", surface: "editor" };
function events(success = true, isError = false): SessionEvent[] {
  return [
    [SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 }],
    [SessionEventType.TurnStarted, { turnNumber: 1, input: "open", inputId: "cmd" }],
    [
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: "tool",
        toolName: "mcp__editor__open",
        input: { file: "drawing.png" },
        schedule: { parallelGroups: [["tool"]], executionOrder: ["tool"] },
      },
    ],
    [
      SessionEventType.ToolCallResult,
      {
        toolCallId: "tool",
        duration: 1,
        result: {
          success,
          content: "opened",
          display: {
            kind: "mcp_tool",
            serverName: "plugin:editor:editor",
            toolName: "open",
            ui: { ...ui, ...(isError ? { isError: true } : {}) },
          },
        },
      },
    ],
  ].map(
    ([type, payload], index) =>
      ({
        id: `event-${index}` as never,
        sessionId: "session-1" as never,
        turnId: "turn-1" as never,
        traceId: "trace" as never,
        type,
        payload,
        timestamp: new Date(1000 + index),
        sequenceNumber: index + 1,
      }) as SessionEvent,
  );
}
function setup(history: SessionEvent[] = []) {
  const emit = vi.fn(),
    frames = vi.fn();
  const gateway = new ConversationV4Gateway({
    sessionExists: () => true,
    executeCommand: async () => undefined,
    emitWireFrame: frames,
    emitPluginUiToolResult: emit,
    loadPersistedEvents: async () => ({ events: history, synthesized: false }),
  });
  return { gateway, emit, frames };
}
describe("Backend UI tool result creation entrance", () => {
  it("The UI result is delivered successfully even without conversation subscription. Repeated ingest will not deliver the result repeatedly.", () => {
    const { gateway, emit, frames } = setup();
    try {
      const live = events();
      for (const event of live) gateway.ingest("session-1", event);
      gateway.ingest("session-1", live.at(-1)!);
      expect(frames).not.toHaveBeenCalled();
      expect(emit).toHaveBeenCalledExactlyOnceWith({
        sessionId: "session-1",
        toolCallId: "tool",
        serverName: "plugin:editor:editor",
        ui,
        input: { file: "drawing.png" },
      });
    } finally {
      gateway.dispose();
    }
  });
  it.each([
    [false, false],
    [true, true],
  ])("Failure result is not created success=%s isError=%s", (success, isError) => {
    const { gateway, emit } = setup();
    try {
      for (const event of events(success, isError)) gateway.ingest("session-1", event);
      expect(emit).not.toHaveBeenCalled();
    } finally {
      gateway.dispose();
    }
  });
  it("Subscription history does not re-trigger create side effects", async () => {
    const { gateway, emit } = setup(events());
    try {
      await gateway.subscribe({
        connectionId: "history",
        clientMode: "desktop-continuous",
        topic: "conversation/session-1",
      });
      expect(emit).not.toHaveBeenCalled();
    } finally {
      gateway.dispose();
    }
  });
});
