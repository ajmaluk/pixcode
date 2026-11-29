import { describe, expect, it, vi } from "vitest";
import {
  InMemorySessionEventStore,
  SessionEventType,
  type SessionEvent,
  type SessionId,
} from "@pixcode/contracts";
import {
  pixcodeProtocolMethods,
  pixcodeSessionEventsResultSchema,
  pixcodeSessionStateSnapshotSchema,
  type PixCodeProtocolMessage,
} from "@pixcode/shared";
import type { PixCodeAppOptions } from "../src/app/types.js";
import { PixCodeProtocolAgentServer } from "../src/pixcode-protocol/server.js";
import { createFakeApp } from "./helpers/fake-pixcode-app.js";

const workspace = {
  workspacePath: "/workspace/retention",
  workspaceKey: "/workspace/retention",
};

async function requestResult(server: PixCodeProtocolAgentServer, message: PixCodeProtocolMessage) {
  const response = await server.handleMessage(message);
  if (!response || !("result" in response)) {
    throw new Error(`Expected protocol success response: ${JSON.stringify(response)}`);
  }
  return response.result;
}

interface Harness {
  server: PixCodeProtocolAgentServer;
  stores: InMemorySessionEventStore[];
  factoryCalls: string[];
  eventStore: () => PixCodeAppOptions["eventStore"];
  liveSink: () => ((event: SessionEvent) => void | Promise<void>) | undefined;
}

function createHarness(): Harness {
  const stores: InMemorySessionEventStore[] = [];
  const factoryCalls: string[] = [];
  let eventStore: PixCodeAppOptions["eventStore"];
  let liveSink: ((event: SessionEvent) => void | Promise<void>) | undefined;
  const server = new PixCodeProtocolAgentServer({
    createSessionEventStore: (sessionId) => {
      factoryCalls.push(sessionId);
      const store = new InMemorySessionEventStore();
      stores.push(store);
      return store;
    },
    createPixCodeApp: (options) => {
      eventStore = options?.eventStore;
      const app = createFakeApp(options);
      return {
        ...app,
        runtime: {
          ...app.runtime,
          subscribeEvents: (sink: {
            onSessionEvent(event: SessionEvent): void | Promise<void>;
          }) => {
            liveSink = sink.onSessionEvent;
            return () => {};
          },
        } as never,
      };
    },
    cwd: workspace.workspacePath,
    version: "test-version",
  });
  // Consistent with setTestNotificationSink of pixcode-protocol.test.ts: when the server creates a session, it will notify the client
  // Reverse the request runtime preference, and it will wait until timeout if there is no response.
  server.setNotificationSink((message) => {
    if (
      "id" in message &&
      message.method === pixcodeProtocolMethods.sessionRequestRuntimePreferences
    ) {
      void server.handleMessage({
        id: message.id,
        result: { nativeSearchEnhancementsEnabled: true, memoryEnabled: true },
      });
    }
  });
  return {
    server,
    stores,
    factoryCalls,
    eventStore: () => eventStore,
    liveSink: () => liveSink,
  };
}

async function createSubscribedSession(harness: Harness): Promise<string> {
  const created = pixcodeSessionStateSnapshotSchema.parse(
    await requestResult(harness.server, {
      id: 1,
      method: pixcodeProtocolMethods.sessionCreate,
      params: { workspace },
    }),
  );
  await requestResult(harness.server, {
    id: 2,
    method: pixcodeProtocolMethods.sessionSubscribe,
    params: {
      sessionId: created.session.sessionId,
      deliveryKind: "desktop-continuous",
      includeSnapshot: false,
    },
  });
  return created.session.sessionId;
}

describe("session event store retention (protocol)", () => {
  it("The lightweight counting of allocated diagnostics does not traverse historical events, and the complete statistics retains existing fields.", async () => {
    const h = createHarness();
    await createSubscribedSession(h);
    const readStats = vi.spyOn(h.stores[0]!, "getStats").mockReturnValue({
      sessions: 1,
      events: 23,
      evictedEvents: 2,
      retainedTransient: 3,
    });
    const cheap = h.server.collectMemoryDiagnostics({ includeEventStats: false });
    expect(cheap.sessions).toBe(1);
    expect(cheap).not.toHaveProperty("eventRows");
    expect(readStats).not.toHaveBeenCalled();
    expect(h.server.collectMemoryDiagnostics()).toMatchObject({
      sessions: 1,
      eventRows: 23,
      eventEvicted: 2,
      eventTransientRetained: 3,
    });
    expect(readStats).toHaveBeenCalledTimes(1);
  });
  it("RET-006 record uses the injected event store factory and calls deleteSession after session/close", async () => {
    const harness = createHarness();
    const sessionId = await createSubscribedSession(harness);

    expect(harness.factoryCalls).toEqual([sessionId]);
    expect(harness.eventStore()).toBe(harness.stores[0]);
    const deleteSpy = vi.spyOn(harness.stores[0]!, "deleteSession");

    await requestResult(harness.server, {
      id: 3,
      method: pixcodeProtocolMethods.sessionClose,
      params: { sessionId },
    });

    expect(deleteSpy).toHaveBeenCalledWith(sessionId);
  });

  it("RET-007 The delta of the previous turn will no longer be played back after the start of the next turn, and the protocol seq is still strictly increasing.", async () => {
    const harness = createHarness();
    const sessionId = await createSubscribedSession(harness);
    const store = harness.stores[0]!;
    const emitStoredEvent = async (event: SessionEvent) => {
      const eventStore = harness.eventStore();
      const liveSink = harness.liveSink();
      if (!eventStore || !liveSink) {
        throw new Error("Expected fake app event sink to be wired");
      }
      const storedEvent = await eventStore.append(event);
      await liveSink(storedEvent);
    };
    const base = (id: string, turnId: string) => ({
      id: id as SessionEvent["id"],
      sessionId: sessionId as SessionId,
      sequenceNumber: 0,
      timestamp: new Date(7),
      traceId: "trace_retention" as SessionEvent["traceId"],
      turnId: turnId as SessionEvent["turnId"],
    });
    const turnComplete = {
      duration: 1,
      response: "done",
      resultType: "success",
      tokenCount: 2,
      toolCallCount: 0,
    };

    await emitStoredEvent({
      ...base("evt_t1_started", "turn_1"),
      payload: { turnNumber: 1, input: "hi", isFirstMessage: true },
      type: SessionEventType.TurnStarted,
    });
    for (let index = 1; index <= 3; index += 1) {
      await emitStoredEvent({
        ...base(`evt_t1_delta_${index}`, "turn_1"),
        payload: { delta: `d${index}`, done: false, kind: "text_delta" },
        type: SessionEventType.ModelStreaming,
      });
    }
    await emitStoredEvent({
      ...base("evt_t1_complete", "turn_1"),
      payload: turnComplete,
      type: SessionEventType.TurnComplete,
    });

    // One turn lag: Turn 1 has just ended and delta can still be played back.
    const beforeNextTurn = pixcodeSessionEventsResultSchema.parse(
      await requestResult(harness.server, {
        id: 10,
        method: pixcodeProtocolMethods.sessionEvents,
        params: { sessionId, afterSeq: 0 },
      }),
    );
    expect(beforeNextTurn.events.some((event) => event.type === "model.streaming")).toBe(true);
    expect(store.getStats().evictedEvents).toBe(0);

    await emitStoredEvent({
      ...base("evt_t2_started", "turn_2"),
      payload: { turnNumber: 2, input: "again", isFirstMessage: false },
      type: SessionEventType.TurnStarted,
    });

    const afterNextTurn = pixcodeSessionEventsResultSchema.parse(
      await requestResult(harness.server, {
        id: 11,
        method: pixcodeProtocolMethods.sessionEvents,
        params: { sessionId, afterSeq: 0 },
      }),
    );
    expect(afterNextTurn.events.some((event) => event.type === "model.streaming")).toBe(false);
    expect(afterNextTurn.events.map((event) => event.eventId)).toEqual(
      expect.arrayContaining(["evt_t1_started", "evt_t1_complete", "evt_t2_started"]),
    );
    const seqs = afterNextTurn.events.map((event) => event.seq);
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
    expect(new Set(seqs).size).toBe(seqs.length);
    expect(store.getStats()).toMatchObject({ evictedEvents: 3, retainedTransient: 0 });
    // The sequence number counter does not go back: after 3 events are eliminated, the new event still gets a larger seq.
    expect(await store.getLatestSequenceNumber(sessionId as SessionId)).toBeGreaterThanOrEqual(6);
  });

  it("RET-010 There is no subsequent turn after the turn: Exceeding grace is eliminated by pruneSessionEventStores with a 60s beat.", async () => {
    const harness = createHarness();
    const sessionId = await createSubscribedSession(harness);
    const store = harness.stores[0]!;
    const emitStoredEvent = async (event: SessionEvent) => {
      const eventStore = harness.eventStore();
      const liveSink = harness.liveSink();
      if (!eventStore || !liveSink) {
        throw new Error("Expected fake app event sink to be wired");
      }
      await liveSink(await eventStore.append(event));
    };
    const base = (id: string) => ({
      id: id as SessionEvent["id"],
      sessionId: sessionId as SessionId,
      sequenceNumber: 0,
      timestamp: new Date(7),
      traceId: "trace_retention_prune" as SessionEvent["traceId"],
      turnId: "turn_only" as SessionEvent["turnId"],
    });
    await emitStoredEvent({
      ...base("evt_only_started"),
      payload: { turnNumber: 1, input: "hi" },
      type: SessionEventType.TurnStarted,
    });
    await emitStoredEvent({
      ...base("evt_only_delta"),
      payload: { delta: "d", done: false, kind: "text_delta" },
      type: SessionEventType.ModelStreaming,
    });
    await emitStoredEvent({
      ...base("evt_only_complete"),
      payload: {
        duration: 1,
        response: "done",
        resultType: "success",
        tokenCount: 1,
        toolCallCount: 0,
      },
      type: SessionEventType.TurnComplete,
    });

    // There is no elimination within grace.
    expect(harness.server.pruneSessionEventStores(Date.now() + 60_000)).toBe(0);
    expect(store.getStats().retainedTransient).toBe(1);
    // Beyond grace deprecation, playback no longer contains model.streaming.
    expect(harness.server.pruneSessionEventStores(Date.now() + 3 * 60_000)).toBe(1);
    const replayed = pixcodeSessionEventsResultSchema.parse(
      await requestResult(harness.server, {
        id: 20,
        method: pixcodeProtocolMethods.sessionEvents,
        params: { sessionId, afterSeq: 0 },
      }),
    );
    expect(replayed.events.some((event) => event.type === "model.streaming")).toBe(false);
    expect(replayed.events.map((event) => event.eventId)).toEqual(
      expect.arrayContaining(["evt_only_started", "evt_only_complete"]),
    );
  });
});
