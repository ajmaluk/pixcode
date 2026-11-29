// Boundaries of Legacy v1 session events (session-mapper.ts): Fields added in CLI events must be stripped off at the source and cannot leak into the App's strict schema.
// Regression evidence (runtime evidence of PLM-JARVIS-2 on 2026-11-06; the example plug-in Jarvis has been moved out to the market repository, and the E2E has been deleted,
// The test here keeps the regression): App's readSession(view:"summary") reads events through session/events, and the whole page safeParse fails——
// tool.updated(started) has more readOnly and sideEffectScope, and permission.requested has more fullAccessSupported.
// The tool has been called and the running session cannot read the executionId and cannot be interrupted.
import { describe, expect, it } from "vitest";
import {
  SessionEventType,
  type EventId,
  type SessionEvent,
  type SessionId,
  type ToolCallId,
  type TraceId,
} from "@pixcode/contracts";
import { pixcodeSessionEventSchema, type PixCodeDeliveryKind } from "@pixcode/shared";
import { mapSessionEvent } from "../src/pixcode-protocol/session-mapper.js";

function event(type: SessionEvent["type"], payload: Record<string, unknown>): SessionEvent {
  return {
    id: "legacy-strip-event" as EventId,
    sessionId: "legacy-strip-session" as SessionId,
    type,
    timestamp: new Date(1_700_000_000_000),
    traceId: "legacy-strip-trace" as TraceId,
    sequenceNumber: 1,
    payload,
  } as SessionEvent;
}

describe("Fields added after stripping off legacy session events", () => {
  it.each([undefined, "desktop-continuous", "web-remote-replayable"] as const)(
    "turn.started does not expose first-message attribution to %s; internal events stay unchanged",
    (deliveryKind: PixCodeDeliveryKind | undefined) => {
      for (const isFirstMessage of [undefined, true, false]) {
        const source = event(SessionEventType.TurnStarted, {
          turnNumber: 1,
          input: "hello",
          foregroundExecutionId: "execution-1",
          ...(isFirstMessage === undefined ? {} : { isFirstMessage }),
        });
        const mapped = mapSessionEvent(source, deliveryKind);

        expect(pixcodeSessionEventSchema.safeParse(mapped).success).toBe(true);
        expect(mapped.payload).not.toHaveProperty("isFirstMessage");
        expect(mapped.payload).toMatchObject({ foregroundExecutionId: "execution-1" });
        expect(source.payload).toEqual({
          turnNumber: 1,
          input: "hello",
          foregroundExecutionId: "execution-1",
          ...(isFirstMessage === undefined ? {} : { isFirstMessage }),
        });
      }
    },
  );

  it("tool.updated(started) without readOnly and sideEffectScope, the entire event passes strict schema", () => {
    const mapped = mapSessionEvent(
      event(SessionEventType.ToolCallStarted, {
        toolCallId: "tc-started" as ToolCallId,
        toolName: "ListSessions",
        startedAt: new Date(1_700_000_000_500),
        readOnly: true,
        sideEffectScope: "session",
      }),
    );

    expect(pixcodeSessionEventSchema.safeParse(mapped).success).toBe(true);
    expect(mapped.payload).not.toHaveProperty("readOnly");
    expect(mapped.payload).not.toHaveProperty("sideEffectScope");
    expect(mapped.payload).toMatchObject({ kind: "started", toolCallId: "tc-started" });
  });

  it("permission.requested does not contain fullAccessSupported, the entire event passes strict schema", () => {
    const mapped = mapSessionEvent(
      event(SessionEventType.PermissionRequested, {
        requestId: "req-full-access",
        toolCallId: "tc-full-access" as ToolCallId,
        toolName: "SendToSession",
        riskLevel: "medium",
        reason: "sendToSession",
        input: { sessionId: "sess_target", prompt: "hi" },
        fullAccessSupported: true,
      }),
    );

    expect(pixcodeSessionEventSchema.safeParse(mapped).success).toBe(true);
    expect(mapped.payload).not.toHaveProperty("fullAccessSupported");
    expect(mapped.payload).toMatchObject({
      toolCallId: "tc-full-access",
      toolName: "SendToSession",
    });
  });
});
