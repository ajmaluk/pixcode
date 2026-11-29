import { describe, expect, it, vi } from "vitest";
import type {
  MessageInfo,
  SessionEvent,
  SessionEventStorePort,
  SessionStorePort,
} from "@pixcode/contracts";
import {
  persistHighspeedMetrics,
  persistHighspeedTiming,
} from "../src/pixcode-protocol-v4/highspeed-metrics-persistence.js";

function userInfo(): MessageInfo {
  const highspeed = {
    schemaVersion: 1 as const,
    cardId: "hsc-1",
    taskId: "session-1",
    provider: "zai",
    model: "glm-5",
    issuedAt: 1_000,
    expiresAt: 10_000,
    regularTps: 73,
  };
  return {
    id: "user-1" as never,
    sessionID: "session-1" as never,
    role: "user",
    time: { created: 1 },
    agent: "default",
    model: { providerID: "zai", modelID: "glm-5" },
    metadata: {
      retained: "yes",
      highspeed,
      conversationInputIntent: { sourceCommandId: "command-1", highspeed },
    },
  } as MessageInfo;
}

describe("highspeed metrics persistence", () => {
  it("Atomicly update message.highspeed and intent.highspeed and publish the same user entity event", async () => {
    let current = userInfo();
    const sessionStore = {
      messages: vi.fn(async () => [{ info: current, parts: [] }]),
      saveMessage: vi.fn(async (info: MessageInfo) => {
        current = info;
      }),
    } as unknown as SessionStorePort;
    const events: SessionEvent[] = [];
    const eventStore = {
      getLatestSequenceNumber: vi.fn(async () => events.length),
      append: vi.fn(async (event: SessionEvent) => {
        events.push(event);
        return event;
      }),
    } as unknown as SessionEventStorePort;

    await persistHighspeedMetrics({
      sessionStore,
      eventStore,
      sessionId: "session-1",
      messageId: "user-1",
      entityId: "user-1",
      traceId: "trace-1",
      metrics: {
        regularTps: 73,
        outputTokens: 120_000,
        durationMs: 881_000,
        highspeedTps: 90,
        savedDurationMs: 762_836,
        modelDurationMs: 600_000,
        toolDurationMs: 200_000,
        otherDurationMs: 81_000,
      },
      onPersistedEvent: () => undefined,
    });

    const metadata = current.metadata as Record<string, unknown>;
    expect(metadata.highspeed).toMatchObject({
      savedDurationMs: 762_836,
      highspeedTps: 90,
      regularTps: 73,
      modelDurationMs: 600_000,
      toolDurationMs: 200_000,
    });
    expect(metadata.conversationInputIntent).toMatchObject({
      highspeed: { savedDurationMs: 762_836, regularTps: 73 },
    });
    expect(events[0]?.payload).toMatchObject({
      entityId: "user-1",
      highspeed: { savedDurationMs: 762_836 },
    });
  });

  it("CLI final state can also persist real time-consuming splitting using only highspeed intent", async () => {
    let current = userInfo();
    const sessionStore = {
      messages: vi.fn(async () => [{ info: current, parts: [] }]),
      saveMessage: vi.fn(async (info: MessageInfo) => {
        current = info;
      }),
    } as unknown as SessionStorePort;
    const events: SessionEvent[] = [];
    const eventStore = {
      getLatestSequenceNumber: vi.fn(async () => events.length),
      append: vi.fn(async (event: SessionEvent) => {
        events.push(event);
        return event;
      }),
    } as unknown as SessionEventStorePort;

    await persistHighspeedTiming({
      sessionStore,
      eventStore,
      sessionId: "session-1",
      sourceCommandId: "command-1",
      timing: { modelDurationMs: 400, toolDurationMs: 900, otherDurationMs: 1_700 },
      outputTokens: 20,
      durationMs: 3_000,
      traceId: "trace-1",
      onPersistedEvent: () => undefined,
    });

    expect((current.metadata?.highspeed as Record<string, unknown>)?.modelDurationMs).toBe(400);
    expect(events[0]?.type).toBe("highspeed_metrics_updated");
  });

  it("Time-consuming persistence of the final state writes the fallbackAt of the live projection into metadata and events. The persisted value takes precedence.", async () => {
    // CR-02 regression: fallbackAt only exists in live projection; when it is not written into transcript with the final state,
    // Neither the HighspeedMetricsUpdated payload nor cold hydration can get it.
    let current = userInfo();
    const sessionStore = {
      messages: vi.fn(async () => [{ info: current, parts: [] }]),
      saveMessage: vi.fn(async (info: MessageInfo) => {
        current = info;
      }),
    } as unknown as SessionStorePort;
    const events: SessionEvent[] = [];
    const eventStore = {
      getLatestSequenceNumber: vi.fn(async () => events.length),
      append: vi.fn(async (event: SessionEvent) => {
        events.push(event);
        return event;
      }),
    } as unknown as SessionEventStorePort;
    const persist = (
      fallbackAt: number,
      fallbackReason:
        | "highspeed_card_expired"
        | "highspeed_request_failed"
        | "highspeed_selection_unavailable",
    ) =>
      persistHighspeedTiming({
        sessionStore,
        eventStore,
        sessionId: "session-1",
        sourceCommandId: "command-1",
        timing: { modelDurationMs: 400, toolDurationMs: 900, otherDurationMs: 1_700 },
        outputTokens: 20,
        durationMs: 3_000,
        fallbackAt,
        fallbackReason,
        traceId: "trace-1",
        onPersistedEvent: () => undefined,
      });

    await persist(5_000, "highspeed_request_failed");
    const persisted = current.metadata?.highspeed as Record<string, unknown>;
    expect(persisted?.fallbackAt).toBe(5_000);
    // fallbackReason and fallbackAt have the same origin and the same rules for persistence, so the Toast copy will not return "Card has expired" after cold recovery.
    expect(persisted?.fallbackReason).toBe("highspeed_request_failed");
    expect(current.metadata?.conversationInputIntent).toMatchObject({
      highspeed: { fallbackAt: 5_000, fallbackReason: "highspeed_request_failed" },
    });
    expect(events[0]?.payload).toMatchObject({
      highspeed: { fallbackAt: 5_000, fallbackReason: "highspeed_request_failed" },
    });

    // Only add but not delete: when the transcript already has fallbackAt/fallbackReason, it will not be overwritten by the later live value.
    await persist(9_000, "highspeed_card_expired");
    const after = current.metadata?.highspeed as Record<string, unknown>;
    expect(after?.fallbackAt).toBe(5_000);
    expect(after?.fallbackReason).toBe("highspeed_request_failed");
  });
});
