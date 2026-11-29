// Streaming appending does not recalculate command actions (docs/v4-refactor/02-projection.md "Materialization timing of command actions").
//
// Pin two things:
// 1. Which events skip materializeCommandRowActions: Append to the opened flow row, and the reduction result of this event is only
//    row.delta or empty; appends with other deltas (such as state.updated that clears the apiRetry) materialize as usual.
//    Locked by a per-event assertion of whether materialization is called.
// 2. Skip unchanged output: compare delta, snapshot and edit target event by event against a reference projection materialized for each event.
//    It can catch the regression of "only producing row.delta but rewriting the side table" and letting canEdit or history wheel canFork change; running
//    In the round, canRetry, canRewindFiles and canFork in this round are originally closed, and the criterion width is locked by Article 1.
import { describe, expect, it, vi } from "vitest";
import {
  SessionEventType,
  type EventId,
  type SessionEvent,
  type SessionEventType as SessionEventTypeUnion,
  type SessionId,
  type TraceId,
  type TurnId,
} from "@pixcode/contracts";
import type { ConversationDelta, ConversationSnapshot } from "@pixcode/shared/pixcode-protocol-v4";
import { ProductProjection } from "../src/pixcode-protocol-v4/index.js";

const BASE_TIMESTAMP_MS = 1_700_000_000_000;
const USAGE = { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 };
const HISTORY_TURNS = 3;
const LIVE_TURN_ID = "turn-live";
const ACTION_KEYS = ["canEdit", "canRetry", "canFork", "canRewindFiles"];
const STREAMING_APPEND_KINDS = ["reasoning_delta", "text_delta", "tool_input_delta"];

/** Reasons for appending the reduction result to be empty: the tool input is late after it has been finalized, or the file tool preview is throttled. */
type EmptyAppendReason = "finalized" | "throttled";
const EMPTY_APPEND_REASONS: EmptyAppendReason[] = ["finalized", "throttled"];

class EventLog {
  private seq = 0;
  readonly events: SessionEvent[] = [];

  push(
    type: SessionEventTypeUnion,
    payload: unknown,
    opts: { turnId?: string; timestampMs?: number } = {},
  ): SessionEvent {
    this.seq += 1;
    const event: SessionEvent = {
      id: `event-${this.seq}` as EventId,
      sessionId: "session-1" as SessionId,
      turnId: opts.turnId as TurnId | undefined,
      type,
      timestamp: new Date(opts.timestampMs ?? BASE_TIMESTAMP_MS + this.seq * 1000),
      traceId: "trace-1" as TraceId,
      sequenceNumber: this.seq,
      payload,
    };
    this.events.push(event);
    return event;
  }
}

/** The test only observes and controls materialization through these two private methods; it does not rely on other internal states. */
type ActionMaterialization = {
  materializeCommandRowActions: (...args: unknown[]) => unknown;
  shouldMaterializeCommandRowActions: (...args: unknown[]) => boolean;
};

function internals(projection: ProductProjection): ActionMaterialization {
  return projection as unknown as ActionMaterialization;
}

function userMessageId(turn: number | string): string {
  return `message-user-${turn}`;
}

/**
 * Compares a projection that skips materialization on an event-by-event basis to an always-materialized reference projection, and asserts that only events in skipped do not call materialization.
 * Returns the delta and snapshot after each event of the measured projection, as well as the action keys that have occurred, for use cases to supplement assertions.
 */
function replayAgainstReference(
  events: readonly SessionEvent[],
  skipped: ReadonlySet<string>,
  userEntityIds: readonly string[],
): {
  deltasByEventId: Map<string, ConversationDelta[]>;
  snapshotByEventId: Map<string, ConversationSnapshot>;
  seenActions: Set<string>;
} {
  const subject = new ProductProjection("session-1", "epoch-1");
  const reference = new ProductProjection("session-1", "epoch-1");
  vi.spyOn(internals(reference), "shouldMaterializeCommandRowActions").mockReturnValue(true);
  const materialize = vi.spyOn(internals(subject), "materializeCommandRowActions");
  const deltasByEventId = new Map<string, ConversationDelta[]>();
  const snapshotByEventId = new Map<string, ConversationSnapshot>();
  const seenActions = new Set<string>();

  for (const event of events) {
    const callsBefore = materialize.mock.calls.length;
    const deltas = subject.applyEvent(event);
    deltasByEventId.set(event.id, deltas);
    snapshotByEventId.set(event.id, subject.getSnapshot());
    expect(deltas, event.id).toEqual(reference.applyEvent(event));
    expect(subject.getSnapshot(), event.id).toEqual(reference.getSnapshot());
    for (const entityId of userEntityIds) {
      expect(subject.resolveEditTargetByEntityId(entityId), `${event.id} ${entityId}`).toEqual(
        reference.resolveEditTargetByEntityId(entityId),
      );
    }
    const materialized = materialize.mock.calls.length > callsBefore;
    expect(materialized, event.id).toBe(!skipped.has(event.id));
    for (const row of subject.getSnapshot().rows.window) {
      for (const key of Object.keys(row.actions ?? {})) seenActions.add(key);
    }
  }
  return { deltasByEventId, snapshotByEventId, seenActions };
}

/** Completed history wheel: real user input, text with messageId, file changes, so that all four actions have input. */
function pushHistoryTurn(log: EventLog, turn: number, skipped: Set<string>): void {
  const turnId = `turn-${turn}`;
  log.push(
    SessionEventType.TurnStarted,
    { turnNumber: turn, input: `question ${turn}`, messageId: userMessageId(turn) },
    { turnId },
  );
  log.push(
    SessionEventType.ModelStreaming,
    { kind: "text_start", delta: "", done: false, assistantMessageId: `message-assistant-${turn}` },
    { turnId },
  );
  const textDelta = log.push(
    SessionEventType.ModelStreaming,
    { kind: "text_delta", delta: `answer ${turn}`, done: false },
    { turnId },
  );
  skipped.add(textDelta.id);
  log.push(
    SessionEventType.ModelStreaming,
    { kind: "text_end", delta: "", done: false },
    { turnId },
  );
  log.push(
    SessionEventType.ModelComplete,
    {
      content: `answer ${turn}`,
      stopReason: "stop",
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
    { turnId },
  );
  log.push(
    SessionEventType.TurnComplete,
    {
      response: `answer ${turn}`,
      tokenCount: 2,
      toolCallCount: 0,
      duration: 1,
      resultType: "success",
    },
    { turnId },
  );
}

/**
 * A running round: reasoning, text, streaming input of ordinary tools and file tools, sandwiched with various boundary events.
 * Events that should skip materialization are recorded as skipped; those where the reduction result is empty are recorded as emptyAppends according to the cause.
 */
function pushLiveTurn(
  log: EventLog,
  skipped: Set<string>,
  emptyAppends: Map<string, EmptyAppendReason>,
): void {
  const turnId = LIVE_TURN_ID;
  const stream = (payload: Record<string, unknown>, timestampMs?: number) =>
    log.push(
      SessionEventType.ModelStreaming,
      { delta: "", done: false, ...payload },
      { turnId, timestampMs },
    );
  const skip = (payload: Record<string, unknown>, timestampMs?: number) => {
    const event = stream(payload, timestampMs);
    skipped.add(event.id);
    return event;
  };
  const skipEmpty = (
    reason: EmptyAppendReason,
    payload: Record<string, unknown>,
    timestampMs?: number,
  ) => {
    emptyAppends.set(skip(payload, timestampMs).id, reason);
  };

  log.push(
    SessionEventType.TurnStarted,
    { turnNumber: HISTORY_TURNS + 1, input: "current question", messageId: userMessageId("live") },
    { turnId },
  );
  stream({ kind: "reasoning_start" });
  skip({ kind: "reasoning_delta", delta: "think first" });
  skip({ kind: "reasoning_delta", delta: "think again" });
  stream({ kind: "reasoning_end" });
  stream({ kind: "text_start", assistantMessageId: "message-assistant-live-1" });
  skip({ kind: "text_delta", delta: "processing" });
  skip({ kind: "text_delta", delta: "now" });
  skip({ kind: "text_delta", delta: "。" });
  stream({ kind: "text_end" });

  stream({ kind: "tool_input_start", toolCallId: "tc-bash", toolName: "Bash" });
  skip({ kind: "tool_input_delta", delta: '{"command":', toolCallId: "tc-bash" });
  skip({ kind: "tool_input_delta", delta: '"ls"}', toolCallId: "tc-bash" });
  stream({
    kind: "tool_call",
    done: true,
    input: { command: "ls" },
    toolCallId: "tc-bash",
    toolName: "Bash",
  });
  // The late original stream after the tool input has been finalized: still an append to the registered tool row, the reduction result is empty.
  skipEmpty("finalized", { kind: "tool_input_delta", delta: " ", toolCallId: "tc-bash" });
  log.push(
    SessionEventType.ToolCallScheduled,
    {
      toolCallId: "tc-bash",
      toolName: "Bash",
      input: { command: "ls" },
      schedule: { parallelGroups: [["tc-bash"]], executionOrder: ["tc-bash"] },
    },
    { turnId },
  );
  log.push(
    SessionEventType.ToolCallStarted,
    { toolCallId: "tc-bash", toolName: "Bash", startedAt: new Date(BASE_TIMESTAMP_MS) },
    { turnId },
  );
  log.push(
    SessionEventType.ToolCallResult,
    { toolCallId: "tc-bash", result: { success: true, content: "ok" }, duration: 10 },
    { turnId },
  );

  // The file tool preview is throttled by time: the last two items are at the same time as the first item, fall within the throttling interval, and the reduction result is empty.
  stream({ kind: "tool_input_start", toolCallId: "tc-write", toolName: "Write" });
  const firstWriteDelta = skip({
    kind: "tool_input_delta",
    delta: '{"file_path":"/work/b.ts",',
    toolCallId: "tc-write",
  });
  const throttledAt = firstWriteDelta.timestamp.getTime();
  skipEmpty(
    "throttled",
    { kind: "tool_input_delta", delta: '"content":', toolCallId: "tc-write" },
    throttledAt,
  );
  skipEmpty(
    "throttled",
    { kind: "tool_input_delta", delta: '"x"}', toolCallId: "tc-write" },
    throttledAt,
  );
  stream({ kind: "tool_input_end", toolCallId: "tc-write" });
  stream({
    kind: "tool_call",
    done: true,
    input: { file_path: "/work/b.ts", content: "x" },
    toolCallId: "tc-write",
    toolName: "Write",
  });

  // text_delta without text_start will open a new line, not an append to the already opened line.
  stream({ kind: "text_delta", delta: "done" });
  stream({ kind: "text_end" });
  log.push(
    SessionEventType.ModelComplete,
    {
      content: "done",
      stopReason: "stop",
      querySource: "main_turn",
      contextWindow: 200_000,
      usage: USAGE,
      fileChanges: {
        files: 1,
        additions: 1,
        deletions: 0,
        items: [{ path: "/work/b.ts", additions: 1, deletions: 0, writeCount: 1 }],
      },
    },
    { turnId },
  );
  log.push(
    SessionEventType.TurnComplete,
    { response: "done", tokenCount: 2, toolCallCount: 2, duration: 1, resultType: "success" },
    { turnId },
  );
  // Late deltas after the end of the round are rejected and are not appends to already opened rows.
  stream({ kind: "text_delta", delta: "late" });
}

function pushCompact(log: EventLog): void {
  log.push(SessionEventType.CompactStarted, {
    operationId: "compact-1",
    messageId: "compact-message",
    status: "started",
    trigger: "manual",
    display: "separator",
  });
  log.push(SessionEventType.CompactCompleted, {
    operationId: "compact-1",
    messageId: "compact-message",
    status: "completed",
    trigger: "manual",
    display: "separator",
  });
}

function streamingKind(event: SessionEvent): string {
  return String((event.payload as { kind?: unknown }).kind);
}

describe("Materialization timing of command actions", () => {
  it("Only appending to open streaming lines is skipped, per-event output is the same as the always materialized reference projection", () => {
    const log = new EventLog();
    const skipped = new Set<string>();
    const emptyAppends = new Map<string, EmptyAppendReason>();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    for (let turn = 1; turn <= HISTORY_TURNS; turn += 1) pushHistoryTurn(log, turn, skipped);
    pushLiveTurn(log, skipped, emptyAppends);
    pushCompact(log);
    const userEntityIds = [
      ...Array.from({ length: HISTORY_TURNS }, (_, index) => userMessageId(index + 1)),
      userMessageId("live"),
    ];

    const { deltasByEventId, seenActions } = replayAgainstReference(
      log.events,
      skipped,
      userEntityIds,
    );

    // Appends that reduce to null are indeed null, and for two reasons: throttling intervals or late processing changes, this coverage is not silently lost.
    for (const eventId of emptyAppends.keys()) {
      expect(deltasByEventId.get(eventId), eventId).toEqual([]);
    }
    expect([...new Set(emptyAppends.values())].sort()).toEqual(EMPTY_APPEND_REASONS);
    // All three streaming appends were skipped.
    const skippedKinds = new Set(
      log.events.filter((event) => skipped.has(event.id)).map(streamingKind),
    );
    expect([...skippedKinds].sort()).toEqual(STREAMING_APPEND_KINDS);
    // The corpus does allow all four actions to appear, and it does not pass on all empty actions.
    expect([...seenActions]).toEqual(expect.arrayContaining(ACTION_KEYS));
  });

  it("Streaming append materializes as usual with state.updated (clearing apiRetry)", () => {
    const log = new EventLog();
    const turnId = "turn-retry";
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "trigger a model request", messageId: userMessageId("retry") },
      { turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_start", delta: "", done: false, assistantMessageId: "message-assistant-retry" },
      { turnId },
    );
    const beforeRetry = log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_delta", delta: "partial", done: false },
      { turnId },
    );
    const scheduled = log.push(
      SessionEventType.ModelNetworkStatus,
      {
        timestamp: "2026-10-29T00:00:00.000Z",
        traceId: "trace-1",
        requestId: "request-retry",
        model: { providerId: "account-provider", modelId: "glm-5.2" },
        transport: "sse",
        attempt: 1,
        maxAttempts: 11,
        type: "model_retry_scheduled",
        delayMs: 2_000,
        nextAttempt: 2,
        reason: "rate_limited",
        message: "rate limited",
        statusCode: 429,
      },
      { turnId },
    );
    const recovered = log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_delta", delta: "recovered", done: false },
      { turnId },
    );

    const { deltasByEventId, snapshotByEventId } = replayAgainstReference(
      log.events,
      new Set([beforeRetry.id]),
      [userMessageId("retry")],
    );

    // After retrying the schedule, apiRetry has a value. This append clears it: the reduction result is not only row.delta, so it must be materialized.
    // (checked by calling assertion within comparison).
    expect(snapshotByEventId.get(scheduled.id)?.control.apiRetry).toMatchObject({
      reasonCode: "fault.provider.rateLimited",
    });
    expect(snapshotByEventId.get(recovered.id)?.control.apiRetry).toBeNull();
    const recoveredOps = (deltasByEventId.get(recovered.id) ?? []).map((delta) => delta.op);
    expect(recoveredOps).toEqual(expect.arrayContaining(["row.delta", "state.updated"]));
  });
});
