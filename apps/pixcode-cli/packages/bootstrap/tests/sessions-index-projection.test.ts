// SessionsIndexProjection / SessionsIndexPublisher Gold Test (M5 ①, 14-sessions-index):
// Multi-session ConversationSnapshot → SessionSummary derived + upsert/remove delta + conflation + frame accounting.
import { describe, expect, it } from "vitest";
import type {
  EventId,
  SessionEvent,
  SessionEventType as SessionEventTypeUnion,
  SessionId,
  TraceId,
  TurnId,
} from "@pixcode/contracts";
import { SessionEventType } from "@pixcode/contracts";
import {
  sessionsIndexSnapshotSchema,
  sessionsIndexTopicFrameSchema,
} from "@pixcode/shared/pixcode-protocol-v4";
import { ProductProjection } from "../src/pixcode-protocol-v4/index.js";
import {
  SessionsIndexProjection,
  deriveSessionSummary,
} from "../src/pixcode-protocol-v4/sessions-index-projection.js";
import { SessionsIndexPublisher } from "../src/pixcode-protocol-v4/sessions-index-publisher.js";

function buildEvents(
  sessionId: string,
  build: (push: (type: SessionEventTypeUnion, payload: unknown, turnId?: string) => void) => void,
): SessionEvent[] {
  const events: SessionEvent[] = [];
  let seq = 0;
  build((type, payload, turnId) => {
    seq += 1;
    events.push({
      id: `event-${sessionId}-${seq}` as EventId,
      sessionId: sessionId as SessionId,
      turnId: turnId as TurnId | undefined,
      type,
      timestamp: new Date(1_700_000_000_000 + seq * 1000),
      traceId: "trace-1" as TraceId,
      sequenceNumber: seq,
      payload,
    });
  });
  return events;
}

function projectionFor(sessionId: string, events: SessionEvent[]): ProductProjection {
  const projection = new ProductProjection(sessionId, "epoch-1");
  for (const event of events) projection.applyEvent(event);
  return projection;
}

describe("SessionsIndexProjection Gold Test (L1)", () => {
  it("Cropping the text does not change the persistent lastOutcome, and the real-time phase does not deduce the historical results.", () => {
    const snapshot = projectionFor("s1", []).getSnapshot();
    const summary = deriveSessionSummary(snapshot, {
      workspaceId: "/repo",
      createdAt: 1,
      lastActivityAt: 2,
      lastOutcome: "error",
    });
    expect(summary.lastOutcome).toBe("error");
    expect(summary.phase).toBe("draft");
  });

  it("Derived: title/phase/goal/hasBackgroundWork/preview gets the value from the session snapshot", () => {
    const events = buildEvents("s1", (push) => {
      push(SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      });
      push(SessionEventType.SessionTitleUpdated, {
        previousTitle: "",
        source: "custom",
        title: "my session",
      });
      push(SessionEventType.TurnStarted, { turnNumber: 1, input: "hi", inputId: "query-1" }, "t1");
      push(
        SessionEventType.ModelStreaming,
        { kind: "text_start", delta: "", done: false, assistantMessageId: "m1" },
        "t1",
      );
      push(
        SessionEventType.ModelStreaming,
        {
          kind: "text_delta",
          delta: "hello world",
          done: false,
          assistantMessageId: "m1",
        },
        "t1",
      );
      push(SessionEventType.ModelStreaming, { kind: "text_end", delta: "", done: false }, "t1");
      push(
        SessionEventType.TurnComplete,
        {
          response: "",
          tokenCount: 0,
          toolCallCount: 0,
          duration: 0,
          resultType: "success",
          historyRoundCount: 2,
        },
        "t1",
      );
    });
    const snapshot = projectionFor("s1", events).getSnapshot();
    const summary = deriveSessionSummary(snapshot, {
      workspaceId: "ws-1",
      createdAt: 1000,
      lastActivityAt: 2000,
      lastOutcome: "completed",
    });
    expect(summary.sessionId).toBe("s1");
    expect(summary.workspaceId).toBe("ws-1");
    expect(summary.title).toBe("my session");
    expect(summary.titleSource).toBe("custom");
    expect(summary.phase).toBe("completedSuccess");
    expect(summary.lastOutcome).toBe("completed");
    // control.sessionEnded is set to phase!=="error" by onTurnComplete (M2 has existing semantics, summary is transmitted faithfully).
    expect(summary.sessionEnded).toBe(true);
    expect(summary.hasBackgroundWork).toBe(false);
    expect(summary.lastAssistantPreview).toContain("hello world");
    expect(summary.createdAt).toBe(1000);
    expect(summary.lastActivityAt).toBe(2000);
  });

  it("hasCompactWork: only tracks the active state of compact and outputs upsert at the beginning and end", () => {
    const events = buildEvents("s-compact", (push) => {
      push(SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      });
      push(SessionEventType.TurnStarted, { turnNumber: 1, input: "hi", inputId: "query-1" }, "t1");
      push(
        SessionEventType.TurnComplete,
        {
          response: "done",
          tokenCount: 0,
          toolCallCount: 0,
          duration: 0,
          resultType: "success",
          historyRoundCount: 1,
        },
        "t1",
      );
    });
    const projection = projectionFor("s-compact", events);
    const index = new SessionsIndexProjection("ws-1", "epoch-1");
    const extra = { createdAt: 1, lastActivityAt: 2 };
    expect(index.upsertFromConversation(projection.getSnapshot(), extra)[0]).toMatchObject({
      op: "session.upserted",
      session: { hasCompactWork: false },
    });

    const [started] = buildEvents("s-compact", (push) =>
      push(SessionEventType.CompactStarted, {
        operationId: "op-1",
        messageId: "msg-1",
        status: "started",
        trigger: "manual",
        display: "separator",
      }),
    );
    projection.applyEvent(started!);
    expect(index.upsertFromConversation(projection.getSnapshot(), extra)[0]).toMatchObject({
      op: "session.upserted",
      session: { hasCompactWork: true },
    });

    const [completed] = buildEvents("s-compact", (push) =>
      push(SessionEventType.CompactCompleted, {
        operationId: "op-1",
        messageId: "msg-1",
        status: "completed",
        trigger: "manual",
        display: "separator",
        preCompactTokenCount: 800,
        postCompactTokenCount: 300,
      }),
    );
    projection.applyEvent(completed!);
    expect(index.upsertFromConversation(projection.getSnapshot(), extra)[0]).toMatchObject({
      op: "session.upserted",
      session: { hasCompactWork: false },
    });

    const base = projection.getSnapshot();
    const otherActiveWork = {
      ...base,
      control: {
        ...base.control,
        activeWorks: [{ kind: "goalVerifier" as const, startedAt: 1 }],
      },
    };
    expect(deriveSessionSummary(otherActiveWork, {
      workspaceId: "ws-1",
      createdAt: 1,
      lastActivityAt: 2,
    })).toMatchObject({ hasCompactWork: false });
  });

  it("old sessions-index summary without hasCompactWork remains valid and means false", () => {
    const summary = deriveSessionSummary(projectionFor("s-old", []).getSnapshot(), {
      workspaceId: "ws-1",
      createdAt: 1,
      lastActivityAt: 2,
    });
    const { hasCompactWork: _ignored, ...oldSummary } = {
      ...summary,
      hasCompactWork: false,
    };
    const parsed = sessionsIndexSnapshotSchema.parse({
      protocolVersion: 1,
      workspaceId: "ws-1",
      logEpoch: "epoch-1",
      sessions: [oldSummary],
    });
    expect(parsed.sessions[0]).not.toHaveProperty("hasCompactWork");
    const index = new SessionsIndexProjection("ws-1", "epoch-1");
    index.seed(parsed.sessions[0]!);
    expect(index.upsertFromConversation(projectionFor("s-old", []).getSnapshot(), {
      createdAt: 1,
      lastActivityAt: 2,
    })).toEqual([]);
    expect(sessionsIndexSnapshotSchema.parse({
      ...parsed,
      sessions: [{ ...oldSummary, hasCompactWork: true }],
    }).sessions[0]).toMatchObject({ hasCompactWork: true });
    expect(sessionsIndexSnapshotSchema.safeParse({
      ...parsed,
      sessions: [{ ...oldSummary, hasCompactWork: "true" }],
    }).success).toBe(false);
  });

  it("hasBackgroundWork: true when there is a running background task", () => {
    const events = buildEvents("s2", (push) => {
      push(SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      });
      push(SessionEventType.BackgroundTaskStarted, {
        taskId: "bg-1",
        toolName: "Bash",
        command: "sleep 100",
        status: "running",
      });
    });
    const snapshot = projectionFor("s2", events).getSnapshot();
    const summary = deriveSessionSummary(snapshot, {
      workspaceId: "ws-1",
      createdAt: 1,
      lastActivityAt: 2,
    });
    expect(summary.hasBackgroundWork).toBe(true);
  });

  it("workflowActivity: derived from workflowRuns + workflow background work; when the activity time remains unchanged, only the event judgment of the node is changed, and the phase flip must generate a frame", () => {
    const runProgress = (
      push: (type: SessionEventTypeUnion, payload: unknown) => void,
      sequence: number,
      eventType: string,
      payload: Record<string, unknown>,
    ) =>
      push(SessionEventType.DynamicWorkflowRunProgress, {
        runId: "run-1",
        toolCallId: "tool-1",
        sequence,
        eventType,
        payload,
      });
    const events = buildEvents("s-wf", (push) => {
      push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
      push(SessionEventType.BackgroundTaskStarted, {
        taskId: "run-1",
        toolName: "CreateWorkflow",
        taskKind: "workflow",
        description: "Deep research",
        status: "running",
      });
      runProgress(push, 0, "run-started", { runId: "run-1", caps: { maxConcurrency: 4 } });
      runProgress(push, 1, "run-launched", {
        inputId: "in-1",
        phaseNames: ["Research", "Write"],
        // When entering Write, the Research strand is still running: the sidebar draws a double line segment between the two stations accordingly.
        phaseAlongside: [[], [0]],
      });
      runProgress(push, 2, "phase-entered", { name: "Research", ordinal: 1 });
      runProgress(push, 3, "actor-created", {
        actor: { siteId: "actor#1", ordinal: 1 },
        name: "Scout",
      });
      runProgress(push, 4, "node-queued", {
        instance: { siteId: "ask#1", ordinal: 1 },
        kind: "ask",
        actor: { siteId: "actor#1", ordinal: 1 },
      });
      runProgress(push, 5, "node-executing", { instance: { siteId: "ask#1", ordinal: 1 } });
    });
    const projection = projectionFor("s-wf", events);
    const summary = deriveSessionSummary(projection.getSnapshot(), {
      workspaceId: "ws-1",
      createdAt: 1,
      lastActivityAt: 2,
    });
    expect(summary.hasBackgroundWork).toBe(true);
    expect(summary.workflowActivity).toEqual({
      runs: [
        {
          runId: "run-1",
          toolCallId: "tool-1",
          name: "Deep research",
          status: "running",
          startedAt: expect.any(Number),
          phases: [
            { name: "Research", status: "running" },
            { name: "Write", status: "pending", alongside: [0] },
          ],
          currentPhase: "Research",
          agentsWorking: 1,
        },
      ],
    });

    // In the same run, only the node / usage is changed, but the phase / status / number of subagents are not changed: the summary is judged, and no sidebar frame is generated.
    const index = new SessionsIndexProjection("ws-1", "epoch-1");
    expect(
      index.upsertFromConversation(projection.getSnapshot(), { createdAt: 1, lastActivityAt: 2 }),
    ).toHaveLength(1);
    const nodeOnly = buildEvents("s-wf", (push) => {
      runProgress(push, 6, "node-queued", {
        instance: { siteId: "ask#2", ordinal: 1 },
        kind: "ask",
        actor: { siteId: "actor#1", ordinal: 1 },
      });
      runProgress(push, 7, "usage-updated", { spentTokens: 120 });
    });
    for (const event of nodeOnly) projection.applyEvent(event);
    expect(
      index.upsertFromConversation(projection.getSnapshot(), { createdAt: 1, lastActivityAt: 2 }),
    ).toEqual([]);
    // When entering the next phase, delta is generated, and the site light flips accordingly.
    const [phase] = buildEvents("s-wf", (push) =>
      runProgress(push, 8, "phase-entered", { name: "Write", ordinal: 1 }),
    );
    projection.applyEvent(phase!);
    const deltas = index.upsertFromConversation(projection.getSnapshot(), {
      createdAt: 1,
      lastActivityAt: 2,
    });
    expect(deltas).toHaveLength(1);
    const delta = deltas[0]!;
    if (delta.op !== "session.upserted") throw new Error("expected upsert");
    expect(delta.session.workflowActivity?.runs[0]?.phases.map((p) => p.status)).toEqual([
      "done",
      "running",
    ]);
  });

  it("projects the head interaction auto-resolution state into the lightweight summary", () => {
    const events = buildEvents("s-ask", (push) => {
      push(SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      });
      push(SessionEventType.PermissionRequested, {
        requestId: "ask-1",
        toolCallId: "tool-1",
        toolName: "AskUserQuestion",
        riskLevel: "low",
        reason: "Need input",
        input: {
          questions: [
            {
              header: "Choice",
              question: "Choose?",
              options: [
                { label: "A", description: "a" },
                { label: "B", description: "b" },
              ],
            },
          ],
        },
      });
      push(SessionEventType.UserInputAutoResolutionUpdated, {
        interactionId: "ask-1",
        toolCallId: "tool-1",
        autoResolution: {
          state: "visibleCountdown",
          startedAt: 1_000,
          visibleAt: 61_000,
          deadlineAt: 301_000,
        },
      });
    });
    const summary = deriveSessionSummary(projectionFor("s-ask", events).getSnapshot(), {
      workspaceId: "ws-1",
      createdAt: 1,
      lastActivityAt: 2,
    });

    expect(summary.pendingInteraction).toEqual({
      interactionId: "ask-1",
      kind: "userInput",
      toolName: "AskUserQuestion",
      autoResolution: {
        state: "visibleCountdown",
        startedAt: 1_000,
        visibleAt: 61_000,
        deadlineAt: 301_000,
      },
    });
  });

  it("Only the kind/count of pending interaction is projected and the payload is not distributed.", () => {
    const events = buildEvents("s-interactions", (push) => {
      push(SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      });
    });
    const baseSnapshot = projectionFor("s-interactions", events).getSnapshot();
    const summary = deriveSessionSummary(
      {
        ...baseSnapshot,
        pendingInteractions: [
          { kind: "permission" } as never,
          { kind: "permission" } as never,
          { kind: "userInput" } as never,
        ],
      },
      {
        workspaceId: "ws-1",
        createdAt: 1,
        lastActivityAt: 2,
      },
    );

    expect(summary.pendingInteractionSummary).toEqual({
      permissionCount: 2,
      userInputCount: 1,
    });
    expect(summary).not.toHaveProperty("pendingInteractions");
  });

  it("Do not downgrade workspace Hook review to permission/userInput sidebar status", () => {
    const events = buildEvents("s-workspace-review", (push) => {
      push(SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      });
    });
    const baseSnapshot = projectionFor("s-workspace-review", events).getSnapshot();
    const summary = deriveSessionSummary(
      {
        ...baseSnapshot,
        pendingInteractions: [
          {
            interactionId: "workspace-review-1",
            kind: "workspaceHookReview",
            payload: { kind: "workspaceHookReview" },
          } as never,
        ],
      },
      {
        workspaceId: "ws-1",
        createdAt: 1,
        lastActivityAt: 2,
      },
    );

    expect(summary).not.toHaveProperty("pendingInteraction");
    expect(summary).not.toHaveProperty("pendingInteractionSummary");
  });

  it("index: upsert changes to produce delta (conflation), remove produces delta", () => {
    const index = new SessionsIndexProjection("ws-1", "list-epoch-1");
    const events = buildEvents("s1", (push) => {
      push(SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      });
    });
    const snapshot = projectionFor("s1", events).getSnapshot();
    const extra = { createdAt: 1, lastActivityAt: 2 };

    // First time upsert produces delta
    const d1 = index.upsertFromConversation(snapshot, extra);
    expect(d1).toHaveLength(1);
    expect(d1[0]).toMatchObject({ op: "session.upserted" });

    // Same as snapshot + extra → idempotent without delta
    const d2 = index.upsertFromConversation(snapshot, extra);
    expect(d2).toHaveLength(0);

    // lastActivityAt changes → reproduce upsert
    const d3 = index.upsertFromConversation(snapshot, {
      createdAt: 1,
      lastActivityAt: 3,
    });
    expect(d3).toHaveLength(1);

    // The snapshot contains the session
    expect(index.getSnapshot().sessions.map((s) => s.sessionId)).toEqual(["s1"]);

    // The remove hit produces delta, and then remove is idempotent.
    expect(index.remove("s1")).toHaveLength(1);
    expect(index.remove("s1")).toHaveLength(0);
    expect(index.getSnapshot().sessions).toHaveLength(0);
  });

  it("index: stored→live downgrade defense - live empty title/new time must not overwrite store seed", () => {
    const index = new SessionsIndexProjection("ws-1", "list-epoch-1");
    // store seed: with title and original time (simulates sidebar cold start).
    index.seed({
      sessionId: "s1",
      workspaceId: "ws-1",
      title: "project analysis and optimization",
      phase: "completedSuccess",
      sessionEnded: true,
      hasBackgroundWork: false,
      lastActivityAt: 100,
      lastAssistantPreview: "old preview",
      createdAt: 10,
    });
    // Live projection of cold recovery: meta.title is empty before hydration, and the record time is reset to "now" by resume.
    const events = buildEvents("s1", (push) => {
      push(SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      });
    });
    const snapshot = projectionFor("s1", events).getSnapshot();
    index.upsertFromConversation(snapshot, {
      createdAt: 9_999,
      lastActivityAt: 9_999,
    });
    const merged = index.getSnapshot().sessions.find((s) => s.sessionId === "s1");
    expect(merged?.title).toBe("project analysis and optimization");
    expect(merged?.createdAt).toBe(10);
    expect(merged?.lastAssistantPreview).toBe("old preview");
    // Bugfix assertion: The live projection phase before hydration is the initial draft and the final state baseline must not be downgraded.
    expect(merged?.phase).toBe("completedSuccess");
    expect(merged?.sessionEnded).toBe(true);
  });

  it("Index: No delta is generated when the cold recovery draft window snapshot is equivalent to the baseline (opening historical tasks does not refresh the list)", () => {
    const index = new SessionsIndexProjection("ws-1", "list-epoch-1");
    index.seed({
      sessionId: "s1",
      workspaceId: "ws-1",
      title: "project analysis and optimization",
      phase: "completedSuccess",
      sessionEnded: true,
      hasBackgroundWork: false,
      lastActivityAt: 100,
      lastAssistantPreview: "old preview",
      createdAt: 10,
    });
    // Cold recovery live projection (hydration not completed): phase=draft, untitled/preview;
    // The record time has been backfilled with the store real time by the resume path (consistent with lastActivityAt).
    const events = buildEvents("s1", (push) => {
      push(SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      });
    });
    const snapshot = projectionFor("s1", events).getSnapshot();
    const deltas = index.upsertFromConversation(snapshot, {
      createdAt: 10,
      lastActivityAt: 100,
    });
    // All fields are preserved by downgrade defense → summariesEqual → zero delta, UI list is unchanged.
    expect(deltas).toHaveLength(0);
  });

  it("index: multi-session snapshot schema legal + unordered aggregation", () => {
    const index = new SessionsIndexProjection("ws-1", "list-epoch-1");
    for (const sid of ["a", "b", "c"]) {
      const events = buildEvents(sid, (push) => {
        push(SessionEventType.SessionCreated, {
          mode: "default",
          contextWindow: 200_000,
        });
      });
      index.upsertFromConversation(projectionFor(sid, events).getSnapshot(), {
        createdAt: 1,
        lastActivityAt: 2,
      });
    }
    const snap = index.getSnapshot();
    expect(snap.sessions).toHaveLength(3);
    expect(new Set(snap.sessions.map((s) => s.sessionId))).toEqual(new Set(["a", "b", "c"]));
    // Frame schema legality
    expect(() => sessionsIndexSnapshotSchema.parse(snap)).not.toThrow();
  });

  it("fork: parentSessionId transparent transmission", () => {
    const events = buildEvents("child", (push) => {
      push(SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      });
    });
    const snapshot = projectionFor("child", events).getSnapshot();
    const summary = deriveSessionSummary(snapshot, {
      workspaceId: "ws-1",
      createdAt: 1,
      lastActivityAt: 2,
      parentSessionId: "parent",
    });
    expect(summary.parentSessionId).toBe("parent");
  });
});

describe("SessionsIndexPublisher single test (frame accounting)", () => {
  let clock = 1000;
  const now = () => (clock += 1);

  function snap(sessionId: string): ReturnType<ProductProjection["getSnapshot"]> {
    const events = buildEvents(sessionId, (push) => {
      push(SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      });
    });
    return projectionFor(sessionId, events).getSnapshot();
  }

  it("subscribe → snapshot frame (fromSeq=0), frame schema is legal", () => {
    const pub = new SessionsIndexPublisher("ws-1", "epoch-1", now);
    pub.ingestConversation(snap("a"), { createdAt: 1, lastActivityAt: 2 });
    const res = pub.subscribe("conn-1");
    expect(res.mode).toBe("snapshot");
    expect(res.frame?.payload.kind).toBe("snapshot");
    expect(res.frame?.fromSeq).toBe(0);
    expect(() => sessionsIndexTopicFrameSchema.parse(res.frame)).not.toThrow();
  });

  it("After subscribing, ingest → flush out the incremental frame ((fromSeq, toSeq])", () => {
    const pub = new SessionsIndexPublisher("ws-1", "epoch-1", now);
    const res = pub.subscribe("conn-1");
    const baseSeq = res.frame?.toSeq ?? 0;
    // New session entered → There are changes
    expect(pub.ingestConversation(snap("a"), { createdAt: 1, lastActivityAt: 2 })).toBe(true);
    const frame = pub.flush(res.subscriptionId);
    expect(frame?.payload.kind).toBe("deltas");
    expect(frame?.fromSeq).toBe(baseSeq);
    expect(frame?.toSeq).toBe(pub.seq);
    if (frame?.payload.kind === "deltas") {
      expect(frame.payload.deltas[0]).toMatchObject({ op: "session.upserted" });
    }
    // Drained → flush is null again
    expect(pub.flush(res.subscriptionId)).toBeNull();
  });

  it("Idempotent ingest does not produce frames; resume base=current seq → frame null", () => {
    const pub = new SessionsIndexPublisher("ws-1", "epoch-1", now);
    pub.ingestConversation(snap("a"), { createdAt: 1, lastActivityAt: 2 });
    // Re-enter the same snapshot → No change
    expect(pub.ingestConversation(snap("a"), { createdAt: 1, lastActivityAt: 2 })).toBe(false);
    const res = pub.subscribe("conn-1", { logEpoch: "epoch-1", seq: pub.seq });
    expect(res.mode).toBe("resume");
    expect(res.frame).toBeNull();
  });

  it("removeSession → remove delta frame", () => {
    const pub = new SessionsIndexPublisher("ws-1", "epoch-1", now);
    pub.ingestConversation(snap("a"), { createdAt: 1, lastActivityAt: 2 });
    const res = pub.subscribe("conn-1");
    expect(pub.removeSession("a")).toBe(true);
    const frame = pub.flush(res.subscriptionId);
    if (frame?.payload.kind === "deltas") {
      expect(frame.payload.deltas[0]).toMatchObject({
        op: "session.removed",
        sessionId: "a",
      });
    } else {
      throw new Error("expected deltas frame");
    }
  });

  it("Different generations base → degenerate snapshot; resubscribe to replace the old generation (same as connection new subscriptionId)", () => {
    const pub = new SessionsIndexPublisher("ws-1", "epoch-1", now);
    pub.ingestConversation(snap("a"), { createdAt: 1, lastActivityAt: 2 });
    const stale = pub.subscribe("conn-1", { logEpoch: "other-epoch", seq: 1 });
    expect(stale.mode).toBe("snapshot");
    expect(stale.frame?.payload.kind).toBe("snapshot");
    const replaced = pub.subscribe("conn-1");
    expect(replaced.subscriptionId).not.toBe(stale.subscriptionId);
    expect(pub.subscriptionIds()).toEqual([replaced.subscriptionId]);
  });
});
