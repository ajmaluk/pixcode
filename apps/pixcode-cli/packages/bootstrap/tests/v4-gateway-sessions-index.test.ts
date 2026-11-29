// ConversationV4Gateway's sessions-index integration test (M5 ①, 14-sessions-index):
//   1. subscribeSessionsIndex: store summary seed + loaded session live projection overlay → snapshot frame
//   2. ingest non-streaming event → list subscriber receives session.upserted incremental frame (streaming ModelStreaming does not trigger)
//   3. disposeSession → session.removed incremental frame
//   4. The old host without getSessionWorkspaceId → the entire sessions-index path is no-op, which does not affect conversation
//   5. No more frames will be received after unsubscribeSessionsIndex
//   6. DynamicWorkflowRunProgress press leading + trailing window throttling (14-sessions-index "event fan-out rhythm")
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  EventId,
  SessionEvent,
  SessionEventType as SessionEventTypeUnion,
  SessionId,
  TraceId,
  TurnId,
} from "@pixcode/contracts";
import { SessionEventType } from "@pixcode/contracts";
import type {
  ConversationTopicFrame,
  SessionSummary,
  SessionsIndexTopicFrame,
} from "@pixcode/shared/pixcode-protocol-v4";
import { ConversationV4Gateway } from "../src/pixcode-protocol-v4/index.js";

type AnyFrame = ConversationTopicFrame | SessionsIndexTopicFrame;

function event(
  sessionId: string,
  seq: number,
  type: SessionEventTypeUnion,
  payload: unknown,
  turnId?: string,
): SessionEvent {
  return {
    id: `event-${sessionId}-${seq}` as EventId,
    sessionId: sessionId as SessionId,
    turnId: turnId as TurnId | undefined,
    type,
    timestamp: new Date(1_700_000_000_000 + seq * 1000),
    traceId: "trace-1" as TraceId,
    sequenceNumber: seq,
    payload,
  };
}

function storedSummary(sessionId: string): SessionSummary {
  return {
    sessionId,
    workspaceId: "ws-1",
    title: `stored-${sessionId}`,
    phase: "completedSuccess",
    sessionEnded: true,
    hasBackgroundWork: false,
    lastActivityAt: 50,
    createdAt: 10,
  };
}

interface Stub {
  frames: AnyFrame[];
  sessions: Set<string>;
  sessionWorkspace: Map<string, string>;
  stored: SessionSummary[];
  /** Simulate record.updatedAt: each active event will be bumped, and the summary will change accordingly. */
  lastActivityAt?: number;
  drafts?: Set<string>;
  executeCommand?: ConstructorParameters<typeof ConversationV4Gateway>[0]["executeCommand"];
  loadPersistedEvents?: (sessionId: string) => Promise<{
    events: SessionEvent[];
    synthesized: boolean;
    sourceEventSeq?: number;
  }>;
  loadStored?: (
    workspaceId: string,
    legacyTaskIds?: readonly string[],
  ) => Promise<SessionSummary[]> | SessionSummary[];
}

function makeGateway(stub: Stub, opts: { withIndexHooks: boolean }) {
  return new ConversationV4Gateway(
    {
      sessionExists: (sessionId) => stub.sessions.has(sessionId),
      emitWireFrame: (wire) => {
        if (wire.kind !== "complete") {
          throw new Error("sessions-index test adapter only accepts complete wires");
        }
        stub.frames.push(wire.frame);
      },
      executeCommand: (...args) => stub.executeCommand?.(...args) ?? Promise.resolve(undefined),
      loadPersistedEvents: async (sessionId) =>
        stub.loadPersistedEvents?.(sessionId) ?? { events: [], synthesized: false },
      ...(opts.withIndexHooks
        ? {
            getSessionWorkspaceId: (sessionId: string) =>
              stub.sessionWorkspace.get(sessionId) ?? null,
            getSessionIndexMeta: () => ({
              createdAt: 10,
              lastActivityAt: stub.lastActivityAt ?? 99,
            }),
            listWorkspaceSessionIds: (workspaceId: string) =>
              [...stub.sessionWorkspace.entries()]
                .filter(([, ws]) => ws === workspaceId)
                .map(([id]) => id),
            getStoredSessionSummaries: (workspaceId: string) =>
              stub.loadStored?.(workspaceId) ?? stub.stored,
            refreshLegacySessionSummaries: (
              workspaceId: string,
              legacyTaskIds: readonly string[],
            ) => stub.loadStored?.(workspaceId, legacyTaskIds) ?? stub.stored,
            isDraftSession: (sessionId: string) => stub.drafts?.has(sessionId) ?? false,
          }
        : {}),
    },
    { now: () => 1_700_000_999_000, createLogEpoch: () => "epoch-1" },
  );
}

function indexFrames(stub: Stub): SessionsIndexTopicFrame[] {
  return stub.frames.filter((f) =>
    f.topic.startsWith("sessions-index/"),
  ) as SessionsIndexTopicFrame[];
}

describe("ConversationV4Gateway sessions-index integration", () => {
  it.each(["sendText", "createSession"] as const)(
    "FSV01: %s after first-token promotion, publishing the summary does not wait for the next runtime event",
    async (type) => {
      const stub: Stub = {
        frames: [],
        sessions: new Set(["live-1"]),
        sessionWorkspace: new Map([["live-1", "ws-1"]]),
        stored: [],
        drafts: new Set(["live-1"]),
      };
      const gateway = makeGateway(stub, { withIndexHooks: true });
      gateway.ingest(
        "live-1",
        event("live-1", 1, SessionEventType.SessionCreated, {
          mode: "default",
          contextWindow: 200_000,
        }),
      );
      await gateway.subscribeSessionsIndex({
        topic: "sessions-index/ws-1",
        connectionId: "desktop",
        clientMode: "desktop-continuous",
      });
      gateway.ingest(
        "live-1",
        event("live-1", 2, SessionEventType.SessionTitleUpdated, {
          previousTitle: "",
          source: "first_input",
          title: "first",
        }),
      );
      expect(indexFrames(stub)).toHaveLength(0);
      stub.executeCommand = async () => {
        stub.drafts!.delete("live-1");
        return type === "createSession"
          ? { type: "createSession", sessionId: "live-1" }
          : { type: "inputAccepted", inputId: "first", delivery: "startNow" };
      };
      const command = {
        commandId: "first",
        clientId: "client",
        sessionId: type === "createSession" ? null : "live-1",
        type,
        payload:
          type === "createSession"
            ? { workspaceId: "ws-1", firstInput: { text: "first" } }
            : { text: "first" },
        issuedAt: 1,
      };
      const ack = await gateway.handleCommand(command);
      expect(ack.status).toBe("accepted");
      expect(indexFrames(stub)).toMatchObject([
        {
          payload: {
            kind: "deltas",
            deltas: [
              {
                op: "session.upserted",
                session: { sessionId: "live-1", title: "first", phase: "draft" },
              },
            ],
          },
        },
      ]);
      await gateway.handleCommand(command);
      expect(indexFrames(stub)).toHaveLength(1);
      gateway.dispose();
    },
  );

  it("saturated mobile index subscriber does not block desktop and drains only itself", async () => {
    const stub: Stub = {
      frames: [],
      sessions: new Set(["live-1"]),
      sessionWorkspace: new Map([["live-1", "ws-1"]]),
      stored: [],
    };
    const gateway = makeGateway(stub, { withIndexHooks: true });
    gateway.ingest(
      "live-1",
      event("live-1", 1, SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      }),
    );
    const desktop = await gateway.subscribeSessionsIndex({
      topic: "sessions-index/ws-1",
      connectionId: "desktop-index",
      clientMode: "desktop-continuous",
    });
    const mobile = await gateway.subscribeSessionsIndex({
      topic: "sessions-index/ws-1",
      connectionId: "mobile-index",
      clientMode: "web-remote-replayable",
    });

    gateway.setConnectionFlowState({ connectionId: "mobile-index", state: "saturated" });
    gateway.ingest(
      "live-1",
      event("live-1", 2, SessionEventType.SessionTitleUpdated, {
        previousTitle: "",
        source: "custom",
        title: "changed-while-paused",
      }),
    );
    expect(indexFrames(stub).map((frame) => frame.subscriptionId)).toEqual([
      desktop.ack.subscriptionId,
    ]);

    gateway.setConnectionFlowState({ connectionId: "mobile-index", state: "drained" });
    expect(indexFrames(stub).map((frame) => frame.subscriptionId)).toEqual([
      desktop.ack.subscriptionId,
      mobile.ack.subscriptionId,
    ]);
  });

  it("sessions-index recovery commit If there is no new ingest, it will also be flushed and incremented in transit.", async () => {
    const stub: Stub = {
      frames: [],
      sessions: new Set(["live-1"]),
      sessionWorkspace: new Map([["live-1", "ws-1"]]),
      stored: [],
    };
    const gateway = makeGateway(stub, { withIndexHooks: true });
    gateway.ingest(
      "live-1",
      event("live-1", 1, SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      }),
    );
    const subscribed = await gateway.subscribeSessionsIndex({
      topic: "sessions-index/ws-1",
      connectionId: "conn-1",
      clientMode: "desktop-continuous",
    });
    const recovery = gateway.resyncReserved({
      topic: "sessions-index/ws-1",
      connectionId: "conn-1",
      subscriptionId: subscribed.ack.subscriptionId,
      base: {
        logEpoch: subscribed.ack.logEpoch,
        seq: subscribed.initialFrame?.toSeq ?? 0,
      },
    });

    gateway.ingest(
      "live-1",
      event("live-1", 2, SessionEventType.SessionTitleUpdated, {
        previousTitle: "",
        source: "custom",
        title: "during-recovery",
      }),
    );
    expect(indexFrames(stub)).toEqual([]);
    expect(recovery.commit()).toBe(true);
    expect(indexFrames(stub)).toHaveLength(1);
    expect(indexFrames(stub)[0]).toMatchObject({
      payload: { kind: "deltas" },
    });
  });

  it("Failure of initial physical encode will roll back sessions-index subscription", async () => {
    const summary = storedSummary("oversized");
    summary.title = "x".repeat(17 * 1024 * 1024);
    const stub: Stub = {
      frames: [],
      sessions: new Set(),
      sessionWorkspace: new Map(),
      stored: [summary],
    };
    const gateway = makeGateway(stub, { withIndexHooks: true });
    await expect(
      gateway.subscribeSessionsIndex({
        topic: "sessions-index/ws-1",
        connectionId: "conn-1",
        clientMode: "desktop-continuous",
      }),
    ).rejects.toThrow("proto.frameAssemblyTooLarge");
    const publishers = (
      gateway as unknown as {
        indexPublishers: Map<string, { hasSubscribers(): boolean }>;
      }
    ).indexPublishers;
    expect(publishers.get("ws-1")?.hasSubscribers()).toBe(false);
  });

  it("subscribe: store seed + live coverage → snapshot contains two sessions", async () => {
    const stub: Stub = {
      frames: [],
      sessions: new Set(["live-1"]),
      sessionWorkspace: new Map([["live-1", "ws-1"]]),
      stored: [storedSummary("cold-1")],
    };
    const gateway = makeGateway(stub, { withIndexHooks: true });
    // First let live-1 have conversation projection
    gateway.ingest(
      "live-1",
      event("live-1", 1, SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      }),
    );
    const res = await gateway.subscribeSessionsIndex({
      topic: "sessions-index/ws-1",
      connectionId: "conn-1",
      clientMode: "desktop-continuous",
    });
    expect(res.ack.mode).toBe("snapshot");
    expect(res.initialFrame?.payload.kind).toBe("snapshot");
    if (res.initialFrame?.payload.kind === "snapshot") {
      const ids = res.initialFrame.payload.snapshot.sessions.map((s) => s.sessionId).sort();
      expect(ids).toEqual(["cold-1", "live-1"]);
    }
  });

  it("Allowlist can be used after there is no allowlist for the first time. Re-subscribe: re-read the store and incrementally supplement existing subscriptions.", async () => {
    const storedCurrent = storedSummary("current-1");
    const storedLegacy = storedSummary("legacy-1");
    const calls: Array<readonly string[] | undefined> = [];
    const stub: Stub = {
      frames: [],
      sessions: new Set(),
      sessionWorkspace: new Map(),
      stored: [],
      loadStored: (_workspaceId, legacyTaskIds) => {
        calls.push(legacyTaskIds);
        return legacyTaskIds?.length
          ? [{ ...storedCurrent, title: "must not overwrite the existing summary" }, storedLegacy]
          : [storedCurrent];
      },
    };
    const gateway = makeGateway(stub, { withIndexHooks: true });
    const first = await gateway.subscribeSessionsIndex({
      topic: "sessions-index/ws-1",
      connectionId: "conn-old",
      clientMode: "desktop-continuous",
    });
    const before = indexFrames(stub).length;

    const retried = await gateway.subscribeSessionsIndex({
      topic: "sessions-index/ws-1",
      connectionId: "conn-new",
      clientMode: "desktop-continuous",
      legacyTaskIds: ["legacy-1"],
    });

    expect(calls).toEqual([undefined, ["legacy-1"]]);
    expect(first.initialFrame?.payload).toMatchObject({
      kind: "snapshot",
      snapshot: { sessions: [expect.objectContaining({ sessionId: "current-1" })] },
    });
    if (retried.initialFrame?.payload.kind === "snapshot") {
      expect(retried.initialFrame.payload.snapshot.sessions).toEqual([
        expect.objectContaining({ sessionId: "current-1", title: "stored-current-1" }),
        expect.objectContaining({ sessionId: "legacy-1" }),
      ]);
    } else {
      throw new Error("Expected retried sessions-index snapshot");
    }
    const emitted = indexFrames(stub).slice(before);
    expect(emitted).toEqual([
      expect.objectContaining({
        subscriptionId: first.ack.subscriptionId,
        payload: {
          kind: "deltas",
          deltas: [
            expect.objectContaining({
              op: "session.upserted",
              session: expect.objectContaining({ sessionId: "legacy-1" }),
            }),
          ],
        },
      }),
    ]);
  });

  it("Failure to reread with allowlist will not block subsequent retries.", async () => {
    let allowlistAttempts = 0;
    const stub: Stub = {
      frames: [],
      sessions: new Set(),
      sessionWorkspace: new Map(),
      stored: [],
      loadStored: (_workspaceId, legacyTaskIds) => {
        if (!legacyTaskIds?.length) return [];
        allowlistAttempts += 1;
        // Mock bridge downgrades claim/list failure to an empty digest; the host hook must be called again on next subscription.
        return allowlistAttempts === 1 ? [] : [storedSummary("legacy-1")];
      },
    };
    const gateway = makeGateway(stub, { withIndexHooks: true });
    await gateway.subscribeSessionsIndex({
      topic: "sessions-index/ws-1",
      connectionId: "conn-initial",
      clientMode: "desktop-continuous",
    });
    await gateway.subscribeSessionsIndex({
      topic: "sessions-index/ws-1",
      connectionId: "conn-failed",
      clientMode: "desktop-continuous",
      legacyTaskIds: ["legacy-1"],
    });

    const recovered = await gateway.subscribeSessionsIndex({
      topic: "sessions-index/ws-1",
      connectionId: "conn-recovered",
      clientMode: "desktop-continuous",
      legacyTaskIds: ["legacy-1"],
    });

    expect(allowlistAttempts).toBe(2);
    if (recovered.initialFrame?.payload.kind === "snapshot") {
      expect(recovered.initialFrame.payload.snapshot.sessions).toEqual([
        expect.objectContaining({ sessionId: "legacy-1" }),
      ]);
    } else {
      throw new Error("Expected recovered sessions-index snapshot");
    }
  });

  it("The same workspace concurrent initialization is executed in order, and the snapshot after migration will not be won by an earlier empty seed.", async () => {
    let releaseFirst!: (summaries: SessionSummary[]) => void;
    let secondLoadStarted = false;
    let loadCount = 0;
    const stub: Stub = {
      frames: [],
      sessions: new Set(),
      sessionWorkspace: new Map(),
      stored: [],
      loadStored: () => {
        loadCount += 1;
        if (loadCount === 1) {
          return new Promise<SessionSummary[]>((resolve) => {
            releaseFirst = resolve;
          });
        }
        secondLoadStarted = true;
        return [storedSummary("legacy-1")];
      },
    };
    const gateway = makeGateway(stub, { withIndexHooks: true });

    const first = gateway.subscribeSessionsIndex({
      topic: "sessions-index/ws-1",
      connectionId: "conn-first",
      clientMode: "desktop-continuous",
    });
    const second = gateway.subscribeSessionsIndex({
      topic: "sessions-index/ws-1",
      connectionId: "conn-second",
      clientMode: "desktop-continuous",
      legacyTaskIds: ["legacy-1"],
    });
    expect(secondLoadStarted).toBe(false);

    releaseFirst([]);
    await first;
    const migrated = await second;

    expect(secondLoadStarted).toBe(true);
    if (migrated.initialFrame?.payload.kind === "snapshot") {
      expect(migrated.initialFrame.payload.snapshot.sessions).toEqual([
        expect.objectContaining({ sessionId: "legacy-1" }),
      ]);
    } else {
      throw new Error("Expected migrated sessions-index snapshot");
    }
  });

  it("dispose when asynchronous cold seed is not completed: publisher must not be re-registered or subscription completed after destruction", async () => {
    let releaseLoad!: (summaries: SessionSummary[]) => void;
    const stub: Stub = {
      frames: [],
      sessions: new Set(),
      sessionWorkspace: new Map(),
      stored: [],
      loadStored: () =>
        new Promise<SessionSummary[]>((resolve) => {
          releaseLoad = resolve;
        }),
    };
    const gateway = makeGateway(stub, { withIndexHooks: true });
    const subscribing = gateway.subscribeSessionsIndex({
      topic: "sessions-index/ws-1",
      connectionId: "conn-disposed",
      clientMode: "desktop-continuous",
    });

    gateway.dispose();
    releaseLoad([storedSummary("late-session")]);

    await expect(subscribing).rejects.toThrow("fault.gateway.disposed");
    const publishers = (
      gateway as unknown as {
        indexPublishers: { get(workspaceId: string): unknown };
      }
    ).indexPublishers;
    expect(publishers.get("ws-1")).toBeUndefined();
    expect(indexFrames(stub)).toEqual([]);
  });

  it("Draft (the first deferred is not issued) is not included in the list: skip the seed + skip the ingest, and then enter the list after promotion", async () => {
    const stub: Stub = {
      frames: [],
      sessions: new Set(["draft-1"]),
      sessionWorkspace: new Map([["draft-1", "ws-1"]]),
      stored: [],
      drafts: new Set(["draft-1"]),
    };
    const gateway = makeGateway(stub, { withIndexHooks: true });
    gateway.ingest(
      "draft-1",
      event("draft-1", 1, SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      }),
    );
    // Subscription torrent: draft does not appear in snapshot.
    const res = await gateway.subscribeSessionsIndex({
      topic: "sessions-index/ws-1",
      connectionId: "conn-1",
      clientMode: "desktop-continuous",
    });
    if (res.initialFrame?.payload.kind === "snapshot") {
      expect(res.initialFrame.payload.snapshot.sessions).toEqual([]);
    }
    // Events during draft also produce list frames.
    const framesBefore = indexFrames(stub).length;
    gateway.ingest(
      "draft-1",
      event("draft-1", 2, SessionEventType.SessionTitleUpdated, {
        previousTitle: "",
        source: "custom",
        title: "draft-stage title",
      }),
    );
    expect(indexFrames(stub).length).toBe(framesBefore);
    // After the persistence is raised for the first time (the draft flag disappears), the event driver is enqueued.
    stub.drafts?.delete("draft-1");
    gateway.ingest(
      "draft-1",
      event("draft-1", 3, SessionEventType.SessionTitleUpdated, {
        previousTitle: "draft-stage title",
        source: "custom",
        title: "promoted",
      }),
    );
    const upserts = indexFrames(stub).filter(
      (f) =>
        f.payload.kind === "deltas" &&
        f.payload.deltas.some(
          (d) => d.op === "session.upserted" && d.session.sessionId === "draft-1",
        ),
    );
    expect(upserts.length).toBeGreaterThan(0);
  });

  it("Fork transient publisher will also publish visible summary if there are no subsequent events after hydration.", async () => {
    const childId = "fork-child";
    const persistedEvents = [
      event(childId, 1, SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      }),
      event(
        childId,
        2,
        SessionEventType.TurnStarted,
        { turnNumber: 1, input: "inherited question" },
        "turn-1",
      ),
      event(
        childId,
        3,
        SessionEventType.ModelStreaming,
        { kind: "text_delta", delta: "inherited answer", done: false },
        "turn-1",
      ),
      event(
        childId,
        4,
        SessionEventType.TurnComplete,
        {
          response: "inherited answer",
          tokenCount: 1,
          toolCallCount: 0,
          duration: 1,
          resultType: "success",
        },
        "turn-1",
      ),
    ];
    const stub: Stub = {
      frames: [],
      sessions: new Set([childId]),
      sessionWorkspace: new Map([[childId, "ws-1"]]),
      stored: [],
      loadPersistedEvents: async () => ({
        events: persistedEvents,
        synthesized: true,
        sourceEventSeq: persistedEvents.length,
      }),
    };
    const gateway = makeGateway(stub, { withIndexHooks: true });

    // fork resume first creates a transient publisher with only SessionCreated; at this time, the list baseline is draft.
    gateway.ingest(
      childId,
      event(childId, 1, SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      }),
    );
    const indexSubscription = await gateway.subscribeSessionsIndex({
      topic: "sessions-index/ws-1",
      connectionId: "index-conn",
      clientMode: "desktop-continuous",
    });
    expect(indexSubscription.initialFrame?.payload).toMatchObject({
      kind: "snapshot",
      snapshot: {
        sessions: [expect.objectContaining({ sessionId: childId, phase: "draft" })],
      },
    });

    const framesBeforeHydration = indexFrames(stub).length;
    await gateway.subscribe({
      topic: `conversation/${childId}`,
      connectionId: "conversation-conn",
      clientMode: "desktop-continuous",
    });

    const emitted = indexFrames(stub).slice(framesBeforeHydration);
    expect(emitted).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          subscriptionId: indexSubscription.ack.subscriptionId,
          payload: {
            kind: "deltas",
            deltas: [
              expect.objectContaining({
                op: "session.upserted",
                session: expect.objectContaining({
                  sessionId: childId,
                  phase: "completedSuccess",
                }),
              }),
            ],
          },
        }),
      ]),
    );
  });

  it("ingest non-streaming event → list subscriber receives upserted incremental frame", async () => {
    const stub: Stub = {
      frames: [],
      sessions: new Set(["live-1"]),
      sessionWorkspace: new Map([["live-1", "ws-1"]]),
      stored: [],
    };
    const gateway = makeGateway(stub, { withIndexHooks: true });
    gateway.ingest(
      "live-1",
      event("live-1", 1, SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      }),
    );
    await gateway.subscribeSessionsIndex({
      topic: "sessions-index/ws-1",
      connectionId: "conn-1",
      clientMode: "desktop-continuous",
    });
    const before = indexFrames(stub).length;
    // Title changes (non-streaming) → should produce upserted
    gateway.ingest(
      "live-1",
      event("live-1", 2, SessionEventType.SessionTitleUpdated, {
        previousTitle: "",
        source: "custom",
        title: "new title",
      }),
    );
    const emitted = indexFrames(stub).slice(before);
    const deltaFrame = emitted.find((f) => f.payload.kind === "deltas");
    expect(deltaFrame).toBeDefined();
    if (deltaFrame?.payload.kind === "deltas") {
      expect(deltaFrame.payload.deltas[0]).toMatchObject({
        op: "session.upserted",
      });
    }
  });

  it("ModelStreaming high frequency increment does not trigger list frame", async () => {
    const stub: Stub = {
      frames: [],
      sessions: new Set(["live-1"]),
      sessionWorkspace: new Map([["live-1", "ws-1"]]),
      stored: [],
    };
    const gateway = makeGateway(stub, { withIndexHooks: true });
    gateway.ingest(
      "live-1",
      event("live-1", 1, SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      }),
    );
    await gateway.subscribeSessionsIndex({
      topic: "sessions-index/ws-1",
      connectionId: "conn-1",
      clientMode: "desktop-continuous",
    });
    const before = indexFrames(stub).length;
    gateway.ingest(
      "live-1",
      event("live-1", 2, SessionEventType.TurnStarted, { turnNumber: 1, input: "hi" }, "t1"),
    );
    gateway.ingest(
      "live-1",
      event(
        "live-1",
        3,
        SessionEventType.ModelStreaming,
        { kind: "text_start", delta: "", done: false },
        "t1",
      ),
    );
    gateway.ingest(
      "live-1",
      event(
        "live-1",
        4,
        SessionEventType.ModelStreaming,
        { kind: "text_delta", delta: "abc", done: false },
        "t1",
      ),
    );
    const emitted = indexFrames(stub).slice(before);
    // TurnStarted triggers one frame (phase→running), and the two ModelStreaming no longer triggers
    expect(emitted.length).toBe(1);
  });

  it("Closing the running instance does not send a deletion event, and the list still retains the persistent session.", async () => {
    const stub: Stub = {
      frames: [],
      sessions: new Set(["live-1"]),
      sessionWorkspace: new Map([["live-1", "ws-1"]]),
      stored: [],
    };
    const gateway = makeGateway(stub, { withIndexHooks: true });
    gateway.ingest(
      "live-1",
      event("live-1", 1, SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      }),
    );
    await gateway.subscribeSessionsIndex({
      topic: "sessions-index/ws-1",
      connectionId: "conn-1",
      clientMode: "desktop-continuous",
    });
    const before = indexFrames(stub).length;
    gateway.disposeSession("live-1");
    expect(indexFrames(stub).slice(before)).toEqual([]);
    const next = await gateway.subscribeSessionsIndex({
      topic: "sessions-index/ws-1",
      connectionId: "conn-2",
      clientMode: "web-remote-replayable",
    });
    expect(next.initialFrame?.payload).toMatchObject({
      kind: "snapshot",
      snapshot: { sessions: [expect.objectContaining({ sessionId: "live-1" })] },
    });
  });

  it("disposeSession → session.removed incremental frame", async () => {
    const stub: Stub = {
      frames: [],
      sessions: new Set(["live-1"]),
      sessionWorkspace: new Map([["live-1", "ws-1"]]),
      stored: [],
    };
    const gateway = makeGateway(stub, { withIndexHooks: true });
    gateway.ingest(
      "live-1",
      event("live-1", 1, SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      }),
    );
    await gateway.subscribeSessionsIndex({
      topic: "sessions-index/ws-1",
      connectionId: "conn-1",
      clientMode: "desktop-continuous",
    });
    const before = indexFrames(stub).length;
    gateway.disposeSession("live-1", { deleted: true });
    const emitted = indexFrames(stub).slice(before);
    const removed = emitted.find(
      (f) =>
        f.payload.kind === "deltas" && f.payload.deltas.some((d) => d.op === "session.removed"),
    );
    expect(removed).toBeDefined();
  });

  it("When there are no subscribers, disposeSession will still remove the index projection, and resubscribing to the snapshot will not revive it.", async () => {
    const stub: Stub = {
      frames: [],
      sessions: new Set(["live-1"]),
      sessionWorkspace: new Map([["live-1", "ws-1"]]),
      stored: [],
    };
    const gateway = makeGateway(stub, { withIndexHooks: true });
    gateway.ingest(
      "live-1",
      event("live-1", 1, SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      }),
    );
    const first = await gateway.subscribeSessionsIndex({
      topic: "sessions-index/ws-1",
      connectionId: "conn-1",
      clientMode: "desktop-continuous",
    });
    gateway.unsubscribe({
      topic: "sessions-index/ws-1",
      subscriptionId: first.ack.subscriptionId,
      connectionId: "conn-1",
    });

    // The deletion of disposeSession must update the unsubscriber publisher; otherwise, the existing publisher will delete the deleted session.
    // Bring in the next snapshot, causing the task to be resurrected.
    gateway.disposeSession("live-1", { deleted: true });

    const second = await gateway.subscribeSessionsIndex({
      topic: "sessions-index/ws-1",
      connectionId: "conn-2",
      clientMode: "desktop-continuous",
    });
    if (second.initialFrame?.payload.kind === "snapshot") {
      expect(second.initialFrame.payload.snapshot.sessions).toEqual([]);
    } else {
      throw new Error("Expected sessions-index snapshot");
    }
  });

  it("Old host (no index hooks) → sessions-index path no-op, conversation ingest is not affected", () => {
    const stub: Stub = {
      frames: [],
      sessions: new Set(["live-1"]),
      sessionWorkspace: new Map(),
      stored: [],
    };
    const gateway = makeGateway(stub, { withIndexHooks: false });
    expect(() =>
      gateway.ingest(
        "live-1",
        event("live-1", 1, SessionEventType.SessionCreated, {
          mode: "default",
          contextWindow: 200_000,
        }),
      ),
    ).not.toThrow();
    expect(indexFrames(stub)).toHaveLength(0);
  });

  it("Ingest no longer generates list frames after unsubscribeSessionsIndex", async () => {
    const stub: Stub = {
      frames: [],
      sessions: new Set(["live-1"]),
      sessionWorkspace: new Map([["live-1", "ws-1"]]),
      stored: [],
    };
    const gateway = makeGateway(stub, { withIndexHooks: true });
    gateway.ingest(
      "live-1",
      event("live-1", 1, SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      }),
    );
    const res = await gateway.subscribeSessionsIndex({
      topic: "sessions-index/ws-1",
      connectionId: "conn-1",
      clientMode: "desktop-continuous",
    });
    gateway.unsubscribe({
      topic: "sessions-index/ws-1",
      subscriptionId: res.ack.subscriptionId,
      connectionId: "conn-1",
    });
    const before = indexFrames(stub).length;
    gateway.ingest(
      "live-1",
      event("live-1", 2, SessionEventType.SessionTitleUpdated, {
        previousTitle: "",
        source: "custom",
        title: "after unsubscribe",
      }),
    );
    expect(indexFrames(stub).length).toBe(before);
  });

  it("The window without subscribers still advances the index projection, and resubscribes to the snapshot to return to the current phase.", async () => {
    const stub: Stub = {
      frames: [],
      sessions: new Set(["live-1"]),
      sessionWorkspace: new Map([["live-1", "ws-1"]]),
      stored: [],
    };
    const gateway = makeGateway(stub, { withIndexHooks: true });
    gateway.ingest(
      "live-1",
      event("live-1", 1, SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      }),
    );
    const first = await gateway.subscribeSessionsIndex({
      topic: "sessions-index/ws-1",
      connectionId: "conn-1",
      clientMode: "desktop-continuous",
    });
    expect(first.initialFrame?.payload).toMatchObject({
      kind: "snapshot",
      snapshot: { sessions: [expect.objectContaining({ sessionId: "live-1" })] },
    });
    gateway.unsubscribe({
      topic: "sessions-index/ws-1",
      subscriptionId: first.ack.subscriptionId,
      connectionId: "conn-1",
    });

    // There is no list consumer in the unsubscribe window; before the fix, publishCurrentSummaryToIndex will directly
    // return, causing subsequent snapshots to still stay in the phase in front of the window.
    gateway.ingest(
      "live-1",
      event("live-1", 2, SessionEventType.TurnStarted, { turnNumber: 1, input: "hi" }, "t1"),
    );

    const second = await gateway.subscribeSessionsIndex({
      topic: "sessions-index/ws-1",
      connectionId: "conn-2",
      clientMode: "desktop-continuous",
    });
    expect(second.initialFrame?.payload).toMatchObject({
      kind: "snapshot",
      snapshot: {
        sessions: [expect.objectContaining({ sessionId: "live-1", phase: "running" })],
      },
    });
  });
});

describe("sessions-index reconciliation", () => {
  it("validates and delegates a bounded read without creating a conversation runtime", async () => {
    let received: unknown;
    const gateway = new ConversationV4Gateway({
      sessionExists: () => false,
      emitWireFrame: () => {},
      executeCommand: (...args) => stub.executeCommand?.(...args) ?? Promise.resolve(undefined),
      reconcileSessions: async (params) => {
        received = params;
        return {
          sessions: [
            {
              sessionId: "deleted",
              exists: true,
              deleted: true,
              title: "removed",
              titleSource: "custom",
              createdAt: 1,
              updatedAt: 2,
              lastOutcome: "error",
            },
            { sessionId: "missing", exists: false, deleted: false },
          ],
        };
      },
    });
    expect(
      await gateway.reconcileSessions({ workspaceId: "/w", sessionIds: ["deleted", "missing"] }),
    ).toMatchObject({ sessions: [{ deleted: true }, { exists: false }] });
    expect(received).toEqual({ workspaceId: "/w", sessionIds: ["deleted", "missing"] });
    await expect(
      gateway.reconcileSessions({ workspaceId: "/w", sessionIds: Array(257).fill("s") }),
    ).rejects.toThrow();
    gateway.dispose();
  });
});

// ── Fan-out throttling of workflow progress events (14-sessions-index "event fan-out rhythm")──
// On-site accident: A run issued 4000 DynamicWorkflowRunProgress messages within 8 seconds, each of which bumped
// record.updatedAt, the old implementation flushes every frame sessions-index increment → the host recalculates the task row →
// The renderer repulses three task lists based on event frequency. Throttling only changes the frame rhythm, and the final state is still delivered within a window.
describe("ConversationV4Gateway sessions-index workflow progress throttling", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** Aligned with WORKFLOW_PROGRESS_INDEX_FANOUT_MS; the test does not import constants and the window value itself is the fact under test. */
  const WINDOW_MS = 250;
  const RUN_ID = "dwfrun-1";

  function progress(
    seq: number,
    eventType: string,
    payload: Record<string, unknown>,
  ): SessionEvent {
    return event("live-1", seq, SessionEventType.DynamicWorkflowRunProgress, {
      runId: RUN_ID,
      toolCallId: "tc-1",
      sequence: seq,
      eventType,
      payload,
    });
  }

  /** Build a running run and close the window opened when building the run: the assertion starts from the silent state. */
  function setup(): { stub: Stub; gateway: ReturnType<typeof makeGateway> } {
    const stub: Stub = {
      frames: [],
      sessions: new Set(["live-1"]),
      sessionWorkspace: new Map([["live-1", "ws-1"]]),
      stored: [],
      lastActivityAt: 1000,
    };
    const gateway = makeGateway(stub, { withIndexHooks: true });
    gateway.ingest(
      "live-1",
      event("live-1", 1, SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      }),
    );
    gateway.ingest(
      "live-1",
      progress(2, "run-started", { runId: RUN_ID, caps: { maxConcurrency: 4 } }),
    );
    vi.advanceTimersByTime(WINDOW_MS);
    return { stub, gateway };
  }

  /** Simulate the record.updatedAt bump of onSessionEvent and then feed the event. */
  function ingestProgress(
    stub: Stub,
    gateway: ReturnType<typeof makeGateway>,
    seq: number,
    eventType: string,
    payload: Record<string, unknown>,
  ): void {
    stub.lastActivityAt = (stub.lastActivityAt ?? 0) + 1;
    gateway.ingest("live-1", progress(seq, eventType, payload));
  }

  function lastUpsertedSummary(stub: Stub): SessionSummary | undefined {
    for (const frame of [...indexFrames(stub)].reverse()) {
      if (frame.payload.kind !== "deltas") continue;
      for (const delta of [...frame.payload.deltas].reverse()) {
        if (delta.op === "session.upserted") return delta.session;
      }
    }
    return undefined;
  }

  async function subscribed(stub: Stub, gateway: ReturnType<typeof makeGateway>): Promise<number> {
    await gateway.subscribeSessionsIndex({
      topic: "sessions-index/ws-1",
      connectionId: "conn-1",
      clientMode: "desktop-continuous",
    });
    return indexFrames(stub).length;
  }

  it("N pieces of progress within a window only output 1 frame immediately + 1 frame at the end of the window, and the last frame of the window has the final summary", async () => {
    const { stub, gateway } = setup();
    const before = await subscribed(stub, gateway);

    for (let index = 1; index <= 6; index += 1) {
      ingestProgress(stub, gateway, 2 + index, "phase-entered", { name: `phase-${index}` });
      vi.advanceTimersByTime(10);
    }
    // Leading edge: The first one after silence arrives immediately; the remaining five are merged, and no frames are sent within the window.
    expect(indexFrames(stub).length).toBe(before + 1);
    expect(lastUpsertedSummary(stub)?.workflowActivity?.runs[0]?.currentPhase).toBe("phase-1");

    vi.advanceTimersByTime(WINDOW_MS);
    expect(indexFrames(stub).length).toBe(before + 2);
    const trailing = lastUpsertedSummary(stub);
    expect(trailing?.workflowActivity?.runs[0]?.currentPhase).toBe("phase-6");
    expect(trailing?.lastActivityAt).toBe(1006);

    // Continuous high frequency: After the window is reissued, the window continues to open, and the next window also only outputs 1 frame → the sidebar running line does not exceed 4Hz.
    for (let index = 7; index <= 12; index += 1) {
      ingestProgress(stub, gateway, 2 + index, "phase-entered", { name: `phase-${index}` });
      vi.advanceTimersByTime(10);
    }
    expect(indexFrames(stub).length).toBe(before + 2);
    vi.advanceTimersByTime(WINDOW_MS);
    expect(indexFrames(stub).length).toBe(before + 3);
    expect(lastUpsertedSummary(stub)?.workflowActivity?.runs[0]?.currentPhase).toBe("phase-12");
  });

  it("Non-progress events within the window send frames immediately and meet/cancel the pending last frame of the window.", async () => {
    const { stub, gateway } = setup();
    const before = await subscribed(stub, gateway);

    ingestProgress(stub, gateway, 3, "phase-entered", { name: "phase-1" });
    vi.advanceTimersByTime(10);
    ingestProgress(stub, gateway, 4, "phase-entered", { name: "phase-2" });
    vi.advanceTimersByTime(10);
    expect(indexFrames(stub).length).toBe(before + 1);

    stub.lastActivityAt = (stub.lastActivityAt ?? 0) + 1;
    gateway.ingest(
      "live-1",
      event("live-1", 5, SessionEventType.SessionTitleUpdated, {
        previousTitle: "",
        source: "custom",
        title: "rename within the window",
      }),
    );
    // Non-progress events are still published immediately, and the progress of the merge within the window is taken along with it.
    expect(indexFrames(stub).length).toBe(before + 2);
    const immediate = lastUpsertedSummary(stub);
    expect(immediate?.title).toBe("rename within the window");
    expect(immediate?.workflowActivity?.runs[0]?.currentPhase).toBe("phase-2");

    // The last frame of the window to be sent has been satisfied by it: no more empty increments will be added after the window is completed.
    vi.advanceTimersByTime(WINDOW_MS * 2);
    expect(indexFrames(stub).length).toBe(before + 2);
  });

  it("dispose clears the window timer: no more frames will be sent, and no process will be held up.", async () => {
    const { stub, gateway } = setup();
    const before = await subscribed(stub, gateway);

    ingestProgress(stub, gateway, 3, "phase-entered", { name: "phase-1" });
    ingestProgress(stub, gateway, 4, "phase-entered", { name: "phase-2" });
    expect(indexFrames(stub).length).toBe(before + 1);

    gateway.dispose();
    vi.advanceTimersByTime(10_000);
    expect(indexFrames(stub).length).toBe(before + 1);
    // The gateway's own timers (attachment prune, flush, fan-out window) must be exhausted.
    expect(vi.getTimerCount()).toBe(0);
  });

  it("run-settled within a window delivers the final state within a window", async () => {
    const { stub, gateway } = setup();
    const before = await subscribed(stub, gateway);

    ingestProgress(stub, gateway, 3, "phase-entered", { name: "phase-1" });
    vi.advanceTimersByTime(10);
    ingestProgress(stub, gateway, 4, "run-settled", { status: "completed" });
    // The final state is also merged within the window, so the list still stops at the leading frame.
    expect(indexFrames(stub).length).toBe(before + 1);
    expect(lastUpsertedSummary(stub)?.workflowActivity?.runs[0]?.status).toBe("running");

    vi.advanceTimersByTime(WINDOW_MS);
    expect(indexFrames(stub).length).toBe(before + 2);
    expect(lastUpsertedSummary(stub)?.workflowActivity?.runs[0]?.status).toBe("completed");
  });
});
