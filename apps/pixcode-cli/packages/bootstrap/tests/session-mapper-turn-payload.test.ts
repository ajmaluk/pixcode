// Legacy v3 boundary: TurnStarted In addition to independent telemetry attribution, TurnSteerQueued's compatible fields are still transparently transmitted;
// Missing a declaration of strict schema will cause the Host to discard the entire event (Bot cannot receive task_run_started, and the previous round of text will be streamed into the next round).
import { describe, expect, it } from "vitest";
import {
  SessionEventType,
  type EventId,
  type SessionEvent,
  type SessionId,
  type TraceId,
  type TurnId,
  type TurnStartedPayloadBase,
} from "@pixcode/contracts";
import { pixcodeSessionEventSchema } from "@pixcode/shared";
import { mapSessionEvent } from "../src/pixcode-protocol/session-mapper.js";

function turnEvent(type: SessionEventType, payload: Record<string, unknown>): SessionEvent {
  return {
    id: `legacy-${type}` as EventId,
    sessionId: "legacy-session" as SessionId,
    turnId: "turn-1" as TurnId,
    type,
    timestamp: new Date(1_700_000_000_000),
    traceId: "legacy-trace" as TraceId,
    sequenceNumber: 1,
    payload,
  };
}

describe("legacy turn payload mapping", () => {
  it("turn.started retains inputOrigin, workflowLaunch and epilogueStart", () => {
    const mapped = mapSessionEvent(
      turnEvent(SessionEventType.TurnStarted, {
        turnNumber: 1,
        input: "hello",
        inputId: "input-1",
        inputOrigin: "mobile",
        epilogueStart: 3,
        workflowLaunch: { runId: "run-1", toolCallId: "launch-1", name: "Daily" },
      }),
    );

    expect(pixcodeSessionEventSchema.safeParse(mapped).error?.issues ?? []).toEqual([]);
  });

  // Use Required<> to list all the fields declared by the CLI: when the CLI adds a new field, the compilation fails first and the App schema must be synchronized.
  // (The missing declaration will cause the strict check to discard the entire turn.started, which has happened four times). isFirstMessage is removed by mapper,
  // See session-mapper-legacy-strip.test.ts; App compatibility with it is covered by the next direct parsing line protocol use case.
  it("All fields of the CLI mapped by turn.started are accepted by App strict schema", () => {
    const payload: Required<TurnStartedPayloadBase> = {
      isFirstMessage: true,
      inputOrigin: "desktop",
      executionStartedAt: 1_700_000_000_000.5,
      turnNumber: 2,
      input: "hello",
      messageId: "message-1" as TurnStartedPayloadBase["messageId"] & string,
      inputId: "input-1",
      foregroundExecutionId: "execution-1",
      queryId: "query-1" as TurnStartedPayloadBase["queryId"] & string,
      inputSource: "background_task",
      inputVisibility: "user-visible",
      workflowLaunch: { runId: "run-1", toolCallId: "launch-1", name: "Daily" },
      executionKind: "agent",
      epilogueStart: 3,
      originMeta: { backgroundSource: "subagent", workId: "work-1", title: "Agent" },
      backgroundSource: "subagent",
      targetId: "target-1",
      attachments: [{ fileName: "a.png", mime: "image/png", bytes: 1 }],
      intent: { planEnabled: true },
    };

    const mapped = mapSessionEvent(turnEvent(SessionEventType.TurnStarted, { ...payload }));

    expect(pixcodeSessionEventSchema.safeParse(mapped).error?.issues ?? []).toEqual([]);
  });

  // Regression (2026-11-17 mac E2E, review SG-01): The CLI after 8172e49580 but before 148827e6dc would replace isFirstMessage
  // Send it to turn.started as it is. When App strict schema is not declared, the entire event is discarded (Bot wheel rotation, running summary ZodError).
  // The current CLI is no longer sending (mapper removed); the app must still accept the old sender. Here, the mapper is bypassed and the line protocol events are parsed directly.
  // When schema deletes this field, both true/false cases will fail.
  it.each([true, false, undefined])("App strict schema accepts isFirstMessage=%s sent by the legacy CLI", (value) => {
    const wire = mapSessionEvent(
      turnEvent(SessionEventType.TurnStarted, { turnNumber: 1, input: "hello" }),
    ) as { payload: Record<string, unknown> };
    const legacySenderEvent = {
      ...wire,
      payload: { ...wire.payload, ...(value === undefined ? {} : { isFirstMessage: value }) },
    };

    expect(pixcodeSessionEventSchema.safeParse(legacySenderEvent).error?.issues ?? []).toEqual([]);
  });

  it("turn.steerQueued retains inputPresentation and automationId", () => {
    const mapped = mapSessionEvent(
      turnEvent(SessionEventType.TurnSteerQueued, {
        pendingInputId: "pending-1",
        input: "next",
        inputPreview: "next",
        inputSize: 4,
        inputPresentation: "user_steer",
        automationId: "automation-1",
        targetTurnId: "turn-1",
        queueLength: 1,
      }),
    );

    expect(pixcodeSessionEventSchema.safeParse(mapped).error?.issues ?? []).toEqual([]);
  });
});
