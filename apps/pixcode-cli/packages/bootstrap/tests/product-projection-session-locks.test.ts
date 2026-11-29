// Fork/file revoked sessions lock away availability and do not write advanced actions
// (docs/v4-refactor/02-projection.md "Session locks and row-level qualifications").
//
// Five things to pin:
// 1. Round start/end and compact start/end only flip availability, historical rows are not upsert (long sessions are no longer fan-out);
//    Command verification is still rejected by "row-level qualification && session lock".
// 2. The pending interaction (workspaceHookReview) during idle time also cancels the lock file.
// 3. Availability is derived from the reduced complete state: pendingInteractions and control in the same event are derived from different patches
//    Overwrite (cancel with pending permission request), with the result that the other half of the old value cannot be read.
// 4. Availability converges to the final state at the end of cold batch hydration.
// 5. Availability comparison by value: no availability patch will be issued for events with unchanged values, even if it changes the input of availability
//    (Permission request occurs during operation). Otherwise, send one more state.updated and increment revision for each event.
import { describe, expect, it } from "vitest";
import {
  SessionEventType,
  type EventId,
  type SessionEvent,
  type SessionEventType as SessionEventTypeUnion,
  type SessionId,
  type TraceId,
  type TurnId,
} from "@pixcode/contracts";
import type {
  ActionAvailability,
  ConversationDelta,
  ConversationRow,
  ConversationRowTarget,
} from "@pixcode/shared/pixcode-protocol-v4";
import { ProductProjection } from "../src/pixcode-protocol-v4/index.js";

const BASE_TIMESTAMP_MS = 1_700_000_000_000;
const USAGE = { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 };
const LIVE_TURN_ID = "turn-live";
const ALLOWED: ActionAvailability = { allowed: true };
const COMPACT_LOCK: ActionAvailability = { allowed: false, reasonCode: "compactOperationLock" };
const REWIND_LOCK: ActionAvailability = { allowed: false, reasonCode: "fileRewindUnavailable" };
const ACTION_UNAVAILABLE = {
  ok: false,
  status: "rejected",
  reasonCode: "guard.actionUnavailable",
} as const;

class EventLog {
  private seq = 0;
  readonly events: SessionEvent[] = [];

  push(type: SessionEventTypeUnion, payload: unknown, turnId?: string): SessionEvent {
    this.seq += 1;
    const event: SessionEvent = {
      id: `event-${this.seq}` as EventId,
      sessionId: "session-1" as SessionId,
      turnId: turnId as TurnId | undefined,
      type,
      timestamp: new Date(BASE_TIMESTAMP_MS + this.seq * 1000),
      traceId: "trace-1" as TraceId,
      sequenceNumber: this.seq,
      payload,
    };
    this.events.push(event);
    return event;
  }
}

function pushStartedTurn(log: EventLog, turnId: string, turn: number): void {
  log.push(
    SessionEventType.TurnStarted,
    { turnNumber: turn, input: `question ${turn}`, messageId: `message-user-${turn}` },
    turnId,
  );
  log.push(
    SessionEventType.ModelStreaming,
    {
      kind: "text_start",
      delta: "",
      done: false,
      assistantMessageId: `message-assistant-${turn}`,
    },
    turnId,
  );
  log.push(
    SessionEventType.ModelStreaming,
    { kind: "text_delta", delta: `answer ${turn}`, done: false },
    turnId,
  );
}

function pushTurnEnd(log: EventLog, turnId: string, turn: number): void {
  log.push(
    SessionEventType.ModelComplete,
    {
      content: `answer ${turn}`,
      stopReason: "end_turn",
      querySource: "main_turn",
      contextWindow: 200_000,
      usage: USAGE,
      fileChanges: {
        files: 1,
        additions: 2,
        deletions: 1,
        items: [{ path: `/work/${turn}.ts`, additions: 2, deletions: 1, writeCount: 1 }],
      },
    },
    turnId,
  );
  log.push(
    SessionEventType.TurnComplete,
    {
      response: `answer ${turn}`,
      tokenCount: 1,
      toolCallCount: 0,
      duration: 1,
      resultType: "success",
    },
    turnId,
  );
}

/** Each round has modified files and ended successfully: history assistant has canFork, history turnHeader has canRewindFiles. */
function historyLog(turns: number): EventLog {
  const log = new EventLog();
  log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
  for (let turn = 1; turn <= turns; turn += 1) {
    pushStartedTurn(log, `turn-${turn}`, turn);
    pushTurnEnd(log, `turn-${turn}`, turn);
  }
  return log;
}

function replay(events: readonly SessionEvent[]): ProductProjection {
  const projection = new ProductProjection("session-1", "epoch-1");
  for (const event of events) projection.applyEvent(event);
  return projection;
}

function compactEvent(log: EventLog, type: "started" | "completed"): SessionEvent {
  const base = {
    operationId: "compact-1",
    messageId: "message-compact",
    trigger: "manual",
    display: "separator",
  };
  return type === "started"
    ? log.push(SessionEventType.CompactStarted, { ...base, status: "started" })
    : log.push(SessionEventType.CompactCompleted, {
        ...base,
        status: "completed",
        preCompactTokenCount: 150,
        postCompactTokenCount: 50,
      });
}

function targetOf(row: ConversationRow): ConversationRowTarget {
  return { rowId: row.rowId, entityId: row.entityId! };
}

/** Historical rows = rows that existed before the live round started (the row's turnId is the product round id, not the runtime turnId). */
function rowIdsOf(projection: ProductProjection): ReadonlySet<number> {
  return new Set(projection.getSnapshot().rows.window.map((row) => row.rowId));
}

function historyRows(
  projection: ProductProjection,
  historyRowIds: ReadonlySet<number>,
  kind: "turnHeader" | "assistantText",
): ConversationRow[] {
  return projection
    .getSnapshot()
    .rows.window.filter((row) => row.kind === kind && historyRowIds.has(row.rowId));
}

/** The history line upserted in this event. */
function upsertedHistoryRowIds(
  deltas: readonly ConversationDelta[],
  historyRowIds: ReadonlySet<number>,
): number[] {
  return deltas.flatMap((delta) =>
    delta.op === "row.upserted" && historyRowIds.has(delta.row.rowId) ? [delta.row.rowId] : [],
  );
}

function availabilityPatches(deltas: readonly ConversationDelta[]): ConversationDelta[] {
  return deltas.filter(
    (delta) => delta.op === "state.updated" && delta.patch.availability !== undefined,
  );
}

function expectLocks(
  projection: ProductProjection,
  fork: ActionAvailability,
  rewindFiles: ActionAvailability,
): void {
  const { availability } = projection.getSnapshot();
  expect(availability.fork).toEqual(fork);
  expect(availability.rewindFiles).toEqual(rewindFiles);
}

/** Row-level qualifications are not flipped with the session lock: the assistant of each historical round can still be Fork, and the turnHeader can still be RewindFiles. */
function expectHistoryRowEligibility(
  projection: ProductProjection,
  historyRowIds: ReadonlySet<number>,
  turns: number,
): void {
  const assistants = historyRows(projection, historyRowIds, "assistantText");
  const headers = historyRows(projection, historyRowIds, "turnHeader");
  expect(assistants).toHaveLength(turns);
  expect(headers).toHaveLength(turns);
  expect(assistants.every((row) => row.actions?.canFork === true)).toBe(true);
  expect(headers.every((row) => row.actions?.canRewindFiles === true)).toBe(true);
}

describe("Fork / file revoked session lock away availability", () => {
  it("Round start/end, compact start/end only flip availability, history rows do not upsert", () => {
    const turns = 30;
    const log = historyLog(turns);
    const projection = replay(log.events);
    const history = rowIdsOf(projection);
    expectHistoryRowEligibility(projection, history, turns);
    expectLocks(projection, ALLOWED, ALLOWED);
    const header = historyRows(projection, history, "turnHeader")[0]!;
    const assistant = historyRows(projection, history, "assistantText")[0]!;
    const latestAssistant = historyRows(projection, history, "assistantText").at(-1)!;
    const latestHistoryRowIds = new Set(
      projection
        .getSnapshot()
        .rows.window.filter(
          (row) =>
            row.turnId === latestAssistant.turnId &&
            (row.kind === "userInput" || row.kind === "assistantText"),
        )
        .map((row) => row.rowId),
    );

    // A new round starts: only canEdit / canRetry are handed over to the new round from the previous round (one line each), and the rest of the history cannot be moved.
    pushStartedTurn(log, LIVE_TURN_ID, turns + 1);
    const startEvents = log.events.slice(-3);
    const startUpserts = startEvents.flatMap((event) =>
      upsertedHistoryRowIds(projection.applyEvent(event), history),
    );
    expect(startUpserts.every((rowId) => latestHistoryRowIds.has(rowId))).toBe(true);
    expectHistoryRowEligibility(projection, history, turns);
    expectLocks(projection, ALLOWED, REWIND_LOCK);
    expect(projection.resolveRowActionTarget(targetOf(header), "applyFileRewind")).toEqual(
      ACTION_UNAVAILABLE,
    );
    expect(projection.resolveRowActionTarget(targetOf(assistant), "forkAssistant")).toMatchObject({
      ok: true,
    });

    pushTurnEnd(log, LIVE_TURN_ID, turns + 1);
    for (const event of log.events.slice(-2)) {
      expect(upsertedHistoryRowIds(projection.applyEvent(event), history)).toEqual([]);
    }
    expectLocks(projection, ALLOWED, ALLOWED);
    expect(projection.resolveRowActionTarget(targetOf(header), "applyFileRewind")).toMatchObject({
      ok: true,
    });

    const compactStartDeltas = projection.applyEvent(compactEvent(log, "started"));
    expect(upsertedHistoryRowIds(compactStartDeltas, history)).toEqual([]);
    expect(compactStartDeltas).toContainEqual({
      op: "state.updated",
      patch: expect.objectContaining({
        availability: expect.objectContaining({ fork: COMPACT_LOCK, rewindFiles: COMPACT_LOCK }),
      }),
    });
    expectHistoryRowEligibility(projection, history, turns);
    expectLocks(projection, COMPACT_LOCK, COMPACT_LOCK);
    expect(projection.resolveRowActionTarget(targetOf(header), "applyFileRewind")).toEqual(
      ACTION_UNAVAILABLE,
    );
    expect(projection.resolveRowActionTarget(targetOf(assistant), "forkAssistant")).toEqual(
      ACTION_UNAVAILABLE,
    );

    expect(
      upsertedHistoryRowIds(projection.applyEvent(compactEvent(log, "completed")), history),
    ).toEqual([]);
    expectHistoryRowEligibility(projection, history, turns);
    expectLocks(projection, ALLOWED, ALLOWED);
    expect(projection.resolveRowActionTarget(targetOf(assistant), "forkAssistant")).toMatchObject({
      ok: true,
    });
  });

  it("The workspace Hook lock file to be reviewed when idle is revoked and unlocked after the review is completed.", () => {
    const log = historyLog(2);
    const projection = replay(log.events);
    const history = rowIdsOf(projection);
    const header = historyRows(projection, history, "turnHeader")[0]!;
    const request = {
      kind: "workspaceHookReview",
      reviewFlowId: "flow-1",
      generation: 1,
      interactionId: "interaction-hook",
      sessionId: "session-1",
      taskId: "session-1",
      runId: "run-1",
      workspaceIdentity: "local:/workspace",
      workspaceLabel: "workspace",
      bundleDigest: "a".repeat(64),
      createdAt: BASE_TIMESTAMP_MS + 1_000,
      deadlineAt: BASE_TIMESTAMP_MS + 601_000,
      sourceFiles: [],
      summary: { eventCount: 1, hookCount: 1, pendingCount: 1 },
      items: [
        {
          reviewItemId: "item-0",
          event: "SessionStart",
          matcher: "startup",
          type: "command",
          displayName: "SessionStart · startup",
          displayCommand: "echo project",
          sourcePath: ".pixcode/config.json",
          resolvedTimeoutMs: 60_000,
          resolvedMaxOutputBytes: 32_768,
          executionMode: "foreground",
          configuredEnabled: true,
          editable: true,
          trustState: "pending_trust",
        },
      ],
      warningCode: "workspace_hooks_execute_code",
    } as const;

    const requested = projection.applyEvent(
      log.push(SessionEventType.WorkspaceHookReviewRequested, { request }),
    );
    expect(projection.getSnapshot().pendingInteractions).toHaveLength(1);
    expect(upsertedHistoryRowIds(requested, history)).toEqual([]);
    expect(projection.getSnapshot().control.activeWorks).toEqual([]);
    expectLocks(projection, ALLOWED, REWIND_LOCK);
    expect(projection.resolveRowActionTarget(targetOf(header), "applyFileRewind")).toEqual(
      ACTION_UNAVAILABLE,
    );

    projection.applyEvent(
      log.push(SessionEventType.WorkspaceHookReviewSettled, {
        interactionId: "interaction-hook",
        state: "resolved",
      }),
    );
    expect(projection.getSnapshot().pendingInteractions).toEqual([]);
    expectLocks(projection, ALLOWED, ALLOWED);
  });

  it("Cancel this round when there is a pending permission request: Unlock after clearing pendingInteractions and activeWorks in the same event", () => {
    const log = historyLog(1);
    pushStartedTurn(log, LIVE_TURN_ID, 2);
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: "tc-live",
        toolName: "bash",
        input: { command: "ls" },
        schedule: { parallelGroups: [["tc-live"]], executionOrder: ["tc-live"] },
      },
      LIVE_TURN_ID,
    );
    log.push(
      SessionEventType.PermissionRequested,
      {
        requestId: "req-live",
        toolCallId: "tc-live",
        toolName: "bash",
        riskLevel: "medium",
        reason: "Run shell command",
        input: { command: "ls" },
      },
      LIVE_TURN_ID,
    );
    const projection = replay(log.events);
    expect(projection.getSnapshot().pendingInteractions).toHaveLength(1);
    expectLocks(projection, ALLOWED, REWIND_LOCK);

    projection.applyEvent(
      log.push(
        SessionEventType.TurnComplete,
        { response: "", tokenCount: 0, toolCallCount: 1, duration: 1, resultType: "cancelled" },
        LIVE_TURN_ID,
      ),
    );
    const snapshot = projection.getSnapshot();
    expect(snapshot.pendingInteractions).toEqual([]);
    expect(snapshot.control.activeWorks).toEqual([]);
    expectLocks(projection, ALLOWED, ALLOWED);
  });

  it("No availability patch will be issued for events whose availability value remains unchanged, even if its input is changed.", () => {
    const log = historyLog(1);
    const projection = replay(log.events);

    // A new round begins: file undo is locked, availability changes, and is issued exactly once.
    pushStartedTurn(log, LIVE_TURN_ID, 2);
    const startDeltas = log.events.slice(-3).flatMap((event) => projection.applyEvent(event));
    expect(availabilityPatches(startDeltas)).toHaveLength(1);
    expectLocks(projection, ALLOWED, REWIND_LOCK);

    // Running tool lifecycle and permission requests: the latter overrides pendingInteractions, but rewindFiles has been
    // active work is locked (same reasonCode), and the availability value remains unchanged.
    const unchangedFrom = log.events.length;
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: "tc-read",
        toolName: "Read",
        input: { file_path: "/work/a.ts" },
        schedule: { parallelGroups: [["tc-read"]], executionOrder: ["tc-read"] },
      },
      LIVE_TURN_ID,
    );
    log.push(
      SessionEventType.ToolCallStarted,
      { toolCallId: "tc-read", toolName: "Read", startedAt: new Date(BASE_TIMESTAMP_MS) },
      LIVE_TURN_ID,
    );
    log.push(
      SessionEventType.ToolCallResult,
      { toolCallId: "tc-read", result: { success: true, content: "ok" }, duration: 10 },
      LIVE_TURN_ID,
    );
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: "tc-bash",
        toolName: "bash",
        input: { command: "ls" },
        schedule: { parallelGroups: [["tc-bash"]], executionOrder: ["tc-bash"] },
      },
      LIVE_TURN_ID,
    );
    log.push(
      SessionEventType.PermissionRequested,
      {
        requestId: "req-bash",
        toolCallId: "tc-bash",
        toolName: "bash",
        riskLevel: "medium",
        reason: "Run shell command",
        input: { command: "ls" },
      },
      LIVE_TURN_ID,
    );
    const unchangedDeltas = log.events
      .slice(unchangedFrom)
      .flatMap((event) => projection.applyEvent(event));
    expect(projection.getSnapshot().pendingInteractions).toHaveLength(1);
    expect(unchangedDeltas.some((delta) => delta.op === "row.upserted")).toBe(true);
    expect(availabilityPatches(unchangedDeltas)).toEqual([]);
    expectLocks(projection, ALLOWED, REWIND_LOCK);
  });

  it("Availability converges to the final state at the end of cold batch hydration, and row-level eligibility is not affected by locks", () => {
    const turns = 3;
    const log = historyLog(turns);
    compactEvent(log, "started");
    const projection = new ProductProjection("session-1", "epoch-1");
    projection.beginHydrationReplay();
    for (const event of log.events) projection.applyHydrationEvent(event);
    projection.completeHydrationReplay();

    expect(projection.getSnapshot().control.activeWorks).toEqual([
      expect.objectContaining({ kind: "compact" }),
    ]);
    expectLocks(projection, COMPACT_LOCK, COMPACT_LOCK);
    expectHistoryRowEligibility(projection, rowIdsOf(projection), turns);
  });
});
