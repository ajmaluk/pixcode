// Cold playback seam of dwf run (docs/dynamic-workflow/presentation.md):
// When the parent session is cold materialized, the progress load handed over by `app.replayDynamicWorkflowRuns` is cast into DynamicWorkflowRunProgress
// Session events, prepended to memory events, fall into the same reducer after an existing cold merge (memory-only authority)
// `workflowRuns`——The run in the snapshot obtained by the subscription after restarting is the same as before restarting.
//
// Coverage:
//   1. The parent session directly hits the record: the playback payload is projected, and the existing runId in the memory is handed over to the CLI for elimination;
//   2. The child session falls back to the parent record via parentID: **not** reseeded (journal creates the key according to the parent session);
//   3. Replay error: only record the log, and the cold open will be completed as usual.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createInMemorySessionEventStore, createSqliteSessionStore } from "@pixcode/adapters/storage";
import { conversationTopic, type WorkflowRunsState } from "@pixcode/shared/pixcode-protocol-v4";
import type {
  DynamicWorkflowRunProgressPayload,
  EventId,
  MessageId,
  ModelId,
  ModelProviderId,
  MessagePart,
  ProjectId,
  SessionEvent,
  SessionEventStorePort,
  SessionId,
  TraceId,
} from "@pixcode/contracts";
import { SessionEventType } from "@pixcode/contracts";
import { createConversationV4Gateway } from "../src/pixcode-protocol/v4-bridge.js";
import type {
  PixCodeProtocolAgentServerContext,
  PixCodeProtocolSessionRecord,
} from "../src/pixcode-protocol/server-types.js";

type TestSessionStore = Awaited<ReturnType<typeof createSqliteSessionStore>>;

const WORKSPACE_PATH = "/tmp/pixcode-workflow-cold-replay";
const PARENT_SESSION_ID = "sess_parent_replay" as SessionId;
const CHILD_SESSION_ID = "sess_actor_replay" as SessionId;

function progress(
  runId: string,
  sequence: number,
  eventType: string,
  payload: Record<string, unknown> = {},
): DynamicWorkflowRunProgressPayload {
  return { runId, toolCallId: `call-${runId}`, sequence, eventType, payload };
}

/** A run payload played back from the journal: started → an ask settled → usage → settle. */
function replayedRun(
  runId: string,
  status: "completed" | "stopped",
): DynamicWorkflowRunProgressPayload[] {
  return [
    progress(runId, 0, "run-started", { caps: { maxConcurrency: 4 } }),
    progress(runId, 1, "actor-created", {
      actor: { siteId: "actor#1", ordinal: 1 },
      name: "worker",
    }),
    progress(runId, 2, "node-queued", {
      instance: { siteId: "ask#1", ordinal: 1 },
      kind: "ask",
      actor: { siteId: "actor#1", ordinal: 1 },
    }),
    progress(runId, 3, "node-settled", {
      instance: { siteId: "ask#1", ordinal: 1 },
      outcome: "ok",
    }),
    progress(runId, 4, "usage-updated", { spentTokens: 4200 }),
    progress(runId, 5, "run-settled", {
      status,
      ...(status === "stopped" ? { stopReason: "user", resumable: true } : {}),
    }),
  ];
}

function memoryProgressEvent(
  sessionId: SessionId,
  seq: number,
  payload: DynamicWorkflowRunProgressPayload,
): SessionEvent {
  return {
    id: `${sessionId}-event-${seq}` as EventId,
    sessionId,
    type: SessionEventType.DynamicWorkflowRunProgress,
    timestamp: new Date(1_700_000_000_000 + seq * 1000),
    traceId: "trace-replay" as TraceId,
    sequenceNumber: seq,
    payload,
  } as SessionEvent;
}

function makeRecord(
  eventStore: SessionEventStorePort,
  replay?: (input: {
    excludeRunIds: ReadonlySet<string>;
  }) => Promise<DynamicWorkflowRunProgressPayload[]>,
): PixCodeProtocolSessionRecord {
  return {
    app: {
      readToolResultArtifact: async () => ({ content: "" }),
      ...(replay === undefined ? {} : { replayDynamicWorkflowRuns: replay }),
      runtime: {
        getSessionModelSelection: () => ({ providerId: "glm", modelId: "glm-4-air" }),
        // readSessionContextUsage (synchronized read capacity seed in loadPersistedEvents since staging 6d4c3cc571) to read
        // projection.contextWindow / contextUsed; just give a minimum projection, and the subagent projection is empty.
        getProjection: async () => ({ contextUsed: 0, contextWindow: 200_000 }) as never,
      },
      sessionId: PARENT_SESSION_ID,
    },
    createdAt: 0,
    eventStore,
    persistence: "immediate",
    stateRevision: 1,
    updatedAt: 0,
    workspace: { workspaceKey: `local:${WORKSPACE_PATH}`, workspacePath: WORKSPACE_PATH },
  } as unknown as PixCodeProtocolSessionRecord;
}

function makeContext(input: {
  sessions: Map<string, PixCodeProtocolSessionRecord>;
  store: TestSessionStore;
  warnings: string[];
}): PixCodeProtocolAgentServerContext {
  return {
    appRuntimePreferences: {
      askUserQuestionAutoResolutionEnabled: false,
      modelIoFullRetentionEnabled: false,
    },
    deps: { sessionStore: input.store },
    logger: {
      debug: () => {},
      error: () => {},
      info: () => {},
      warn: (message: string, context?: Record<string, unknown>) => {
        input.warnings.push(`${message} ${JSON.stringify(context ?? {})}`);
      },
    },
    notify: () => {},
    requestClient: async () => {
      throw new Error("cold replay test does not issue reverse requests");
    },
    sessions: input.sessions,
    v4Interactions: { resolve: () => false },
    workspaceModelCatalogs: new Map(),
  } as unknown as PixCodeProtocolAgentServerContext;
}

async function subscribeWorkflowRuns(
  gateway: ReturnType<typeof createConversationV4Gateway>,
  sessionId: string,
): Promise<WorkflowRunsState | undefined> {
  const result = await gateway.subscribe({
    topic: conversationTopic(sessionId),
    connectionId: `conn-${sessionId}`,
    clientMode: "desktop-continuous",
  });
  const payload = result.initialFrame?.payload;
  if (payload?.kind !== "snapshot") throw new Error("Expected snapshot initial frame");
  return payload.snapshot.workflowRuns;
}

describe("v4 cold materialization · cold playback of dwf run", () => {
  let tempRoot: string;
  let store: TestSessionStore;
  let warnings: string[];

  beforeEach(async () => {
    tempRoot = await mkdtemp(join(tmpdir(), "pixcode-workflow-cold-replay-"));
    store = await createSqliteSessionStore({ dbPath: join(tempRoot, "sessions.db") });
    warnings = [];
  });

  afterEach(async () => {
    store.close();
    await rm(tempRoot, { force: true, recursive: true });
  });

  async function createSessionRow(sessionId: SessionId, parentId?: SessionId): Promise<void> {
    await store.createSession({
      id: sessionId,
      ...(parentId ? { parentID: parentId } : {}),
      projectID: "project_cold_replay" as ProjectId,
      slug: `slug-${sessionId}`,
      directory: WORKSPACE_PATH,
      path: WORKSPACE_PATH,
      title: `session ${sessionId}`,
      version: "test-version",
      time: { created: 1, updated: 4 },
    });
  }

  it("Parent session: The playback payload falls into workflowRuns via the same reducer; the existing runId in memory is given to the CLI for elimination", async () => {
    await createSessionRow(PARENT_SESSION_ID);
    const eventStore = createInMemorySessionEventStore();
    // This process has received an event from dwfrun-live (warm materialization): it must appear in the exclusion set and not be overwritten by playback.
    const liveEvents = replayedRun("dwfrun-live", "completed").slice(0, 2);
    let seq = 0;
    for (const payload of liveEvents) {
      seq += 1;
      await eventStore.append(memoryProgressEvent(PARENT_SESSION_ID, seq, payload));
    }
    const excludeSeen: string[][] = [];
    const record = makeRecord(eventStore, async ({ excludeRunIds }) => {
      excludeSeen.push([...excludeRunIds]);
      return [...replayedRun("dwfrun-old", "stopped"), ...replayedRun("dwfrun-done", "completed")];
    });
    const sessions = new Map<string, PixCodeProtocolSessionRecord>([[PARENT_SESSION_ID, record]]);
    const context = makeContext({ sessions, store, warnings });
    const gateway = createConversationV4Gateway(context);
    context.v4Gateway = gateway;

    const workflowRuns = await subscribeWorkflowRuns(gateway, PARENT_SESSION_ID);

    expect(excludeSeen).toEqual([["dwfrun-live"]]);
    const byId = new Map(workflowRuns?.runs.map((run) => [run.runId, run]));
    // The run played back is the same shape as the live reduction: status, number of steps, usage, and resumable bits.
    expect(byId.get("dwfrun-old")).toMatchObject({
      status: "stopped",
      stopReason: "user",
      resumable: true,
      toolCallId: "call-dwfrun-old",
      usage: { spentTokens: 4200, nodesUsed: 0 },
    });
    expect(byId.get("dwfrun-old")?.nodes).toHaveLength(1);
    expect(byId.get("dwfrun-old")?.actors).toHaveLength(1);
    expect(byId.get("dwfrun-done")).toMatchObject({ status: "completed" });
    expect(byId.get("dwfrun-done")?.resumable).toBeUndefined();
    // Playback is in the front and memory events are in the back: live run is still the reduced form of memory events (running, only actors).
    expect(byId.get("dwfrun-live")).toMatchObject({ status: "running" });
    expect([...byId.keys()]).toEqual(["dwfrun-old", "dwfrun-done", "dwfrun-live"]);
    expect(warnings.some((line) => line.includes("dynamic workflow replay failed"))).toBe(false);
  });

  it("The complete history seed is not limited to eight previews and retains the updated live run status.", async () => {
    await createSessionRow(PARENT_SESSION_ID);
    const eventStore = createInMemorySessionEventStore();
    const record = makeRecord(eventStore, async () => replayedRun("recent", "completed"));
    record.app.getWorkflowActivityHistory = async () => ({
      runs: Array.from({ length: 10 }, (_, i) => ({
        runId: `old-${i}`,
        status: "completed",
        sequence: 20,
      })),
      childSessionIds: [],
    });
    const context = makeContext({
      sessions: new Map([[PARENT_SESSION_ID, record]]),
      store,
      warnings,
    });
    const gateway = createConversationV4Gateway(context);
    context.v4Gateway = gateway;
    const result = await gateway.subscribe({
      topic: conversationTopic(PARENT_SESSION_ID),
      connectionId: "complete-history",
      clientMode: "desktop-continuous",
    });
    const payload = result.initialFrame?.payload;
    if (payload?.kind !== "snapshot") throw new Error("Expected snapshot");
    expect(payload.snapshot.workflowRuns?.runs).toHaveLength(1);
    expect(payload.snapshot.completedActivityCount).toBe(11);
  });

  it.each(["desktop-continuous", "web-remote-replayable"] as const)(
    "a full-count read failure keeps available history, live events, and unknown counts, and records a warning (%s)",
    async (clientMode) => {
      await createSessionRow(PARENT_SESSION_ID);
      const eventStore = createInMemorySessionEventStore();
      const messageId = "persisted-user" as MessageId;
      await store.saveMessage({
        id: messageId,
        sessionID: PARENT_SESSION_ID,
        role: "user",
        time: { created: 1 },
        agent: "pixcode-agent",
        tools: {},
        model: { providerID: "glm" as ModelProviderId, modelID: "glm-4-air" as ModelId },
      });
      await store.savePart({
        id: "persisted-text" as MessagePart["id"],
        sessionID: PARENT_SESSION_ID,
        messageID: messageId,
        type: "text",
        text: "retained history message",
        time: { start: 1, end: 1 },
      });
      const record = makeRecord(eventStore, async () => replayedRun("history", "completed"));
      record.app.getWorkflowActivityHistory = async () => {
        for (const [index, payload] of replayedRun("live-tail", "completed").entries()) {
          const event = memoryProgressEvent(PARENT_SESSION_ID, index + 1, payload);
          await eventStore.append(event);
          gateway.ingest(PARENT_SESSION_ID, event);
        }
        throw new Error("injected activity summary failure");
      };
      const context = makeContext({
        sessions: new Map([[PARENT_SESSION_ID, record]]),
        store,
        warnings,
      });
      const gateway = createConversationV4Gateway(context);
      context.v4Gateway = gateway;
      const result = await gateway.subscribe({
        topic: conversationTopic(PARENT_SESSION_ID),
        connectionId: "summary-failure",
        clientMode,
        historyFirst: true,
      });
      const payload = result.initialFrame?.payload;
      if (payload?.kind !== "snapshot") throw new Error("Expected snapshot");
      expect(payload.snapshot.workflowRuns?.runs.map((run) => run.runId)).toEqual([
        "history",
        "live-tail",
      ]);
      expect(payload.snapshot.completedActivityCount).toBeNull();
      expect(JSON.stringify(payload.snapshot.rows)).toContain("retained history message");
      expect(
        warnings.some(
          (line) =>
            line.includes("activity history read failed") && line.includes(PARENT_SESSION_ID),
        ),
      ).toBe(true);
    },
  );

  it("The child session falls back to the parent record via parentID: no reseeding", async () => {
    await createSessionRow(PARENT_SESSION_ID);
    await createSessionRow(CHILD_SESSION_ID, PARENT_SESSION_ID);
    const eventStore = createInMemorySessionEventStore();
    let replayCalls = 0;
    const record = makeRecord(eventStore, async () => {
      replayCalls += 1;
      return replayedRun("dwfrun-old", "completed");
    });
    const sessions = new Map<string, PixCodeProtocolSessionRecord>([[PARENT_SESSION_ID, record]]);
    const context = makeContext({ sessions, store, warnings });
    const gateway = createConversationV4Gateway(context);
    context.v4Gateway = gateway;

    // Production form (same as v4-detached-child-hydration): the child session does not have its own record, and the event is based on the child sessionId
    // It is archived into the parent event store and routed to the detached live channel of the gateway via the sink of the parent record.
    let seq = 0;
    for (const [type, payload, turnId] of [
      [SessionEventType.SessionCreated, { mode: "build", contextWindow: 200_000 }, undefined],
      [SessionEventType.TurnStarted, { turnNumber: 1, input: "actor question" }, "actor-turn-live"],
    ] as const) {
      seq += 1;
      const event = {
        id: `${CHILD_SESSION_ID}-event-${seq}` as EventId,
        sessionId: CHILD_SESSION_ID,
        ...(turnId === undefined ? {} : { turnId }),
        type,
        timestamp: new Date(1_700_000_000_000 + seq * 1000),
        traceId: "trace-replay" as TraceId,
        sequenceNumber: seq,
        payload,
      } as SessionEvent;
      await eventStore.append(event);
      gateway.ingestDetachedLiveSession(CHILD_SESSION_ID, event);
    }

    const workflowRuns = await subscribeWorkflowRuns(gateway, CHILD_SESSION_ID);

    expect(replayCalls).toBe(0);
    expect(workflowRuns?.runs ?? []).toEqual([]);
  });

  it("Playback throws an error: note warn, cold open is completed as usual, projection is empty instead of failure", async () => {
    await createSessionRow(PARENT_SESSION_ID);
    const eventStore = createInMemorySessionEventStore();
    const record = makeRecord(eventStore, async () => {
      throw new Error("journal exploded");
    });
    const sessions = new Map<string, PixCodeProtocolSessionRecord>([[PARENT_SESSION_ID, record]]);
    const context = makeContext({ sessions, store, warnings });
    const gateway = createConversationV4Gateway(context);
    context.v4Gateway = gateway;

    const workflowRuns = await subscribeWorkflowRuns(gateway, PARENT_SESSION_ID);

    expect(workflowRuns?.runs ?? []).toEqual([]);
    expect(
      warnings.some((line) => line.includes("v4 hydrate dynamic workflow replay failed")),
    ).toBe(true);
  });
});
