// ProductProjection Golden Test First Batch (M2, docs/v4-refactor/13-golden-test-mapping).
// Form: event sequence in, projection asserted (L1). The test name carries the catalog group for coverage matrix reconciliation.
import { describe, expect, it, vi } from "vitest";
import type {
  EventId,
  SessionEvent,
  SessionEventType as SessionEventTypeUnion,
  SessionId,
  TraceId,
  TurnId,
} from "@pixcode/contracts";
import { HookEventName, SessionEventType, ModelErrorCode } from "@pixcode/contracts";
import type {
  ConversationDelta,
  ConversationSnapshot,
  DeliveryProfile,
} from "@pixcode/shared/pixcode-protocol-v4";
import {
  DELIVERY_PROFILES,
  WORKFLOW_RUNS_LIMITS,
  applyConversationDeltas,
  coalesceConversationDeltas,
  conversationSnapshotSchema,
  filterConversationDeltasForProfile,
  hookInvocationRowSchema,
  workflowRunStepCounts,
} from "@pixcode/shared/pixcode-protocol-v4";
import { ProductProjection } from "../src/pixcode-protocol-v4/index.js";

// ──Event sequence constructor──

class EventLog {
  private seq = 0;
  readonly events: SessionEvent[] = [];

  constructor(private readonly sessionId = "session-1") {}

  push(
    type: SessionEventTypeUnion,
    payload: unknown,
    opts: { timestampMs?: number; turnId?: string } = {},
  ): SessionEvent {
    this.seq += 1;
    const event: SessionEvent = {
      id: `event-${this.seq}` as EventId,
      sessionId: this.sessionId as SessionId,
      turnId: opts.turnId as TurnId | undefined,
      type,
      timestamp: new Date(opts.timestampMs ?? 1_700_000_000_000 + this.seq * 1000),
      traceId: "trace-1" as TraceId,
      sequenceNumber: this.seq,
      payload,
    };
    this.events.push(event);
    return event;
  }
}

function basicTurnEvents(log: EventLog, turnId = "turn-1"): void {
  log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
  log.push(
    SessionEventType.TurnStarted,
    { turnNumber: 1, input: "write a hello world" },
    { turnId },
  );
  log.push(
    SessionEventType.ModelStreaming,
    { kind: "text_start", delta: "", done: false },
    { turnId },
  );
  log.push(
    SessionEventType.ModelStreaming,
    { kind: "text_delta", delta: "Hello ", done: false },
    { turnId },
  );
  log.push(
    SessionEventType.ModelStreaming,
    { kind: "text_delta", delta: "world", done: false },
    { turnId },
  );
  log.push(
    SessionEventType.ModelStreaming,
    { kind: "text_end", delta: "", done: false },
    { turnId },
  );
  log.push(
    SessionEventType.ModelComplete,
    {
      content: "Hello world",
      stopReason: "end_turn",
      querySource: "main_turn",
      contextWindow: 200_000,
      usage: { inputTokens: 120, outputTokens: 30, cacheReadTokens: 40, cacheWriteTokens: 10 },
    },
    { turnId },
  );
  log.push(
    SessionEventType.TurnComplete,
    {
      response: "Hello world",
      tokenCount: 30,
      toolCallCount: 0,
      duration: 5000,
      resultType: "success",
    },
    { turnId },
  );
}

function runAll(events: readonly SessionEvent[]): {
  projection: ProductProjection;
  deltasPerEvent: ConversationDelta[][];
  snapshots: ConversationSnapshot[];
} {
  const projection = new ProductProjection("session-1", "epoch-1");
  const deltasPerEvent: ConversationDelta[][] = [];
  const snapshots: ConversationSnapshot[] = [projection.getSnapshot()];
  for (const event of events) {
    deltasPerEvent.push(projection.applyEvent(event));
    snapshots.push(projection.getSnapshot());
  }
  return { projection, deltasPerEvent, snapshots };
}

function inputTextAppends(deltas: readonly ConversationDelta[]): string[] {
  return deltas.flatMap((delta) =>
    delta.op === "row.delta" && delta.path === "inputText" ? [delta.append] : [],
  );
}

// ── Group A: Basic turn life cycle ──

describe("ProductProjection Gold Test (L1)", () => {
  it("Highspeed single Turn output tokens are accumulated by authoritative projection and are not affected by snapshot observation timing", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "first", inputId: "command-1", messageId: "user-1" },
      { turnId: "turn-1" },
    );
    for (const outputTokens of [5, 7]) {
      log.push(
        SessionEventType.ModelComplete,
        {
          content: "step",
          stopReason: "end_turn",
          querySource: "main_turn",
          usage: { inputTokens: 10, outputTokens },
        },
        { turnId: "turn-1" },
      );
    }
    log.push(
      SessionEventType.TurnComplete,
      { response: "done", tokenCount: 12, toolCallCount: 1, duration: 100, resultType: "success" },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 2, input: "second", inputId: "command-2", messageId: "user-2" },
      { turnId: "turn-2" },
    );
    log.push(
      SessionEventType.ModelComplete,
      {
        content: "done",
        stopReason: "end_turn",
        querySource: "main_turn",
        usage: { inputTokens: 8, outputTokens: 4 },
      },
      { turnId: "turn-2" },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "done", tokenCount: 4, toolCallCount: 0, duration: 50, resultType: "success" },
      { turnId: "turn-2" },
    );

    const snapshot = runAll(log.events).projection.getSnapshot();
    const headers = snapshot.rows.window.filter((row) => row.kind === "turnHeader");
    expect(headers).toEqual([
      expect.objectContaining({ sourceCommandId: "command-1", outputTokens: 12 }),
      expect.objectContaining({ sourceCommandId: "command-2", outputTokens: 4 }),
    ]);
    expect(conversationSnapshotSchema.parse(snapshot).rows.window).toEqual(snapshot.rows.window);
  });

  it("Highspeed turn final state persistence CLI aggregation model/tool ​​real time consumption", () => {
    const log = new EventLog();
    const turnId = "turn-highspeed-timing";
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "measure", inputId: "command-highspeed-timing", messageId: "user-1" },
      { turnId, timestampMs: 1_700_000_000_000 },
    );
    log.push(
      SessionEventType.ModelNetworkStatus,
      {
        type: "model_request_completed",
        requestId: "request-1",
        providerId: "account:pixcode-highspeed-card",
        modelId: "glm-5.3",
        transport: "sse",
        attempt: 1,
        maxAttempts: 1,
        durationMs: 400,
      },
      { turnId, timestampMs: 1_700_000_000_500 },
    );
    log.push(
      SessionEventType.ModelNetworkStatus,
      {
        type: "model_request_completed",
        requestId: "request-fallback",
        providerId: "account:pixcode-individual-coding-plan",
        modelId: "glm-5.3",
        transport: "sse",
        attempt: 1,
        maxAttempts: 1,
        durationMs: 10_000,
      },
      { turnId, timestampMs: 1_700_000_000_700 },
    );
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: "tool-1",
        toolName: "Bash",
        input: { command: "echo ok" },
        schedule: { parallelGroups: [["tool-1"]], executionOrder: ["tool-1"] },
      },
      { turnId, timestampMs: 1_700_000_001_000 },
    );
    log.push(
      SessionEventType.ToolCallStarted,
      { toolCallId: "tool-1", toolName: "Bash", startedAt: new Date(1_700_000_001_000) },
      { turnId, timestampMs: 1_700_000_001_100 },
    );
    log.push(
      SessionEventType.ToolCallResult,
      { toolCallId: "tool-1", result: { success: true, content: "ok" }, duration: 900 },
      { turnId, timestampMs: 1_700_000_002_000 },
    );
    log.push(
      SessionEventType.TurnComplete,
      {
        response: "done",
        tokenCount: 20,
        toolCallCount: 1,
        duration: 3_000,
        resultType: "success",
      },
      { turnId, timestampMs: 1_700_000_003_000 },
    );

    const header = runAll(log.events)
      .projection.getSnapshot()
      .rows.window.find((row) => row.kind === "turnHeader");
    expect(header).toMatchObject({
      activeMs: 3_000,
      modelDurationMs: 400,
      toolDurationMs: 900,
      otherDurationMs: 1_700,
    });
  });

  it("After the Highspeed card expires and is downgraded, only the fallback time is recorded and the sharing qualifications are not changed.", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      {
        turnNumber: 1,
        input: "accelerated prompt",
        messageId: "user-highspeed-expired",
        inputId: "command-highspeed-expired",
        intent: {
          sourceCommandId: "command-highspeed-expired",
          queueItemId: "queue-highspeed-expired",
          clientId: "desktop",
          kind: "sendText",
          text: "accelerated prompt",
          admissionSeq: 1,
          admittedAt: 1_700_000_000_000,
          requestedDelivery: "startNow",
          admittedDelivery: "startNow",
          highspeed: {
            schemaVersion: 1,
            cardId: "hsc-expired",
            taskId: "session-1",
            provider: "builtin:account-provider-coding-plan",
            model: "GLM-5.3",
            issuedAt: 1_700_000_000_000,
            expiresAt: 1_700_000_300_000,
            regularTps: 80,
          },
        },
      },
      { turnId: "turn-highspeed-expired" },
    );
    log.push(
      SessionEventType.TurnExecutionModelFallback,
      {
        inputId: "command-highspeed-expired",
        reason: "highspeed_card_expired",
        fromModelSelection: { providerId: "account:pixcode-highspeed-card", modelId: "GLM-5.3" },
        toModelSelection: { providerId: "builtin:account-provider-coding-plan", modelId: "GLM-5.3" },
      },
      { timestampMs: 1_700_000_301_000, turnId: "turn-highspeed-expired" },
    );

    const { projection } = runAll(log.events);
    const row = projection.getSnapshot().rows.window.find((row) => row.kind === "userInput");
    expect(row).toMatchObject({
      highspeed: { fallbackAt: 1_700_000_301_000, fallbackReason: "highspeed_card_expired" },
    });
    expect(row?.highspeed).not.toHaveProperty("shareExcludedReason");
  });

  it("Other failed downgrades of accelerated requests are also written to fallbackAt, and the prompt copy is distinguished by fallbackReason.", () => {
    // spec §2.2: Fallback on any failure; Renderer press fallbackReason to select "Card has expired" or "Accelerated service is not available" copy.
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      {
        turnNumber: 1,
        input: "accelerated prompt",
        messageId: "user-highspeed-failed",
        inputId: "command-highspeed-failed",
        intent: {
          sourceCommandId: "command-highspeed-failed",
          queueItemId: "queue-highspeed-failed",
          clientId: "desktop",
          kind: "sendText",
          text: "accelerated prompt",
          admissionSeq: 1,
          admittedAt: 1_700_000_000_000,
          requestedDelivery: "startNow",
          admittedDelivery: "startNow",
          highspeed: {
            schemaVersion: 1,
            cardId: "hsc-failed",
            taskId: "session-1",
            provider: "builtin:account-provider-coding-plan",
            model: "GLM-5.3",
            issuedAt: 1_700_000_000_000,
            expiresAt: 1_700_000_300_000,
          },
        },
      },
      { turnId: "turn-highspeed-failed" },
    );
    log.push(
      SessionEventType.TurnExecutionModelFallback,
      {
        inputId: "command-highspeed-failed",
        reason: "highspeed_request_failed",
        fromModelSelection: { providerId: "account:pixcode-highspeed-card", modelId: "GLM-5.3" },
        toModelSelection: { providerId: "builtin:account-provider-coding-plan", modelId: "GLM-5.3" },
      },
      { timestampMs: 1_700_000_002_000, turnId: "turn-highspeed-failed" },
    );

    const { projection } = runAll(log.events);
    const row = projection.getSnapshot().rows.window.find((row) => row.kind === "userInput");
    expect(row).toMatchObject({
      highspeed: { fallbackAt: 1_700_000_002_000, fallbackReason: "highspeed_request_failed" },
    });
  });

  it("Highspeed streaming output breaks when downgrading discarded content and lets the original model continue on a new line", () => {
    const log = new EventLog();
    const turnId = "turn-highspeed-stream-fallback";
    const projection = new ProductProjection("session-1", "epoch-1");
    const apply = (type: SessionEventTypeUnion, payload: unknown): void => {
      projection.applyEvent(log.push(type, payload, { turnId }));
    };

    apply(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    apply(SessionEventType.TurnStarted, {
      turnNumber: 1,
      input: "accelerated prompt",
      messageId: "user-highspeed-stream-fallback",
      inputId: "command-highspeed-stream-fallback",
      intent: {
        sourceCommandId: "command-highspeed-stream-fallback",
        kind: "sendText",
        text: "accelerated prompt",
        requestedDelivery: "startNow",
        highspeed: {
          schemaVersion: 1,
          cardId: "hsc-stream-fallback",
          taskId: "session-1",
          provider: "builtin:account-provider-coding-plan",
          model: "GLM-5.3",
          issuedAt: 1_700_000_000_000,
          expiresAt: 1_700_000_300_000,
        },
      },
    });
    apply(SessionEventType.ModelStreaming, {
      kind: "reasoning_delta",
      delta: "discarded reasoning",
      done: false,
    });
    apply(SessionEventType.ModelStreaming, {
      kind: "text_delta",
      delta: "discarded accelerated output",
      done: false,
    });
    apply(SessionEventType.ModelStreaming, {
      kind: "tool_input_start",
      delta: "",
      done: false,
      toolCallId: "tool-highspeed-orphan",
      toolName: "CreateWorkflow",
    });
    apply(SessionEventType.ModelStreaming, {
      kind: "tool_input_delta",
      delta: '{"script":"unfinished',
      done: false,
      toolCallId: "tool-highspeed-orphan",
    });

    apply(SessionEventType.TurnExecutionModelFallback, {
      inputId: "command-highspeed-stream-fallback",
      reason: "highspeed_request_failed",
      fromModelSelection: { providerId: "account:pixcode-highspeed-card", modelId: "GLM-5.3" },
      toModelSelection: { providerId: "user-provider", modelId: "user-model" },
    });

    const discardedRows = projection.getSnapshot().rows.window;
    expect(discardedRows.find((row) => row.kind === "reasoning")).toMatchObject({
      state: "interrupted",
      text: "discarded reasoning",
    });
    expect(discardedRows.find((row) => row.kind === "assistantText")).toMatchObject({
      state: "interrupted",
      text: "discarded accelerated output",
    });
    expect(
      discardedRows.find(
        (row) => row.kind === "toolCall" && row.toolCallId === "tool-highspeed-orphan",
      ),
    ).toMatchObject({ status: "cancelled", inputText: '{"script":"unfinished' });

    // Some providers do not send text_start; downgrade events must also clear the old row identity to avoid delta spelling into discarded output.
    apply(SessionEventType.ModelStreaming, {
      kind: "text_delta",
      delta: "fresh session-model output",
      done: false,
    });
    expect(
      projection
        .getSnapshot()
        .rows.window.filter((row) => row.kind === "assistantText")
        .map((row) => ({ state: row.state, text: row.text })),
    ).toEqual([
      { state: "interrupted", text: "discarded accelerated output" },
      { state: "streaming", text: "fresh session-model output" },
    ]);
  });

  it("The final indicator update is an incremental merge and does not clear the fallbackAt generated by the same Turn.", () => {
    // CR-02 regression: Highspeed request 3402 → TurnExecutionModelFallback writes fallbackAt → Normal model runs out →
    // persistHighspeedTiming sends HighspeedMetricsUpdated. The old implementation replaces row.highspeed as a whole, and the payload does not contain
    // FallbackAt is only available in live, and the fields that the downgraded Toast depends on are cleared.
    const highspeedMeta = {
      schemaVersion: 1,
      cardId: "hsc-expired",
      taskId: "session-1",
      provider: "builtin:account-provider-coding-plan",
      model: "GLM-5.3",
      issuedAt: 1_700_000_000_000,
      expiresAt: 1_700_000_300_000,
      regularTps: 80,
    };
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      {
        turnNumber: 1,
        input: "accelerated prompt",
        messageId: "user-highspeed-expired",
        inputId: "command-highspeed-expired",
        intent: {
          sourceCommandId: "command-highspeed-expired",
          queueItemId: "queue-highspeed-expired",
          clientId: "desktop",
          kind: "sendText",
          text: "accelerated prompt",
          admissionSeq: 1,
          admittedAt: 1_700_000_000_000,
          requestedDelivery: "startNow",
          admittedDelivery: "startNow",
          highspeed: highspeedMeta,
        },
      },
      { turnId: "turn-highspeed-expired" },
    );
    log.push(
      SessionEventType.TurnExecutionModelFallback,
      {
        inputId: "command-highspeed-expired",
        reason: "highspeed_card_expired",
        fromModelSelection: { providerId: "account:pixcode-highspeed-card", modelId: "GLM-5.3" },
        toModelSelection: { providerId: "builtin:account-provider-coding-plan", modelId: "GLM-5.3" },
      },
      { timestampMs: 1_700_000_301_000, turnId: "turn-highspeed-expired" },
    );
    log.push(
      SessionEventType.HighspeedMetricsUpdated,
      {
        entityId: "user-highspeed-expired",
        highspeed: {
          ...highspeedMeta,
          outputTokens: 120,
          durationMs: 3_000,
          modelDurationMs: 400,
          toolDurationMs: 900,
          otherDurationMs: 1_700,
        },
      },
      { timestampMs: 1_700_000_305_000, turnId: "turn-highspeed-expired" },
    );

    const { projection } = runAll(log.events);
    const row = projection.getSnapshot().rows.window.find((row) => row.kind === "userInput");
    expect(row).toMatchObject({
      highspeed: {
        fallbackAt: 1_700_000_301_000,
        outputTokens: 120,
        durationMs: 3_000,
        modelDurationMs: 400,
        toolDurationMs: 900,
        otherDurationMs: 1_700,
      },
    });
  });

  it("CUA response's reasoning, text and tool row share assistantResponseId", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "check permissions", messageId: "user-cua" },
      { turnId: "turn-cua" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      {
        kind: "reasoning_start",
        delta: "",
        done: false,
        assistantMessageId: "assistant-cua",
        partId: "reasoning-cua",
      },
      { turnId: "turn-cua" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      {
        kind: "text_start",
        delta: "",
        done: false,
        assistantMessageId: "assistant-cua",
        partId: "text-cua",
      },
      { turnId: "turn-cua" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      {
        kind: "tool_input_start",
        delta: "",
        done: false,
        assistantMessageId: "assistant-cua",
        toolCallId: "call-cua",
        toolName: "mcp__computer-use__request_access",
      },
      { turnId: "turn-cua" },
    );
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: "call-cua",
        assistantMessageId: "assistant-cua",
        toolName: "mcp__computer-use__request_access",
        input: {},
        schedule: { parallelGroups: [["call-cua"]], executionOrder: ["call-cua"] },
      },
      { turnId: "turn-cua" },
    );

    const rows = runAll(log.events).projection.getSnapshot().rows.window;
    expect(rows.find((row) => row.kind === "reasoning")?.assistantResponseId).toBe("assistant-cua");
    expect(rows.find((row) => row.kind === "assistantText")?.assistantResponseId).toBe(
      "assistant-cua",
    );
    expect(rows.find((row) => row.kind === "toolCall")?.assistantResponseId).toBe("assistant-cua");
  });

  it("projects the submitted model, mode and Plan onto the user input row", () => {
    // docs/ui/composer-edit-mode.md: When editing the last message, the toolbar loads the configuration when it was submitted, consistent with queued item editing.
    // Configure the canonical intent from this input; if the old input does not have these fields, they will not be included on the line, and the front end will inherit the current configuration.
    const modelSelection = {
      providerId: "provider-a",
      modelId: "model-a",
      options: { reasoningLevel: "high" },
    };
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      {
        turnNumber: 1,
        input: "with config",
        inputId: "command-with-config",
        intent: {
          sourceCommandId: "command-with-config",
          kind: "sendText",
          text: "with config",
          admissionSeq: 1,
          admittedAt: 10,
          requestedDelivery: "startNow",
          admittedDelivery: "startNow",
          modelSelection,
          mode: "yolo",
          planEnabled: true,
        },
      },
      { turnId: "turn-config" },
    );
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 2, input: "legacy input" },
      { turnId: "turn-legacy" },
    );

    const userRows = runAll(log.events)
      .projection.getSnapshot()
      .rows.window.filter((row) => row.kind === "userInput");
    expect(userRows[0]).toMatchObject({ modelSelection, mode: "yolo", planEnabled: true });
    expect(userRows[1]).not.toHaveProperty("modelSelection");
    expect(userRows[1]).not.toHaveProperty("mode");
    expect(userRows[1]).not.toHaveProperty("planEnabled");
  });

  it("projects the submitted config onto user rows drained from the queue or guide", () => {
    // The real-user line injected by the queue continuation/guide is also editable; the submitted configuration must be projected consistently with the TurnStarted line.
    // Otherwise, when editing, it will be mistaken as an old message and the current toolbar will be used (MR 3454 review CR-01).
    const turnId = "turn-drain-config";
    const modelSelection = { providerId: "provider-a", modelId: "model-a" };
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "hi" }, { turnId });
    log.push(
      SessionEventType.TurnSteerDrained,
      {
        pendingInputIds: ["pi-config"],
        targetTurnId: turnId,
        injectedMessageIds: ["message-config"],
        drainedInputs: [
          {
            pendingInputId: "pi-config",
            messageId: "message-config",
            text: "drained with config",
            delivery: "guide",
            intent: {
              sourceCommandId: "command-config",
              queueItemId: "pi-config",
              clientId: "desktop",
              kind: "sendText",
              admissionSeq: 1,
              admittedAt: 10,
              requestedDelivery: "guide",
              admittedDelivery: "guide",
              modelSelection,
              mode: "yolo",
              planEnabled: true,
            },
          },
        ],
      },
      { turnId },
    );

    expect(runAll(log.events).projection.getSnapshot().rows.window.at(-1)).toMatchObject({
      kind: "userInput",
      text: "drained with config",
      modelSelection,
      mode: "yolo",
      planEnabled: true,
    });
  });

  it("preserves topic originals and attachment ownership when replaying accepted turn events", () => {
    const source = {
      provider: "feishu",
      botId: "bot",
      chatId: "group",
      threadId: "topic",
      senderId: "b",
      senderName: "Bob",
      messageId: "second",
      messages: [
        {
          messageId: "first",
          senderId: "a",
          senderName: "Alice",
          text: "First",
          attachmentIndexes: [0],
          conversationQuotes: [{ text: "Root", senderName: "Root author" }],
        },
        {
          messageId: "second",
          senderId: "b",
          senderName: "Bob",
          text: "Second",
          attachmentIndexes: [1],
        },
      ],
    };
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      {
        turnNumber: 1,
        input: "combined",
        messageId: "accepted",
        inputId: "command",
        intent: {
          sourceCommandId: "command",
          kind: "sendText",
          text: "combined",
          admissionSeq: 1,
          admittedAt: 10,
          requestedDelivery: "startNow",
          admittedDelivery: "startNow",
          botGroupSource: source,
          attachmentRefs: [
            { ref: "artifact://first", fileName: "first.txt", mime: "text/plain", bytes: 1 },
            { ref: "artifact://second", fileName: "second.txt", mime: "text/plain", bytes: 1 },
          ],
        },
      },
      { turnId: "topic-turn" },
    );
    const restored = log.events.map((event) => ({
      ...event,
      payload: JSON.parse(JSON.stringify(event.payload)),
    }));
    const snapshot = conversationSnapshotSchema.parse(runAll(restored).projection.getSnapshot());
    expect(snapshot.rows.window.find((row) => row.kind === "userInput")).toMatchObject({
      botGroupSource: source,
      attachments: [{ ref: "artifact://first" }, { ref: "artifact://second" }],
    });
  });

  it("TEL06: edit/rerun user row reserved canonical root sourceCommandId", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      {
        turnNumber: 1,
        input: "retry prompt",
        messageId: "user-retry",
        inputId: "command-edit",
        foregroundExecutionId: "foreground-edit",
        intent: {
          sourceCommandId: "command-edit",
          queueItemId: "queue-edit",
          clientId: "desktop",
          kind: "sendText",
          text: "retry prompt",
          admissionSeq: 2,
          admittedAt: 1_700_000_000_000,
          requestedDelivery: "startNow",
          admittedDelivery: "startNow",
          provenance: { sourceCommandId: "command-original" },
        },
      },
      { turnId: "turn-retry" },
    );

    const { projection } = runAll(log.events);
    expect(conversationSnapshotSchema.parse(projection.getSnapshot()).control.activeWorks).toEqual([
      expect.objectContaining({
        foregroundExecutionId: "foreground-edit",
        sourceCommandId: "command-edit",
      }),
    ]);
    expect(
      projection.getSnapshot().rows.window.find((row) => row.kind === "userInput"),
    ).toMatchObject({
      sourceCommandId: "command-edit",
      rootSourceCommandId: "command-original",
      productTurnId: "user-retry",
    });
  });

  it("PV4-08: canFork is only issued to the assistant at the end of the completedSuccess wheel, and it is still stable during subsequent turn running.", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "first", messageId: "user-1" },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_start", delta: "", done: false, assistantMessageId: "assistant-1" },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_end", delta: "", done: false },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "done", tokenCount: 1, toolCallCount: 0, duration: 1, resultType: "success" },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 2, input: "second", messageId: "user-2" },
      { turnId: "turn-2" },
    );

    const { projection } = runAll(log.events);
    const firstAssistant = projection
      .getSnapshot()
      .rows.window.find((row) => row.kind === "assistantText" && row.turnId === "user-1");
    expect(firstAssistant?.actions).toEqual({ canFork: true });
    expect(projection.resolveStableForkCandidate(firstAssistant!.rowId)).toEqual({
      ok: true,
      candidate: {
        boundaryMessageId: "assistant-1",
        productTurnId: "user-1",
        startMessageId: "user-1",
        transcriptTurnId: "turn-1",
      },
    });
    expect(projection.getSnapshot().control.phase).toBe("running");
  });

  it("PV4-08: Do not copy and reverse the complete rows window when the fork ability is solidified in the successful round", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "first", messageId: "user-1" },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_start", delta: "", done: false, assistantMessageId: "assistant-1" },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_end", delta: "", done: false },
      { turnId: "turn-1" },
    );

    const { projection } = runAll(log.events);
    const reverse = vi.spyOn(Array.prototype, "reverse").mockImplementation(() => {
      throw new Error("TurnComplete must not reverse the full rows window");
    });
    try {
      projection.applyEvent(
        log.push(
          SessionEventType.TurnComplete,
          {
            response: "done",
            tokenCount: 1,
            toolCallCount: 0,
            duration: 1,
            resultType: "success",
          },
          { turnId: "turn-1" },
        ),
      );
    } finally {
      reverse.mockRestore();
    }

    const assistant = projection
      .getSnapshot()
      .rows.window.find((row) => row.kind === "assistantText");
    expect(assistant?.actions?.canFork).toBe(true);
  });

  it("PV4-08: Neither the middle assistant section nor the interrupted turn can be forked", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "first", messageId: "user-1" },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_start", delta: "", done: false, assistantMessageId: "assistant-1a" },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_end", delta: "", done: false },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_start", delta: "", done: false, assistantMessageId: "assistant-1b" },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.TurnComplete,
      {
        response: "partial",
        tokenCount: 1,
        toolCallCount: 0,
        duration: 1,
        resultType: "cancelled",
      },
      { turnId: "turn-1" },
    );

    const { projection } = runAll(log.events);
    const assistants = projection
      .getSnapshot()
      .rows.window.filter((row) => row.kind === "assistantText");
    expect(assistants.every((row) => row.actions?.canFork !== true)).toBe(true);
    expect(projection.resolveStableForkCandidate(assistants[0]!.rowId)).toEqual({
      ok: false,
      reasonCode: "guard.forkTargetNotStable",
    });
    expect(projection.resolveStableForkCandidate(assistants[1]!.rowId)).toEqual({
      ok: false,
      reasonCode: "guard.forkTargetNotStable",
    });
  });

  it("OTC08: The output-limit Continue of the same turn only projects one cumulative assistantText", () => {
    const log = new EventLog();
    const turnId = "turn-output-continue";
    const appendAssistantResponse = (
      assistantMessageId: string,
      partId: string,
      text: string,
      stopReason: "length" | "end_turn",
    ) => {
      log.push(
        SessionEventType.ModelStreaming,
        {
          kind: "text_start",
          delta: "",
          done: false,
          assistantMessageId,
          partId,
        },
        { turnId },
      );
      log.push(
        SessionEventType.ModelStreaming,
        { kind: "text_delta", delta: text, done: false, assistantMessageId, partId },
        { turnId },
      );
      log.push(
        SessionEventType.ModelStreaming,
        { kind: "text_end", delta: "", done: false, assistantMessageId, partId },
        { turnId },
      );
      log.push(
        SessionEventType.ModelComplete,
        {
          content: text,
          stopReason,
          querySource: "main_turn",
          toolCallCount: 0,
          usage: {
            inputTokens: 1,
            outputTokens: 1,
            cacheReadTokens: 0,
            cacheWriteTokens: 0,
          },
        },
        { turnId },
      );
    };

    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "write a long reply", messageId: "user-output-continue" },
      { turnId },
    );
    appendAssistantResponse("assistant-p1", "part-p1", "even though the underlying ", "length");
    appendAssistantResponse("assistant-p2", "part-p2", "request has already been sent and stopped at ", "length");
    appendAssistantResponse("assistant-p3", "part-p3", "an unfinished position.", "end_turn");
    log.push(
      SessionEventType.TurnComplete,
      {
        response: "an unfinished position.",
        tokenCount: 3,
        toolCallCount: 0,
        duration: 3_000,
        resultType: "success",
      },
      { turnId },
    );

    const { projection, deltasPerEvent } = runAll(log.events);
    const assistantRows = projection
      .getSnapshot()
      .rows.window.filter((row) => row.kind === "assistantText");
    expect(assistantRows).toHaveLength(1);
    expect(assistantRows[0]).toMatchObject({
      text: "even though the underlying request has already been sent and stopped at an unfinished position.",
      state: "complete",
      assistantResponseId: "assistant-p3",
      entityId: "assistant-p3",
      actions: { canFork: true },
    });
    expect(
      deltasPerEvent
        .flat()
        .filter((delta) => delta.op === "row.appended" && delta.row.kind === "assistantText"),
    ).toHaveLength(1);
    expect(projection.getMessageIdForRow(assistantRows[0]!.rowId)).toBe("assistant-p3");
    const header = projection.getSnapshot().rows.window.find((row) => row.kind === "turnHeader");
    expect(projection.getMessageIdsForTurnRow(header!.rowId)).toEqual(
      expect.arrayContaining([
        "user-output-continue",
        "assistant-p1",
        "assistant-p2",
        "assistant-p3",
      ]),
    );
  });

  it("OTC08: Asynchronous session-title ModelComplete does not clear the Continue qualification of the main turn", () => {
    const log = new EventLog();
    const turnId = "turn-output-continue-with-title-sidecar";
    const appendAssistantResponse = (
      assistantMessageId: string,
      text: string,
      stopReason: "length" | "end_turn",
    ) => {
      log.push(
        SessionEventType.ModelStreaming,
        { kind: "text_start", delta: "", done: false, assistantMessageId },
        { turnId },
      );
      log.push(
        SessionEventType.ModelStreaming,
        { kind: "text_delta", delta: text, done: false, assistantMessageId },
        { turnId },
      );
      log.push(
        SessionEventType.ModelStreaming,
        { kind: "text_end", delta: "", done: false, assistantMessageId },
        { turnId },
      );
      log.push(
        SessionEventType.ModelComplete,
        {
          content: text,
          querySource: "main_turn",
          stopReason,
          toolCallCount: 0,
          usage: {},
        },
        { turnId },
      );
    };

    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "write a long reply", messageId: "user-output-title-sidecar" },
      { turnId },
    );
    appendAssistantResponse("assistant-title-p1", "main turn first segment ", "length");
    log.push(
      SessionEventType.ModelComplete,
      {
        content: "title",
        querySource: "session_title",
        stopReason: "end_turn",
        toolCallCount: 0,
        usage: {},
      },
      { turnId },
    );
    appendAssistantResponse("assistant-title-p2", "continued and finished concatenating.", "end_turn");

    const { projection } = runAll(log.events);
    const assistantRows = projection
      .getSnapshot()
      .rows.window.filter((row) => row.kind === "assistantText");
    expect(assistantRows).toHaveLength(1);
    expect(assistantRows[0]).toMatchObject({
      text: "main turn first segment continued and finished concatenating.",
      assistantResponseId: "assistant-title-p2",
      state: "complete",
    });
  });

  it.each([
    { label: "with tool boundary", stopReason: "length", toolCallCount: 1 },
    { label: "missing explicit zero-tool fact", stopReason: "length", toolCallCount: undefined },
    { label: "not output-limit", stopReason: "end_turn", toolCallCount: 0 },
  ] as const)("OTC08: does not reuse the assistantText row when $label", ({ stopReason, toolCallCount }) => {
    const log = new EventLog();
    const turnId = `turn-output-boundary-${stopReason}-${String(toolCallCount)}`;
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "run a tool", messageId: "user-output-tool-boundary" },
      { turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      {
        kind: "text_start",
        delta: "",
        done: false,
        assistantMessageId: "assistant-before-tool",
      },
      { turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_delta", delta: "Run the tool first.", done: false },
      { turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_end", delta: "", done: false },
      { turnId },
    );
    log.push(
      SessionEventType.ModelComplete,
      {
        content: "Run the tool first.",
        stopReason,
        querySource: "main_turn",
        ...(toolCallCount === undefined ? {} : { toolCallCount }),
        usage: {},
      },
      { turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      {
        kind: "text_start",
        delta: "",
        done: false,
        assistantMessageId: "assistant-after-tool",
      },
      { turnId },
    );

    const { projection } = runAll(log.events);
    expect(
      projection.getSnapshot().rows.window.filter((row) => row.kind === "assistantText"),
    ).toHaveLength(2);
  });

  it("A: Complete and successful turn - rows structure, phase, usage, schema are legal", () => {
    const log = new EventLog();
    basicTurnEvents(log);
    const { projection } = runAll(log.events);
    const snapshot = projection.getSnapshot();

    // Schema legality (the first gate for the M1 data model to be tempered by the reducer).
    expect(() => conversationSnapshotSchema.parse(snapshot)).not.toThrow();

    const kinds = snapshot.rows.window.map((row) => row.kind);
    expect(kinds).toEqual(["turnHeader", "userInput", "assistantText"]);

    const [header, userInput, assistant] = snapshot.rows.window;
    expect(header).toMatchObject({
      kind: "turnHeader",
      origin: "userInput",
      state: "completedSuccess",
      activeMs: 5000,
    });
    expect(userInput).toMatchObject({
      kind: "userInput",
      text: "write a hello world",
      origin: "realUser",
    });
    expect(assistant).toMatchObject({
      kind: "assistantText",
      text: "Hello world",
      state: "complete",
    });

    expect(snapshot.control.phase).toBe("completedSuccess");
    expect(snapshot.control.sessionEnded).toBe(true);
    expect(snapshot.control.canStop).toBe(false);
    expect(snapshot.inputRouting.mode).toBe("startNow");
    expect(snapshot.usage.contextWindow).toEqual({
      usedTokens: 150,
      maxTokens: 200_000,
      autoCompactThresholdTokens: null,
    });
    expect(snapshot.usage.cumulative.inputTokens).toBe(120);
    expect(snapshot.seq).toBe(log.events.length);
  });

  it("A: Main round usage retains cache hit rate and context breakdown", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "hi" }, { turnId: "turn-1" });
    log.push(
      SessionEventType.ModelComplete,
      {
        content: "done",
        stopReason: "end_turn",
        querySource: "main_turn",
        contextWindow: 200_000,
        usage: {
          inputTokens: 100,
          outputTokens: 20,
          cacheReadTokens: 80,
          cacheWriteTokens: 10,
        },
        cacheHit: {
          inputTokens: 100,
          cacheReadTokens: 80,
          cacheWriteTokens: 10,
          latestHitRate: 0.8,
          hitRate: 0.8,
          hitRateRequestCount: 1,
          totalInputTokens: 100,
          totalCacheReadTokens: 80,
          totalCacheWriteTokens: 10,
        },
        contextUsageBreakdown: [
          { source: "messages", chars: 900 },
          { source: "system_tool_schemas", chars: 100 },
        ],
      },
      { turnId: "turn-1" },
    );

    const { projection } = runAll(log.events);
    const contextWindow = projection.getSnapshot().usage.contextWindow;

    expect(contextWindow?.usedTokens).toBe(120);
    expect(contextWindow?.maxTokens).toBe(200_000);
    expect(contextWindow?.cache).toMatchObject({ hitRate: 0.8, totalCacheReadTokens: 80 });
    expect(contextWindow?.breakdown).toEqual([
      { source: "messages", chars: 900 },
      { source: "system_tool_schemas", chars: 100 },
    ]);
  });

  it("A: sidecar usage does not cover the input field context cache and breakdown", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "hi" }, { turnId: "turn-1" });
    log.push(
      SessionEventType.ModelComplete,
      {
        content: "title",
        stopReason: "end_turn",
        querySource: "session_title",
        contextWindow: 200_000,
        usage: {
          inputTokens: 100,
          outputTokens: 20,
          cacheReadTokens: 80,
          cacheWriteTokens: 10,
        },
        cacheHit: {
          inputTokens: 100,
          cacheReadTokens: 80,
          cacheWriteTokens: 10,
          latestHitRate: 0.8,
          hitRate: 0.8,
          hitRateRequestCount: 1,
          totalInputTokens: 100,
          totalCacheReadTokens: 80,
          totalCacheWriteTokens: 10,
        },
        contextUsageBreakdown: [{ source: "messages", chars: 900 }],
      },
      { turnId: "turn-1" },
    );

    const { projection } = runAll(log.events);

    expect(projection.getSnapshot().usage.contextWindow).toBeNull();
  });

  it("A: running period inputRouting=enqueue, after completion startNow", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "hi" }, { turnId: "turn-1" });
    const { projection } = runAll(log.events);
    expect(projection.getSnapshot().inputRouting.mode).toBe("enqueue");
    // Reason for regression: compact has been changed to typed FIFO during busy period, and the old golden assertion is still executed directly.
    // The access control is judged as unavailable; here, the completion state routing port promised by the title is also completed.
    expect(projection.getSnapshot().availability.compact.allowed).toBe(true);

    projection.applyEvent(
      log.push(
        SessionEventType.TurnComplete,
        {
          response: "done",
          tokenCount: 1,
          toolCallCount: 0,
          duration: 100,
          resultType: "success",
        },
        { turnId: "turn-1" },
      ),
    );
    expect(projection.getSnapshot().inputRouting.mode).toBe("startNow");
  });

  it("A: model-only input (goal continuation, etc.) does not generate userInput row", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(
      SessionEventType.TurnStarted,
      {
        turnNumber: 1,
        input: "continue the goal",
        inputSource: "goal-continuation",
        inputVisibility: "model-only",
      },
      { turnId: "turn-1" },
    );
    const { projection } = runAll(log.events);
    const kinds = projection.getSnapshot().rows.window.map((row) => row.kind);
    expect(kinds).toEqual(["turnHeader"]);
    expect(projection.getSnapshot().rows.window[0]).toMatchObject({
      origin: "goalContinuation",
    });
  });

  it("BG27/BG28: background model-only turn projects structured titles to turnHeader", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(
      SessionEventType.TurnStarted,
      {
        turnNumber: 1,
        input: "background result",
        inputSource: "background_task",
        inputVisibility: "model-only",
        originMeta: {
          backgroundSource: "subagent",
          title: "Review the projection chain",
          workId: "agent-review",
        },
      } as never,
      { turnId: "turn-background" },
    );

    const rows = runAll(log.events).projection.getSnapshot().rows.window;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: "turnHeader",
      origin: "backgroundResult",
      originMeta: {
        backgroundSource: "subagent",
        title: "Review the projection chain",
        workId: "agent-review",
      },
    });
  });

  it("Workflow final state notification: manifest payload is projected to turnHeader with originMeta (BG27 sister)", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    const workflowNotification = {
      kind: "terminal" as const,
      status: "completed" as const,
      summary: "nightly audit",
      result: "final artifact",
      resultForm: "prose" as const,
      reports: { count: 2, shown: 1, preview: ["first step"] },
      durationMs: 5_000,
    };
    log.push(
      SessionEventType.TurnStarted,
      {
        turnNumber: 1,
        input: "workflow result",
        inputSource: "background_task",
        inputVisibility: "model-only",
        originMeta: {
          backgroundSource: "workflow",
          title: "nightly audit",
          workId: "dwfrun-proj",
          workflowNotification,
        },
      } as never,
      { turnId: "turn-workflow" },
    );

    const rows = runAll(log.events).projection.getSnapshot().rows.window;
    expect(rows).toHaveLength(1);
    // originMeta is copied as a whole by the projection layer - the manifest payload rides for free and is not stripped away by field-by-field reconstruction.
    expect(rows[0]).toMatchObject({
      kind: "turnHeader",
      origin: "backgroundResult",
      originMeta: {
        backgroundSource: "workflow",
        title: "nightly audit",
        workId: "dwfrun-proj",
        workflowNotification,
      },
    });
  });

  it("BG26: Background Agent failure notification overrides launch ACK final state by tool-use-id", () => {
    const turnId = "turn-agent-launch";
    const toolCallId = "tool-agent-rate-limit";
    const error = "Requests are too frequent. Request id: bg26";
    const result = `Agent general-purpose task \"analyze the World Cup\" failed. ${error}`;
    const notification = [
      "<task-notification>",
      `<tool-use-id>${toolCallId}</tool-use-id>`,
      "<status>failed</status>",
      `<result>${result}</result>`,
      `<error>${error}</error>`,
      "</task-notification>",
    ].join("\n");
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "launch agent", messageId: "user-agent-launch" },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId,
        toolName: "Agent",
        input: {
          description: "analyze the World Cup",
          run_in_background: true,
          subagent_type: "general-purpose",
        },
        schedule: { parallelGroups: [[toolCallId]], executionOrder: [toolCallId] },
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallStarted,
      { toolCallId, toolName: "Agent", startedAt: new Date(1_700_000_003_000) },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallResult,
      {
        toolCallId,
        result: { success: true, content: "Async agent launched successfully." },
        duration: 1,
      },
      { turnId },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "", tokenCount: 0, toolCallCount: 1, duration: 1, resultType: "success" },
      { turnId },
    );
    log.push(
      SessionEventType.TurnStarted,
      {
        turnNumber: 2,
        input: notification,
        inputSource: "background_task",
        inputVisibility: "model-only",
        messageId: "user-agent-notification",
      },
      { turnId: "turn-agent-notification" },
    );

    const rows = runAll(log.events).projection.getSnapshot().rows.window;
    expect(rows.filter((row) => row.kind === "userInput")).toHaveLength(1);
    expect(
      rows.find((row) => row.kind === "toolCall" && row.toolCallId === toolCallId),
    ).toMatchObject({
      error: {
        code: "fault.runtime.backgroundTaskFailed",
        message: error,
      },
      output: { text: result },
      status: "error",
    });
  });

  it("BG26: For failure notifications without <error>, the failure reason is obtained based on originMeta.subagentResult and the summary is not parsed.", () => {
    const turnId = "turn-agent-launch";
    const toolCallId = "tool-agent-rate-limit";
    const error = "Requests are too frequent. Request id: bg26";
    // The failure notification does not contain <error>; the original failure text is structured and delivered by originMeta.subagentResult.
    // Hover only displays the original text of the provider.
    const summary = `Agent "analyze the World Cup" failed: ${error}`;
    const notification = [
      "<task-notification>",
      `<tool-use-id>${toolCallId}</tool-use-id>`,
      "<status>failed</status>",
      `<summary>${summary}</summary>`,
      "</task-notification>",
    ].join("\n");
    const toolRowFor = (originMeta?: Record<string, unknown>) => {
      const log = new EventLog();
      log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
      log.push(
        SessionEventType.TurnStarted,
        { turnNumber: 1, input: "launch agent", messageId: "user-agent-launch" },
        { turnId },
      );
      log.push(
        SessionEventType.ToolCallScheduled,
        {
          toolCallId,
          toolName: "Agent",
          input: {
            description: "analyze the World Cup",
            run_in_background: true,
            subagent_type: "general-purpose",
          },
          schedule: { parallelGroups: [[toolCallId]], executionOrder: [toolCallId] },
        },
        { turnId },
      );
      log.push(
        SessionEventType.ToolCallStarted,
        { toolCallId, toolName: "Agent", startedAt: new Date(1_700_000_003_000) },
        { turnId },
      );
      log.push(
        SessionEventType.ToolCallResult,
        {
          toolCallId,
          result: { success: true, content: "Async agent launched successfully." },
          duration: 1,
        },
        { turnId },
      );
      log.push(
        SessionEventType.TurnComplete,
        { response: "", tokenCount: 0, toolCallCount: 1, duration: 1, resultType: "success" },
        { turnId },
      );
      log.push(
        SessionEventType.TurnStarted,
        {
          turnNumber: 2,
          input: notification,
          inputSource: "background_task",
          inputVisibility: "model-only",
          messageId: "user-agent-notification",
          ...(originMeta ? { originMeta } : {}),
        },
        { turnId: "turn-agent-notification" },
      );

      const rows = runAll(log.events).projection.getSnapshot().rows.window;
      expect(rows.filter((row) => row.kind === "userInput")).toHaveLength(1);
      return rows.find((row) => row.kind === "toolCall" && row.toolCallId === toolCallId);
    };

    expect(
      toolRowFor({
        backgroundSource: "subagent",
        workId: "agent-bg26",
        title: "analyze the World Cup",
        subagentResult: { status: "failed", error },
      }),
    ).toMatchObject({
      error: { code: "fault.runtime.backgroundTaskFailed", message: error },
      output: { text: summary },
      status: "error",
    });
    // Product data does not depend on the visible copy of the model: when there is no structured result (merging round), the reason is not guessed from the summary.
    // Failure details return the entire summary.
    expect(toolRowFor()).toMatchObject({
      error: { code: "fault.runtime.backgroundTaskFailed", message: summary },
      status: "error",
    });
  });

  it("BG26: Merge notifications are projected in blocks, and failed tasks do not read the results of the next notification", () => {
    const turnId = "turn-agent-launch";
    const failedSummary = 'Agent "A" failed: Permission denied';
    const partialFailedSummary = 'Agent "C" failed: Requests are too frequent.';
    const notification = (toolCallId: string, lines: string[]) =>
      [
        "<task-notification>",
        `<tool-use-id>${toolCallId}</tool-use-id>`,
        ...lines,
        "</task-notification>",
      ].join("\n");
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "launch agents", messageId: "user-agent-launch" },
      { turnId },
    );
    for (const toolCallId of ["tool-agent-a", "tool-agent-b", "tool-agent-c"]) {
      log.push(
        SessionEventType.ToolCallScheduled,
        {
          toolCallId,
          toolName: "Agent",
          input: {
            description: toolCallId,
            run_in_background: true,
            subagent_type: "general-purpose",
          },
          schedule: { parallelGroups: [[toolCallId]], executionOrder: [toolCallId] },
        },
        { turnId },
      );
      log.push(
        SessionEventType.ToolCallResult,
        {
          toolCallId,
          result: { success: true, content: "Async agent launched successfully." },
          duration: 1,
        },
        { turnId },
      );
    }
    log.push(
      SessionEventType.TurnComplete,
      { response: "", tokenCount: 0, toolCallCount: 3, duration: 1, resultType: "success" },
      { turnId },
    );
    // The merge wheel's originMeta has only base fields, no per-task structured results.
    log.push(
      SessionEventType.TurnStarted,
      {
        turnNumber: 2,
        input: [
          notification("tool-agent-a", [
            "<status>failed</status>",
            `<summary>${failedSummary}</summary>`,
          ]),
          notification("tool-agent-b", [
            "<status>completed</status>",
            '<summary>Agent "B" finished</summary>',
            "<result>Tests passed</result>",
          ]),
          // The local agent failure notification contains <note>, and <result> is a partial report only given to the model.
          notification("tool-agent-c", [
            "<status>failed</status>",
            `<summary>${partialFailedSummary}</summary>`,
            "<note>A task-notification fires each time this agent stops.</note>",
            "<result>Interim findings: module A.</result>",
          ]),
        ].join("\n\n"),
        inputSource: "background_task",
        inputVisibility: "model-only",
        messageId: "user-agent-notification",
        originMeta: { backgroundSource: "subagent", workId: "agent-a", title: "A · B" },
      },
      { turnId: "turn-agent-notification" },
    );

    const rows = runAll(log.events).projection.getSnapshot().rows.window;
    const toolRow = (toolCallId: string) =>
      rows.find((row) => row.kind === "toolCall" && row.toolCallId === toolCallId);
    expect(toolRow("tool-agent-a")).toMatchObject({
      error: { code: "fault.runtime.backgroundTaskFailed", message: failedSummary },
      output: { text: failedSummary },
      status: "error",
    });
    expect(toolRow("tool-agent-b")).toMatchObject({
      output: { text: "Tests passed" },
      status: "success",
    });
    // Regression: The failure reason cannot be returned to the partial report, and the card output and hover are still the summary of this notification itself.
    expect(toolRow("tool-agent-c")).toMatchObject({
      error: { code: "fault.runtime.backgroundTaskFailed", message: partialFailedSummary },
      output: { text: partialFailedSummary },
      status: "error",
    });
  });

  // ── Group B: stop / late final state ──

  it("B: canceled turn - the streaming line ends as interrupted, phase=completedInterrupted", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "hi" }, { turnId: "turn-1" });
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_start", delta: "", done: false },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_delta", delta: "partial", done: false },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "", tokenCount: 0, toolCallCount: 0, duration: 1000, resultType: "cancelled" },
      { turnId: "turn-1" },
    );
    const { projection } = runAll(log.events);
    const snapshot = projection.getSnapshot();
    expect(snapshot.control.phase).toBe("completedInterrupted");
    const assistant = snapshot.rows.window.find((row) => row.kind === "assistantText");
    expect(assistant).toMatchObject({ text: "partial", state: "interrupted" });
    const header = snapshot.rows.window.find((row) => row.kind === "turnHeader");
    expect(header).toMatchObject({ state: "completedInterrupted" });
  });

  it("B/Structural 2: The late stream/tool ​​final state after stop is rejected, and the projection remains unchanged byte by byte.", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "hi" }, { turnId: "turn-1" });
    log.push(
      SessionEventType.TurnComplete,
      { response: "", tokenCount: 0, toolCallCount: 0, duration: 100, resultType: "cancelled" },
      { turnId: "turn-1" },
    );
    const { projection } = runAll(log.events);
    const before = structuredClone(projection.getSnapshot());

    const late = new EventLog();
    late.push(
      SessionEventType.ModelStreaming,
      { kind: "text_delta", delta: "ghost", done: false },
      { turnId: "turn-1" },
    );
    late.push(
      SessionEventType.ToolCallResult,
      { toolCallId: "tc-1", result: { success: true, content: "ghost" }, duration: 1 },
      { turnId: "turn-1" },
    );
    for (const event of late.events) {
      expect(projection.applyEvent(event)).toEqual([]);
    }
    expect({ ...projection.getSnapshot(), seq: before.seq }).toEqual(before);
  });

  // ── O/Q group: tool call state machine and permission interaction ──

  it("CUA: The PID tool solidifies the most recent successful list_apps snapshot in the order of events", () => {
    const turnId = "turn-cua-app-snapshot";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "operate the app" }, { turnId });
    const listApps = (id: string, name: string, success = true) => {
      log.push(
        SessionEventType.ToolCallScheduled,
        {
          toolCallId: id,
          toolName: "mcp__computer-use__list_apps",
          input: {},
          schedule: { parallelGroups: [[id]], executionOrder: [id] },
        },
        { turnId },
      );
      log.push(
        SessionEventType.ToolCallResult,
        {
          toolCallId: id,
          result: {
            success,
            content: success
              ? JSON.stringify([{ pid: 42, name, bundle_id: `com.example.${name}` }])
              : "failed",
            ...(!success ? { error: { type: "toolFailed", message: "failed" } } : {}),
          },
          duration: 1,
        },
        { turnId },
      );
    };
    const scheduleKey = (
      id: string,
      toolName = "mcp__computer-use__key",
      appRef: unknown = { pid: 42 },
    ) =>
      log.push(
        SessionEventType.ToolCallScheduled,
        {
          toolCallId: id,
          toolName,
          input: { app_ref: appRef, key: "TAB" },
          schedule: { parallelGroups: [[id]], executionOrder: [id] },
        },
        { turnId },
      );

    listApps("list-1", "One");
    scheduleKey("key-1");
    listApps("list-failed", "Ignored", false);
    scheduleKey("key-after-failure");
    listApps("list-2", "Two");
    scheduleKey("key-2");
    scheduleKey("bundle-only", "mcp__computer-use__get_app_state", {
      bundle_id: "com.example.Two",
    });
    scheduleKey("serialized-pid", "mcp__computer-use__get_app_state", '{"pid":42}');
    scheduleKey("lookalike", "mcp__other__computer-use__key");

    const rows = runAll(log.events).projection.getSnapshot().rows.window;
    const appOf = (id: string) => {
      const row = rows.find(
        (candidate) => candidate.kind === "toolCall" && candidate.toolCallId === id,
      );
      return row?.kind === "toolCall" ? row.cuaApp : undefined;
    };
    expect(appOf("key-1")).toEqual({ pid: 42, name: "One", bundleId: "com.example.One" });
    expect(appOf("key-after-failure")).toEqual({
      pid: 42,
      name: "One",
      bundleId: "com.example.One",
    });
    expect(appOf("key-2")).toEqual({ pid: 42, name: "Two", bundleId: "com.example.Two" });
    expect(appOf("bundle-only")).toEqual({
      pid: 42,
      name: "Two",
      bundleId: "com.example.Two",
    });
    expect(appOf("serialized-pid")).toEqual({
      pid: 42,
      name: "Two",
      bundleId: "com.example.Two",
    });
    expect(appOf("lookalike")).toBeUndefined();
  });

  it("CUA: Keep list_apps snapshot after atomic live projection commit", () => {
    const turnId = "turn-cua-atomic-snapshot";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "operate Feishu" }, { turnId });
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: "list-apps",
        toolName: "mcp__computer-use__list_apps",
        input: {},
        schedule: { parallelGroups: [["list-apps"]], executionOrder: ["list-apps"] },
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallResult,
      {
        toolCallId: "list-apps",
        result: {
          success: true,
          content: JSON.stringify([{ pid: 691, name: "Feishu", bundle_id: "com.electron.lark" }]),
        },
        duration: 1,
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: "get-app-state",
        toolName: "mcp__computer-use__get_app_state",
        input: { app_ref: '{"pid":691}', title: "view the current Feishu screen" },
        schedule: {
          parallelGroups: [["get-app-state"]],
          executionOrder: ["get-app-state"],
        },
      },
      { turnId },
    );

    const projection = new ProductProjection("session-1", "epoch-1");
    for (const event of log.events) {
      expect(projection.applyEventAtomically(event, () => true)).not.toBeNull();
    }

    const row = projection
      .getSnapshot()
      .rows.window.find(
        (candidate) => candidate.kind === "toolCall" && candidate.toolCallId === "get-app-state",
      );
    expect(row?.kind === "toolCall" ? row.cuaApp : undefined).toEqual({
      pid: 691,
      name: "Feishu",
      bundleId: "com.electron.lark",
    });
  });

  it("BTA01: Keep turn-end Node REPL image display to live tool row", () => {
    const turnId = "turn-browser-shot";
    const toolCallId = "tool-browser-shot";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "open the page" }, { turnId });
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId,
        toolName: "mcp__node_repl__js",
        input: { source: "browser_turn_end" },
        schedule: { parallelGroups: [[toolCallId]], executionOrder: [toolCallId] },
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallResult,
      {
        toolCallId,
        result: {
          success: true,
          content: "",
          display: {
            kind: "node_repl_images",
            source: "browser_turn_end",
            images: [{ base64: "AAAA", mimeType: "image/png" }],
          },
        },
        duration: 0,
      },
      { turnId },
    );

    const snapshot = runAll(log.events).projection.getSnapshot();
    expect(() => conversationSnapshotSchema.parse(snapshot)).not.toThrow();
    expect(
      snapshot.rows.window.find((row) => row.kind === "toolCall" && row.toolCallId === toolCallId),
    ).toMatchObject({
      status: "success",
      display: { kind: "node_repl_images", source: "browser_turn_end" },
    });
  });

  it("CUA: Keep screenshots of real-time tool results displayed to output", () => {
    const turnId = "turn-cua-screenshot";
    const toolCallId = "tool-cua-screenshot";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "screenshot" }, { turnId });
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId,
        toolName: "mcp__computer-use__computer-use",
        input: { action: "screenshot" },
        schedule: { parallelGroups: [[toolCallId]], executionOrder: [toolCallId] },
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallResult,
      {
        toolCallId,
        result: {
          success: true,
          content: "[Attached image/jpeg: MCP image]",
          display: {
            kind: "cua",
            schemaVersion: 1,
            toolName: "computer-use",
            status: "success",
            input: '{"action":"screenshot"}',
            media: [{ mimeType: "image/jpeg", data: "AAAA" }],
          },
        },
        duration: 10,
      },
      { turnId },
    );

    expect(
      runAll(log.events)
        .projection.getSnapshot()
        .rows.window.find((row) => row.kind === "toolCall" && row.toolCallId === toolCallId),
    ).toMatchObject({
      status: "success",
      output: {
        text: "[Attached image/jpeg: MCP image]",
        display: {
          kind: "cua",
          media: [{ mimeType: "image/jpeg", data: "AAAA" }],
        },
      },
    });
  });

  it.each([
    {
      toolName: "TaskOutput",
      display: {
        kind: "task_output",
        retrievalStatus: "not_ready",
        taskStatus: "running",
        output: "partial output",
      } as const,
    },
    {
      toolName: "RespondToCoordinator",
      display: {
        kind: "respond_to_coordinator",
        status: "success",
      } as const,
    },
    {
      toolName: "CreateWorkflow",
      display: {
        kind: "create_workflow",
        ok: true,
        errorCount: 0,
        diagnostics: [],
        causalityGraph: {
          steps: [
            {
              id: "ask#1",
              kind: "ask",
              label: "scout",
              line: 3,
              column: 20,
              lane: "actor#1",
            },
          ],
          lanes: [{ id: "actor#1", name: "scout", line: 3, column: 11 }],
          // The second layer is subagent-oriented: one participant card + handover edge per stage (docs/dynamic-workflow/presentation.md).
          participants: [
            { id: "unphased:actor#1", phase: "unphased", lane: "actor#1", steps: ["ask#1"] },
          ],
          handoffs: [],
          sink: ["ask#1"],
        },
      } as const,
    },
    // Five display kinds of observation workflow tools (spec: docs/dynamic-workflow/launch.md "Run introspection tools"
    // "Tool card display", the same file as "The model catalog") - if the whitelist is not released, the whole piece will be peeled off, and the UI can only return to the text projection.
    {
      toolName: "GetWorkflowRun",
      display: {
        kind: "get_workflow_run",
        runId: "wf_demo",
        label: "demo",
        status: "running",
        usage: {
          spentTokens: 1_000,
          nodesObserved: 3,
          nodesRunning: 1,
          nodesCompleted: 2,
          nodesFailed: 0,
        },
        actors: [{ siteId: "agent#1", ordinal: 1, name: "scout" }],
        logTail: [{ sequence: 1, message: "started" }],
      } as const,
    },
    {
      toolName: "ListWorkflowRuns",
      display: {
        kind: "list_workflow_runs",
        runs: [
          {
            runId: "wf_demo",
            label: "demo",
            labelSource: "name",
            status: "completed",
            ownedByThisSession: true,
            createdAt: 1,
            updatedAt: 2,
            spentTokens: 42,
          },
        ],
      } as const,
    },
    {
      toolName: "EvalWorkflowSnippet",
      display: {
        kind: "eval_workflow_snippet",
        ok: true,
        diagnostics: [],
        logs: ["glob matched 3 files"],
        response: "3",
        durationMs: 120,
      } as const,
    },
    {
      toolName: "ResumeWorkflowRun",
      display: {
        kind: "resume_workflow_run",
        runId: "wf_demo",
      } as const,
    },
    // Model catalog card (spec: docs/dynamic-workflow/launch.md "The model catalog"): The whitelist missed it,
    // The UI can only return the `<models>` text that starts with providerId.
    {
      toolName: "ListModels",
      display: {
        kind: "list_models",
        current: "account:pixcode-team-coding-plan/GLM-5.3-Flash",
        models: [
          {
            id: "account:pixcode-team-coding-plan/GLM-5.3-Flash",
            providerId: "account:pixcode-team-coding-plan",
            modelId: "GLM-5.3-Flash",
            providerLabel: "account provider",
            reasoningLevels: ["low", "medium", "high"],
            defaultReasoningLevel: "high",
            contextWindow: 128_000,
          },
        ],
      } as const,
    },
    {
      toolName: "ListSavedWorkflows",
      display: {
        kind: "saved_workflow_list",
        workflows: [
          {
            name: "nightly-sync",
            scope: "project",
            path: ".pixcode/workflows/nightly-sync.dwf.ts",
            argNames: ["question"],
          },
        ],
      } as const,
    },
  ])("Keep $toolName display to live tool row", ({ toolName, display }) => {
    const turnId = `turn-${toolName}`;
    const toolCallId = `tool-${toolName}`;
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run tool" }, { turnId });
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId,
        toolName,
        input: {},
        schedule: { parallelGroups: [[toolCallId]], executionOrder: [toolCallId] },
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallResult,
      {
        toolCallId,
        result: {
          success: true,
          content: "provider content remains independent",
          display,
        },
        duration: 0,
      },
      { turnId },
    );

    expect(
      runAll(log.events)
        .projection.getSnapshot()
        .rows.window.find((row) => row.kind === "toolCall" && row.toolCallId === toolCallId),
    ).toMatchObject({
      status: "success",
      display,
      output: { text: "provider content remains independent" },
    });
  });

  it("Do not open undeclared display kind to V4 row incidentally", () => {
    const turnId = "turn-file-diff-display";
    const toolCallId = "tool-file-diff-display";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "edit file" }, { turnId });
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId,
        toolName: "Edit",
        input: {},
        schedule: { parallelGroups: [[toolCallId]], executionOrder: [toolCallId] },
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallResult,
      {
        toolCallId,
        result: {
          success: true,
          content: "updated",
          display: {
            kind: "file_diff",
            filePath: "/workspace/app.ts",
            additions: 1,
            deletions: 0,
            structuredPatch: [],
            truncated: false,
          },
        },
        duration: 0,
      },
      { turnId },
    );

    const row = runAll(log.events)
      .projection.getSnapshot()
      .rows.window.find((candidate) => candidate.kind === "toolCall");
    expect(row).not.toHaveProperty("display");
  });

  it("Do not materialize mirrored RespondToCoordinator to parent session", () => {
    const turnId = "turn-mirrored-response";
    const toolCallId = "tool_subagent_agent-1_response";
    const mirrored = {
      agentId: "agent-1",
      agentType: "general-purpose",
      childSessionId: "session-child-1",
      childToolCallId: "response",
      parentToolCallId: "parent-agent-call",
      source: "subagent",
    };
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run child" }, { turnId });
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        ...mirrored,
        toolCallId,
        toolName: "RespondToCoordinator",
        input: { summary: "reply", message: "details" },
        schedule: { parallelGroups: [[toolCallId]], executionOrder: [toolCallId] },
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallResult,
      {
        ...mirrored,
        toolCallId,
        result: {
          success: true,
          content: "Response response-1 was queued for the coordinator.",
          display: { kind: "respond_to_coordinator", status: "success" },
        },
        duration: 0,
      },
      { turnId },
    );

    expect(
      runAll(log.events)
        .projection.getSnapshot()
        .rows.window.filter((row) => row.kind === "toolCall"),
    ).toEqual([]);
  });

  it("MCP discovery displays metadata into the live tool row without relying on synthetic tool name resolution", () => {
    const turnId = "turn-mcp-presentation";
    const toolCallId = "tool-mcp-presentation";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "query the issue" }, { turnId });
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId,
        toolName: "custom-provider-visible-name",
        input: { query: "is:open" },
        display: {
          kind: "mcp_tool",
          serverName: "company-github-prod",
          toolName: "issue_query_v2",
          description: "Query issues visible to the current user.",
        },
        schedule: { parallelGroups: [[toolCallId]], executionOrder: [toolCallId] },
      },
      { turnId },
    );

    const pendingRow = runAll(log.events.slice(0, 3))
      .projection.getSnapshot()
      .rows.window.find((row) => row.kind === "toolCall" && row.toolCallId === toolCallId);
    expect(pendingRow).toMatchObject({
      status: "inputStreaming",
      display: { kind: "mcp_tool", toolName: "issue_query_v2" },
    });
    log.push(
      SessionEventType.ToolCallResult,
      {
        toolCallId,
        result: {
          success: true,
          content: "12 issues",
          display: {
            kind: "mcp_tool",
            serverName: "company-github-prod",
            toolName: "issue_query_v2",
            description: "Query issues visible to the current user.",
          },
        },
        duration: 12,
      },
      { turnId },
    );

    expect(
      runAll(log.events)
        .projection.getSnapshot()
        .rows.window.find((row) => row.kind === "toolCall" && row.toolCallId === toolCallId),
    ).toMatchObject({
      toolName: "custom-provider-visible-name",
      status: "success",
      display: {
        kind: "mcp_tool",
        serverName: "company-github-prod",
        toolName: "issue_query_v2",
      },
    });
  });

  it("MCP display remains unchanged across running, failed and stopped lifecycle updates", () => {
    const display = {
      kind: "mcp_tool" as const,
      serverName: "firebase",
      toolName: "get_environment",
    };
    const createLog = () => {
      const log = new EventLog();
      log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
      log.push(
        SessionEventType.TurnStarted,
        { turnNumber: 1, input: "inspect" },
        { turnId: "turn-mcp-lifecycle" },
      );
      log.push(
        SessionEventType.ToolCallScheduled,
        {
          toolCallId: "mcp-lifecycle",
          toolName: "opaque-name",
          input: {},
          display,
          schedule: { parallelGroups: [["mcp-lifecycle"]], executionOrder: ["mcp-lifecycle"] },
        },
        { turnId: "turn-mcp-lifecycle" },
      );
      log.push(
        SessionEventType.ToolCallStarted,
        { toolCallId: "mcp-lifecycle", toolName: "opaque-name", startedAt: new Date() },
        { turnId: "turn-mcp-lifecycle" },
      );
      return log;
    };

    const failedLog = createLog();
    failedLog.push(
      SessionEventType.ToolCallError,
      { toolCallId: "mcp-lifecycle", error: { type: "tool_failed", message: "boom" } },
      { turnId: "turn-mcp-lifecycle" },
    );
    const failedRow = runAll(failedLog.events).projection.getSnapshot().rows.window.at(-1);
    expect(failedRow).toMatchObject({ status: "error", display });

    const stoppedLog = createLog();
    stoppedLog.push(
      SessionEventType.TurnComplete,
      { response: "", tokenCount: 0, toolCallCount: 1, duration: 1, resultType: "cancelled" },
      { turnId: "turn-mcp-lifecycle" },
    );
    const stoppedRow = runAll(stoppedLog.events).projection.getSnapshot().rows.window.at(-1);
    expect(stoppedRow).toMatchObject({ status: "cancelled", display });
  });

  it("The tool proactively cancels errors and directly projects them as canceled without waiting for turn complete correction.", () => {
    const turnId = "turn-tool-cancelled";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run long bash" }, { turnId });
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: "bash-cancelled",
        toolName: "Bash",
        input: { command: "sleep 60" },
        schedule: { parallelGroups: [["bash-cancelled"]], executionOrder: ["bash-cancelled"] },
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallStarted,
      { toolCallId: "bash-cancelled", toolName: "Bash", startedAt: new Date() },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallError,
      {
        toolCallId: "bash-cancelled",
        error: {
          code: "TOOL_CANCELLED",
          type: "tool_cancelled",
          message: "Bash was cancelled and the child process was asked to stop",
        },
      },
      { turnId },
    );

    const row = runAll(log.events).projection.getSnapshot().rows.window.at(-1);
    expect(row).toMatchObject({ kind: "toolCall", status: "cancelled" });
  });

  it("O/Q: tool input flow → permission waiting → release execution → successful final state", () => {
    const turnId = "turn-1";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run ls" }, { turnId });
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "tool_input_start", delta: "", done: false, toolCallId: "tc-1", toolName: "bash" },
      { turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "tool_input_delta", delta: '{"command":"ls"}', done: false, toolCallId: "tc-1" },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: "tc-1",
        toolName: "bash",
        input: { command: "ls" },
        schedule: { parallelGroups: [["tc-1"]], executionOrder: ["tc-1"] },
      },
      { turnId },
    );
    log.push(
      SessionEventType.PermissionRequested,
      {
        requestId: "req-1",
        toolCallId: "tc-1",
        toolName: "bash",
        riskLevel: "medium",
        reason: "Run shell command",
        input: { command: "ls" },
        suggestedPermissionUpdates: [
          {
            behavior: "allow",
            rules: [{ ruleContent: "pnpm run lint:*", toolName: "Bash" }],
            type: "addRules",
          },
        ],
      },
      { turnId },
    );

    const { projection } = runAll(log.events);
    const pending = projection.getSnapshot();
    const toolRow = pending.rows.window.find((row) => row.kind === "toolCall");
    expect(toolRow).toMatchObject({
      status: "pendingApproval",
      inputText: '{"command":"ls"}',
      approvalInteractionId: "req-1",
    });
    expect(pending.pendingInteractions).toHaveLength(1);
    expect(pending.pendingInteractions[0]).toMatchObject({
      kind: "permission",
      anchorRowId: toolRow?.rowId,
    });
    expect(pending.pendingInteractions[0]?.payload).toMatchObject({
      freeText: true,
      options: [
        { optionId: "allowOnce", response: { decision: "allow" } },
        {
          optionId: "allowAlways",
          response: {
            decision: "allow",
            permissionUpdates: [
              {
                behavior: "allow",
                rules: [{ ruleContent: "pnpm run lint:*", toolName: "Bash" }],
                type: "addRules",
              },
            ],
          },
        },
        { optionId: "deny", response: { decision: "deny" } },
      ],
    });

    const resume = new EventLog();
    // Recounting EventLog seq from 1 does not affect the assertion body (the seq water level is asserted separately on group A).
    resume.push(
      SessionEventType.PermissionResolved,
      { requestId: "req-1", toolCallId: "tc-1", decision: "allow" },
      { turnId },
    );
    resume.push(
      SessionEventType.ToolCallStarted,
      { toolCallId: "tc-1", toolName: "bash", startedAt: new Date() },
      { turnId },
    );
    resume.push(
      SessionEventType.ToolCallResult,
      { toolCallId: "tc-1", result: { success: true, content: "file-a\nfile-b" }, duration: 42 },
      { turnId },
    );
    for (const event of resume.events) projection.applyEvent(event);

    const done = projection.getSnapshot();
    expect(done.pendingInteractions).toHaveLength(0);
    const doneRow = done.rows.window.find((row) => row.kind === "toolCall");
    expect(doneRow).toMatchObject({
      status: "success",
      output: { text: "file-a\nfile-b" },
    });
    expect(
      doneRow && "approvalInteractionId" in doneRow && doneRow.approvalInteractionId,
    ).toBeFalsy();
  });

  it.each([
    { label: "empty string", streamName: "" },
    { label: "whitespace only", streamName: " \t " },
  ])("O/ETN: $label tool name only participates in recovery, and does not materialize visible tool rows", ({ streamName }) => {
    const turnId = "turn-empty-tool-name";
    const toolCallId = "call-empty-tool-name";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "continue" }, { turnId });
    log.push(
      SessionEventType.ModelStreaming,
      {
        kind: "tool_input_start",
        delta: "",
        done: false,
        toolCallId,
        toolName: streamName,
      },
      { turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      {
        kind: "tool_input_delta",
        delta: '{"value":1}',
        done: false,
        toolCallId,
      },
      { turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      {
        kind: "tool_call",
        delta: "",
        done: true,
        input: { value: 1 },
        toolCallId,
        toolName: streamName,
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallError,
      {
        toolCallId,
        error: {
          type: "fault.runtime.toolFailed",
          message: "Model returned an invalid tool call: tool name is empty.",
        },
      },
      { turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_start", delta: "", done: false },
      { turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_delta", delta: "continued", done: false },
      { turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_end", delta: "", done: false },
      { turnId },
    );
    log.push(
      SessionEventType.TurnComplete,
      {
        response: "continued",
        tokenCount: 1,
        toolCallCount: 1,
        duration: 10,
        resultType: "success",
      },
      { turnId },
    );

    const { deltasPerEvent, projection, snapshots } = runAll(log.events);
    expect(projection.getSnapshot().rows.window.filter((row) => row.kind === "toolCall")).toEqual(
      [],
    );
    expect(
      projection.getSnapshot().rows.window.find((row) => row.kind === "assistantText"),
    ).toMatchObject({ text: "continued", state: "complete" });
    expect(
      deltasPerEvent
        .flat()
        .some(
          (delta) =>
            (delta.op === "row.appended" || delta.op === "row.upserted") &&
            delta.row.kind === "toolCall",
        ),
    ).toBe(false);
    const direct = applyConversationDeltas(snapshots[0]!, deltasPerEvent.flat());
    for (const profile of [DELIVERY_PROFILES.continuous, DELIVERY_PROFILES.replayable]) {
      const delivered = coalesceConversationDeltas(
        filterConversationDeltasForProfile(deltasPerEvent.flat(), profile),
      );
      expect(applyConversationDeltas(snapshots[0]!, delivered)).toEqual(direct);
    }
  });

  it("O/ETN: Legal empty_tool_name tool retains live and replayable visible life cycle", () => {
    const turnId = "turn-legitimate-empty-tool-name";
    const toolCallId = "call-legitimate-empty-tool-name";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run tool" }, { turnId });
    log.push(
      SessionEventType.ModelStreaming,
      {
        kind: "tool_input_start",
        delta: "",
        done: false,
        toolCallId,
        toolName: "empty_tool_name",
      },
      { turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      {
        kind: "tool_input_delta",
        delta: '{"value":1}',
        done: false,
        toolCallId,
      },
      { turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      {
        kind: "tool_call",
        delta: "",
        done: true,
        input: { value: 1 },
        toolCallId,
        toolName: "empty_tool_name",
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId,
        toolName: "empty_tool_name",
        input: { value: 1 },
        schedule: { parallelGroups: [[toolCallId]], executionOrder: [toolCallId] },
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallResult,
      {
        toolCallId,
        result: { success: true, content: "ok" },
        duration: 1,
      },
      { turnId },
    );

    const { deltasPerEvent, projection, snapshots } = runAll(log.events);
    expect(
      projection.getSnapshot().rows.window.find((row) => row.kind === "toolCall"),
    ).toMatchObject({
      input: { value: 1 },
      status: "success",
      toolCallId,
      toolName: "empty_tool_name",
    });
    const direct = applyConversationDeltas(snapshots[0]!, deltasPerEvent.flat());
    for (const profile of [DELIVERY_PROFILES.continuous, DELIVERY_PROFILES.replayable]) {
      const delivered = coalesceConversationDeltas(
        filterConversationDeltasForProfile(deltasPerEvent.flat(), profile),
      );
      expect(applyConversationDeltas(snapshots[0]!, delivered)).toEqual(direct);
    }
  });

  it("O/ETN: Ordinary non-empty unknown tool still retains the terminal error tool line", () => {
    const turnId = "turn-unknown-tool";
    const toolCallId = "call-unknown-tool";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "continue" }, { turnId });
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId,
        toolName: "DefinitelyMissingTool",
        input: {},
        schedule: { parallelGroups: [[toolCallId]], executionOrder: [toolCallId] },
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallError,
      {
        toolCallId,
        error: { type: "fault.runtime.toolNotFound", message: "Tool not found" },
      },
      { turnId },
    );

    expect(
      runAll(log.events)
        .projection.getSnapshot()
        .rows.window.find((row) => row.kind === "toolCall"),
    ).toMatchObject({
      toolCallId,
      toolName: "DefinitelyMissingTool",
      status: "error",
    });
  });

  it.each(["Write", "Edit"])(
    "STIP06: %s first packet immediately; subsequent inputText is merged once per second by event timestamp",
    (toolName) => {
      const turnId = "turn-file-tool";
      const base = 1_700_000_010_000;
      const log = new EventLog();
      log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
      log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "modify file" }, { turnId });
      log.push(
        SessionEventType.ModelStreaming,
        { kind: "tool_input_start", delta: "", done: false, toolCallId: "tc-file", toolName },
        { timestampMs: base, turnId },
      );
      log.push(
        SessionEventType.ModelStreaming,
        {
          kind: "tool_input_delta",
          delta: '{"file_path":"src/app.ts",',
          done: false,
          toolCallId: "tc-file",
        },
        { timestampMs: base + 100, turnId },
      );
      log.push(
        SessionEventType.ModelStreaming,
        { kind: "tool_input_delta", delta: '"content":"a', done: false, toolCallId: "tc-file" },
        { timestampMs: base + 400, turnId },
      );
      log.push(
        SessionEventType.ModelStreaming,
        { kind: "tool_input_delta", delta: 'b"}', done: false, toolCallId: "tc-file" },
        { timestampMs: base + 1_100, turnId },
      );

      const { deltasPerEvent, projection } = runAll(log.events);
      expect(inputTextAppends(deltasPerEvent[3] ?? [])).toEqual(['{"file_path":"src/app.ts",']);
      expect(inputTextAppends(deltasPerEvent[4] ?? [])).toEqual([]);
      expect(inputTextAppends(deltasPerEvent[5] ?? [])).toEqual(['"content":"ab"}']);
      expect(
        projection.getSnapshot().rows.window.find((row) => row.kind === "toolCall"),
      ).toMatchObject({ inputText: '{"file_path":"src/app.ts","content":"ab"}' });

      const estimateProjection = new ProductProjection("session-1", "epoch-1");
      const appendEstimates = log.events.map((event) => {
        const estimate = estimateProjection.establishedStreamingAppend(event);
        estimateProjection.applyEvent(event);
        return estimate;
      });
      expect(appendEstimates.slice(3)).toEqual([
        '{"file_path":"src/app.ts",',
        "",
        '"content":"ab"}',
      ]);
    },
  );

  it("STIP07: Write input end immediately flushes unpublished suffix in the window", () => {
    const turnId = "turn-write-end";
    const base = 1_700_000_020_000;
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "write" }, { turnId });
    log.push(
      SessionEventType.ModelStreaming,
      {
        kind: "tool_input_start",
        delta: "",
        done: false,
        toolCallId: "tc-write",
        toolName: "Write",
      },
      { timestampMs: base, turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "tool_input_delta", delta: '{"content":"a', done: false, toolCallId: "tc-write" },
      { timestampMs: base + 100, turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "tool_input_delta", delta: 'b"}', done: false, toolCallId: "tc-write" },
      { timestampMs: base + 200, turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "tool_input_end", delta: "", done: true, toolCallId: "tc-write" },
      { timestampMs: base + 300, turnId },
    );

    const { deltasPerEvent, projection } = runAll(log.events);
    expect(inputTextAppends(deltasPerEvent[4] ?? [])).toEqual([]);
    expect(inputTextAppends(deltasPerEvent[5] ?? [])).toEqual(['b"}']);
    expect(
      projection.getSnapshot().rows.window.find((row) => row.kind === "toolCall"),
    ).toMatchObject({ inputText: '{"content":"ab"}' });
  });

  it("STIP07: When Write is canceled, put the suffix in the window into the canceled row", () => {
    const turnId = "turn-write-cancel";
    const base = 1_700_000_030_000;
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "write" }, { turnId });
    log.push(
      SessionEventType.ModelStreaming,
      {
        kind: "tool_input_start",
        delta: "",
        done: false,
        toolCallId: "tc-write",
        toolName: "Write",
      },
      { timestampMs: base, turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "tool_input_delta", delta: '{"content":"a', done: false, toolCallId: "tc-write" },
      { timestampMs: base + 100, turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "tool_input_delta", delta: 'b"}', done: false, toolCallId: "tc-write" },
      { timestampMs: base + 200, turnId },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "", tokenCount: 0, toolCallCount: 0, duration: 300, resultType: "cancelled" },
      { timestampMs: base + 300, turnId },
    );

    const { deltasPerEvent, projection } = runAll(log.events);
    expect(inputTextAppends(deltasPerEvent[4] ?? [])).toEqual([]);
    expect(
      projection.getSnapshot().rows.window.find((row) => row.kind === "toolCall"),
    ).toMatchObject({ status: "cancelled", inputText: '{"content":"ab"}' });
  });

  it("STIP08: Non-Write/Edit tools retain per-projection increments", () => {
    const turnId = "turn-bash";
    const base = 1_700_000_040_000;
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run" }, { turnId });
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "tool_input_start", delta: "", done: false, toolCallId: "tc-bash", toolName: "Bash" },
      { timestampMs: base, turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "tool_input_delta", delta: '{"command":"p', done: false, toolCallId: "tc-bash" },
      { timestampMs: base + 100, turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "tool_input_delta", delta: 'wd"}', done: false, toolCallId: "tc-bash" },
      { timestampMs: base + 200, turnId },
    );

    const { deltasPerEvent } = runAll(log.events);
    expect(inputTextAppends(deltasPerEvent[3] ?? [])).toEqual(['{"command":"p']);
    expect(inputTextAppends(deltasPerEvent[4] ?? [])).toEqual(['wd"}']);
  });

  it("Q: AskUserQuestion permission waiting state → structured userInput pendingInteraction", () => {
    const turnId = "turn-ask";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "help me build a pomodoro timer" }, { turnId });
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: "ask-1",
        toolName: "AskUserQuestion",
        input: {
          questions: [
            {
              question: "What form should this pomodoro clock take?",
              header: "Form",
              options: [
                { label: "standalone new page", description: "new page", preview: "new page preview" },
                { label: "standalone widget view", description: "embed in the existing UI" },
              ],
            },
          ],
        },
        schedule: { parallelGroups: [["ask-1"]], executionOrder: ["ask-1"] },
      },
      { turnId },
    );
    log.push(
      SessionEventType.PermissionRequested,
      {
        requestId: "ask-request-1",
        toolCallId: "ask-1",
        toolName: "AskUserQuestion",
        riskLevel: "low",
        reason: "AskUserQuestion pauses execution to collect answers from the user",
        origin: {
          kind: "subagent",
          agentId: "agent-ask",
          agentType: "general-purpose",
          childSessionId: "sess-child-ask",
          description: "Ask from child",
          parentSessionId: "session-1",
          parentToolCallId: "call-parent-agent",
          parentTurnId: turnId,
        },
        input: {
          questions: [
            {
              question: "What form should this pomodoro clock take?",
              header: "Form",
              options: [
                { label: "standalone new page", description: "new page", preview: "new page preview" },
                { label: "standalone widget view", description: "embed in the existing UI" },
              ],
            },
          ],
        },
      },
      { turnId },
    );

    const { projection } = runAll(log.events);
    const snapshot = projection.getSnapshot();
    const toolRow = snapshot.rows.window.find((row) => row.kind === "toolCall");
    expect(toolRow).toMatchObject({
      status: "pendingApproval",
      approvalInteractionId: "ask-request-1",
    });
    expect(snapshot.pendingInteractions).toHaveLength(1);
    expect(snapshot.pendingInteractions[0]).toMatchObject({
      interactionId: "ask-request-1",
      kind: "userInput",
      anchorRowId: toolRow?.rowId,
      payload: {
        kind: "userInput",
        toolName: "AskUserQuestion",
        toolCallId: "ask-1",
        origin: {
          kind: "subagent",
          agentId: "agent-ask",
          childSessionId: "sess-child-ask",
          parentSessionId: "session-1",
          parentToolCallId: "call-parent-agent",
        },
        prompt: "AskUserQuestion pauses execution to collect answers from the user",
        freeText: true,
        schema: { toolName: "AskUserQuestion" },
        questions: [
          {
            question: "What form should this pomodoro clock take?",
            header: "Form",
            options: [
              {
                value: "standalone new page",
                label: "standalone new page",
                description: "new page",
                preview: "new page preview",
              },
              { value: "standalone widget view", label: "standalone widget view", description: "embed in the existing UI" },
            ],
          },
        ],
      },
    });

    const autoResolutionLog = new EventLog();
    const hiddenGrace = {
      state: "hiddenGrace" as const,
      startedAt: 1_700_000_000_000,
      visibleAt: 1_700_000_060_000,
      deadlineAt: 1_700_000_300_000,
    };
    projection.applyEvent(
      autoResolutionLog.push(
        SessionEventType.UserInputAutoResolutionUpdated,
        {
          interactionId: "ask-request-1",
          toolCallId: "ask-1",
          autoResolution: hiddenGrace,
        },
        { turnId },
      ),
    );
    expect(projection.getSnapshot().pendingInteractions[0]?.autoResolution).toEqual(hiddenGrace);

    const visibleCountdown = { ...hiddenGrace, state: "visibleCountdown" as const };
    projection.applyEvent(
      autoResolutionLog.push(
        SessionEventType.UserInputAutoResolutionUpdated,
        {
          interactionId: "ask-request-1",
          toolCallId: "ask-1",
          autoResolution: visibleCountdown,
        },
        { turnId },
      ),
    );
    expect(projection.getSnapshot().pendingInteractions[0]?.autoResolution).toEqual(
      visibleCountdown,
    );

    const snoozed = {
      state: "snoozed" as const,
      startedAt: hiddenGrace.startedAt,
      snoozedAt: 1_700_000_299_000,
    };
    projection.applyEvent(
      autoResolutionLog.push(
        SessionEventType.UserInputAutoResolutionUpdated,
        {
          interactionId: "ask-request-1",
          toolCallId: "ask-1",
          autoResolution: snoozed,
        },
        { turnId },
      ),
    );
    expect(projection.getSnapshot().pendingInteractions[0]?.autoResolution).toEqual(snoozed);

    const resume = new EventLog();
    projection.applyEvent(
      resume.push(
        SessionEventType.PermissionResolved,
        { requestId: "ask-request-1", toolCallId: "ask-1", decision: "allow" },
        { turnId },
      ),
    );
    expect(projection.getSnapshot().pendingInteractions).toHaveLength(0);
  });

  it("Q: ExitPlanMode permission waiting state → plan approval elicitation pendingInteraction", () => {
    const turnId = "turn-plan";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "enter plan mode" }, { turnId });
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: "exit-plan-1",
        toolName: "ExitPlanMode",
        input: { plan: "1. Extend the protocol\n2. Fill in the UI" },
        schedule: { parallelGroups: [["exit-plan-1"]], executionOrder: ["exit-plan-1"] },
      },
      { turnId },
    );
    log.push(
      SessionEventType.PermissionRequested,
      {
        requestId: "plan-request-1",
        toolCallId: "exit-plan-1",
        toolName: "ExitPlanMode",
        riskLevel: "low",
        reason: "ExitPlanMode requires user approval before implementation",
        input: { plan: "1. Extend the protocol\n2. Fill in the UI" },
      },
      { turnId },
    );

    const { projection } = runAll(log.events);
    expect(projection.getSnapshot().pendingInteractions[0]).toMatchObject({
      kind: "userInput",
      payload: {
        kind: "userInput",
        toolName: "ExitPlanMode",
        toolCallId: "exit-plan-1",
        schema: { interaction: "plan_approval", toolName: "ExitPlanMode" },
        questions: [
          {
            header: "Plan",
            question: "ExitPlanMode requires user approval before implementation",
            options: [
              {
                value: "approve",
                label: "Approve",
                description: "Exit plan mode and start implementation.",
              },
            ],
          },
        ],
      },
    });
  });

  it("Q: Permission denied → toolCall canceled, interactively cleared", () => {
    const turnId = "turn-1";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "rm -rf" }, { turnId });
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: "tc-1",
        toolName: "bash",
        input: { command: "rm -rf /" },
        schedule: { parallelGroups: [["tc-1"]], executionOrder: ["tc-1"] },
      },
      { turnId },
    );
    log.push(
      SessionEventType.PermissionRequested,
      {
        requestId: "req-1",
        toolCallId: "tc-1",
        toolName: "bash",
        riskLevel: "high",
        reason: "Destructive",
        input: {},
      },
      { turnId },
    );
    log.push(
      SessionEventType.PermissionResolved,
      { requestId: "req-1", toolCallId: "tc-1", decision: "deny" },
      { turnId },
    );
    const { projection } = runAll(log.events);
    const snapshot = projection.getSnapshot();
    expect(snapshot.pendingInteractions).toHaveLength(0);
    expect(snapshot.rows.window.find((row) => row.kind === "toolCall")).toMatchObject({
      status: "cancelled",
    });
  });

  it("O: SubagentSpawned/Stopped → subagent row success and retain child session drill-down information", () => {
    const turnId = "turn-1";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "dispatch a subagent" }, { turnId });
    log.push(
      SessionEventType.SubagentSpawned,
      {
        agentId: "agent-1",
        agentType: "Explore",
        childSessionId: "sess_child_1",
        description: "explore the project structure",
        parentToolCallId: "call-agent-1",
        prompt: "please explore the project",
        status: "running",
      },
      { turnId },
    );
    log.push(
      SessionEventType.SubagentStopped,
      {
        agentId: "agent-1",
        agentType: "Explore",
        childSessionId: "sess_child_1",
        status: "completed",
        summaryText: "the project structure has been mapped",
      },
      { turnId },
    );
    const { projection } = runAll(log.events);
    expect(
      projection.getSnapshot().rows.window.find((row) => row.kind === "subagent"),
    ).toMatchObject({
      childSessionId: "sess_child_1",
      parentToolCallId: "call-agent-1",
      status: "success",
      subagentType: "Explore",
      summaryText: "the project structure has been mapped",
    });
    expect(projection.getSnapshot().subagents).toMatchObject({
      childSessionIds: ["sess_child_1"],
      running: [],
      endedTotal: 1,
    });
  });

  it("SAT12: SendMessage resumed spawn restores the original row and cancelable work in the same projection", () => {
    const turnId = "turn-send-message-resume";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "run the foreground Agent first" },
      { turnId },
    );
    log.push(
      SessionEventType.SubagentSpawned,
      {
        agentId: "agent-resume",
        agentType: "general-purpose",
        childSessionId: "sess-child-resume",
        description: "foreground task",
        parentToolCallId: "call-agent",
        status: "running",
      },
      { turnId },
    );
    log.push(
      SessionEventType.SubagentStopped,
      {
        agentId: "agent-resume",
        agentType: "general-purpose",
        childSessionId: "sess-child-resume",
        parentToolCallId: "call-agent",
        status: "completed",
      },
      { turnId },
    );

    const projection = new ProductProjection("session-1", "epoch-1");
    for (const item of log.events) projection.applyEvent(item);
    const resumedEvent = log.push(
      SessionEventType.SubagentSpawned,
      {
        agentId: "agent-resume",
        agentType: "general-purpose",
        background: true,
        childSessionId: "sess-child-resume",
        description: "restore to background",
        parentToolCallId: "call-send-message",
        resumed: true,
        status: "running",
      },
      { turnId },
    );
    const deltas = projection.applyEvent(resumedEvent);
    const snapshot = projection.getSnapshot();

    expect(
      snapshot.rows.window.filter(
        (row) => row.kind === "subagent" && row.entityId === "agent-resume",
      ),
    ).toHaveLength(1);
    expect(snapshot.rows.window.find((row) => row.kind === "subagent")).toMatchObject({
      childSessionId: "sess-child-resume",
      parentToolCallId: "call-agent",
      status: "running",
    });
    expect(snapshot.backgroundWorks).toEqual([
      expect.objectContaining({
        workId: "agent-resume",
        kind: "subagent",
        childSessionId: "sess-child-resume",
        cancellable: true,
        status: "running",
        title: "restore to background",
      }),
    ]);
    expect(snapshot.subagents).toMatchObject({
      childSessionIds: ["sess-child-resume"],
      running: [expect.objectContaining({ childSessionId: "sess-child-resume" })],
      endedTotal: 0,
    });
    expect(
      deltas.some(
        (delta) => delta.op === "state.updated" && delta.patch.backgroundWorks?.length === 1,
      ),
    ).toBe(true);
    expect(
      deltas.some(
        (delta) => delta.op === "state.updated" && delta.patch.subagents?.running.length === 1,
      ),
    ).toBe(true);

    projection.applyEvent(
      log.push(
        SessionEventType.BackgroundTaskCompleted,
        {
          taskId: "agent-resume",
          toolName: "Agent",
          taskKind: "subagent",
          childSessionId: "sess-child-resume",
          status: "cancelled",
          cancellable: false,
        },
        { turnId },
      ),
    );
    projection.applyEvent(
      log.push(
        SessionEventType.SubagentStopped,
        {
          agentId: "agent-resume",
          agentType: "general-purpose",
          background: true,
          childSessionId: "sess-child-resume",
          parentToolCallId: "call-send-message",
          status: "cancelled",
        },
        { turnId },
      ),
    );
    const terminalSnapshot = projection.getSnapshot();
    expect(terminalSnapshot.rows.window.find((row) => row.kind === "subagent")).toMatchObject({
      parentToolCallId: "call-agent",
      status: "cancelled",
    });
    expect(terminalSnapshot.backgroundWorks).toEqual([
      expect.objectContaining({ workId: "agent-resume", status: "cancelled" }),
    ]);
  });

  it("SAT24: 7 milliseconds of parallel spawn atomically publishing the full running projection on every row commit", () => {
    const turnId = "turn-parallel-subagents";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, {
      mode: "default",
      contextWindow: 1000,
    });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "parallel derivation" }, { turnId });
    for (let index = 1; index <= 7; index += 1) {
      log.push(
        SessionEventType.SubagentSpawned,
        {
          agentId: `agent-${index}`,
          agentType: "Explore",
          childSessionId: `sess_child_${index}`,
          description: `parallel subagent ${index}`,
          parentToolCallId: `call-agent-${index}`,
          status: "running",
        },
        { turnId, timestampMs: 1_700_000_000_000 + index },
      );
    }

    const projection = new ProductProjection("session-1", "epoch-1");
    for (const event of log.events) {
      const deltas = projection.applyEvent(event);
      if (event.type !== SessionEventType.SubagentSpawned) continue;
      const expectedCount = Number((event.payload as { agentId: string }).agentId.split("-")[1]);
      const subagentPatch = deltas.find(
        (delta) => delta.op === "state.updated" && delta.patch.subagents,
      );
      expect(deltas.some((delta) => delta.op === "row.appended")).toBe(true);
      expect(subagentPatch).toMatchObject({
        op: "state.updated",
        patch: {
          subagents: {
            childSessionIds: expect.arrayContaining([`sess_child_${expectedCount}`]),
            endedTotal: 0,
          },
        },
      });
      expect(projection.getSnapshot().subagents?.running).toHaveLength(expectedCount);
    }
    expect(projection.getSnapshot().subagents).toMatchObject({
      childSessionIds: Array.from({ length: 7 }, (_, index) => `sess_child_${index + 1}`),
      endedTotal: 0,
    });
  });

  it("SAT22: cold seed continues to exclude unpersisted ghosts until new legal spawns", () => {
    const turnId = "turn-cold-subagent-seed";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, {
      mode: "default",
      contextWindow: 1000,
    });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "historical derivation" }, { turnId });
    log.push(
      SessionEventType.SubagentSpawned,
      {
        agentId: "agent-reliable",
        agentType: "Explore",
        childSessionId: "sess-reliable",
        description: "reliable child",
        status: "running",
      },
      { turnId },
    );
    log.push(
      SessionEventType.SubagentSpawned,
      {
        agentId: "agent-ghost",
        agentType: "Explore",
        childSessionId: "sess-ghost",
        description: "legacy ghost",
        status: "running",
      },
      { turnId },
    );

    const projection = new ProductProjection("session-1", "epoch-1");
    for (const event of log.events) projection.applyEvent(event);
    projection.seedSubagents({
      revision: 10,
      childSessionIds: ["sess-reliable"],
      running: [
        {
          agentId: "agent-reliable",
          childSessionId: "sess-reliable",
          status: "running",
          subagentType: "Explore",
          title: "reliable child",
        },
      ],
    });
    expect(projection.getSnapshot().subagents).toMatchObject({
      revision: 10,
      childSessionIds: ["sess-reliable"],
      running: [{ childSessionId: "sess-reliable" }],
      endedTotal: 0,
    });

    projection.applyEvent(
      log.push(SessionEventType.ModelSelected, {
        modelSelection: {
          providerId: "test-provider",
          modelId: "test-model",
        },
      }),
    );
    expect(projection.getSnapshot().subagents?.childSessionIds).toEqual(["sess-reliable"]);

    projection.applyEvent(
      log.push(
        SessionEventType.SubagentSpawned,
        {
          agentId: "agent-ghost",
          agentType: "Explore",
          childSessionId: "sess-ghost",
          description: "restored after persistence",
          resumed: true,
          status: "running",
        },
        { turnId },
      ),
    );
    expect(projection.getSnapshot().subagents?.childSessionIds).toEqual([
      "sess-reliable",
      "sess-ghost",
    ]);
    expect(projection.getSnapshot().subagents?.running).toHaveLength(2);
  });

  it("SAT22: non-empty cold manifest will create a valid version even if the old query revision is 0", () => {
    const projection = new ProductProjection("session-1", "epoch-1");
    projection.seedSubagents({
      revision: 0,
      childSessionIds: ["sess-reliable"],
      running: [],
    });
    expect(projection.getSnapshot().subagents).toMatchObject({
      revision: 1,
      childSessionIds: ["sess-reliable"],
      endedTotal: 1,
    });
  });

  // ── Group M: turn steer queue ──

  it("M: Steer enqueue/injection - queue.items life cycle", () => {
    const turnId = "turn-1";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "hi" }, { turnId });
    log.push(
      SessionEventType.TurnSteerQueued,
      {
        pendingInputId: "pi-1",
        inputId: "command-original",
        input: "add a test while here",
        inputPreview: "add a test while here",
        inputSize: 6,
        targetTurnId: turnId,
        queueLength: 1,
        delivery: "guide",
        intent: {
          sourceCommandId: "command-original",
          queueItemId: "pi-1",
          clientId: "mobile-client",
          kind: "sendText",
          admissionSeq: 12,
          admittedAt: 1234,
          requestedDelivery: "guide",
          admittedDelivery: "guide",
          highspeed: {
            schemaVersion: 1,
            cardId: "hsc-queue",
            taskId: "session-1",
            provider: "builtin:account-provider-coding-plan",
            model: "GLM-5.3",
            issuedAt: 1_700_000_000_000,
            expiresAt: 1_700_000_900_000,
          },
          attachmentRefs: [
            { ref: "artifact://one", fileName: "one.txt", mime: "text/plain", bytes: 3 },
          ],
        },
      },
      { turnId },
    );
    const { projection } = runAll(log.events);
    expect(projection.getSnapshot().queue.items).toHaveLength(1);
    expect(projection.getSnapshot().queue.items[0]).toMatchObject({
      queueItemId: "pi-1",
      kind: "sendText",
      text: "add a test while here",
      sourceCommandId: "command-original",
      clientId: "mobile-client",
      attachments: [{ ref: "artifact://one", fileName: "one.txt", mime: "text/plain", bytes: 3 }],
      delivery: { requested: "guide", admitted: "guide" },
      order: { admissionSeq: 12, queuePosition: 0 },
      steer: { state: "steering" },
      dispatch: { state: "queued" },
      highspeed: { cardId: "hsc-queue", expiresAt: 1_700_000_900_000 },
      admittedAt: 1234,
    });

    const drain = new EventLog();
    drain.push(
      SessionEventType.TurnSteerDrained,
      {
        pendingInputIds: ["pi-1"],
        targetTurnId: turnId,
        injectedMessageIds: ["message-drained"],
        drainedInputs: [
          {
            pendingInputId: "pi-1",
            messageId: "message-drained",
            text: "add a test while here",
            delivery: "guide",
            intent: {
              sourceCommandId: "command-original",
              queueItemId: "pi-1",
              clientId: "mobile-client",
              kind: "sendText",
              admissionSeq: 12,
              admittedAt: 1234,
              requestedDelivery: "guide",
              admittedDelivery: "guide",
              attachmentRefs: [
                {
                  ref: "artifact://one",
                  fileName: "one.txt",
                  mime: "text/plain",
                  bytes: 3,
                },
              ],
            },
          },
        ],
      },
      { turnId },
    );
    for (const event of drain.events) projection.applyEvent(event);
    expect(projection.getSnapshot().queue.items).toHaveLength(0);
    expect(projection.getSnapshot().rows.window.at(-1)).toMatchObject({
      kind: "userInput",
      text: "add a test while here",
      guided: true,
      sourceCommandId: "command-original",
      clientId: "mobile-client",
      attachments: [{ ref: "artifact://one", fileName: "one.txt", mime: "text/plain", bytes: 3 }],
    });
  });

  it("M: goal command is queued - queue item is reserved sendGoalCommand kind", () => {
    const turnId = "turn-1";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "hi" }, { turnId });
    log.push(
      SessionEventType.TurnSteerQueued,
      {
        pendingInputId: "pi-goal",
        commandKind: "sendGoalCommand",
        input: "/goal new goal",
        inputPreview: "/goal new goal",
        inputSize: 12,
        targetTurnId: turnId,
        queueLength: 1,
      },
      { turnId },
    );
    const { projection } = runAll(log.events);
    expect(projection.getSnapshot().queue.items[0]).toMatchObject({
      queueItemId: "pi-goal",
      kind: "sendGoalCommand",
      text: "/goal new goal",
    });
  });

  it("M: guide/attachment fallback retains requested/admitted and reasonCode", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(
      SessionEventType.TurnSteerQueued,
      {
        pendingInputId: "queue-fallback",
        inputId: "command-fallback",
        input: "with attachment",
        inputPreview: "with attachment",
        inputSize: 9,
        delivery: "queue",
        targetTurnId: "turn-1",
        queueLength: 1,
        intent: {
          sourceCommandId: "command-fallback",
          queueItemId: "queue-fallback",
          clientId: "desktop-client",
          kind: "sendText",
          admissionSeq: 2,
          admittedAt: 50,
          requestedDelivery: "guide",
          admittedDelivery: "queue",
          fallbackReasonCode: "guide.attachmentsUnsupported",
          attachmentRefs: [
            { ref: "artifact://a", fileName: "a.txt", mime: "text/plain", bytes: 1 },
          ],
        },
      },
      { turnId: "turn-1" },
    );
    const { projection } = runAll(log.events);
    expect(projection.getSnapshot().queue.items[0]).toMatchObject({
      sourceCommandId: "command-fallback",
      attachments: [{ ref: "artifact://a" }],
      delivery: {
        requested: "guide",
        admitted: "queue",
        fallbackReasonCode: "guide.attachmentsUnsupported",
      },
      steer: { state: "fellBack", reasonCode: "guide.attachmentsUnsupported" },
    });
  });

  it("M: text-only terminal to change guide to queue in place with delivery changed", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(
      SessionEventType.TurnSteerQueued,
      {
        pendingInputId: "queue-guide-terminal",
        input: "wait for the next tool boundary",
        inputPreview: "wait for the next tool boundary",
        inputSize: 9,
        delivery: "guide",
        targetTurnId: "turn-1",
        queueLength: 1,
        intent: {
          sourceCommandId: "command-guide-terminal",
          queueItemId: "queue-guide-terminal",
          clientId: "desktop-client",
          kind: "sendText",
          admissionSeq: 3,
          admittedAt: 60,
          requestedDelivery: "guide",
          admittedDelivery: "guide",
        },
      },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.TurnSteerDeliveryChanged,
      {
        pendingInputId: "queue-guide-terminal",
        targetTurnId: "turn-1",
        requestedDelivery: "guide",
        admittedDelivery: "queue",
        fallbackReasonCode: "guide.noToolBoundary",
      },
      { turnId: "turn-1" },
    );

    const { projection } = runAll(log.events);

    expect(projection.getSnapshot().queue.items).toEqual([
      expect.objectContaining({
        queueItemId: "queue-guide-terminal",
        text: "wait for the next tool boundary",
        delivery: {
          requested: "guide",
          admitted: "queue",
          fallbackReasonCode: "guide.noToolBoundary",
        },
        steer: { state: "fellBack", reasonCode: "guide.noToolBoundary" },
      }),
    ]);
  });

  // ── Error status ──

  it("Error: turn_error → phase=error + lastError + turnHeader failed", () => {
    const turnId = "turn-1";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "hi" }, { turnId });
    log.push(
      SessionEventType.TurnError,
      { error: { type: "ProviderError", message: "rate limited" }, turnPhase: "model" },
      { turnId },
    );
    const { projection } = runAll(log.events);
    const snapshot = projection.getSnapshot();
    expect(snapshot.control.phase).toBe("error");
    expect(snapshot.control.lastError).toMatchObject({
      code: "ProviderError",
      message: "rate limited",
      recoverable: true,
      source: "runtime",
    });
    expect(snapshot.rows.window.find((row) => row.kind === "turnHeader")).toMatchObject({
      state: "failed",
    });
  });

  it("Error: TurnError retains underlying error details to V4 lastError", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "hi" }, { turnId: "turn-1" });
    log.push(
      SessionEventType.TurnError,
      {
        error: {
          type: "ModelError",
          message: "Model request failed",
          underlyingErrorMessage: "Runtime headers request failed",
          underlyingErrorDetail: "Runtime headers helper timed out after 10000ms.",
        },
        turnPhase: "model",
      },
      { turnId: "turn-1" },
    );

    expect(runAll(log.events).projection.getSnapshot().control.lastError).toMatchObject({
      underlyingErrorMessage: "Runtime headers request failed",
      underlyingErrorDetail: "Runtime headers helper timed out after 10000ms.",
    });
  });

  it.each([
    ["card-highspeed-1", "card-highspeed-1"],
    [null, null],
  ] as const)("error: Highspeed card attribution %s of TurnError passes through to V4 lastError", (value, expected) => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(
      SessionEventType.TurnError,
      {
        error: {
          type: "ModelError",
          message: "Model creation failed",
          code: "provider_not_found",
          attribution: { source: "provider", highspeedCardId: value },
        },
        turnPhase: "model_creation",
      },
      { turnId: "turn-1" },
    );

    expect(runAll(log.events).projection.getSnapshot().control.lastError).toMatchObject({
      code: "provider_not_found",
      attribution: { source: "provider", highspeedCardId: expected },
    });
  });

  it("Error: The attribution of Highspeed with nowhere to retreat during the request period is transparently transmitted to V4 as it is lastError", () => {
    // 3402 is a provider error code rather than a directory error; Renderer cancellation can only rely on the structured facts published by Core.
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(
      SessionEventType.TurnError,
      {
        error: {
          type: "ModelError",
          message: "highspeed card is invalid",
          code: "3402",
          attribution: {
            source: "provider",
            providerId: "account:pixcode-highspeed-card",
            providerErrorCode: "3402",
            statusCode: 400,
            highspeedCardId: "card-highspeed-request",
            highspeedFallbackUnavailable: true,
          },
        },
        turnPhase: "model",
      },
      { turnId: "turn-1" },
    );

    expect(runAll(log.events).projection.getSnapshot().control.lastError).toMatchObject({
      code: "3402",
      source: "provider",
      attribution: {
        providerErrorCode: "3402",
        highspeedCardId: "card-highspeed-request",
        highspeedFallbackUnavailable: true,
      },
    });
  });

  it("Error: TurnError retain future queue and pause automatic consumption", () => {
    const turnId = "turn-error-queue";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "first turn failed" }, { turnId });
    log.push(
      SessionEventType.TurnSteerQueued,
      {
        pendingInputId: "queue-after-error",
        inputId: "input-after-error",
        input: "still send after the error",
        inputPreview: "still send after the error",
        inputSize: 24,
        targetTurnId: turnId,
        queueLength: 1,
        delivery: "queue",
      },
      { turnId },
    );
    log.push(
      SessionEventType.TurnError,
      { error: { type: "ProviderError", message: "provider failure" }, turnPhase: "model" },
      { turnId },
    );

    const { projection } = runAll(log.events);
    const snapshot = projection.getSnapshot();
    expect(snapshot.control.phase).toBe("error");
    expect(snapshot.queue).toMatchObject({
      autoDrain: false,
      pauseReason: "error",
      items: [expect.objectContaining({ queueItemId: "queue-after-error" })],
    });
    expect(() => conversationSnapshotSchema.parse(snapshot)).not.toThrow();
  });

  it.each([true, false])("error: TurnError retryable=%s maps verbatim to recoverable", (retryable) => {
    const turnId = "turn-retryable";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "hi" }, { turnId });
    log.push(
      SessionEventType.TurnError,
      {
        error: { type: "ProviderError", message: "failed", retryable },
        turnPhase: "model",
      },
      { turnId },
    );

    const { projection } = runAll(log.events);

    expect(projection.getSnapshot().control.lastError?.recoverable).toBe(retryable);
  });

  it("Error: TurnError structured attribution into lastError but does not override existing recoverable", () => {
    const turnId = "turn-attribution";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "hi" }, { turnId });
    log.push(
      SessionEventType.TurnError,
      {
        error: {
          type: "model_request_failed",
          message: "Provider stream failed",
          attribution: {
            source: "network",
            reason: "network_error",
            providerId: "default-deepseek",
            modelId: "deepseek-v4-flash",
            providerKind: "anthropic",
            transport: "sse",
            statusCode: 503,
            retryable: false,
          },
        },
        turnPhase: "model",
      },
      { turnId },
    );

    const { projection } = runAll(log.events);
    const snapshot = projection.getSnapshot();

    expect(snapshot.control.lastError).toMatchObject({
      source: "network",
      recoverable: true,
      attribution: {
        source: "network",
        reason: "network_error",
        providerId: "default-deepseek",
        modelId: "deepseek-v4-flash",
        providerKind: "anthropic",
        transport: "sse",
        statusCode: 503,
        retryable: false,
      },
    });
    expect(() => conversationSnapshotSchema.parse(snapshot)).not.toThrow();
  });

  it("New turn clears lastError after error (same ruling as old reducer)", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "hi" }, { turnId: "turn-1" });
    log.push(
      SessionEventType.TurnError,
      { error: { type: "X", message: "boom" }, turnPhase: "model" },
      { turnId: "turn-1" },
    );
    log.push(SessionEventType.TurnStarted, { turnNumber: 2, input: "retry" }, { turnId: "turn-2" });
    const { projection } = runAll(log.events);
    expect(projection.getSnapshot().control.lastError).toBeNull();
    expect(projection.getSnapshot().control.phase).toBe("running");
  });

  it("K10: The retry target only allows the last assistantText row in the entire timeline", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    for (const turnNumber of [1, 2]) {
      const turnId = `turn-${turnNumber}`;
      log.push(
        SessionEventType.TurnStarted,
        { turnNumber, input: `Q${turnNumber}`, messageId: `user-${turnNumber}` },
        { turnId },
      );
      log.push(
        SessionEventType.ModelStreaming,
        {
          kind: "text_start",
          delta: "",
          done: false,
          assistantMessageId: `assistant-${turnNumber}`,
        },
        { turnId },
      );
      log.push(
        SessionEventType.ModelStreaming,
        { kind: "text_delta", delta: `A${turnNumber}`, done: false },
        { turnId },
      );
      log.push(
        SessionEventType.ModelStreaming,
        { kind: "text_end", delta: "", done: false },
        { turnId },
      );
      log.push(
        SessionEventType.TurnComplete,
        {
          response: `A${turnNumber}`,
          tokenCount: 1,
          toolCallCount: 0,
          duration: 100,
          resultType: "success",
        },
        { turnId },
      );
    }
    const { projection } = runAll(log.events);
    const assistantRows = projection
      .getSnapshot()
      .rows.window.filter((row) => row.kind === "assistantText");

    expect(assistantRows).toHaveLength(2);
    expect(projection.isLatestRetryAssistantRow(assistantRows[0]!.rowId)).toBe(false);
    expect(projection.isLatestRetryAssistantRow(assistantRows[1]!.rowId)).toBe(true);
    expect(assistantRows[0]!.actions?.canRetry).not.toBe(true);
    expect(assistantRows[1]!.actions?.canRetry).toBe(true);
    expect(projection.getMessageIdForRow(assistantRows[1]!.rowId)).toBe("assistant-2");
  });

  it("BG33/K11: There is no ordinary retry in the background result round, and the earlier real user round will not be restored.", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    const { projection } = runAll(log.events);
    const apply = (type: SessionEventTypeUnion, payload: unknown, turnId: string): void => {
      projection.applyEvent(log.push(type, payload, { turnId }));
    };
    const appendCompletedTurn = (input: {
      assistantMessageId: string;
      input: string;
      inputSource?: "background_task";
      messageId: string;
      turnId: string;
      turnNumber: number;
    }): void => {
      apply(
        SessionEventType.TurnStarted,
        {
          turnNumber: input.turnNumber,
          input: input.input,
          messageId: input.messageId,
          ...(input.inputSource
            ? { inputSource: input.inputSource, inputVisibility: "model-only" }
            : {}),
        },
        input.turnId,
      );
      apply(
        SessionEventType.ModelStreaming,
        {
          kind: "text_start",
          delta: "",
          done: false,
          assistantMessageId: input.assistantMessageId,
        },
        input.turnId,
      );
      apply(
        SessionEventType.ModelStreaming,
        { kind: "text_delta", delta: `answer ${input.turnNumber}`, done: false },
        input.turnId,
      );
      apply(
        SessionEventType.ModelStreaming,
        { kind: "text_end", delta: "", done: false },
        input.turnId,
      );
      apply(
        SessionEventType.TurnComplete,
        {
          response: `answer ${input.turnNumber}`,
          tokenCount: 1,
          toolCallCount: 0,
          duration: 100,
          resultType: "success",
        },
        input.turnId,
      );
    };

    appendCompletedTurn({
      assistantMessageId: "assistant-user-1",
      input: "Q1",
      messageId: "user-1",
      turnId: "turn-user-1",
      turnNumber: 1,
    });
    let assistantRows = projection
      .getSnapshot()
      .rows.window.filter((row) => row.kind === "assistantText");
    expect(assistantRows.map((row) => row.actions?.canRetry === true)).toEqual([true]);

    appendCompletedTurn({
      assistantMessageId: "assistant-background-1",
      input: "background result",
      inputSource: "background_task",
      messageId: "wake-1",
      turnId: "turn-background-1",
      turnNumber: 2,
    });
    assistantRows = projection
      .getSnapshot()
      .rows.window.filter((row) => row.kind === "assistantText");
    expect(assistantRows.map((row) => row.actions?.canRetry === true)).toEqual([false, false]);
    expect(assistantRows[1]!.actions?.canFork).toBe(true);
    const backgroundEntityId = projection.getEntityIdForRow(assistantRows[1]!.rowId);
    expect(backgroundEntityId).toBeTruthy();
    expect(
      projection.resolveRowActionTarget(
        { rowId: assistantRows[1]!.rowId, entityId: backgroundEntityId! },
        "retryTurn",
      ),
    ).toEqual({ ok: false, status: "rejected", reasonCode: "guard.actionUnavailable" });

    appendCompletedTurn({
      assistantMessageId: "assistant-user-2",
      input: "Q2",
      messageId: "user-2",
      turnId: "turn-user-2",
      turnNumber: 3,
    });
    assistantRows = projection
      .getSnapshot()
      .rows.window.filter((row) => row.kind === "assistantText");
    expect(assistantRows.map((row) => row.actions?.canRetry === true)).toEqual([
      false,
      false,
      true,
    ]);
  });
});

describe("V4 API retry status projection", () => {
  function runningProjection(): { log: EventLog; projection: ProductProjection } {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "trigger a model request", messageId: "user-retry-1" },
      { turnId: "turn-retry-1" },
    );
    return { log, projection: runAll(log.events).projection };
  }

  function modelStatus(overrides: Record<string, unknown>): Record<string, unknown> {
    return {
      timestamp: "2026-07-14T07:25:25.985Z",
      traceId: "trace-1",
      requestId: "request-retry-1",
      model: { providerId: "account-provider", modelId: "glm-5.2" },
      transport: "sse",
      attempt: 1,
      maxAttempts: 11,
      ...overrides,
    };
  }

  it("Configure read retries to retain error categories, and use the same state for desktop and mobile phones", () => {
    const { log, projection } = runningProjection();
    const deltas = projection.applyEvent(
      log.push(
        SessionEventType.ModelNetworkStatus,
        modelStatus({
          type: "model_retry_scheduled",
          delayMs: 2000,
          nextAttempt: 2,
          reason: "network_error",
          errorCode: ModelErrorCode.ModelRequestVerificationConfigNetwork,
        }),
        { turnId: "turn-retry-1" },
      ),
    );
    expect(projection.getSnapshot().control.apiRetry?.reasonCode).toBe(
      "request_verification_config_network",
    );
    expect(() => conversationSnapshotSchema.parse(projection.getSnapshot())).not.toThrow();
    for (const profile of [DELIVERY_PROFILES.continuous, DELIVERY_PROFILES.replayable]) {
      expect(filterConversationDeltasForProfile(deltas, profile)).toEqual(deltas);
    }
  });

  it("429 retries are visible in both delivery profiles and persist until first valid model progress", () => {
    const { log, projection } = runningProjection();
    const scheduledAt = 1_721_000_000_000;
    const scheduled = log.push(
      SessionEventType.ModelNetworkStatus,
      modelStatus({
        type: "model_retry_scheduled",
        delayMs: 44_000,
        nextAttempt: 2,
        reason: "rate_limited",
        message: "rate limited",
        statusCode: 429,
      }),
      { turnId: "turn-retry-1", timestampMs: scheduledAt },
    );

    const retryDeltas = projection.applyEvent(scheduled);
    expect(projection.getSnapshot().control.apiRetry).toEqual({
      attempt: 1,
      maxAttempts: 11,
      nextRetryAt: scheduledAt + 44_000,
      reasonCode: "fault.provider.rateLimited",
    });
    expect(() => conversationSnapshotSchema.parse(projection.getSnapshot())).not.toThrow();
    for (const profile of [DELIVERY_PROFILES.continuous, DELIVERY_PROFILES.replayable]) {
      expect(filterConversationDeltasForProfile(retryDeltas, profile)).toEqual(retryDeltas);
    }

    const retryStarted = log.push(
      SessionEventType.ModelNetworkStatus,
      modelStatus({ type: "model_request_started", attempt: 2 }),
      { turnId: "turn-retry-1" },
    );
    expect(projection.applyEvent(retryStarted)).toEqual([]);
    expect(projection.getSnapshot().control.apiRetry?.attempt).toBe(1);

    projection.applyEvent(
      log.push(
        SessionEventType.ModelStreaming,
        {
          kind: "text_start",
          delta: "",
          done: false,
          assistantMessageId: "assistant-retry-1",
        },
        { turnId: "turn-retry-1" },
      ),
    );
    expect(projection.getSnapshot().control.apiRetry?.attempt).toBe(1);

    projection.applyEvent(
      log.push(
        SessionEventType.ModelStreaming,
        { kind: "text_delta", delta: "connection restored", done: false },
        { turnId: "turn-retry-1" },
      ),
    );
    expect(projection.getSnapshot().control.apiRetry).toBeNull();
  });

  it("Signature repair reuse provider retry live-tail status", () => {
    const { log, projection } = runningProjection();
    const scheduledAt = 1_721_000_000_000;

    projection.applyEvent(
      log.push(
        SessionEventType.ModelNetworkStatus,
        modelStatus({
          type: "model_retry_scheduled",
          delayMs: 0,
          maxAttempts: 2,
          nextAttempt: 2,
          reason: "reasoning_signature_repair",
          message: "thinking signature rejected",
          statusCode: 400,
        }),
        { turnId: "turn-retry-1", timestampMs: scheduledAt },
      ),
    );

    expect(projection.getSnapshot().control.apiRetry).toEqual({
      attempt: 1,
      maxAttempts: 2,
      nextRetryAt: scheduledAt,
      reasonCode: "fault.provider.requestFailed",
    });
  });

  it("Ignore late retry and completion events for non-current turns", () => {
    const { log, projection } = runningProjection();
    const retryPayload = modelStatus({
      type: "model_retry_scheduled",
      delayMs: 1_000,
      nextAttempt: 2,
      reason: "rate_limited",
      message: "rate limited",
      statusCode: 429,
    });

    projection.applyEvent(
      log.push(SessionEventType.ModelNetworkStatus, retryPayload, { turnId: "turn-stale" }),
    );
    expect(projection.getSnapshot().control.apiRetry).toBeNull();

    projection.applyEvent(
      log.push(SessionEventType.ModelNetworkStatus, retryPayload, { turnId: "turn-retry-1" }),
    );
    expect(projection.getSnapshot().control.apiRetry).not.toBeNull();

    projection.applyEvent(
      log.push(
        SessionEventType.ModelNetworkStatus,
        modelStatus({ type: "model_request_completed", durationMs: 50 }),
        { turnId: "turn-stale" },
      ),
    );
    expect(projection.getSnapshot().control.apiRetry).not.toBeNull();
  });

  it("Request completion, non-retryable failure and turn final state will clear the retry status", () => {
    const { log, projection } = runningProjection();
    const scheduleRetry = (attempt: number) =>
      projection.applyEvent(
        log.push(
          SessionEventType.ModelNetworkStatus,
          modelStatus({
            type: "model_retry_scheduled",
            attempt,
            delayMs: 1_000,
            nextAttempt: attempt + 1,
            reason: "server_error",
            message: "server error",
            statusCode: 503,
          }),
          { turnId: "turn-retry-1" },
        ),
      );

    scheduleRetry(1);
    projection.applyEvent(
      log.push(
        SessionEventType.ModelNetworkStatus,
        modelStatus({
          type: "model_request_failed",
          reason: "server_error",
          retryable: true,
          message: "retryable",
          statusCode: 503,
        }),
        { turnId: "turn-retry-1" },
      ),
    );
    expect(projection.getSnapshot().control.apiRetry).not.toBeNull();

    projection.applyEvent(
      log.push(
        SessionEventType.ModelNetworkStatus,
        modelStatus({ type: "model_request_completed", attempt: 2, durationMs: 50 }),
        { turnId: "turn-retry-1" },
      ),
    );
    expect(projection.getSnapshot().control.apiRetry).toBeNull();

    scheduleRetry(2);
    projection.applyEvent(
      log.push(
        SessionEventType.ModelNetworkStatus,
        modelStatus({
          type: "model_request_failed",
          attempt: 3,
          reason: "server_error",
          retryable: false,
          message: "exhausted",
          statusCode: 503,
        }),
        { turnId: "turn-retry-1" },
      ),
    );
    expect(projection.getSnapshot().control.apiRetry).toBeNull();

    scheduleRetry(3);
    projection.applyEvent(
      log.push(
        SessionEventType.TurnComplete,
        {
          response: "done",
          tokenCount: 1,
          toolCallCount: 0,
          duration: 100,
          resultType: "success",
        },
        { turnId: "turn-retry-1" },
      ),
    );
    expect(projection.getSnapshot().control.apiRetry).toBeNull();
  });

  it("core SSE restore times into the same apiRetry and clean up after tool progress", () => {
    const { log, projection } = runningProjection();
    const recoveryStartedAt = 1_721_000_100_000;
    projection.applyEvent(
      log.push(
        SessionEventType.StreamRecoveryStarted,
        {
          attemptId: "stream-attempt-1",
          assistantMessageId: "assistant-retry-1",
          failedRequestId: "request-retry-1",
          failureKind: "provider_stream_error",
          message: "stream disconnected",
          retryNumber: 3,
          maxRetries: 10,
        },
        { turnId: "turn-retry-1", timestampMs: recoveryStartedAt },
      ),
    );
    expect(projection.getSnapshot().control.apiRetry).toEqual({
      attempt: 3,
      maxAttempts: 11,
      nextRetryAt: recoveryStartedAt,
      reasonCode: "fault.network.sseDisconnected",
    });

    projection.applyEvent(
      log.push(
        SessionEventType.StreamRecoveryRetryStarted,
        {
          attemptId: "stream-attempt-1",
          anchorId: "anchor-1",
          failedRequestId: "request-retry-1",
          retryNumber: 3,
          maxRetries: 10,
          streamMode: "sse",
        },
        { turnId: "turn-retry-1" },
      ),
    );
    projection.applyEvent(
      log.push(
        SessionEventType.ModelNetworkStatus,
        modelStatus({
          type: "model_request_started",
          streamRecovery: {
            attemptId: "stream-attempt-1",
            anchorId: "anchor-1",
            recoveredFromRequestId: "request-retry-1",
            retryNumber: 3,
            maxRetries: 10,
          },
        }),
        { turnId: "turn-retry-1" },
      ),
    );
    expect(projection.getSnapshot().control.apiRetry).toMatchObject({
      attempt: 3,
      maxAttempts: 11,
      reasonCode: "fault.network.sseDisconnected",
    });

    projection.applyEvent(
      log.push(
        SessionEventType.ModelStreaming,
        {
          kind: "tool_input_start",
          delta: "",
          done: false,
          toolCallId: "tool-retry-1",
          toolName: "Read",
        },
        { turnId: "turn-retry-1" },
      ),
    );
    expect(projection.getSnapshot().control.apiRetry).toBeNull();
  });

  it("Reasoning-only recovery closes old thinking lines as interrupted, and then uses new lines to resume the flow.", () => {
    const { log, projection } = runningProjection();
    projection.applyEvent(
      log.push(
        SessionEventType.ModelStreaming,
        { kind: "reasoning_start", delta: "", done: false },
        { turnId: "turn-retry-1" },
      ),
    );
    projection.applyEvent(
      log.push(
        SessionEventType.ModelStreaming,
        { kind: "reasoning_delta", delta: "unfinished", done: false },
        { turnId: "turn-retry-1" },
      ),
    );

    projection.applyEvent(
      log.push(
        SessionEventType.StreamRecoveryTailDiscarded,
        {
          attemptId: "stream-attempt-1",
          anchorId: "anchor-1",
          assistantMessageId: "assistant-retry-1",
          discardedReasoningBytes: 10,
          discardedTextBytes: 0,
          discardedToolCallIds: [],
        },
        { turnId: "turn-retry-1" },
      ),
    );
    expect(projection.getSnapshot().rows.window.filter((row) => row.kind === "reasoning")).toEqual([
      expect.objectContaining({ state: "interrupted", text: "unfinished" }),
    ]);

    projection.applyEvent(
      log.push(
        SessionEventType.ModelStreaming,
        { kind: "reasoning_delta", delta: "fresh", done: false },
        { turnId: "turn-retry-1" },
      ),
    );
    expect(
      projection
        .getSnapshot()
        .rows.window.filter((row) => row.kind === "reasoning")
        .map((row) => ({ state: row.state, text: row.text })),
    ).toEqual([
      { state: "interrupted", text: "unfinished" },
      { state: "streaming", text: "fresh" },
    ]);
  });

  it("tail_discarded closes the unfinalized streaming tool row. The submitted running row cannot be moved. The stream is resumed and reopened with a new ID.", () => {
    const { log, projection } = runningProjection();
    const turnId = "turn-retry-1";
    // A tool that has been submitted and is being executed: its final state is released by the executor, and recovery cannot close it for it.
    projection.applyEvent(
      log.push(
        SessionEventType.ToolCallScheduled,
        {
          toolCallId: "tool-committed",
          assistantMessageId: "assistant-retry-1",
          toolName: "Read",
          input: { file_path: "a.ts" },
          schedule: { parallelGroups: [["tool-committed"]], executionOrder: ["tool-committed"] },
        },
        { turnId },
      ),
    );
    projection.applyEvent(
      log.push(
        SessionEventType.ToolCallStarted,
        { toolCallId: "tool-committed", toolName: "Read", startedAt: new Date() },
        { turnId },
      ),
    );
    // CreateWorkflow, which is only half-written when the flow is cut off: tool_input_start has started, and tool_call will never come.
    projection.applyEvent(
      log.push(
        SessionEventType.ModelStreaming,
        {
          kind: "tool_input_start",
          delta: "",
          done: false,
          toolCallId: "tool-orphan",
          toolName: "CreateWorkflow",
        },
        { turnId },
      ),
    );
    projection.applyEvent(
      log.push(
        SessionEventType.ModelStreaming,
        {
          kind: "tool_input_delta",
          delta: '{"script":"const a = agent(',
          done: false,
          toolCallId: "tool-orphan",
        },
        { turnId },
      ),
    );

    projection.applyEvent(
      log.push(
        SessionEventType.StreamRecoveryTailDiscarded,
        {
          attemptId: "stream-attempt-1",
          anchorId: "anchor-1",
          assistantMessageId: "assistant-retry-1",
          discardedReasoningBytes: 0,
          discardedTextBytes: 12,
          discardedToolCallIds: [],
        },
        { turnId },
      ),
    );
    const toolRows = () =>
      projection
        .getSnapshot()
        .rows.window.filter((row) => row.kind === "toolCall")
        .map((row) => ({
          toolCallId: row.toolCallId,
          status: row.status,
          inputText: row.inputText,
        }));
    expect(toolRows()).toEqual([
      { toolCallId: "tool-committed", status: "running", inputText: '{"file_path":"a.ts"}' },
      { toolCallId: "tool-orphan", status: "cancelled", inputText: '{"script":"const a = agent(' },
    ]);

    // Restore the request and rewrite the script: a new row will be opened with a new ID, the old row will remain closed, and there will not be two "Writing Workflow" side by side.
    projection.applyEvent(
      log.push(
        SessionEventType.ModelStreaming,
        {
          kind: "tool_input_start",
          delta: "",
          done: false,
          toolCallId: "tool-retry",
          toolName: "CreateWorkflow",
        },
        { turnId },
      ),
    );
    expect(toolRows().map((row) => [row.toolCallId, row.status])).toEqual([
      ["tool-committed", "running"],
      ["tool-orphan", "cancelled"],
      ["tool-retry", "inputStreaming"],
    ]);
  });
});

// ── Structural golden test (new in 13-golden-test-mapping §v4)──

describe("structural invariants", () => {
  function fullDeltaStream(events: readonly SessionEvent[]): {
    deltasPerEvent: ConversationDelta[][];
    snapshots: ConversationSnapshot[];
  } {
    const { deltasPerEvent, snapshots } = runAll(events);
    return { deltasPerEvent, snapshots };
  }

  it("Structural 1: Any water level W takes snapshot + free flow ≡ full replay (R-03)", () => {
    const log = new EventLog();
    basicTurnEvents(log);
    const { deltasPerEvent, snapshots } = fullDeltaStream(log.events);
    const final = snapshots[snapshots.length - 1]!;

    for (let w = 0; w < log.events.length; w++) {
      const snapshotAtW = snapshots[w + 1]!;
      const tail = deltasPerEvent.slice(w + 1).flat();
      const resumed = applyConversationDeltas(snapshotAtW, tail);
      // seq is advanced by frame interval accounting (not within delta), and is aligned to the final value when comparing.
      expect({ ...resumed, seq: final.seq }).toEqual(final);
    }
  });

  it("Structural 4 (half): The delta stream after coalesce is consistent with the final state of item-by-item delivery byte by byte", () => {
    const log = new EventLog();
    basicTurnEvents(log);
    const { deltasPerEvent, snapshots } = fullDeltaStream(log.events);
    const base = snapshots[0]!;
    const all = deltasPerEvent.flat();
    const direct = applyConversationDeltas(base, all);
    const coalesced = applyConversationDeltas(base, coalesceConversationDeltas(all));
    expect(coalesced).toEqual(direct);
  });

  it("Structural 10: fault is injected into session A, and the projection of session B remains unchanged byte by byte (X group)", () => {
    const logA = new EventLog("session-a");
    logA.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    logA.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "hi" }, { turnId: "turn-a" });

    const logB = new EventLog("session-b");
    basicTurnEvents(logB, "turn-b");

    const projectionA = new ProductProjection("session-a", "epoch-1");
    const projectionB = new ProductProjection("session-b", "epoch-1");
    for (const event of logB.events) projectionB.applyEvent(event);
    const snapshotB = structuredClone(projectionB.getSnapshot());

    for (const event of logA.events) projectionA.applyEvent(event);
    const fault = new EventLog("session-a");
    fault.push(
      SessionEventType.TurnError,
      { error: { type: "fault.network.unreachable", message: "ECONNREFUSED" }, turnPhase: "model" },
      { turnId: "turn-a" },
    );
    for (const event of fault.events) projectionA.applyEvent(event);

    expect(projectionA.getSnapshot().control.phase).toBe("error");
    expect(projectionB.getSnapshot()).toEqual(snapshotB);
  });

  it("revision advancement: structural events +1 and carried with the frame; pure row.delta does not increment (R-04)", () => {
    const log = new EventLog();
    basicTurnEvents(log);
    const { deltasPerEvent, snapshots } = fullDeltaStream(log.events);

    deltasPerEvent.forEach((deltas, index) => {
      const structural = deltas.some(
        (delta) =>
          delta.op === "row.appended" ||
          delta.op === "row.upserted" ||
          delta.op === "row.removed" ||
          (delta.op === "state.updated" &&
            Object.keys(delta.patch).some((key) => key !== "revision" && key !== "usage")),
      );
      const prev = snapshots[index]!.revision;
      const next = snapshots[index + 1]!.revision;
      if (structural) {
        expect(next).toBe(prev + 1);
        // Carrying rules: For frames containing revision increment events, deltas must contain state.updated.revision.
        const carried = deltas.some(
          (delta) => delta.op === "state.updated" && delta.patch.revision === next,
        );
        expect(carried).toBe(true);
      } else {
        expect(next).toBe(prev);
      }
    });

    // Plain text stream event (text_delta) revision does not move.
    const textDeltaIndex = log.events.findIndex(
      (event) =>
        event.type === SessionEventType.ModelStreaming &&
        (event.payload as { kind?: string }).kind === "text_delta",
    );
    expect(snapshots[textDeltaIndex + 1]!.revision).toBe(snapshots[textDeltaIndex]!.revision);
  });

  it("Deterministic: Same event log replayed twice, projection consistent with delta stream byte by byte (rowId pure function, R-04)", () => {
    const log = new EventLog();
    basicTurnEvents(log);
    const first = runAll(log.events);
    const second = runAll(log.events);
    expect(second.projection.getSnapshot()).toEqual(first.projection.getSnapshot());
    expect(second.deltasPerEvent).toEqual(first.deltasPerEvent);
  });
});

// ── Structural 4: The final states of the two profiles are consistent byte by byte (05 §delivery-profile convergence golden test)──
// The same event sequence runs continuous / replayable two-stage flush pipeline (filter → coalesce → apply),
// Asserting the final state is consistent with line-by-line direct casting, byte-by-byte. replayable only has fewer intermediate frames and the final state must be the same——
// This also mechanically verifies the closing invariant: row.delta filtered by profile (inputText/output.text/
// summaryText) must be entailed by subsequent unfilterable row.upserted.

describe("Structural 4: The final states of the two profiles are consistent", () => {
  function pipelineFinalState(
    events: readonly SessionEvent[],
    profile: DeliveryProfile,
  ): ConversationSnapshot {
    const { deltasPerEvent, snapshots } = runAll(events);
    const base = snapshots[0]!;
    const piped = coalesceConversationDeltas(
      filterConversationDeltasForProfile(deltasPerEvent.flat(), profile),
    );
    return applyConversationDeltas(base, piped);
  }

  function assertProfileConvergence(events: readonly SessionEvent[]): void {
    const { deltasPerEvent, snapshots } = runAll(events);
    const direct = applyConversationDeltas(snapshots[0]!, deltasPerEvent.flat());
    expect(pipelineFinalState(events, DELIVERY_PROFILES.continuous)).toEqual(direct);
    expect(pipelineFinalState(events, DELIVERY_PROFILES.replayable)).toEqual(direct);
  }

  it("Basic turn (text streaming)", () => {
    const log = new EventLog();
    basicTurnEvents(log);
    assertProfileConvergence(log.events);
  });

  it("tool input flow → permission → successful execution (inputText is closed by upsert)", () => {
    const turnId = "turn-1";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run ls" }, { turnId });
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "tool_input_start", delta: "", done: false, toolCallId: "tc-1", toolName: "bash" },
      { turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "tool_input_delta", delta: '{"command":', done: false, toolCallId: "tc-1" },
      { turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "tool_input_delta", delta: '"ls"}', done: false, toolCallId: "tc-1" },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: "tc-1",
        toolName: "bash",
        input: { command: "ls" },
        schedule: { parallelGroups: [["tc-1"]], executionOrder: ["tc-1"] },
      },
      { turnId },
    );
    log.push(
      SessionEventType.PermissionRequested,
      {
        requestId: "req-1",
        toolCallId: "tc-1",
        toolName: "bash",
        riskLevel: "medium",
        reason: "Run",
        input: { command: "ls" },
      },
      { turnId },
    );
    log.push(
      SessionEventType.PermissionResolved,
      { requestId: "req-1", toolCallId: "tc-1", decision: "allow" },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallStarted,
      { toolCallId: "tc-1", toolName: "bash", startedAt: new Date() },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallResult,
      { toolCallId: "tc-1", result: { success: true, content: "file-a" }, duration: 42 },
      { turnId },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "done", tokenCount: 1, toolCallCount: 1, duration: 100, resultType: "success" },
      { turnId },
    );
    assertProfileConvergence(log.events);
  });

  it("BG13: The foreground subagent child tool only remains in the child conversation, and main is still kept running by the parent Agent.", () => {
    const turnId = "turn-foreground-agent";
    const parentToolCallId = "call_parent_agent";
    const childToolCallId = "tool_subagent_agent-1_call_child_todo";
    const mirrored = {
      agentId: "agent-1",
      agentType: "general-purpose",
      childSessionId: "session-child-1",
      childToolCallId: "call_child_todo",
      description: "Inspect the project",
      parentToolCallId,
      source: "subagent",
    };
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "inspect with a foreground agent" },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: parentToolCallId,
        toolName: "Agent",
        input: { description: "Inspect the project", prompt: "Inspect the project" },
        schedule: {
          parallelGroups: [[parentToolCallId]],
          executionOrder: [parentToolCallId],
        },
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallStarted,
      { toolCallId: parentToolCallId, toolName: "Agent", startedAt: new Date() },
      { turnId },
    );
    log.push(
      SessionEventType.SubagentSpawned,
      {
        agentId: "agent-1",
        agentType: "general-purpose",
        childSessionId: "session-child-1",
        description: "Inspect the project",
        parentToolCallId,
        status: "running",
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        ...mirrored,
        toolCallId: childToolCallId,
        toolName: "TodoWrite",
        input: { todos: [{ id: "child-only", content: "Read files", status: "in_progress" }] },
        schedule: {
          parallelGroups: [[childToolCallId]],
          executionOrder: [childToolCallId],
        },
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallStarted,
      { ...mirrored, toolCallId: childToolCallId, toolName: "TodoWrite", startedAt: new Date() },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallResult,
      {
        ...mirrored,
        toolCallId: childToolCallId,
        result: { success: true, content: "child todo updated" },
        duration: 10,
      },
      { turnId },
    );

    assertProfileConvergence(log.events);
    const snapshot = runAll(log.events).projection.getSnapshot();
    expect(snapshot.control.phase).toBe("running");
    expect(snapshot.plan).toBeNull();
    expect(
      snapshot.rows.window.filter((row) => row.kind === "toolCall").map((row) => row.toolCallId),
    ).toEqual([parentToolCallId]);
    expect(snapshot.rows.window).toContainEqual(
      expect.objectContaining({
        kind: "subagent",
        childSessionId: "session-child-1",
        parentToolCallId,
        status: "running",
      }),
    );

    const childLog = new EventLog();
    childLog.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    childLog.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "Inspect the project" },
      { turnId: "turn-child-1" },
    );
    childLog.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: "call_child_todo",
        toolName: "TodoWrite",
        input: { todos: [{ id: "child-only", content: "Read files", status: "in_progress" }] },
        schedule: {
          parallelGroups: [["call_child_todo"]],
          executionOrder: ["call_child_todo"],
        },
      },
      { turnId: "turn-child-1" },
    );
    childLog.push(
      SessionEventType.ToolCallStarted,
      { toolCallId: "call_child_todo", toolName: "TodoWrite", startedAt: new Date() },
      { turnId: "turn-child-1" },
    );
    childLog.push(
      SessionEventType.ToolCallResult,
      {
        toolCallId: "call_child_todo",
        result: { success: true, content: "child todo updated" },
        duration: 10,
      },
      { turnId: "turn-child-1" },
    );
    assertProfileConvergence(childLog.events);
    expect(runAll(childLog.events).projection.getSnapshot().rows.window).toContainEqual(
      expect.objectContaining({
        kind: "toolCall",
        toolCallId: "call_child_todo",
        status: "success",
      }),
    );
  });

  it("M07n: Immediately send the front-end sub-agent waiting for approval to the back-end, and the approval is still pending after the parent round ends.", () => {
    // The sequence of events is taken from the core runtime: the child's approval is mirrored into the parent session, and immediately after being sent, the Agent returns async_launched,
    // The old round ends with canceled and the new round ends normally; the child is still waiting for the user's response, and the parent interface must continue to display this approval.
    const turnId = "turn-send-now-approval";
    const parentToolCallId = "call_parent_agent_approval";
    const agentId = "agent-approval";
    const childSessionId = "session-child-approval";
    const childToolCallId = `tool_subagent_${agentId}_call_child_ask`;
    const mirrored = {
      agentId,
      agentType: "general-purpose",
      childSessionId,
      childToolCallId: "call_child_ask",
      description: "Ask from child",
      parentToolCallId,
      source: "subagent",
    };
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "ask via agent" }, { turnId });
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: parentToolCallId,
        toolName: "Agent",
        input: { description: "Ask from child", prompt: "Ask the user" },
        schedule: { parallelGroups: [[parentToolCallId]], executionOrder: [parentToolCallId] },
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallStarted,
      { toolCallId: parentToolCallId, toolName: "Agent", startedAt: new Date() },
      { turnId },
    );
    log.push(
      SessionEventType.SubagentSpawned,
      {
        agentId,
        agentType: "general-purpose",
        childSessionId,
        description: "Ask from child",
        parentToolCallId,
        status: "running",
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        ...mirrored,
        toolCallId: childToolCallId,
        toolName: "AskUserQuestion",
        input: { questions: [{ question: "Which path?", header: "Path", options: [] }] },
        schedule: { parallelGroups: [[childToolCallId]], executionOrder: [childToolCallId] },
      },
      { turnId },
    );
    log.push(
      SessionEventType.PermissionRequested,
      {
        requestId: "ask-request-moved",
        toolCallId: childToolCallId,
        toolName: "AskUserQuestion",
        riskLevel: "low",
        reason: "Tool AskUserQuestion requires user interaction",
        childSessionId,
        origin: {
          kind: "subagent",
          agentId,
          agentType: "general-purpose",
          childSessionId,
          description: "Ask from child",
          parentSessionId: "session-1",
          parentToolCallId,
          parentTurnId: turnId,
        },
        input: {
          questions: [
            {
              question: "Which path?",
              header: "Path",
              options: [
                { label: "A", description: "Use path A" },
                { label: "B", description: "Use path B" },
              ],
            },
          ],
        },
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallResult,
      {
        toolCallId: parentToolCallId,
        result: { success: true, content: "Async agent launched successfully." },
        duration: 8,
      },
      { turnId },
    );
    log.push(
      SessionEventType.BackgroundTaskStarted,
      {
        taskId: agentId,
        toolCallId: parentToolCallId,
        toolName: "Agent",
        taskKind: "subagent",
        childSessionId,
        cancellable: true,
        description: "Ask from child",
        status: "running",
      },
      { turnId },
    );
    log.push(
      SessionEventType.TurnComplete,
      {
        response: "",
        tokenCount: 0,
        toolCallCount: 0,
        duration: 30,
        resultType: "cancelled",
        preserveQueueAutoDrainOnCancel: true,
      },
      { turnId },
    );
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 2, input: "send this now" },
      { turnId: "turn-send-now" },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "parent reply", tokenCount: 2, toolCallCount: 0, duration: 2 },
      { turnId: "turn-send-now" },
    );

    let snapshot = runAll(log.events).projection.getSnapshot();
    expect(snapshot.pendingInteractions).toHaveLength(1);
    expect(snapshot.pendingInteractions[0]).toMatchObject({
      interactionId: "ask-request-moved",
      kind: "userInput",
      payload: { toolCallId: childToolCallId, origin: { kind: "subagent", agentId } },
    });
    expect(snapshot.backgroundWorks).toContainEqual(
      expect.objectContaining({ workId: agentId, status: "running" }),
    );

    // After the user answers, it will be reviewed and approved.
    log.push(
      SessionEventType.PermissionResolved,
      { requestId: "ask-request-moved", toolCallId: childToolCallId, decision: "allow" },
      { turnId },
    );
    snapshot = runAll(log.events).projection.getSnapshot();
    expect(snapshot.pendingInteractions).toEqual([]);
  });

  it("BG26: Real failure lifecycle merge hydration synthesis line and complete child session identity", () => {
    const turnId = "turn-background-agent-rate-limit";
    const parentToolCallId = "call-background-agent-rate-limit";
    const realAgentId = "agent-background-rate-limit";
    const childSessionId = "session-child-rate-limit";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "launch background agent" },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: parentToolCallId,
        toolName: "Agent",
        input: {
          description: "Trigger provider rate limit",
          prompt: "Trigger provider rate limit",
          run_in_background: true,
        },
        schedule: {
          parallelGroups: [[parentToolCallId]],
          executionOrder: [parentToolCallId],
        },
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallStarted,
      { toolCallId: parentToolCallId, toolName: "Agent", startedAt: new Date() },
      { turnId },
    );
    // Transcript hydration can only synthesize the toolCallId identity from the text tool output, but cannot get the childSessionId.
    log.push(
      SessionEventType.SubagentSpawned,
      {
        agentId: parentToolCallId,
        agentType: "general-purpose",
        description: "Trigger provider rate limit",
        parentToolCallId,
        status: "running",
      },
      { turnId },
    );
    // The real spawned filled in the hydration await window must also reuse the composition line and establish the real agentId mapping.
    log.push(
      SessionEventType.SubagentSpawned,
      {
        agentId: realAgentId,
        agentType: "general-purpose",
        background: true,
        childSessionId,
        description: "Trigger provider rate limit",
        parentToolCallId,
        status: "running",
      },
      { turnId },
    );
    // Live terminal events carry the real runtime identity and must update the previous row instead of appending a duplicate SubagentRow.
    log.push(
      SessionEventType.SubagentStopped,
      {
        agentId: realAgentId,
        agentType: "general-purpose",
        background: true,
        parentToolCallId,
        status: "failed",
        error: "PROVIDER_ERROR: 429 rate limited",
      },
      { turnId },
    );

    const snapshot = runAll(log.events).projection.getSnapshot();
    const subagentRows = snapshot.rows.window.filter(
      (row): row is Extract<(typeof snapshot.rows.window)[number], { kind: "subagent" }> =>
        row.kind === "subagent",
    );
    expect(subagentRows).toHaveLength(1);
    expect(subagentRows[0]).toMatchObject({
      childSessionId,
      parentToolCallId,
      status: "failed",
      summaryText: "PROVIDER_ERROR: 429 rate limited",
    });
  });

  it("BG35: The background subagent child tool does not generate the parent row, and the final state will not be resurrected if it is late.", () => {
    const turnId = "turn-background-agent";
    const parentToolCallId = "call_parent_agent";
    const childToolCallId = "tool_subagent_agent-1_call_child_bash";
    const mirrored = {
      agentId: "agent-1",
      agentType: "general-purpose",
      background: true,
      childSessionId: "session-child-1",
      childToolCallId: "call_child_bash",
      description: "Run delayed Bash",
      parentToolCallId,
      source: "subagent",
    };
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "launch background agent" },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: parentToolCallId,
        toolName: "Agent",
        input: {
          description: "Run delayed Bash",
          prompt: "Run delayed Bash",
          run_in_background: true,
        },
        schedule: {
          parallelGroups: [[parentToolCallId]],
          executionOrder: [parentToolCallId],
        },
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallStarted,
      { toolCallId: parentToolCallId, toolName: "Agent", startedAt: new Date() },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallResult,
      {
        toolCallId: parentToolCallId,
        result: { success: true, content: "background agent launched" },
        duration: 5,
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        ...mirrored,
        toolCallId: childToolCallId,
        toolName: "Bash",
        input: { command: "sleep 60 && date" },
        schedule: {
          parallelGroups: [[childToolCallId]],
          executionOrder: [childToolCallId],
        },
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallStarted,
      { ...mirrored, toolCallId: childToolCallId, toolName: "Bash", startedAt: new Date() },
      { turnId },
    );
    log.push(
      SessionEventType.TurnComplete,
      {
        response: "launched",
        tokenCount: 1,
        toolCallCount: 1,
        duration: 10,
        resultType: "success",
      },
      { turnId },
    );

    const beforeChildTerminal = runAll(log.events).projection.getSnapshot();
    expect(beforeChildTerminal.control.phase).toBe("completedSuccess");
    expect(
      beforeChildTerminal.rows.window
        .filter((row) => row.kind === "toolCall")
        .map((row) => row.toolCallId),
    ).toEqual([parentToolCallId]);

    log.push(
      SessionEventType.ToolCallResult,
      {
        ...mirrored,
        toolCallId: childToolCallId,
        result: { success: true, content: "Fri Jul 17 12:40:36 CST 2026" },
        duration: 60_000,
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallError,
      {
        ...mirrored,
        toolCallId: "tool_subagent_agent-1_call_child_error",
        error: { type: "fault.runtime.toolFailed", message: "late child failure" },
      },
      { turnId },
    );
    assertProfileConvergence(log.events);

    const terminalSnapshot = runAll(log.events).projection.getSnapshot();
    expect(terminalSnapshot.control.phase).toBe("completedSuccess");
    expect(
      terminalSnapshot.rows.window
        .filter((row) => row.kind === "toolCall")
        .map((row) => row.toolCallId),
    ).toEqual([parentToolCallId]);
  });

  it("BG18: The child tool event after the parent cycle ends should not clear the original background Agent control identity", () => {
    const parentTurnId = "turn-background-parent-anchor";
    const followUpTurnId = "turn-background-parent-anchor-follow-up";
    const parentToolCallId = "toolu_e2e_background_parent_anchor_agent";
    const agentId = "agent-parent-anchor";
    const childSessionId = "session-child-parent-anchor";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "launch background agent" },
      { turnId: parentTurnId },
    );
    log.push(
      SessionEventType.SubagentSpawned,
      {
        agentId,
        agentType: "general-purpose",
        background: true,
        childSessionId,
        description: "E2E background child tool parent anchor",
        parentToolCallId,
        status: "running",
      },
      { turnId: parentTurnId },
    );
    log.push(SessionEventType.TurnComplete, {}, { turnId: parentTurnId });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 2, input: "finish a main follow-up first" },
      { turnId: followUpTurnId },
    );
    log.push(SessionEventType.TurnComplete, {}, { turnId: followUpTurnId });
    log.push(
      SessionEventType.ToolCallStarted,
      {
        agentId,
        childSessionId,
        parentToolCallId,
        source: "subagent",
        toolCallId: "toolu_e2e_background_parent_anchor_child_bash",
        toolName: "Bash",
      },
      { turnId: parentTurnId },
    );

    const snapshot = runAll(log.events).projection.getSnapshot();
    expect(snapshot.subagents.running).toEqual([
      expect.objectContaining({
        agentId,
        childSessionId,
        title: "E2E background child tool parent anchor",
      }),
    ]);
  });

  it("The tool input stream is stopped halfway (cancelled is closed, inputStreaming is not suspended)", () => {
    const turnId = "turn-1";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "hi" }, { turnId });
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "tool_input_start", delta: "", done: false, toolCallId: "tc-1", toolName: "bash" },
      { turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "tool_input_delta", delta: '{"command":"rm', done: false, toolCallId: "tc-1" },
      { turnId },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "", tokenCount: 0, toolCallCount: 0, duration: 50, resultType: "cancelled" },
      { turnId },
    );
    assertProfileConvergence(log.events);

    // Closure semantic ontology: tool row must leave inputStreaming (cancelled + complete inputText) after interruption.
    const { projection } = runAll(log.events);
    expect(
      projection.getSnapshot().rows.window.find((row) => row.kind === "toolCall"),
    ).toMatchObject({ status: "cancelled", inputText: '{"command":"rm' });
  });

  it("Success turn has a foreground tool that lacks terminal event.", () => {
    const turnId = "turn-1";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "search" }, { turnId });
    log.push(
      SessionEventType.ModelStreaming,
      {
        kind: "tool_input_start",
        delta: "",
        done: false,
        toolCallId: "tc-missing",
        toolName: "GrepMissingFromRegistry",
      },
      { turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      {
        kind: "tool_input_delta",
        delta: '{"pattern":"needle"}',
        done: false,
        toolCallId: "tc-missing",
      },
      { turnId },
    );
    log.push(
      SessionEventType.PermissionRequested,
      {
        requestId: "req-missing",
        toolCallId: "tc-missing",
        toolName: "GrepMissingFromRegistry",
        riskLevel: "low",
        reason: "Search",
        input: { pattern: "needle" },
      },
      { turnId },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "done", tokenCount: 1, toolCallCount: 1, duration: 50, resultType: "success" },
      { turnId },
    );
    assertProfileConvergence(log.events);

    const { projection } = runAll(log.events);
    expect(
      projection.getSnapshot().rows.window.find((row) => row.kind === "toolCall"),
    ).toMatchObject({
      status: "error",
      inputText: '{"pattern":"needle"}',
      error: { code: "fault.runtime.toolLifecycleIncomplete" },
    });
    expect(projection.getSnapshot().pendingInteractions).toEqual([]);
  });

  it("reasoning streaming + interruption", () => {
    const turnId = "turn-1";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "think" }, { turnId });
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "reasoning_start", delta: "", done: false },
      { turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "reasoning_delta", delta: "hmm...", done: false },
      { turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_start", delta: "", done: false },
      { turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_delta", delta: "part", done: false },
      { turnId },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "", tokenCount: 0, toolCallCount: 0, duration: 10, resultType: "cancelled" },
      { turnId },
    );
    assertProfileConvergence(log.events);
  });

  it("compact life cycle (marker + usage fallback)", () => {
    const log = new EventLog();
    basicTurnEvents(log);
    log.push(SessionEventType.CompactStarted, {
      operationId: "op-1",
      messageId: "msg-1",
      status: "started",
      trigger: "manual",
      display: "separator",
      sourceCommandId: "command-compact",
    });
    log.push(SessionEventType.CompactCompleted, {
      operationId: "op-1",
      messageId: "msg-1",
      status: "completed",
      trigger: "manual",
      display: "separator",
      preCompactTokenCount: 150,
      postCompactTokenCount: 50,
    });
    assertProfileConvergence(log.events);
  });

  it("goal set → verify pass → fork → modelChange full link", () => {
    const log = new EventLog();
    basicTurnEvents(log);
    log.push(SessionEventType.TargetChanged, {
      action: "set",
      source: "command",
      target: {
        sessionID: "session-1",
        targetID: "target-1",
        objective: "make the tests green",
        summaryTitle: null,
        status: "active",
        tokenBudget: null,
        tokensUsed: 0,
        timeUsedSeconds: 0,
        time: { created: 0, updated: 0 },
      },
      previousTarget: null,
    });
    log.push(SessionEventType.TargetCompletionVerification, {
      targetId: "target-1",
      status: "started",
      verificationId: "verify-1",
      goalIteration: 1,
    });
    log.push(SessionEventType.TargetCompletionVerification, {
      targetId: "target-1",
      status: "completed",
      verificationId: "verify-1",
      goalIteration: 1,
      verification: { passed: true, reason: "ok" },
    });
    log.push(SessionEventType.SessionForked, {
      originalSessionId: "session-1",
      forkedSessionId: "session-child",
    });
    log.push(SessionEventType.ModelSelected, {
      modelSelection: { providerId: "anthropic", modelId: "claude-4" },
    });
    log.push(SessionEventType.ModelSelected, {
      modelSelection: { providerId: "openai", modelId: "gpt-6" },
    });
    assertProfileConvergence(log.events);
  });
});

// ── Group G: compact marker ──

describe("compact marker（10 §4.4.7 / §6.4）", () => {
  it("G: manual compact running→success - same marker row status migration + usage fallback", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.CompactStarted, {
      operationId: "op-1",
      messageId: "msg-marker",
      status: "started",
      trigger: "manual",
      display: "separator",
      sourceCommandId: "command-compact",
    });
    const { projection, deltasPerEvent } = runAll(log.events);
    const runningMarker = projection
      .getSnapshot()
      .rows.window.find((row) => row.kind === "timelineMarker");
    expect(runningMarker).toMatchObject({
      sourceCommandId: "command-compact",
      marker: { type: "compact", origin: "manual", status: "running" },
    });
    expect(deltasPerEvent[1]![0]!.op).toBe("row.appended");

    projection.applyEvent(
      new EventLog().push(SessionEventType.CompactCompleted, {
        operationId: "op-1",
        messageId: "msg-marker",
        status: "completed",
        trigger: "manual",
        display: "separator",
        sourceCommandId: "command-compact",
        preCompactTokenCount: 100_000,
        postCompactTokenCount: 30_000,
        truePostCompactTokenCount: 20_000,
        summaryMessageId: "msg-summary",
      }),
    );
    const snapshot = projection.getSnapshot();
    expect(() => conversationSnapshotSchema.parse(snapshot)).not.toThrow();
    const markers = snapshot.rows.window.filter((row) => row.kind === "timelineMarker");
    // The entire life cycle occupies the same line: the final state is upsert, not a new line.
    expect(markers).toHaveLength(1);
    expect(markers[0]).toMatchObject({
      rowId: runningMarker?.rowId,
      sourceCommandId: "command-compact",
      marker: {
        type: "compact",
        origin: "manual",
        status: "success",
        tokensBefore: 100_000,
        tokensAfter: 20_000,
        summaryRef: "msg-summary",
      },
    });
    // compact succeeds → context the water level drops immediately (§6.4).
    expect(snapshot.usage.contextWindow?.usedTokens).toBe(20_000);
  });

  it("G12: auto compact is stopped - marker=cancelled, usage does not move", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.CompactStarted, {
      operationId: "op-1",
      messageId: "msg-1",
      status: "started",
      trigger: "auto",
      display: "separator",
    });
    log.push(SessionEventType.CompactFailed, {
      operationId: "op-1",
      messageId: "msg-1",
      status: "interrupted",
      trigger: "auto",
      display: "separator",
    });
    const { projection } = runAll(log.events);
    const snapshot = projection.getSnapshot();
    expect(snapshot.rows.window.find((row) => row.kind === "timelineMarker")).toMatchObject({
      marker: { type: "compact", origin: "auto", status: "cancelled" },
    });
    expect(snapshot.usage.contextWindow).toBeNull();
  });

  it("F09: compact failed - marker=failed (retry entry), the session state is not contaminated", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.CompactStarted, {
      operationId: "op-1",
      messageId: "msg-1",
      status: "started",
      trigger: "manual",
      display: "separator",
    });
    log.push(SessionEventType.CompactFailed, {
      operationId: "op-1",
      messageId: "msg-1",
      status: "failed",
      trigger: "manual",
      display: "separator",
      reason: "api_error",
    });
    const { projection } = runAll(log.events);
    const snapshot = projection.getSnapshot();
    expect(snapshot.rows.window.find((row) => row.kind === "timelineMarker")).toMatchObject({
      marker: { type: "compact", status: "failed" },
    });
    expect(snapshot.control.lastError).toBeNull();
  });
});

// ── goal state machine (10 §4.2.8)──

describe("goal state machine", () => {
  const goalTarget = (status: string, objective = "make all tests green") => ({
    sessionID: "session-1",
    targetID: "target-1",
    objective,
    summaryTitle: null,
    status,
    tokenBudget: null,
    tokensUsed: 0,
    timeUsedSeconds: 0,
    time: { created: 0, updated: 0 },
  });

  it("goal set → stateOnly (no row) + GoalState.active; verify pass → verified + summary anchor", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TargetChanged, {
      action: "set",
      source: "command",
      target: goalTarget("active"),
      previousTarget: null,
    });
    log.push(SessionEventType.TargetCompletionVerification, {
      targetId: "target-1",
      status: "started",
      verificationId: "verify-1",
      foregroundExecutionId: "foreground-1",
      goalIteration: 1,
    });
    const { projection } = runAll(log.events);
    const verifying = projection.getSnapshot();
    expect(verifying.goal).toMatchObject({
      objective: "make all tests green",
      status: "verifying",
      iteration: 1,
    });
    expect(verifying.control).toMatchObject({
      phase: "running",
      canStop: true,
      stopState: "stoppable",
      stopTargetKind: "goalVerifier",
      sessionEnded: false,
    });
    expect(verifying.control.activeWorks).toEqual([
      expect.objectContaining({
        kind: "goalVerifier",
        foregroundExecutionId: "foreground-1",
      }),
    ]);
    expect(verifying.inputRouting).toEqual({
      mode: "enqueue",
      reasonCode: "goalVerifierAcceptsFutureInput",
    });
    const verifyMarker = verifying.rows.window.find(
      (row) => row.kind === "timelineMarker" && row.marker.type === "goalVerify",
    );
    expect(verifyMarker).toMatchObject({
      marker: { type: "goalVerify", iteration: 1, outcome: "running" },
    });
    // S10 (16-plan, 2026-07-08 ruling): goalSet is stateOnly - does not enter rows.window
    //(The old implementation produced invisible rows that "rendered null", polluting the turn grouping.) Goals are hosted in the goal panel.
    expect(
      verifying.rows.window.find(
        (row) => row.kind === "timelineMarker" && row.marker.type === "goalSet",
      ),
    ).toBeUndefined();

    projection.applyEvent(
      new EventLog().push(SessionEventType.TargetCompletionVerification, {
        targetId: "target-1",
        status: "completed",
        verificationId: "verify-1",
        goalIteration: 1,
        verification: { passed: true, reason: "all passed" },
      }),
    );
    const done = projection.getSnapshot();
    expect(() => conversationSnapshotSchema.parse(done)).not.toThrow();
    expect(done.goal).toMatchObject({ status: "verified", iteration: 1 });
    expect(done.control).toMatchObject({
      phase: "completedSuccess",
      canStop: false,
      stopState: "idle",
      stopTargetKind: "unknown",
      sessionEnded: true,
    });
    expect(done.control.activeWorks).toEqual([]);
    expect(done.goal?.verifications).toEqual([
      expect.objectContaining({
        iteration: 1,
        outcome: "pass",
        anchorRowId: verifyMarker?.rowId,
      }),
    ]);
    // The marker is finalized in place (same as rowId).
    expect(
      done.rows.window.find(
        (row) => row.kind === "timelineMarker" && row.marker.type === "goalVerify",
      ),
    ).toMatchObject({
      rowId: verifyMarker?.rowId,
      marker: { outcome: "pass", detail: "all passed" },
    });
  });

  it("When goal verifier is Stopped, there is an existing future queue.", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, {
      mode: "default",
      contextWindow: 1000,
    });
    log.push(SessionEventType.TargetChanged, {
      action: "set",
      source: "command",
      target: goalTarget("active"),
      previousTarget: null,
    });
    log.push(SessionEventType.TargetCompletionVerification, {
      targetId: "target-1",
      status: "started",
      verificationId: "verify-stop",
      foregroundExecutionId: "foreground-stop",
      goalIteration: 1,
    });
    log.push(SessionEventType.TurnSteerQueued, {
      pendingInputId: "queue-after-verifier",
      inputId: "command-after-verifier",
      input: "question continuing after the verifier",
      inputPreview: "question continuing after the verifier",
      inputSize: 13,
      targetTurnId: "turn-goal",
      queueLength: 1,
      delivery: "queue",
    });
    log.push(SessionEventType.TargetCompletionVerification, {
      targetId: "target-1",
      status: "cancelled",
      verificationId: "verify-stop",
      foregroundExecutionId: "foreground-stop",
      goalIteration: 1,
    });

    const { projection } = runAll(log.events);
    const snapshot = projection.getSnapshot();
    expect(snapshot.goal?.status).toBe("paused");
    expect(snapshot.queue).toMatchObject({
      autoDrain: false,
      pauseReason: "stopped",
      items: [expect.objectContaining({ queueItemId: "queue-after-verifier" })],
    });
    expect(snapshot.inputRouting).toEqual({
      mode: "choice",
      reasonCode: "heldQueueInputRequiresChoice",
    });
  });

  it("M07j: sendQueuedNow does not pause the future queue when seizing the goal verifier", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, {
      mode: "default",
      contextWindow: 1000,
    });
    log.push(SessionEventType.TargetChanged, {
      action: "set",
      source: "command",
      target: goalTarget("active"),
      previousTarget: null,
    });
    log.push(SessionEventType.TargetCompletionVerification, {
      targetId: "target-1",
      status: "started",
      verificationId: "verify-send-now",
      foregroundExecutionId: "foreground-send-now",
      goalIteration: 1,
    });
    log.push(SessionEventType.TurnSteerQueued, {
      pendingInputId: "queue-send-now",
      inputId: "command-send-now",
      input: "question sent immediately",
      inputPreview: "question sent immediately",
      inputSize: 21,
      targetTurnId: "turn-goal",
      queueLength: 1,
      delivery: "queue",
    });
    log.push(SessionEventType.TargetCompletionVerification, {
      targetId: "target-1",
      status: "cancelled",
      verificationId: "verify-send-now",
      foregroundExecutionId: "foreground-send-now",
      preserveQueueAutoDrainOnCancel: true,
      goalIteration: 1,
    });

    const { projection } = runAll(log.events);
    const snapshot = projection.getSnapshot();
    expect(snapshot.goal?.status).toBe("paused");
    expect(snapshot.queue).toMatchObject({
      autoDrain: true,
      items: [expect.objectContaining({ queueItemId: "queue-send-now" })],
    });
    expect(snapshot.queue.pauseReason).toBeUndefined();
    expect(snapshot.inputRouting.mode).toBe("startNow");
  });

  it("verify notSatisfied - Valid conclusion and process failure separation (goalVerificationOutcomeSeparation)", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TargetChanged, {
      action: "set",
      source: "command",
      target: goalTarget("active"),
    });
    log.push(SessionEventType.TargetCompletionVerification, {
      targetId: "target-1",
      status: "started",
      verificationId: "verify-1",
      goalIteration: 1,
    });
    log.push(SessionEventType.TargetCompletionVerification, {
      targetId: "target-1",
      status: "completed",
      verificationId: "verify-1",
      goalIteration: 1,
      verification: { passed: false, reason: "two tests are still red" },
    });
    const { projection } = runAll(log.events);
    expect(projection.getSnapshot().goal).toMatchObject({ status: "notSatisfied" });
    expect(projection.getSnapshot().goal?.verifications[0]).toMatchObject({
      outcome: "notSatisfied",
    });
  });

  it("H13-H16: Projection target timing/title, verifier action and round-by-round Todo status", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TargetChanged, {
      action: "set",
      source: "command",
      target: {
        ...goalTarget("active"),
        summaryTitle: "Round one: recovery summary",
        timeUsedSeconds: 7,
        activeRunStartedAtMs: 1_700_000_001_000,
      },
    });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "first" }, { turnId: "turn-1" });
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: "todo-1",
        toolName: "TodoWrite",
        input: {
          todos: [{ content: "restore the timer", status: "completed", priority: "high" }],
        },
        schedule: { parallelGroups: [["todo-1"]], executionOrder: ["todo-1"] },
      },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "done", tokenCount: 1, toolCallCount: 1, duration: 1, resultType: "success" },
      { turnId: "turn-1" },
    );
    log.push(SessionEventType.TargetCompletionVerification, {
      targetId: "target-1",
      status: "started",
      verificationId: "verify-1",
      goalIteration: 1,
    });
    log.push(SessionEventType.TargetCompletionVerification, {
      targetId: "target-1",
      status: "completed",
      verificationId: "verify-1",
      goalIteration: 1,
      verification: {
        passed: false,
        reason: "the paused state is still missing",
        nextAction: "Round two: add pause and completion states",
      },
    });
    log.push(SessionEventType.TargetChanged, {
      action: "run_started",
      source: "runtime",
      target: {
        ...goalTarget("active"),
        summaryTitle: "Round one: recovery summary",
        timeUsedSeconds: 11,
        activeRunStartedAtMs: 1_700_000_009_000,
      },
    });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 2, input: "second" },
      { turnId: "turn-2" },
    );
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: "todo-2",
        toolName: "todo_write",
        input: {
          todos: [
            { content: "restore the pause button", status: "in_progress", priority: "high" },
            { content: "restore the completion icon", status: "pending", priority: "medium" },
          ],
        },
        schedule: { parallelGroups: [["todo-2"]], executionOrder: ["todo-2"] },
      },
      { turnId: "turn-2" },
    );

    const { projection } = runAll(log.events);
    const snapshot = projection.getSnapshot();
    expect(snapshot.goal).toMatchObject({
      targetId: "target-1",
      summaryTitle: "Round one: recovery summary",
      timeUsedSeconds: 11,
      activeRunStartedAtMs: 1_700_000_009_000,
      status: "active",
      iteration: 1,
      verifications: [
        expect.objectContaining({
          iteration: 1,
          outcome: "notSatisfied",
          reason: "the paused state is still missing",
          nextAction: "Round two: add pause and completion states",
        }),
      ],
      iterations: [
        expect.objectContaining({
          iteration: 1,
          items: [expect.objectContaining({ content: "restore the timer", status: "completed" })],
        }),
        expect.objectContaining({
          iteration: 2,
          items: [
            expect.objectContaining({ content: "restore the pause button", status: "inProgress" }),
            expect.objectContaining({ content: "restore the completion icon", status: "pending" }),
          ],
        }),
      ],
    });
    expect(snapshot.plan?.items).toHaveLength(2);
    expect(snapshot.availability.pauseGoal).toEqual({ allowed: true });
    expect(() => conversationSnapshotSchema.parse(snapshot)).not.toThrow();
  });

  it("stopPausesActiveGoalTarget: stop (cancelled turn) presses the active goal to paused, resumeGoal is released", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TargetChanged, {
      action: "set",
      source: "command",
      target: goalTarget("active"),
    });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "go" }, { turnId: "turn-1" });
    log.push(
      SessionEventType.TurnComplete,
      { response: "", tokenCount: 0, toolCallCount: 0, duration: 100, resultType: "cancelled" },
      { turnId: "turn-1" },
    );
    const { projection } = runAll(log.events);
    const snapshot = projection.getSnapshot();
    expect(snapshot.goal).toMatchObject({ status: "paused" });
    expect(snapshot.availability.resumeGoal).toEqual({ allowed: true });
  });

  it("verify is stopped (cancelled)——marker=failed(detail=cancelled), goal returns to paused, and summary is not appended", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TargetChanged, {
      action: "set",
      source: "command",
      target: goalTarget("active"),
    });
    log.push(SessionEventType.TargetCompletionVerification, {
      targetId: "target-1",
      status: "started",
      verificationId: "verify-1",
      goalIteration: 1,
    });
    log.push(SessionEventType.TargetCompletionVerification, {
      targetId: "target-1",
      status: "cancelled",
      verificationId: "verify-1",
      goalIteration: 1,
    });
    const { projection } = runAll(log.events);
    const snapshot = projection.getSnapshot();
    expect(snapshot.goal).toMatchObject({ status: "paused" });
    expect(snapshot.goal?.verifications).toHaveLength(0);
    expect(
      snapshot.rows.window.find(
        (row) => row.kind === "timelineMarker" && row.marker.type === "goalVerify",
      ),
    ).toMatchObject({ marker: { outcome: "failed", detail: "cancelled" } });
    expect(snapshot.availability.resumeGoal).toEqual({ allowed: true });
  });

  it("goal cleared → GoalState=null; repeated status_updated value does not change and will not be issued (conflation)", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TargetChanged, {
      action: "set",
      source: "command",
      target: goalTarget("active"),
    });
    const { projection } = runAll(log.events);

    const noop = new EventLog().push(SessionEventType.TargetChanged, {
      action: "status_updated",
      source: "runtime",
      target: goalTarget("active"),
    });
    expect(projection.applyEvent(noop)).toEqual([]);

    projection.applyEvent(
      new EventLog().push(SessionEventType.TargetChanged, {
        action: "cleared",
        source: "command",
        target: null,
      }),
    );
    expect(projection.getSnapshot().goal).toBeNull();
    expect(projection.getSnapshot().availability.resumeGoal).toEqual({
      allowed: false,
      reasonCode: "noGoalToResume",
    });
  });
});

// ── fork marker and modelChange marker ──

describe("fork / modelChange marker", () => {
  it("fork: parent timeline does not display forkCreated (S7); child header forkNotice", () => {
    const parentLog = new EventLog("session-1");
    basicTurnEvents(parentLog);
    parentLog.push(SessionEventType.SessionForked, {
      originalSessionId: "session-1",
      forkedSessionId: "session-child",
      targetMessageId: "msg-3",
    });
    const { projection: parent } = runAll(parentLog.events);
    const parentSnapshot = parent.getSnapshot();
    expect(() => conversationSnapshotSchema.parse(parentSnapshot)).not.toThrow();
    // S7 (16-plan, 2026-07-08 ruling): The fork relationship is only reflected in the sessions tree, and the parent timeline has zero intrusion
    //(The old implementation of forkCreated was "rendering null" the invisible row + nextRowId-1 approximate anchor).
    expect(
      parentSnapshot.rows.window.find(
        (row) => row.kind === "timelineMarker" && row.marker.type === "forkCreated",
      ),
    ).toBeUndefined();

    const childProjection = new ProductProjection("session-child", "epoch-1");
    const childLog = new EventLog("session-child");
    childLog.push(SessionEventType.SessionForked, {
      originalSessionId: "session-1",
      forkedSessionId: "session-child",
    });
    for (const event of childLog.events) childProjection.applyEvent(event);
    expect(childProjection.getSnapshot().rows.window[0]).toMatchObject({
      kind: "timelineMarker",
      marker: { type: "forkNotice", parentSessionId: "session-1" },
    });
  });

  it("modelChange (R-17 timing): marker is only generated when the next turn starts and is different from the previous round of selection.", () => {
    // Scenario 1 (recurrence of bug in draft state, 2026-07-07): arbitrarily switch the selector before turn → no marker is produced,
    // The first round starts with the final model selection and production does not occur ("what model to use for the first time" does not constitute a "change").
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.ModelSelected, {
      modelSelection: {
        providerId: "anthropic",
        modelId: "claude-4",
        options: { reasoningLevel: "thinking" },
      },
    });
    log.push(SessionEventType.ModelSelected, {
      previousModelSelection: {
        providerId: "anthropic",
        modelId: "claude-4",
        options: { reasoningLevel: "thinking" },
      },
      modelSelection: { providerId: "openai", modelId: "gpt-6" },
    });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "hi" }, { turnId: "turn-1" });
    const { projection } = runAll(log.events);
    expect(projection.getSnapshot().config).toMatchObject({
      provider: "openai",
      model: "gpt-6",
    });
    expect(
      projection
        .getSnapshot()
        .rows.window.filter(
          (row) => row.kind === "timelineMarker" && row.marker.type === "modelChange",
        ),
    ).toHaveLength(0);

    // Select the same configuration repeatedly: conflation, no delta.
    const repeat = new EventLog().push(SessionEventType.ModelSelected, {
      modelSelection: { providerId: "openai", modelId: "gpt-6" },
    });
    expect(projection.applyEvent(repeat)).toEqual([]);

    // scene 2:turn-1 use gpt-6, switching during A→B→A(Net change is zero)→ turn-2 Not productive marker.
    projection.applyEvent(
      new EventLog().push(SessionEventType.ModelSelected, {
        modelSelection: { providerId: "anthropic", modelId: "claude-4" },
      }),
    );
    projection.applyEvent(
      new EventLog().push(SessionEventType.ModelSelected, {
        modelSelection: { providerId: "openai", modelId: "gpt-6" },
      }),
    );
    projection.applyEvent(
      new EventLog().push(
        SessionEventType.TurnStarted,
        { turnNumber: 2, input: "again" },
        { turnId: "turn-2" },
      ),
    );
    expect(
      projection
        .getSnapshot()
        .rows.window.filter(
          (row) => row.kind === "timelineMarker" && row.marker.type === "modelChange",
        ),
    ).toHaveLength(0);

    // Scenario 3: After switching to different selections, turn-3 starts → marker falls before turnHeader,
    // from = the actual selection in the previous round (gpt-6), to = the selection in this round (claude-4).
    projection.applyEvent(
      new EventLog().push(SessionEventType.ModelSelected, {
        modelSelection: { providerId: "anthropic", modelId: "claude-4" },
      }),
    );
    projection.applyEvent(
      new EventLog().push(
        SessionEventType.TurnStarted,
        { turnNumber: 3, input: "switch" },
        { turnId: "turn-3" },
      ),
    );
    const rows = projection.getSnapshot().rows.window;
    const markerIndex = rows.findIndex(
      (row) => row.kind === "timelineMarker" && row.marker.type === "modelChange",
    );
    expect(rows[markerIndex]).toMatchObject({
      marker: {
        type: "modelChange",
        fromProvider: "openai",
        fromModel: "gpt-6",
        toProvider: "anthropic",
        toModel: "claude-4",
        toThought: "",
      },
    });
    // The marker is immediately before the turnHeader of turn-3.
    expect(rows[markerIndex + 1]).toMatchObject({
      kind: "turnHeader",
      turnId: "turn-3",
    });
  });

  it("Explicit source-less model boundary atomic projection generates markers only once on the first turn", () => {
    const log = new EventLog("child-session");
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.ModelSelected, {
      previousModelSelection: null,
      modelSelection: {
        providerId: "child-provider",
        modelId: "child-model",
        options: { reasoningLevel: "high" },
      },
    });
    log.push(SessionEventType.ModelSelected, {
      previousModelSelection: {
        providerId: "child-provider",
        modelId: "child-model",
        options: { reasoningLevel: "high" },
      },
      modelSelection: {
        providerId: "child-provider",
        modelId: "child-model-final",
        options: { reasoningLevel: "max" },
      },
    });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "first child prompt" },
      { turnId: "child-turn-1" },
    );
    log.push(
      SessionEventType.TurnComplete,
      {
        response: "done",
        tokenCount: 1,
        toolCallCount: 0,
        duration: 1,
        resultType: "success",
      },
      { turnId: "child-turn-1" },
    );
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 2, input: "second child prompt" },
      { turnId: "child-turn-2" },
    );

    const projection = new ProductProjection("child-session", "epoch-1");
    for (const event of log.events) {
      expect(projection.applyEventAtomically(event, () => true)).not.toBeNull();
    }
    const rows = projection.getSnapshot().rows.window;
    const markers = rows.filter(
      (row) => row.kind === "timelineMarker" && row.marker.type === "modelChange",
    );

    expect(markers).toHaveLength(1);
    expect(markers[0]).toMatchObject({
      turnId: "child-turn-1",
      marker: {
        type: "modelChange",
        toProvider: "child-provider",
        toModel: "child-model-final",
        toThought: "max",
      },
    });
    expect(markers[0]?.kind === "timelineMarker" ? markers[0].marker : {}).not.toHaveProperty(
      "fromProvider",
    );
    const markerIndex = rows.indexOf(markers[0]!);
    expect(rows[markerIndex + 1]).toMatchObject({
      kind: "turnHeader",
      turnId: "child-turn-1",
    });
    expect(() => conversationSnapshotSchema.parse(projection.getSnapshot())).not.toThrow();
  });

  it("H17: After cutting the model, the /goal control input does not create a work life cycle, only the continuation is running", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.ModelSelected, {
      modelSelection: { providerId: "zhipu", modelId: "glm-5.2-highspeed" },
    });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "previous turn", messageId: "user-previous" },
      { turnId: "turn-previous" },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "done", tokenCount: 1, toolCallCount: 0, duration: 1000, resultType: "success" },
      { turnId: "turn-previous" },
    );
    log.push(SessionEventType.ModelSelected, {
      modelSelection: {
        providerId: "deepseek",
        modelId: "deepseek-v4-flash",
        options: { reasoningLevel: "max" },
      },
    });
    log.push(
      SessionEventType.TurnStarted,
      {
        turnNumber: 2,
        input: "/Goal build a bidding management system",
        messageId: "user-goal",
        executionKind: "controlOnly",
        intent: {
          sourceCommandId: "command-goal",
          queueItemId: "queue-goal",
          clientId: "desktop",
          kind: "sendGoalCommand",
          text: "build a bidding management system",
          admissionSeq: 1,
          admittedAt: 1,
          requestedDelivery: "startNow",
          admittedDelivery: "startNow",
        },
      },
      { turnId: "turn-goal-query" },
    );

    const projection = new ProductProjection("session-1", "epoch-1");
    for (const event of log.events) projection.applyEvent(event);
    expect(projection.getSnapshot().control).toMatchObject({
      phase: "completedSuccess",
      canStop: false,
      activeWorks: [],
    });

    log.push(
      SessionEventType.TurnComplete,
      { response: "", tokenCount: 0, toolCallCount: 0, duration: 0, resultType: "success" },
      { turnId: "turn-goal-query" },
    );
    projection.applyEvent(log.events.at(-1)!);
    const goalHeader = projection
      .getSnapshot()
      .rows.window.find((row) => row.kind === "turnHeader" && row.turnId === "user-goal");
    expect(goalHeader).toMatchObject({
      kind: "turnHeader",
      executionKind: "controlOnly",
      state: "completedSuccess",
    });
    expect(goalHeader).not.toHaveProperty("activeMs");
    expect(projection.getSnapshot().control).toMatchObject({
      phase: "completedSuccess",
      canStop: false,
      activeWorks: [],
    });

    log.push(
      SessionEventType.TurnStarted,
      {
        turnNumber: 3,
        input: "continue the goal",
        messageId: "goal-continuation-1",
        inputSource: "goal-continuation",
        inputVisibility: "model-only",
      },
      { turnId: "turn-goal-continuation" },
    );
    projection.applyEvent(log.events.at(-1)!);
    const snapshot = projection.getSnapshot();
    expect(snapshot.control).toMatchObject({
      phase: "running",
      canStop: true,
      activeWorks: [{ kind: "goalContinuation" }],
    });
    expect(
      snapshot.rows.window.find(
        (row) => row.kind === "turnHeader" && row.turnId === "goal-continuation-1",
      ),
    ).toMatchObject({ executionKind: "agent", state: "running" });
    expect(
      snapshot.rows.window.filter(
        (row) => row.kind === "timelineMarker" && row.marker.type === "modelChange",
      ),
    ).toHaveLength(1);
  });

  it("modelChange: only thinking about depth changes does not produce markers", () => {
    const log = new EventLog();
    log.push(SessionEventType.ModelSelected, {
      modelSelection: { providerId: "default-deepseek", modelId: "deepseek-v4-flash" },
    });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "first" }, { turnId: "turn-1" });
    const { projection } = runAll(log.events);

    projection.applyEvent(
      new EventLog().push(SessionEventType.ModelSelected, {
        modelSelection: {
          providerId: "default-deepseek",
          modelId: "deepseek-v4-flash",
          options: { reasoningLevel: "max" },
        },
      }),
    );
    projection.applyEvent(
      new EventLog().push(
        SessionEventType.TurnStarted,
        { turnNumber: 2, input: "same model, deeper thought" },
        { turnId: "turn-2" },
      ),
    );

    expect(projection.getSnapshot().config).toMatchObject({
      provider: "default-deepseek",
      model: "deepseek-v4-flash",
      thought: "max",
    });
    expect(
      projection
        .getSnapshot()
        .rows.window.filter(
          (row) => row.kind === "timelineMarker" && row.marker.type === "modelChange",
        ),
    ).toHaveLength(0);
  });

  // ── M4: rowId → messageId side table (forkAssistant/editUserQuery bridge translation, 13 §E group prefix)──
  it("E: assistant messageId is recorded in the assistant row, and getMessageIdForRow can be translated", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "hi" }, { turnId: "turn-1" });
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_start", delta: "", done: false, assistantMessageId: "msg-assist-1" },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_delta", delta: "hello", done: false, assistantMessageId: "msg-assist-1" },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_end", delta: "", done: false },
      { turnId: "turn-1" },
    );
    const { projection } = runAll(log.events);
    const assistantRow = projection
      .getSnapshot()
      .rows.window.find((row) => row.kind === "assistantText");
    expect(assistantRow).toBeDefined();
    expect(projection.getMessageIdForRow(assistantRow!.rowId)).toBe("msg-assist-1");
    // Non-assistant row / unknown rowId → null (the bridge layer rejects accordingly and does not silently fork the error).
    expect(projection.getMessageIdForRow(9999)).toBeNull();
    const turnHeaderRow = projection
      .getSnapshot()
      .rows.window.find((row) => row.kind === "turnHeader");
    expect(projection.getMessageIdForRow(turnHeaderRow!.rowId)).toBeNull();
  });

  it("E: Stream without assistantMessageId (old provider) → row exists but translated to null", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "hi" }, { turnId: "turn-1" });
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_start", delta: "", done: false },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_delta", delta: "hello", done: false },
      { turnId: "turn-1" },
    );
    const { projection } = runAll(log.events);
    const assistantRow = projection
      .getSnapshot()
      .rows.window.find((row) => row.kind === "assistantText");
    expect(assistantRow).toBeDefined();
    expect(projection.getMessageIdForRow(assistantRow!.rowId)).toBeNull();
  });

  it("P0: When user messageId is missing, the same turn assistant anchor cannot be used to impersonate canEdit target.", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "missing persistent user id" },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      {
        kind: "text_start",
        delta: "",
        done: false,
        assistantMessageId: "assistant-only-anchor",
      },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_delta", delta: "answer", done: false },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "answer", tokenCount: 1, toolCallCount: 0, duration: 1, resultType: "success" },
      { turnId: "turn-1" },
    );

    const { projection } = runAll(log.events);
    const userRow = projection.getSnapshot().rows.window.find((row) => row.kind === "userInput");
    expect(userRow).toBeDefined();
    expect(projection.getMessageIdForRow(userRow!.rowId)).toBeNull();
    // turn rewind still finds the assistant anchor, but the exact user target does not exist.
    expect(projection.getTurnRewindAnchor(userRow!.rowId)).toBe("assistant-only-anchor");
    expect(userRow!.actions?.canEdit).not.toBe(true);
    expect(projection.isLatestEditableUserRow(userRow!.rowId)).toBe(false);
  });

  it("P1: legacy identity fallback must leave observable diagnostics by normalizer", () => {
    const log = new EventLog();
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "legacy query" },
      { turnId: "turn-legacy" },
    );

    const { projection } = runAll(log.events);

    expect(projection.getNormalizationDiagnostics()).toEqual([
      {
        code: "normalizer.user.missingTranscriptMessageId",
        eventId: "event-1",
      },
    ]);
  });

  it("P1/P2: The command target/actions of live and cold synthetic events are equivalent on an entity-by-entity basis", () => {
    const project = (turnId: string) => {
      const log = new EventLog();
      log.push(
        SessionEventType.TurnStarted,
        { turnNumber: 1, input: "same query", messageId: "message-user-1" },
        { turnId },
      );
      log.push(
        SessionEventType.ModelStreaming,
        {
          kind: "text_start",
          delta: "",
          done: false,
          assistantMessageId: "message-assistant-1",
          partId: "part-1",
        },
        { turnId },
      );
      log.push(
        SessionEventType.ModelStreaming,
        { kind: "text_delta", delta: "same answer", done: false, partId: "part-1" },
        { turnId },
      );
      log.push(
        SessionEventType.ModelStreaming,
        { kind: "text_end", delta: "", done: false, partId: "part-1" },
        { turnId },
      );
      log.push(
        SessionEventType.TurnComplete,
        {
          response: "same answer",
          tokenCount: 1,
          toolCallCount: 0,
          duration: 1,
          resultType: "success",
        },
        { turnId },
      );
      return runAll(log.events).projection;
    };
    const live = project("runtime-turn-1");
    const cold = project("hydrate-turn-1");
    const semanticRows = (projection: ProductProjection) =>
      projection
        .getSnapshot()
        .rows.window.filter((row) => row.kind === "userInput" || row.kind === "assistantText")
        .map((row) => ({
          kind: row.kind,
          text: row.text,
          productTurnId: row.turnId,
          actions: row.actions,
          entityId: projection.getEntityIdForRow(row.rowId),
          target: projection.getMessageIdForRow(row.rowId),
        }));

    expect(semanticRows(cold)).toEqual(semanticRows(live));
    expect(semanticRows(live).map((row) => row.productTurnId)).toEqual([
      "message-user-1",
      "message-user-1",
    ]);
    expect(live.getNormalizationDiagnostics()).toEqual([]);
    expect(cold.getNormalizationDiagnostics()).toEqual([]);
  });

  it("P2: entity resolver only allows real user entities of the current canEdit", () => {
    const log = new EventLog();
    for (const turnNumber of [1, 2]) {
      const turnId = `turn-${turnNumber}`;
      log.push(
        SessionEventType.TurnStarted,
        {
          turnNumber,
          input: `query ${turnNumber}`,
          messageId: `message-user-${turnNumber}`,
        },
        { turnId },
      );
      log.push(
        SessionEventType.TurnComplete,
        {
          response: "",
          tokenCount: 0,
          toolCallCount: 0,
          duration: 1,
          resultType: "success",
        },
        { turnId },
      );
    }

    const { projection } = runAll(log.events);
    const userRows = projection.getSnapshot().rows.window.filter((row) => row.kind === "userInput");

    expect(userRows.map((row) => row.actions?.canEdit === true)).toEqual([false, true]);
    expect(projection.resolveEditTargetByEntityId("message-user-1")).toBeNull();
    expect(projection.resolveEditTargetByEntityId("message-user-2")).toMatchObject({
      entityId: "message-user-2",
      productTurnId: "message-user-2",
      transcriptMessageId: "message-user-2",
    });
  });

  it("Task3: row.actions has the same origin as target resolver and declares edit disposition", () => {
    const log = new EventLog();
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "query", messageId: "message-user-1" },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      {
        kind: "text_start",
        delta: "",
        done: false,
        assistantMessageId: "message-assistant-1",
      },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_end", delta: "", done: false },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.TurnComplete,
      {
        response: "",
        tokenCount: 0,
        toolCallCount: 0,
        duration: 1,
        resultType: "success",
      },
      { turnId: "turn-1" },
    );
    const { projection } = runAll(log.events);
    const userRow = projection.getSnapshot().rows.window.find((row) => row.kind === "userInput")!;
    const assistantRow = projection
      .getSnapshot()
      .rows.window.find((row) => row.kind === "assistantText")!;
    const target = { rowId: userRow.rowId, entityId: "message-user-1" };

    expect(userRow.actions).toMatchObject({
      canEdit: true,
      editDisposition: "rewind",
    });
    expect(assistantRow.actions).toMatchObject({
      canFork: true,
      canRetry: true,
    });
    expect(projection.resolveRowActionTarget(target, "editUserQuery")).toMatchObject({
      ok: true,
      action: "editUserQuery",
      editTarget: { transcriptMessageId: "message-user-1" },
    });
    expect(
      projection.resolveRowActionTarget(
        { rowId: userRow.rowId, entityId: "reused-for-another-entity" },
        "editUserQuery",
      ),
    ).toEqual({ ok: false, status: "stale", reasonCode: "proto.staleTarget" });
    expect(projection.resolveRowActionTarget(target, "retryTurn")).toEqual({
      ok: false,
      status: "rejected",
      reasonCode: "guard.actionUnavailable",
    });

    projection.applyEvent(
      new EventLog().push(SessionEventType.CompactStarted, {
        operationId: "compact-1",
        messageId: "compact-message",
        status: "started",
        trigger: "manual",
        display: "separator",
      }),
    );
    const lockedRow = projection
      .getSnapshot()
      .rows.window.find((row) => row.rowId === userRow.rowId)!;
    const lockedAssistantRow = projection
      .getSnapshot()
      .rows.window.find((row) => row.rowId === assistantRow.rowId)!;
    expect(lockedRow.actions?.canEdit).toBeUndefined();
    // The compact lock is in availability.fork, and no progress level canFork is written (02-projection "Session lock and row-level qualification").
    expect(lockedAssistantRow.actions?.canFork).toBe(true);
    expect(projection.getSnapshot().availability.fork).toEqual({
      allowed: false,
      reasonCode: "compactOperationLock",
    });
    expect(
      projection.resolveRowActionTarget(
        { rowId: assistantRow.rowId, entityId: assistantRow.entityId! },
        "forkAssistant",
      ),
    ).toEqual({ ok: false, status: "rejected", reasonCode: "guard.actionUnavailable" });
    expect(lockedAssistantRow.actions?.canRetry).toBeUndefined();
    expect(projection.getSnapshot().availability.sendQueuedNow).toEqual({
      allowed: false,
      reasonCode: "compactOperationLock",
    });

    projection.applyEvent(
      new EventLog().push(SessionEventType.CompactCompleted, {
        operationId: "compact-1",
        messageId: "compact-message",
        status: "completed",
        trigger: "manual",
        display: "separator",
        tailStartMessageId: "message-user-1",
      }),
    );
    const compactedRow = projection
      .getSnapshot()
      .rows.window.find((row) => row.rowId === userRow.rowId)!;
    expect(compactedRow.actions).toMatchObject({
      canEdit: true,
      editDisposition: "rewind",
    });
    expect(projection.resolveRowActionTarget(target, "editUserQuery")).toMatchObject({
      ok: true,
      action: "editUserQuery",
      editTarget: { coveredByStableCompact: true },
    });
  });

  it("root review: primary/goal continuation/verifier running retry and file rewind are disabled from the same source", () => {
    const completedProjection = () => {
      const log = new EventLog();
      log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
      log.push(
        SessionEventType.TurnStarted,
        { turnNumber: 1, input: "edit the file", messageId: "message-user-base" },
        { turnId: "turn-base" },
      );
      log.push(
        SessionEventType.ModelStreaming,
        {
          kind: "text_start",
          delta: "",
          done: false,
          assistantMessageId: "message-assistant-base",
        },
        { turnId: "turn-base" },
      );
      log.push(
        SessionEventType.ModelStreaming,
        { kind: "text_delta", delta: "done", done: false },
        { turnId: "turn-base" },
      );
      log.push(
        SessionEventType.ModelComplete,
        {
          content: "done",
          stopReason: "stop",
          querySource: "main_turn",
          contextWindow: 200_000,
          usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 },
          fileChanges: {
            files: 1,
            additions: 2,
            deletions: 1,
            items: [{ path: "/work/a.ts", additions: 2, deletions: 1, writeCount: 1 }],
          },
        },
        { turnId: "turn-base" },
      );
      log.push(
        SessionEventType.TurnComplete,
        { response: "done", tokenCount: 2, toolCallCount: 0, duration: 1, resultType: "success" },
        { turnId: "turn-base" },
      );
      return runAll(log.events).projection;
    };
    const contexts = [
      {
        kind: "primaryTurn",
        event: () =>
          new EventLog().push(
            SessionEventType.TurnStarted,
            { turnNumber: 2, input: "next", messageId: "message-user-next" },
            { turnId: "turn-next" },
          ),
      },
      {
        kind: "goalContinuation",
        event: () =>
          new EventLog().push(
            SessionEventType.TurnStarted,
            {
              turnNumber: 2,
              input: "continue",
              inputSource: "goal-continuation",
              inputVisibility: "model-only",
            },
            { turnId: "turn-goal-continuation" },
          ),
      },
      {
        kind: "goalVerifier",
        event: () =>
          new EventLog().push(SessionEventType.TargetCompletionVerification, {
            targetId: "target-1",
            status: "started",
            verificationId: "verify-1",
            goalIteration: 1,
          }),
      },
    ] as const;

    for (const context of contexts) {
      const projection = completedProjection();
      const base = projection.getSnapshot();
      const header = base.rows.window.find((row) => row.kind === "turnHeader")!;
      const assistant = base.rows.window.find((row) => row.kind === "assistantText")!;
      const headerTarget = { rowId: header.rowId, entityId: header.entityId! };
      const assistantTarget = { rowId: assistant.rowId, entityId: assistant.entityId! };

      projection.applyEvent(context.event());
      const running = projection.getSnapshot();
      const lockedHeader = running.rows.window.find((row) => row.rowId === header.rowId)!;
      const lockedAssistant = running.rows.window.find((row) => row.rowId === assistant.rowId)!;
      expect(running.control.activeWorks.some((work) => work.kind === context.kind)).toBe(true);
      expect(lockedHeader.actions?.canRewindFiles, context.kind).toBe(true);
      expect(running.availability.rewindFiles, context.kind).toEqual({
        allowed: false,
        reasonCode: "fileRewindUnavailable",
      });
      expect(lockedAssistant.actions?.canRetry, context.kind).toBeUndefined();
      expect(lockedAssistant.actions?.canFork, context.kind).toBe(true);
      expect(projection.resolveRowActionTarget(headerTarget, "applyFileRewind")).toMatchObject({
        ok: false,
        reasonCode: "guard.actionUnavailable",
      });
      expect(projection.resolveRowActionTarget(assistantTarget, "retryTurn")).toMatchObject({
        ok: false,
        reasonCode: "guard.actionUnavailable",
      });
      expect(projection.resolveRowActionTarget(assistantTarget, "forkAssistant")).toMatchObject({
        ok: true,
      });
    }
  });

  // ── Composer editing state freeze: lock enters the projection, re-enters queued with the same id, does not unlock, release event unlocks ──
  it("TurnSteerEditLockChanged: The lock is projected to the queue item, re-entry queued retains the lock, and is removed after release", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run" }, { turnId: "t1" });
    const queued = {
      pendingInputId: "q1",
      input: "first item",
      inputPreview: "first item",
      inputSize: 9,
      queueLength: 1,
      targetTurnId: "t1",
    };
    log.push(SessionEventType.TurnSteerQueued, queued, { turnId: "t1" });
    const lock = { editorId: "editor-a", clientId: "desktop", inputOrigin: "desktop" };
    log.push(
      SessionEventType.TurnSteerEditLockChanged,
      { pendingInputId: "q1", targetTurnId: "t1", editLock: lock },
      { turnId: "t1" },
    );
    const locked = runAll(log.events).projection.getSnapshot();
    expect(locked.queue.items[0]?.editLock).toEqual(lock);
    expect(locked.inputRouting.mode).toBe("enqueue");
    log.push(SessionEventType.TurnSteerQueued, { ...queued, input: "edit" }, { turnId: "t1" });
    expect(runAll(log.events).projection.getSnapshot().queue.items[0]?.editLock).toEqual(lock);
    log.push(
      SessionEventType.TurnSteerEditLockChanged,
      { pendingInputId: "q1", targetTurnId: "t1" },
      { turnId: "t1" },
    );
    const released = runAll(log.events).projection.getSnapshot();
    expect(released.queue.items[0]).not.toHaveProperty("editLock");
    expect(released.queue.items[0]?.text).toBe("edit");
  });

  // ── M4: Queue single item editing (same as id re-entry TurnSteerQueued → in-place update to preserve position)──
  it("A/B: editQueueItem - same as queueItemId, re-enters the updated text and keeps the position", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run" }, { turnId: "t1" });
    // Join two teams
    log.push(
      SessionEventType.TurnSteerQueued,
      {
        pendingInputId: "q1",
        input: "first item",
        inputPreview: "first item",
        inputSize: 9,
        automationId: "automation-queued",
        queueLength: 1,
        targetTurnId: "t1",
        intent: {
          botGroupSource: {
            provider: "feishu",
            botId: "bot",
            chatId: "group",
            senderId: "member",
            senderName: "Member",
            messageId: "message",
          },
          sourceCommandId: "command-q1",
          queueItemId: "q1",
          clientId: "mobile-client",
          kind: "sendText",
          admissionSeq: 1,
          admittedAt: 10,
          requestedDelivery: "guide",
          admittedDelivery: "queue",
          fallbackReasonCode: "guide.attachmentsUnsupported",
          attachmentRefs: [
            { ref: "artifact://q1", fileName: "q1.txt", mime: "text/plain", bytes: 2 },
          ],
        },
      },
      { turnId: "t1" },
    );
    log.push(
      SessionEventType.TurnSteerQueued,
      {
        pendingInputId: "q2",
        input: "second item",
        inputPreview: "second item",
        inputSize: 9,
        queueLength: 2,
        targetTurnId: "t1",
      },
      { turnId: "t1" },
    );
    // Edit the first item (re-enter with the same id)
    log.push(
      SessionEventType.TurnSteerQueued,
      {
        pendingInputId: "q1",
        input: "first item edited",
        inputPreview: "first item edited",
        inputSize: 12,
        queueLength: 2,
        targetTurnId: "t1",
      },
      { turnId: "t1" },
    );
    const { projection } = runAll(log.events);
    const items = projection.getSnapshot().queue.items;
    // Still 2 items in, q1 is in place (index 0) and the text has been updated.
    expect(items.map((i) => i.queueItemId)).toEqual(["q1", "q2"]);
    expect(items[0]).toMatchObject({
      text: "first item edited",
      automationId: "automation-queued",
      botGroupSource: { senderId: "member", chatId: "group" },
      sourceCommandId: "command-q1",
      clientId: "mobile-client",
      attachments: [{ ref: "artifact://q1" }],
      delivery: {
        requested: "guide",
        admitted: "queue",
        fallbackReasonCode: "guide.attachmentsUnsupported",
      },
      order: { admissionSeq: 1, queuePosition: 0 },
      steer: { state: "fellBack", reasonCode: "guide.attachmentsUnsupported" },
    });
    expect(items[1]!.text).toBe("second item");
  });

  // ── M4: queue reordering (TurnSteerReordered → rearrange queue rows in new order)──
  it("A/B: reorderQueueItem - reorder queue according to orderedPendingInputIds", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run" }, { turnId: "t1" });
    for (const [id, text, len] of [
      ["q1", "one", 3],
      ["q2", "two", 3],
      ["q3", "three", 3],
    ] as const) {
      log.push(
        SessionEventType.TurnSteerQueued,
        {
          pendingInputId: id,
          input: text,
          inputPreview: text,
          inputSize: len,
          queueLength: 3,
          targetTurnId: "t1",
        },
        { turnId: "t1" },
      );
    }
    // Move q3 before q1: new order q3, q1, q2.
    log.push(
      SessionEventType.TurnSteerReordered,
      { orderedPendingInputIds: ["q3", "q1", "q2"], targetTurnId: "t1" },
      { turnId: "t1" },
    );
    const { projection } = runAll(log.events);
    expect(projection.getSnapshot().queue.items.map((i) => i.queueItemId)).toEqual([
      "q3",
      "q1",
      "q2",
    ]);
    expect(projection.getSnapshot().queue.items.map((i) => i.order.queuePosition)).toEqual([
      0, 1, 2,
    ]);
  });

  it("sendQueuedNow dispatch: reserved/promoting only updates the target item and retains the complete intent", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnSteerQueued,
      {
        pendingInputId: "q1",
        input: "input with attachment",
        inputPreview: "input with attachment",
        inputSize: 18,
        queueLength: 1,
        targetTurnId: "t1",
        intent: {
          sourceCommandId: "source-q1",
          queueItemId: "q1",
          clientId: "mobile-client",
          kind: "sendText",
          admissionSeq: 1,
          admittedAt: 10,
          requestedDelivery: "queue",
          admittedDelivery: "queue",
          attachmentRefs: [
            { ref: "artifact://q1", fileName: "q1.txt", mime: "text/plain", bytes: 2 },
          ],
        },
      },
      { turnId: "t1" },
    );
    log.push(SessionEventType.TurnSteerDispatchChanged, {
      pendingInputId: "q1",
      reservationId: "send-now-1",
      state: "reserved",
      targetTurnId: "t1",
    });
    log.push(SessionEventType.TurnSteerDispatchChanged, {
      pendingInputId: "q1",
      reservationId: "send-now-1",
      state: "promoting",
      targetTurnId: "t1",
    });

    const { projection } = runAll(log.events);
    expect(projection.getSnapshot().queue.items[0]).toMatchObject({
      sourceCommandId: "source-q1",
      clientId: "mobile-client",
      attachments: [{ ref: "artifact://q1" }],
      dispatch: { state: "promoting", reservationId: "send-now-1" },
    });
  });

  it("sendQueuedNow commit: SessionInputPromoted is a durable commit signal removed by queue", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnSteerQueued,
      {
        pendingInputId: "q1",
        input: "persisted input",
        inputPreview: "persisted input",
        inputSize: 21,
        queueLength: 1,
        targetTurnId: "t1",
        intent: {
          sourceCommandId: "source-q1",
          queueItemId: "q1",
          clientId: "desktop-client",
          kind: "sendText",
          admissionSeq: 1,
          admittedAt: 10,
          requestedDelivery: "queue",
          admittedDelivery: "queue",
          attachmentRefs: [],
        },
      },
      { turnId: "t1" },
    );
    log.push(SessionEventType.TurnSteerDispatchChanged, {
      pendingInputId: "q1",
      reservationId: "send-now-1",
      state: "promoting",
      targetTurnId: "t1",
    });
    // startPromptTurn has submitted user message + session_input promotion with the transaction.
    // Even if subsequent TurnSteerDiscarded(promoted) is lost, the projection cannot leave ghost queue items.
    log.push(SessionEventType.SessionInputPromoted, {
      pendingInputId: "q1",
      sourceCommandId: "source-q1",
      messageId: "message-q1",
    });

    const { projection } = runAll(log.events);
    expect(projection.getSnapshot().queue.items).toEqual([]);
  });

  // ── M4: setAutoDrain (QueueAutoDrainChanged → queue.autoDrain + held derived)──
  it("A/B: setAutoDrain(false) → queue.autoDrain=false, completed+queue>0 when held, go to choice", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run" }, { turnId: "t1" });
    log.push(
      SessionEventType.TurnSteerQueued,
      {
        pendingInputId: "q1",
        input: "queued item",
        inputPreview: "queued item",
        inputSize: 9,
        queueLength: 1,
        targetTurnId: "t1",
      },
      { turnId: "t1" },
    );
    // Turn off autoDrain (keep queue)
    log.push(SessionEventType.QueueAutoDrainChanged, { autoDrain: false });
    // turn ends → completed + queue>0 + autoDrain=false → input route is choice
    log.push(
      SessionEventType.TurnComplete,
      { response: "", tokenCount: 0, toolCallCount: 0, duration: 0, resultType: "success" },
      { turnId: "t1" },
    );
    const { projection } = runAll(log.events);
    const snapshot = projection.getSnapshot();
    expect(snapshot.queue.autoDrain).toBe(false);
    expect(snapshot.queue.pauseReason).toBe("manual");
    expect(snapshot.inputRouting.mode).toBe("choice");
    expect(snapshot.inputRouting.reasonCode).toBe("heldQueueInputRequiresChoice");
  });

  it("B: Stop records the stopped reason when retaining the queue; clears the pause reason after recovery", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run" }, { turnId: "t1" });
    log.push(
      SessionEventType.TurnSteerQueued,
      {
        pendingInputId: "q1",
        input: "queued item",
        inputPreview: "queued item",
        inputSize: 9,
        queueLength: 1,
        targetTurnId: "t1",
      },
      { turnId: "t1" },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "", tokenCount: 0, toolCallCount: 0, duration: 0, resultType: "cancelled" },
      { turnId: "t1" },
    );
    log.push(SessionEventType.QueueAutoDrainChanged, { autoDrain: true });
    const projection = new ProductProjection("s1", "epoch-1");
    for (const event of log.events.slice(0, -1)) projection.applyEvent(event);
    expect(projection.getSnapshot().queue).toMatchObject({
      autoDrain: false,
      pauseReason: "stopped",
    });
    projection.applyEvent(log.events.at(-1)!);
    expect(projection.getSnapshot().queue.autoDrain).toBe(true);
    expect(projection.getSnapshot().queue.pauseReason).toBeUndefined();
  });

  it("M07a: sendQueuedNow internal preemption does not project future queue as stopped", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run" }, { turnId: "t1" });
    log.push(
      SessionEventType.TurnSteerQueued,
      {
        pendingInputId: "q1",
        input: "send immediately",
        inputPreview: "send immediately",
        inputSize: 12,
        queueLength: 1,
        targetTurnId: "t1",
      },
      { turnId: "t1" },
    );
    log.push(
      SessionEventType.TurnComplete,
      {
        response: "",
        tokenCount: 0,
        toolCallCount: 0,
        duration: 0,
        resultType: "cancelled",
        preserveQueueAutoDrainOnCancel: true,
      },
      { turnId: "t1" },
    );

    const { projection } = runAll(log.events);
    const snapshot = projection.getSnapshot();
    expect(snapshot.control.phase).toBe("completedInterrupted");
    expect(snapshot.queue).toMatchObject({
      autoDrain: true,
      items: [expect.objectContaining({ queueItemId: "q1" })],
    });
    expect(snapshot.queue.pauseReason).toBeUndefined();
    expect(snapshot.inputRouting.mode).toBe("startNow");
  });

  it("A/B: setAutoDrain is idempotent - the same value does not produce delta", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    // Initially autoDrain=true, and then set to true there should be no change.
    log.push(SessionEventType.QueueAutoDrainChanged, { autoDrain: true });
    const { projection } = runAll(log.events);
    expect(projection.getSnapshot().queue.autoDrain).toBe(true);
  });

  // ── M4: setFollowupMode (FollowupModeChanged → enqueue vs guide when running)──
  it("A/B: setFollowupMode(guide) → When running, the input route is guide", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.FollowupModeChanged, { mode: "guide" });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run" }, { turnId: "t1" });
    const { projection } = runAll(log.events);
    const snapshot = projection.getSnapshot();
    expect(snapshot.config.followupMode).toBe("guide");
    expect(snapshot.inputRouting.mode).toBe("guide");
  });

  it("A/B: followupMode default queue - enter the queue when running", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run" }, { turnId: "t1" });
    const { projection } = runAll(log.events);
    const snapshot = projection.getSnapshot();
    expect(snapshot.config.followupMode).toBe("queue");
    expect(snapshot.inputRouting.mode).toBe("enqueue");
  });

  // ── M5: switchCollaborationMode (SessionModeChanged → config.mode)──
  it("A/B: SessionModeChanged - config.mode is updated and revision is advanced; the same value remains unchanged", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "build", contextWindow: 200_000 });
    log.push(SessionEventType.SessionModeChanged, {
      mode: "plan",
      previousMode: "build",
      source: "command",
    });
    const { projection } = runAll(log.events);
    const snapshot = projection.getSnapshot();
    expect(snapshot.config.mode).toBe("plan");
    const revisionAfterSwitch = snapshot.revision;

    // Cut again with the same value: no delta, revision does not advance.
    log.push(SessionEventType.SessionModeChanged, {
      mode: "plan",
      previousMode: "plan",
      source: "command",
    });
    const { projection: projection2 } = runAll(log.events);
    expect(projection2.getSnapshot().config.mode).toBe("plan");
    expect(projection2.getSnapshot().revision).toBe(revisionAfterSwitch);
  });

  it("A/B: config.mode initial value = build (fallback when there is no SessionModeChanged in the draft period)", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "build", contextWindow: 200_000 });
    const { projection } = runAll(log.events);
    expect(projection.getSnapshot().config.mode).toBe("build");
  });

  // ── M4: renameSession / automatic title (SessionTitleUpdated → meta.title)──
  it("A/B: SessionTitleUpdated - generated update, custom overwrites and custom will not be rolled back by generated", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    // initial default
    expect(runAll(log.events).projection.getSnapshot().meta.titleSource).toBe("default");
    // Automatically generate titles
    log.push(SessionEventType.SessionTitleUpdated, {
      previousTitle: "",
      source: "generated",
      title: "auto title",
    });
    // User rename (custom)
    log.push(SessionEventType.SessionTitleUpdated, {
      previousTitle: "auto title",
      source: "custom",
      title: "my session",
    });
    // generated again after custom - should be ignored (custom sticky)
    log.push(SessionEventType.SessionTitleUpdated, {
      previousTitle: "my session",
      source: "generated",
      title: "another auto title",
    });
    const meta = runAll(log.events).projection.getSnapshot().meta;
    expect(meta.title).toBe("my session");
    expect(meta.titleSource).toBe("custom");
  });

  it("A/B: SessionTitleUpdated - first_input is normalized to generated", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.SessionTitleUpdated, {
      previousTitle: "",
      source: "first_input",
      title: "first-input title",
    });
    const meta = runAll(log.events).projection.getSnapshot().meta;
    expect(meta.title).toBe("first-input title");
    expect(meta.titleSource).toBe("generated");
  });

  // ── M4: switchModelConfig (ModelSelected → config update + switch modelChange marker midway)──
  it("A/B: ModelSelected for the first time → config update, no marker (the first model selection does not count as switching)", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.ModelSelected, {
      modelSelection: { providerId: "e2e-deepseek", modelId: "deepseek-v4-flash" },
      supportedThoughtLevels: ["max", "high", "nothink"],
    });
    const { projection } = runAll(log.events);
    const snapshot = projection.getSnapshot();
    expect(snapshot.config.provider).toBe("e2e-deepseek");
    expect(snapshot.config.model).toBe("deepseek-v4-flash");
    expect(snapshot.config.thoughtLevels).toEqual(["max", "high", "nothink"]);
    // The first model selection does not produce modelChange marker.
    expect(
      snapshot.rows.window.some(
        (row) => row.kind === "timelineMarker" && row.marker.type === "modelChange",
      ),
    ).toBe(false);
  });

  it("ModelSelected separates sparse Session Selection and effective reasoning to display facts", () => {
    const log = new EventLog();
    log.push(SessionEventType.ModelSelected, {
      modelSelection: { providerId: "provider-a", modelId: "model-a" },
      effectiveReasoningLevel: "high",
      supportedThoughtLevels: ["low", "high"],
    });

    const snapshot = runAll(log.events).projection.getSnapshot();
    expect(snapshot.config.modelSelection).toEqual({
      providerId: "provider-a",
      modelId: "model-a",
    });
    expect(snapshot.config.thought).toBe("high");
  });

  it("A/B: ModelSelected switches midway → config update; marker returns to turn start (R-17 timing)", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.ModelSelected, {
      modelSelection: { providerId: "e2e-deepseek", modelId: "deepseek-v4-flash" },
      supportedThoughtLevels: ["max", "high", "nothink"],
    });
    log.push(SessionEventType.ModelSelected, {
      modelSelection: {
        providerId: "e2e-deepseek",
        modelId: "deepseek-v4-pro",
        options: { reasoningLevel: "max" },
      },
      supportedThoughtLevels: ["max", "nothink"],
    });
    const { projection } = runAll(log.events);
    const snapshot = projection.getSnapshot();
    expect(snapshot.config.model).toBe("deepseek-v4-pro");
    expect(snapshot.config.thought).toBe("max");
    expect(snapshot.config.thoughtLevels).toEqual(["max", "nothink"]);
    // R-17 timing fix (2026-07-07): the switching action itself does not drop the marker - no turn has been used yet
    // Any model (draft screenshot bug: hang [modelChange] above the first message).
    expect(
      snapshot.rows.window.some(
        (row) => row.kind === "timelineMarker" && row.marker.type === "modelChange",
      ),
    ).toBe(false);
  });

  it("I56: registry fallback projects stable events and start and end models, and explicitly switches without forging sources", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.ModelSelected, {
      modelSelection: { providerId: "provider-a", modelId: "model-a" },
    });
    const fallbackEvent = log.push(SessionEventType.ModelSelected, {
      modelSelection: {
        providerId: "provider-b",
        modelId: "model-b",
        options: { reasoningLevel: "deep" },
      },
      previousModelSelection: { providerId: "provider-a", modelId: "model-a" },
      origin: "registryFallback",
    });

    const { projection } = runAll(log.events);
    expect(projection.getSnapshot().modelTransition).toEqual({
      eventId: fallbackEvent.id,
      origin: "registryFallback",
      from: { provider: "provider-a", model: "model-a" },
      to: { provider: "provider-b", model: "model-b" },
    });

    projection.applyEvent(
      log.push(SessionEventType.ModelSelected, {
        modelSelection: { providerId: "provider-c", modelId: "model-c" },
        previousModelSelection: {
          providerId: "provider-b",
          modelId: "model-b",
          options: { reasoningLevel: "deep" },
        },
      }),
    );
    expect(projection.getSnapshot().modelTransition?.eventId).toBe(fallbackEvent.id);
  });

  it("A/B: Refresh the context window denominator immediately after switching models in historical sessions and retain the used amount", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "history" },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.ModelComplete,
      {
        content: "done",
        stopReason: "end_turn",
        querySource: "main_turn",
        contextWindow: 200_000,
        usage: { inputTokens: 120, outputTokens: 30 },
      },
      { turnId: "turn-1" },
    );
    const { projection } = runAll(log.events);
    expect(projection.getSnapshot().usage.contextWindow).toMatchObject({
      usedTokens: 150,
      maxTokens: 200_000,
    });

    projection.applyEvent(
      log.push(SessionEventType.ModelSelected, {
        modelSelection: {
          providerId: "deepseek",
          modelId: "deepseek-v4-flash",
          options: { reasoningLevel: "max" },
        },
        supportedThoughtLevels: ["max", "high", "nothink"],
      }),
    );
    // Old persistent events do not have a contextWindow, and the existing denominator is retained during replay and cannot be cleared.
    expect(projection.getSnapshot().usage.contextWindow).toMatchObject({
      usedTokens: 150,
      maxTokens: 200_000,
    });

    projection.applyEvent(
      log.push(SessionEventType.ModelSelected, {
        modelSelection: {
          providerId: "deepseek",
          modelId: "deepseek-v4-flash",
          options: { reasoningLevel: "max" },
        },
        contextWindow: 1_000_000,
        supportedThoughtLevels: ["max", "high", "nothink"],
      }),
    );

    // Fix goal: The model switching event itself is the authoritative submission point for new runtime capabilities; it does not wait for the next round of sending to complete.
    expect(projection.getSnapshot().usage.contextWindow).toMatchObject({
      usedTokens: 150,
      maxTokens: 1_000_000,
    });

    projection.applyEvent(
      log.push(
        SessionEventType.ModelComplete,
        {
          content: "next",
          stopReason: "end_turn",
          querySource: "main_turn",
          usage: { inputTokens: 160, outputTokens: 40 },
        },
        { turnId: "turn-2" },
      ),
    );
    // Subsequently, when the old adapter does not carry contextWindow, it must also fall back to the new window just after switching.
    expect(projection.getSnapshot().usage.contextWindow).toMatchObject({
      usedTokens: 200,
      maxTokens: 1_000_000,
    });
  });

  it("A/B: Keep hiding the denominator after clearing the context window and retain the latest used amount when capacity is restored", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.ModelComplete,
      {
        content: "before clear",
        stopReason: "end_turn",
        querySource: "main_turn",
        contextWindow: 200_000,
        usage: { inputTokens: 120, outputTokens: 30 },
      },
      { turnId: "turn-1" },
    );
    const { projection } = runAll(log.events);

    projection.applyEvent(
      log.push(SessionEventType.ModelSelected, {
        modelSelection: { providerId: "custom", modelId: "unknown-context-model" },
        contextWindow: null,
      }),
    );
    expect(projection.getSnapshot().usage.contextWindow).toBeNull();

    projection.applyEvent(
      log.push(
        SessionEventType.ModelComplete,
        {
          content: "while unknown",
          stopReason: "end_turn",
          querySource: "main_turn",
          usage: { inputTokens: 160, outputTokens: 40 },
        },
        { turnId: "turn-2" },
      ),
    );
    expect(projection.getSnapshot().usage.contextWindow).toBeNull();
    expect(projection.getSnapshot().usage.cumulative).toMatchObject({
      inputTokens: 280,
      outputTokens: 70,
    });

    projection.applyEvent(
      log.push(SessionEventType.ModelSelected, {
        modelSelection: { providerId: "custom", modelId: "unknown-context-model" },
        contextWindow: 1_000_000,
      }),
    );
    expect(projection.getSnapshot().usage.contextWindow).toMatchObject({
      usedTokens: 200,
      maxTokens: 1_000_000,
    });
  });

  it("A/B: After explicitly clearing the window, the hydration seed only restores the usage without overwriting the capacity.", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.ModelSelected, {
      modelSelection: { providerId: "custom", modelId: "unknown-context-model" },
      contextWindow: null,
    });
    const { projection } = runAll(log.events);

    projection.seedUsage({
      contextWindow: {
        usedTokens: 999,
        maxTokens: 200_000,
        autoCompactThresholdTokens: null,
      },
      cumulative: {
        inputTokens: 700,
        outputTokens: 50,
        cacheReadTokens: 20,
        cacheWriteTokens: 10,
      },
    });
    expect(projection.getSnapshot().usage.contextWindow).toBeNull();
    expect(projection.getSnapshot().usage.cumulative).toEqual({
      inputTokens: 700,
      outputTokens: 50,
      cacheReadTokens: 20,
      cacheWriteTokens: 10,
    });

    projection.applyEvent(
      log.push(SessionEventType.ModelSelected, {
        modelSelection: { providerId: "custom", modelId: "unknown-context-model" },
        contextWindow: 1_000_000,
      }),
    );
    expect(projection.getSnapshot().usage.contextWindow).toMatchObject({
      usedTokens: 999,
      maxTokens: 1_000_000,
    });
  });

  it("Todo123: Unknown capacity seed reserve usage, subsequent capacity recovery will not return to zero.", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default" });
    const { projection } = runAll(log.events);
    projection.seedUsage({
      contextWindow: { usedTokens: 29908, maxTokens: null, autoCompactThresholdTokens: null },
    });
    expect(projection.getSnapshot().usage.contextWindow).toBeNull();
    projection.applyEvent(
      log.push(SessionEventType.ModelSelected, {
        modelSelection: { providerId: "glm", modelId: "GLM-5.3-Flash" },
        contextWindow: 1_000_000,
      }),
    );
    expect(projection.getSnapshot().usage.contextWindow).toMatchObject({
      usedTokens: 29908,
      maxTokens: 1_000_000,
    });
  });

  it("Todo123: The actual usage during the unknown capacity period is given priority, and late recovery seeds cannot be overwritten.", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default" });
    log.push(SessionEventType.ModelSelected, {
      modelSelection: { providerId: "glm", modelId: "GLM-5.3-Flash" },
      contextWindow: null,
    });
    log.push(SessionEventType.ModelComplete, {
      content: "",
      stopReason: "end_turn",
      querySource: "main_turn",
      usage: { inputTokens: 700, outputTokens: 30 },
    });
    const { projection } = runAll(log.events);
    projection.seedUsage({
      contextWindow: { usedTokens: 29908, maxTokens: null, autoCompactThresholdTokens: null },
    });
    projection.applyEvent(
      log.push(SessionEventType.ModelSelected, {
        modelSelection: { providerId: "glm", modelId: "GLM-5.3-Flash" },
        contextWindow: 1_000_000,
      }),
    );
    expect(projection.getSnapshot().usage.contextWindow).toMatchObject({
      usedTokens: 730,
      maxTokens: 1_000_000,
    });
  });

  // ── M4: cancelBackgroundWork (BackgroundTask* → backgroundWorks projection)──
  it("A/B: BackgroundTaskStarted → running item appears in backgroundWorks, Completed(cancelled) → canceled", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.BackgroundTaskStarted, {
      taskId: "bg-1",
      toolName: "Bash",
      command: "sleep 100",
      description: "long task",
      status: "running",
    });
    let snapshot = runAll(log.events).projection.getSnapshot();
    expect(snapshot.backgroundWorks).toHaveLength(1);
    expect(snapshot.backgroundWorks[0]!.workId).toBe("bg-1");
    expect(snapshot.backgroundWorks[0]!.kind).toBe("bash");
    expect(snapshot.backgroundWorks[0]!.title).toBe("long task");
    expect(snapshot.backgroundWorks[0]!.status).toBe("running");

    // Cancel → canceled
    log.push(SessionEventType.BackgroundTaskCompleted, {
      taskId: "bg-1",
      toolName: "Bash",
      status: "cancelled",
    });
    snapshot = runAll(log.events).projection.getSnapshot();
    expect(snapshot.backgroundWorks).toHaveLength(1);
    expect(snapshot.backgroundWorks[0]!.status).toBe("cancelled");
  });

  it("A/B: Real Agent background events use runtime taskKind, and old Agent events are compatible with subagent", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.BackgroundTaskStarted, {
      taskId: "bg-2",
      toolName: "Agent",
      taskKind: "subagent",
      childSessionId: "sess_child_bg_2",
      description: "subagent",
      status: "running",
      cancellable: true,
    });
    let snapshot = runAll(log.events).projection.getSnapshot();
    expect(snapshot.backgroundWorks[0]).toMatchObject({
      kind: "subagent",
      childSessionId: "sess_child_bg_2",
      cancellable: true,
      status: "running",
      title: "subagent",
    });

    log.push(SessionEventType.BackgroundTaskCompleted, {
      taskId: "bg-2",
      toolName: "Agent",
      taskKind: "subagent",
      status: "completed",
      cancellable: false,
    });
    snapshot = runAll(log.events).projection.getSnapshot();
    expect(snapshot.backgroundWorks[0]).toMatchObject({
      kind: "subagent",
      childSessionId: "sess_child_bg_2",
      cancellable: false,
      status: "resultPending",
    });

    const lateIdentity = new EventLog();
    lateIdentity.push(SessionEventType.SessionCreated, {
      mode: "default",
      contextWindow: 200_000,
    });
    lateIdentity.push(SessionEventType.BackgroundTaskStarted, {
      taskId: "late-child-id",
      toolName: "Agent",
      taskKind: "subagent",
      description: "late identity",
      status: "running",
      cancellable: true,
    });
    lateIdentity.push(SessionEventType.BackgroundTaskUpdated, {
      taskId: "late-child-id",
      toolName: "Agent",
      taskKind: "subagent",
      childSessionId: "sess_child_late",
      description: "late identity",
      status: "running",
      cancellable: true,
    });
    expect(runAll(lateIdentity.events).projection.getSnapshot().backgroundWorks[0]).toMatchObject({
      childSessionId: "sess_child_late",
      status: "running",
    });

    const legacy = new EventLog();
    legacy.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    legacy.push(SessionEventType.BackgroundTaskStarted, {
      taskId: "legacy-agent",
      toolName: "Agent",
      description: "old subagent",
      status: "running",
    });
    legacy.push(SessionEventType.BackgroundTaskUpdated, {
      taskId: "legacy-agent",
      status: "running",
    });
    legacy.push(SessionEventType.BackgroundTaskCompleted, {
      taskId: "legacy-agent",
      status: "completed",
    });
    expect(runAll(legacy.events).projection.getSnapshot().backgroundWorks[0]).toMatchObject({
      kind: "subagent",
      status: "resultPending",
      title: "old subagent",
    });

    const explicit = new EventLog();
    explicit.push(SessionEventType.SessionCreated, {
      mode: "default",
      contextWindow: 200_000,
    });
    explicit.push(SessionEventType.BackgroundTaskStarted, {
      taskId: "explicit-bash",
      // taskKind is a new fact; the old toolName data must not be overwritten in reverse even if it contradicts it.
      taskKind: "bash",
      toolName: "Agent",
      description: "explicit process",
      status: "running",
    });
    expect(runAll(explicit.events).projection.getSnapshot().backgroundWorks[0]!.kind).toBe("bash");
  });

  // ── M4: RewindTriggered → row.removed (live truncation of editUserQuery/retryTurn)──
  it("D/G: RewindTriggered(targetMessageId) removes the entire first line of the target turn", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    // turn1
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "first question", messageId: "msg-u1" },
      { turnId: "t1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_start", delta: "", done: false, assistantMessageId: "msg-a1" },
      { turnId: "t1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_delta", delta: "first answer", done: false, assistantMessageId: "msg-a1" },
      { turnId: "t1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_end", delta: "", done: false },
      { turnId: "t1" },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "", tokenCount: 0, toolCallCount: 0, duration: 0, resultType: "success" },
      { turnId: "t1" },
    );
    // turn2
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 2, input: "second question", messageId: "msg-u2" },
      { turnId: "t2" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_start", delta: "", done: false, assistantMessageId: "msg-a2" },
      { turnId: "t2" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_delta", delta: "second answer", done: false, assistantMessageId: "msg-a2" },
      { turnId: "t2" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_end", delta: "", done: false },
      { turnId: "t2" },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "", tokenCount: 0, toolCallCount: 0, duration: 0, resultType: "success" },
      { turnId: "t2" },
    );
    // rewind the assistant message to turn2 → the entire turn2 is removed.
    // createdMessageId = applied semantics (unavailable/workspace rollback without, projection must be ignored).
    log.push(SessionEventType.RewindTriggered, {
      targetMessageId: "msg-a2",
      scope: "conversation",
      createdMessageId: "msg-rewind-notice",
    });

    const { projection } = runAll(log.events);
    const texts = projection
      .getSnapshot()
      .rows.window.filter((r) => r.kind === "userInput" || r.kind === "assistantText")
      .map((r) => (r.kind === "userInput" || r.kind === "assistantText" ? r.text : ""));
    // turn1 is retained, and the entire segment of turn2 is removed.
    expect(texts).toEqual(["first question", "first answer"]);
    // The removed user entity can no longer be resolved as an edit target.
    expect(projection.resolveEditTargetByEntityId("msg-u2")).toBeNull();
    expect(projection.resolveEditTargetByEntityId("msg-u1")).toMatchObject({
      entityId: "msg-u1",
      transcriptMessageId: "msg-u1",
    });
  });

  it("PV4-10 regression: after the first round of edit rewind, the first row of the page switches to the new active branch", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "hello", messageId: "msg-u1" },
      { turnId: "t1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_start", delta: "", done: false, assistantMessageId: "msg-a1" },
      { turnId: "t1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_delta", delta: "old answer", done: false, assistantMessageId: "msg-a1" },
      { turnId: "t1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_end", delta: "", done: false },
      { turnId: "t1" },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "", tokenCount: 0, toolCallCount: 0, duration: 0, resultType: "success" },
      { turnId: "t1" },
    );
    const original = runAll(log.events).projection.getSnapshot();
    const originalMaxRowId = Math.max(...original.rows.window.map((row) => row.rowId));

    log.push(SessionEventType.RewindTriggered, {
      targetMessageId: "msg-u1",
      scope: "conversation",
      branchCutAfterMessageId: "msg-a1",
      branchGeneration: 1,
    });
    const rewound = runAll(log.events).projection.getSnapshot();
    expect(rewound.rows).toEqual({ window: [], totalCount: 0, firstRowId: null });

    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 2, input: "who are you", messageId: "msg-u2" },
      { turnId: "t2" },
    );
    const rerun = runAll(log.events).projection.getSnapshot();
    const newFirstRow = rerun.rows.window[0]!;
    expect(newFirstRow.rowId).toBeGreaterThan(originalMaxRowId);
    expect(rerun.rows.firstRowId).toBe(newFirstRow.rowId);
    expect(rerun.rows.totalCount).toBe(rerun.rows.window.length);
  });

  it("D: getTurnRewindAnchor(user row rowId) → the same as assistant messageId of turn", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "question" }, { turnId: "t1" });
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_start", delta: "", done: false, assistantMessageId: "msg-a1" },
      { turnId: "t1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_delta", delta: "answer", done: false, assistantMessageId: "msg-a1" },
      { turnId: "t1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_end", delta: "", done: false },
      { turnId: "t1" },
    );
    const { projection } = runAll(log.events);
    const userRow = projection.getSnapshot().rows.window.find((r) => r.kind === "userInput");
    expect(userRow).toBeDefined();
    // The user row itself has no messageId, but the assistant messageId of turn is used as the rewind anchor point.
    expect(projection.getMessageIdForRow(userRow!.rowId)).toBeNull();
    expect(projection.getTurnRewindAnchor(userRow!.rowId)).toBe("msg-a1");
  });

  it("D/G: RewindTriggered target messageId cannot be reverse-checked (user row has no messageId) → will not be deleted by mistake", () => {
    const log = new EventLog();
    basicTurnEvents(log);
    const before = runAll(log.events).projection.getSnapshot().rows.window.length;
    log.push(SessionEventType.RewindTriggered, {
      targetMessageId: "unknown-msg",
      scope: "conversation",
      createdMessageId: "msg-rewind-notice",
    });
    const after = runAll(log.events).projection.getSnapshot().rows.window.length;
    expect(after).toBe(before);
  });

  it("D/E09 regression: unavailable rewind (no createdMessageId) and workspace rollback must not truncate live lines", () => {
    // Bugfix return (2026-07-06 case catalog battle): finishUnavailable also issued RewindTriggered,
    // Projection used to truncate live lines indiscriminately - store/model context kept old branches (false truncation),
    // fork child / refresh hydration and then resurrect the old branch (E09 failure state).
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "question" }, { turnId: "t1" });
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_start", delta: "", done: false, assistantMessageId: "msg-a1" },
      { turnId: "t1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_delta", delta: "answer", done: false, assistantMessageId: "msg-a1" },
      { turnId: "t1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_end", delta: "", done: false },
      { turnId: "t1" },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "", tokenCount: 0, toolCallCount: 0, duration: 0, resultType: "success" },
      { turnId: "t1" },
    );
    const beforeRows = runAll(log.events).projection.getSnapshot().rows.window.length;
    expect(beforeRows).toBeGreaterThan(0);
    // unavailable conversation rewind(no createdMessageId)
    log.push(SessionEventType.RewindTriggered, {
      targetMessageId: "msg-a1",
      scope: "conversation",
      strategy: "unavailable",
      reason: "target_message_is_not_user_prompt",
    });
    // workspace file rollback (with createdMessageId but scope=workspace)
    log.push(SessionEventType.RewindTriggered, {
      targetMessageId: "msg-a1",
      scope: "workspace",
      createdMessageId: "msg-ws-notice",
    });
    const after = runAll(log.events).projection.getSnapshot().rows.window.length;
    expect(after).toBe(beforeRows);
  });

  it("O10: ModelComplete.fileChanges update turn header summary", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "edit the file" }, { turnId: "t1" });
    log.push(
      SessionEventType.ModelComplete,
      {
        content: "done",
        stopReason: "stop",
        querySource: "main_turn",
        contextWindow: 200_000,
        usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 },
        fileChanges: {
          files: 1,
          additions: 2,
          deletions: 1,
          items: [{ path: "/work/src/demo.ts", additions: 2, deletions: 1, writeCount: 2 }],
        },
      },
      { turnId: "t1" },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "done", tokenCount: 2, toolCallCount: 0, duration: 1, resultType: "success" },
      { turnId: "t1" },
    );

    const { projection } = runAll(log.events);
    const header = projection.getSnapshot().rows.window.find((row) => row.kind === "turnHeader");
    expect(header).toMatchObject({
      kind: "turnHeader",
      fileChanges: {
        additions: 2,
        deletions: 1,
        files: 1,
        state: "active",
      },
      actions: { canRewindFiles: true },
    });
    const target = { rowId: header!.rowId, entityId: header!.entityId! };
    expect(projection.resolveRowActionTarget(target, "applyFileRewind")).toMatchObject({
      ok: true,
    });

    projection.applyEvent(
      new EventLog().push(SessionEventType.CompactStarted, {
        operationId: "compact-files",
        messageId: "compact-files-message",
        status: "started",
        trigger: "manual",
        display: "separator",
      }),
    );
    const lockedHeader = projection
      .getSnapshot()
      .rows.window.find((row) => row.rowId === header!.rowId)!;
    expect(lockedHeader.actions?.canRewindFiles).toBe(true);
    expect(projection.getSnapshot().availability.rewindFiles).toEqual({
      allowed: false,
      reasonCode: "compactOperationLock",
    });
    expect(projection.resolveRowActionTarget(target, "applyFileRewind")).toEqual({
      ok: false,
      status: "rejected",
      reasonCode: "guard.actionUnavailable",
    });
  });

  it("O10: subagent ModelComplete only updates the child turn file summary and does not cover usage", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "subsession edits the file" },
      { turnId: "t1" },
    );
    log.push(
      SessionEventType.ModelComplete,
      {
        content: "done",
        stopReason: "stop",
        querySource: "subagent",
        contextWindow: 999_999,
        usage: { inputTokens: 100, outputTokens: 50, cacheReadTokens: 10, cacheWriteTokens: 5 },
        fileChanges: {
          files: 1,
          additions: 1,
          deletions: 0,
          items: [{ path: "/work/src/child.ts", additions: 1, deletions: 0, writeCount: 1 }],
        },
      },
      { turnId: "t1" },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "done", tokenCount: 150, toolCallCount: 1, duration: 1, resultType: "success" },
      { turnId: "t1" },
    );

    const { projection } = runAll(log.events);
    const snapshot = projection.getSnapshot();
    const header = snapshot.rows.window.find((row) => row.kind === "turnHeader");
    expect(header).toMatchObject({
      kind: "turnHeader",
      fileChanges: {
        additions: 1,
        deletions: 0,
        files: 1,
        state: "active",
      },
      actions: { canRewindFiles: true },
    });
    expect(snapshot.usage.cumulative).toEqual({
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    });
  });

  it("O10: The user messageId of ordinary TurnStarted enters the same round file summary anchor point", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "edit the file", messageId: "msg-user-1" },
      { turnId: "t1" },
    );

    const { projection } = runAll(log.events);
    const header = projection.getSnapshot().rows.window.find((row) => row.kind === "turnHeader");
    expect(header).toBeDefined();
    expect(projection.getMessageIdsForTurnRow(header!.rowId)).toContain("msg-user-1");
  });

  it("O12: workspace file revocation only marks fileChanges.reverted and does not remove the chat line", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "edit the file" }, { turnId: "t1" });
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_start", delta: "", done: false, assistantMessageId: "msg-a1" },
      { turnId: "t1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_delta", delta: "edited", done: false, assistantMessageId: "msg-a1" },
      { turnId: "t1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_end", delta: "", done: false },
      { turnId: "t1" },
    );
    log.push(
      SessionEventType.ModelComplete,
      {
        content: "edited",
        stopReason: "stop",
        querySource: "main_turn",
        contextWindow: 200_000,
        usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 },
        fileChanges: {
          files: 1,
          additions: 2,
          deletions: 1,
          items: [{ path: "/work/src/demo.ts", additions: 2, deletions: 1, writeCount: 1 }],
        },
      },
      { turnId: "t1" },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "edited", tokenCount: 1, toolCallCount: 1, duration: 10, resultType: "success" },
      { turnId: "t1" },
    );
    const before = runAll(log.events).projection.getSnapshot().rows.window;
    log.push(SessionEventType.RewindTriggered, {
      targetMessageId: "msg-a1",
      scope: "workspace",
      reason: "file_summary_rewind",
    });

    const { projection } = runAll(log.events);
    const rows = projection.getSnapshot().rows.window;
    expect(rows).toHaveLength(before.length);
    const header = rows.find((row) => row.kind === "turnHeader");
    expect(header).toMatchObject({
      kind: "turnHeader",
      fileChanges: {
        additions: 2,
        deletions: 1,
        files: 1,
        state: "reverted",
      },
    });
    expect(rows.some((row) => row.kind === "assistantText" && row.text === "edited")).toBe(true);
  });
});

// ── M5④ Attachment rendering: TurnStarted.attachments → userInput row.attachments ──
describe("userInput attachment projection (M5④)", () => {
  it("TurnStarted carries attachment metainformation → row.attachments fidelity mapping and schema is legal", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, {
      mode: "default",
      contextWindow: 200_000,
    });
    log.push(
      SessionEventType.TurnStarted,
      {
        turnNumber: 1,
        input: "look at this image",
        inputId: "command-start-now",
        intent: {
          sourceCommandId: "command-start-now",
          queueItemId: "queue_command-start-now",
          clientId: "desktop-client",
          kind: "sendText",
          admissionSeq: 3,
          admittedAt: 100,
          requestedDelivery: "startNow",
          admittedDelivery: "startNow",
        },
        attachments: [
          {
            fileName: "screenshot.png",
            mime: "image/png",
            bytes: 12345,
            ref: "/tmp/screenshot.png",
          },
          // No stable ref (data URL inline): ref default → projection generates inline placeholder.
          { fileName: "notes.md", mime: "text/markdown", bytes: 42 },
        ],
      },
      { turnId: "turn-1" },
    );
    const { projection } = runAll(log.events);
    const snapshot = projection.getSnapshot();
    expect(() => conversationSnapshotSchema.parse(snapshot)).not.toThrow();

    const userInput = snapshot.rows.window.find((row) => row.kind === "userInput");
    expect(userInput).toBeDefined();
    expect(userInput).toMatchObject({
      sourceCommandId: "command-start-now",
      clientId: "desktop-client",
    });
    const attachments = userInput?.kind === "userInput" ? userInput.attachments : undefined;
    expect(attachments).toHaveLength(2);
    expect(attachments?.[0]).toEqual({
      ref: "/tmp/screenshot.png",
      fileName: "screenshot.png",
      mime: "image/png",
      bytes: 12345,
    });
    expect(attachments?.[1]).toMatchObject({
      fileName: "notes.md",
      mime: "text/markdown",
      bytes: 42,
    });
    expect(attachments?.[1]?.ref).toMatch(/^turn-attachment\//);
  });

  it("TurnStarted without attachments: row without attachments key (default semantics)", () => {
    const log = new EventLog();
    basicTurnEvents(log);
    const { projection } = runAll(log.events);
    const userInput = projection.getSnapshot().rows.window.find((row) => row.kind === "userInput");
    expect(userInput?.kind === "userInput" ? "attachments" in userInput : null).toBe(false);
  });
});

// R-19 (10 §4.2.3): config seed - projection initial value = runtime true value, seed does not produce delta / does not bump
// revision, fields touched by the event do not accept seed coverage ("the final value shall be subject to the log").
// Bug background (2026-07-07 v4 desktop first test): The initial config is written blank provider/model + mode=build,
// This causes the new session model selector to display empty, and when persistence mode=yolo is set, the UI stops at build and clicks yolo to silently no-op.
describe("config seed (R-19)", () => {
  const SEED = {
    provider: "prov-a",
    model: "model-1",
    thought: "high",
    thoughtLevels: ["high", "max", "nothink"],
    mode: "yolo",
  };

  it("The seed is filled with an empty initial value: config is in place, revision/seq is not moved, and the schema is legal.", () => {
    const projection = new ProductProjection("session-1", "epoch-1");
    projection.seedConfig(SEED);
    const snapshot = projection.getSnapshot();
    expect(snapshot.config).toMatchObject({
      provider: "prov-a",
      model: "model-1",
      thought: "high",
      thoughtLevels: ["high", "max", "nothink"],
      mode: "yolo",
    });
    expect(snapshot.revision).toBe(0);
    expect(snapshot.seq).toBe(0);
    expect(() => conversationSnapshotSchema.parse(snapshot)).not.toThrow();
  });

  it("Post-seed event coverage: log values ​​of ModelSelected / SessionModeChanged take precedence", () => {
    const projection = new ProductProjection("session-1", "epoch-1");
    projection.seedConfig(SEED);
    const log = new EventLog();
    log.push(SessionEventType.ModelSelected, {
      modelSelection: {
        providerId: "prov-b",
        modelId: "model-2",
        options: { reasoningLevel: "low" },
      },
      supportedThoughtLevels: ["low", "high"],
    });
    log.push(SessionEventType.SessionModeChanged, {
      mode: "plan",
      previousMode: "yolo",
      source: "command",
    });
    for (const event of log.events) projection.applyEvent(event);
    expect(projection.getSnapshot().config).toMatchObject({
      provider: "prov-b",
      model: "model-2",
      thought: "low",
      thoughtLevels: ["low", "high"],
      mode: "plan",
    });
    projection.seedConfig({ ...SEED, thoughtLevels: ["disabled"] });
    expect(projection.getSnapshot().config.thoughtLevels).toEqual(["low", "high"]);
  });

  it("The post-event seed is not overwritten: the log value remains authoritative when the cold recovery replay sequence is first", () => {
    const projection = new ProductProjection("session-1", "epoch-1");
    const log = new EventLog();
    log.push(SessionEventType.ModelSelected, {
      modelSelection: { providerId: "prov-b", modelId: "model-2" },
    });
    log.push(SessionEventType.SessionModeChanged, {
      mode: "plan",
      previousMode: "build",
      source: "tool",
    });
    for (const event of log.events) projection.applyEvent(event);
    projection.seedConfig(SEED);
    expect(projection.getSnapshot().config).toMatchObject({
      provider: "prov-b",
      model: "model-2",
      thoughtLevels: ["high", "max", "nothink"],
      mode: "plan",
    });
  });

  it("Partition independence: only when mode is touched by an event, the model area still accepts seeds (and vice versa)", () => {
    const projection = new ProductProjection("session-1", "epoch-1");
    const log = new EventLog();
    log.push(SessionEventType.SessionModeChanged, {
      mode: "plan",
      previousMode: "build",
      source: "command",
    });
    for (const event of log.events) projection.applyEvent(event);
    projection.seedConfig(SEED);
    const config = projection.getSnapshot().config;
    // The mode is determined by the log, and the model area comes from the seed (history session recovery: resume has written the last selection back to the runtime).
    expect(config.mode).toBe("plan");
    expect(config).toMatchObject({
      provider: "prov-a",
      model: "model-1",
      thought: "high",
      thoughtLevels: ["high", "max", "nothink"],
    });
  });

  it("The same seed is idempotent, and the recovery results left blank explicitly clear the old model.", () => {
    const projection = new ProductProjection("session-1", "epoch-1");
    projection.seedConfig(SEED);
    const first = projection.getSnapshot();
    projection.seedConfig(SEED);
    expect(projection.getSnapshot()).toBe(first);
    // The recovery results are explicitly left blank, and the model left behind by historical messages cannot be continued to be displayed.
    projection.seedConfig({ provider: "", model: "", mode: "" });
    expect(projection.getSnapshot().config).toMatchObject({
      provider: "",
      model: "",
    });
  });

  it("Share context import seed write-only read-only source metadata, no visible dialogue lines generated", () => {
    const projection = new ProductProjection("session-1", "epoch-1");
    const before = projection.getSnapshot();

    projection.seedSharedContextImport({ title: "screen equity hybrid funds in the top 10% return over the past year" });

    const snapshot = projection.getSnapshot();
    expect(snapshot.sharedContextImport).toEqual({
      title: "screen equity hybrid funds in the top 10% return over the past year",
    });
    expect(snapshot.rows.window).toEqual([]);
    expect(snapshot.revision).toBe(before.revision);
    expect(snapshot.seq).toBe(before.seq);
    expect(() => conversationSnapshotSchema.parse(snapshot)).not.toThrow();
  });
});

// ── 16-timeline-authority-plan P2: productTurn segmentation / goalVerify identity and placement ──

describe("P2 productTurn segmentation (S1/S3/S5)", () => {
  const drainScenario = (delivery: "queue" | "guide") => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "question one" },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_start", delta: "", done: false },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_delta", delta: "answer one", done: false },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_end", delta: "", done: false },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.TurnSteerQueued,
      {
        pendingInputId: "p-q2",
        input: "question two",
        inputPreview: "question two",
        inputSize: 9,
        delivery,
        targetTurnId: "turn-1",
        queueLength: 1,
      },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.TurnSteerDrained,
      {
        pendingInputIds: ["p-q2"],
        injectedMessageIds: ["msg-q2"],
        drainedInputs: [
          {
            pendingInputId: "p-q2",
            messageId: "msg-q2",
            text: "question two",
            delivery,
            intent: {
              sourceCommandId: "command-q2",
              queueItemId: "p-q2",
              clientId: "desktop-continuous",
              kind: delivery === "guide" ? "sendGoalCommand" : "sendText",
              text: "question two",
              admissionSeq: 2,
              admittedAt: 1_700_000_006_000,
              requestedDelivery: "auto",
              admittedDelivery: delivery,
              fallbackReasonCode: "runtime.turnBusy",
              attachmentRefs: [
                {
                  ref: "artifact://q2",
                  fileName: "q2.txt",
                  mime: "text/plain",
                  bytes: 3,
                },
              ],
              provenance: {
                sourceCommandId: "command-q2-original",
                queueItemId: "p-q2-original",
                clientId: "desktop-continuous",
              },
            },
          },
        ],
        targetTurnId: "turn-1",
      },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_start", delta: "", done: false },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_delta", delta: "answer two", done: false },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_end", delta: "", done: false },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "", tokenCount: 0, toolCallCount: 0, duration: 9000, resultType: "success" },
      { turnId: "turn-1" },
    );
    return runAll(log.events);
  };

  it("QD-node: queue drain cuts new productTurn, both responses are visible, and work hours are split according to boundaries (Case A root repair)", () => {
    const { projection } = drainScenario("queue");
    const snapshot = projection.getSnapshot();
    expect(() => conversationSnapshotSchema.parse(snapshot)).not.toThrow();
    const rows = snapshot.rows.window;

    // Two turnHeaders: first round legacy runtime id and promoted user messageId (stable productTurn).
    const headers = rows.filter((row) => row.kind === "turnHeader");
    expect(headers.map((row) => row.turnId)).toEqual(["turn-1", "msg-q2"]);
    // The first header section ends at the drain boundary: activeMs = drain(7s) - start(2s).
    expect(headers[0]).toMatchObject({ state: "completedSuccess", activeMs: 5000 });
    // The second header ends at TurnComplete: activeMs = complete(11s) - drain(7s),
    // No longer the entire runtime duration (9000).
    expect(headers[1]).toMatchObject({ state: "completedSuccess", activeMs: 4000 });

    // Both paragraphs of assistant text are there, each belongs to its own productTurn - A1 is no longer folded into the previous round of history.
    const assistantRows = rows.filter((row) => row.kind === "assistantText");
    expect(
      assistantRows.map((row) => [row.turnId, row.kind === "assistantText" ? row.text : ""]),
    ).toEqual([
      ["turn-1", "answer one"],
      ["msg-q2", "answer two"],
    ]);

    // The drained user row is restored to productTurn, and the message/entity/edit target is registered atomically.
    const drainedUser = rows.find((row) => row.kind === "userInput" && row.text === "question two");
    expect(drainedUser?.turnId).toBe("msg-q2");
    expect(projection.getMessageIdForRow(drainedUser!.rowId)).toBe("msg-q2");
    expect(projection.getEntityIdForRow(drainedUser!.rowId)).toBe("msg-q2");
    expect(drainedUser?.actions).toMatchObject({ canEdit: true, editDisposition: "rewind" });
    expect(
      projection.resolveRowActionTarget(
        { rowId: drainedUser!.rowId, entityId: drainedUser!.entityId },
        "editUserQuery",
      ),
    ).toMatchObject({
      ok: true,
      editTarget: {
        entityId: "msg-q2",
        productTurnId: "msg-q2",
        transcriptMessageId: "msg-q2",
        intent: {
          kind: "sendText",
          text: "question two",
          sourceCommandId: "command-q2",
          queueItemId: "p-q2",
          clientId: "desktop-continuous",
          admissionSeq: 2,
          admittedAt: 1_700_000_006_000,
          requestedDelivery: "auto",
          admittedDelivery: "queue",
          fallbackReasonCode: "runtime.turnBusy",
          attachments: [
            {
              ref: "artifact://q2",
              fileName: "q2.txt",
              mime: "text/plain",
              bytes: 3,
            },
          ],
          provenance: {
            sourceCommandId: "command-q2-original",
            queueItemId: "p-q2-original",
            clientId: "desktop-continuous",
          },
        },
      },
    });
    const coldLog = new EventLog();
    coldLog.push(
      SessionEventType.TurnStarted,
      { turnNumber: 2, input: "question two", messageId: "msg-q2" },
      { turnId: "hydrate-turn-2" },
    );
    const coldUser = runAll(coldLog.events)
      .projection.getSnapshot()
      .rows.window.find((row) => row.kind === "userInput");
    // The same promoted user transcript uses the same productTurnId in live drain and cold TurnStarted.
    expect(coldUser?.turnId).toBe(drainedUser?.turnId);
    expect(snapshot.queue.items).toEqual([]);
  });

  it("P06: The guide steer does not cut the wheel inline, but the accepted guide opens an independent and resumable working period.", () => {
    const { projection } = drainScenario("guide");
    const snapshot = projection.getSnapshot();
    const rows = snapshot.rows.window;
    const headers = rows.filter((row) => row.kind === "turnHeader");
    expect(headers.map((row) => row.turnId)).toEqual(["turn-1"]);
    expect(headers[0]).toMatchObject({
      state: "completedSuccess",
      activeMs: 9000,
      workSegments: [
        {
          segmentId: "turn-1:initial",
          startedAt: 1_700_000_002_000,
          endedAt: 1_700_000_007_000,
          activeMs: 5000,
        },
        {
          segmentId: "msg-q2",
          triggerEntityId: "msg-q2",
          startedAt: 1_700_000_007_000,
          endedAt: 1_700_000_011_000,
          activeMs: 4000,
        },
      ],
    });
    const steerUser = rows.find((row) => row.kind === "userInput" && row.text === "question two");
    expect(steerUser?.turnId).toBe("turn-1");
    expect(steerUser?.actions).toMatchObject({ canEdit: true, editDisposition: "rewind" });
    expect(
      projection.resolveRowActionTarget(
        { rowId: steerUser!.rowId, entityId: steerUser!.entityId },
        "editUserQuery",
      ),
    ).toMatchObject({
      ok: true,
      editTarget: {
        entityId: "msg-q2",
        productTurnId: "turn-1",
        transcriptMessageId: "msg-q2",
        intent: {
          kind: "sendGoalCommand",
          text: "question two",
          sourceCommandId: "command-q2",
          queueItemId: "p-q2",
          admittedDelivery: "guide",
        },
      },
    });
    // Inline position: after A1, before A2.
    const order = rows
      .filter((row) => row.kind === "assistantText" || row.kind === "userInput")
      .map((row) => (row.kind === "assistantText" || row.kind === "userInput" ? row.text : ""));
    expect(order).toEqual(["question one", "answer one", "question two", "answer two"]);
  });

  it.each([
    ["one drained event with two guides", true, false],
    ["one drained event per guide (cold resume form)", false, false],
    ["one drained event per guide, published atomically per event (live form)", false, true],
  ])("M06f: At %s, adjacent guides share the first open working section.", (_label, together, atomic) => {
    const log = new EventLog();
    const at = (seconds: number) => ({
      turnId: "turn-1",
      timestampMs: 1_700_000_000_000 + seconds * 1000,
    });
    const text = (delta: string, seconds: number) => {
      log.push(
        SessionEventType.ModelStreaming,
        { kind: "text_start", delta: "", done: false },
        at(seconds),
      );
      log.push(
        SessionEventType.ModelStreaming,
        { kind: "text_delta", delta, done: false },
        at(seconds),
      );
      log.push(
        SessionEventType.ModelStreaming,
        { kind: "text_end", delta: "", done: false },
        at(seconds),
      );
    };
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 }, at(1));
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "question one" }, at(2));
    text("answer one", 3);
    const guides = ["g1", "g2"].map((id) => ({
      pendingInputId: `p-${id}`,
      messageId: `msg-${id}`,
      text: `guidance-${id}`,
      delivery: "guide" as const,
    }));
    const drain = (items: typeof guides) =>
      log.push(
        SessionEventType.TurnSteerDrained,
        {
          pendingInputIds: items.map((item) => item.pendingInputId),
          injectedMessageIds: items.map((item) => item.messageId),
          drainedInputs: items,
          targetTurnId: "turn-1",
        },
        at(7),
      );
    if (together) drain(guides);
    else for (const guide of guides) drain([guide]);
    text("answer two", 9);
    log.push(
      SessionEventType.TurnComplete,
      { response: "", tokenCount: 0, toolCallCount: 0, duration: 9000, resultType: "success" },
      at(11),
    );

    const projection = new ProductProjection("session-1", "epoch-1");
    for (const event of log.events) {
      if (atomic) projection.applyEventAtomically(event, () => true);
      else projection.applyEvent(event);
    }
    const rows = projection.getSnapshot().rows.window;
    expect(rows.find((row) => row.kind === "turnHeader")).toMatchObject({
      workSegments: [
        {
          segmentId: "turn-1:initial",
          startedAt: 1_700_000_002_000,
          endedAt: 1_700_000_007_000,
          activeMs: 5000,
        },
        {
          segmentId: "msg-g1",
          triggerEntityId: "msg-g1",
          startedAt: 1_700_000_007_000,
          endedAt: 1_700_000_011_000,
          activeMs: 4000,
        },
      ],
    });
    expect(
      rows
        .filter((row) => row.kind === "userInput" || row.kind === "assistantText")
        .map((row) => (row.kind === "userInput" || row.kind === "assistantText" ? row.text : "")),
    ).toEqual(["question one", "answer one", "guidance-g1", "guidance-g2", "answer two"]);
  });

  it("M06f: When there is a model step with no visible rows between two extractions, the latter guide opens a new work segment.", () => {
    const log = new EventLog();
    const at = (seconds: number) => ({
      turnId: "turn-1",
      timestampMs: 1_700_000_000_000 + seconds * 1000,
    });
    const guide = (id: string, seconds: number) =>
      log.push(
        SessionEventType.TurnSteerDrained,
        {
          pendingInputIds: [`p-${id}`],
          injectedMessageIds: [`msg-${id}`],
          drainedInputs: [
            {
              pendingInputId: `p-${id}`,
              messageId: `msg-${id}`,
              text: `guidance-${id}`,
              delivery: "guide" as const,
            },
          ],
          targetTurnId: "turn-1",
        },
        at(seconds),
      );
    const stream = (kind: string, delta: string, seconds: number) =>
      log.push(SessionEventType.ModelStreaming, { kind, delta, done: false }, at(seconds));
    const text = (delta: string, seconds: number) => {
      stream("text_start", "", seconds);
      stream("text_delta", delta, seconds);
      stream("text_end", "", seconds);
    };
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 }, at(1));
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "question one" }, at(2));
    text("answer one", 3);
    guide("g1", 5);
    // There is only hidden content in this step: there are no visible rows, but it is the model step between the two fetchings.
    stream("start", "", 6);
    log.push(
      SessionEventType.ModelComplete,
      {
        content: "",
        stopReason: "end_turn",
        querySource: "main_turn",
        toolCallCount: 0,
        usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
      },
      at(6),
    );
    guide("g2", 7);
    text("answer two", 9);
    log.push(
      SessionEventType.TurnComplete,
      { response: "", tokenCount: 0, toolCallCount: 0, duration: 9000, resultType: "success" },
      at(11),
    );

    const rows = runAll(log.events).projection.getSnapshot().rows.window;
    expect(rows.find((row) => row.kind === "turnHeader")).toMatchObject({
      workSegments: [
        { segmentId: "turn-1:initial", startedAt: 1_700_000_002_000, endedAt: 1_700_000_005_000 },
        {
          segmentId: "msg-g1",
          triggerEntityId: "msg-g1",
          startedAt: 1_700_000_005_000,
          endedAt: 1_700_000_007_000,
        },
        {
          segmentId: "msg-g2",
          triggerEntityId: "msg-g2",
          startedAt: 1_700_000_007_000,
          endedAt: 1_700_000_011_000,
        },
      ],
    });
  });

  it("Compatible with: old runtime events (without drainedInputs/delivery) fallback queue table lookup, press followupMode to cut the wheel", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "question one" },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.TurnSteerQueued,
      {
        pendingInputId: "p-legacy",
        input: "old event text",
        inputPreview: "old event text",
        inputSize: 15,
        targetTurnId: "turn-1",
        queueLength: 1,
      },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.TurnSteerDrained,
      {
        pendingInputIds: ["p-legacy"],
        injectedMessageIds: ["msg-legacy"],
        targetTurnId: "turn-1",
      },
      { turnId: "turn-1" },
    );
    const { projection } = runAll(log.events);
    const rows = projection.getSnapshot().rows.window;
    const drained = rows.find((row) => row.kind === "userInput" && row.text === "old event text");
    // followupMode default queue → cut wheel; although old events have no drainedInputs, injectedMessageIds
    // It is still the persistent user identity after promotion, so product turn can also stably use this messageId.
    expect(drained?.turnId).toBe("msg-legacy");
    expect(projection.getMessageIdForRow(drained!.rowId)).toBe("msg-legacy");
  });

  it("PV4-10 Defense: Do not expose unexecutable edit action when drain lacks persistent messageId", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "question one" },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.TurnSteerQueued,
      {
        pendingInputId: "p-no-message",
        input: "missing persistent identity",
        inputPreview: "missing persistent identity",
        inputSize: 18,
        targetTurnId: "turn-1",
        queueLength: 1,
      },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.TurnSteerDrained,
      { pendingInputIds: ["p-no-message"], targetTurnId: "turn-1" },
      { turnId: "turn-1" },
    );
    const { projection } = runAll(log.events);
    const drained = projection
      .getSnapshot()
      .rows.window.find((row) => row.kind === "userInput" && row.text === "missing persistent identity");
    expect(drained?.actions?.canEdit).not.toBe(true);
    expect(
      projection.resolveRowActionTarget(
        { rowId: drained!.rowId, entityId: drained!.entityId },
        "editUserQuery",
      ),
    ).toEqual({
      ok: false,
      status: "rejected",
      reasonCode: "guard.actionUnavailable",
    });
  });
});

describe("P2 goalVerify identity and placement (GV-identity / GV-terminal-only / GV-late-anchor)", () => {
  it("Retries with targetId+iteration (new verificationId) reuse the same marker, no longer the second one", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TargetCompletionVerification, {
      targetId: "target-1",
      status: "started",
      verificationId: "attempt-1",
      goalIteration: 1,
    });
    log.push(SessionEventType.TargetCompletionVerification, {
      targetId: "target-1",
      status: "started",
      verificationId: "attempt-2",
      goalIteration: 1,
    });
    log.push(SessionEventType.TargetCompletionVerification, {
      targetId: "target-1",
      status: "completed",
      verificationId: "attempt-2",
      goalIteration: 1,
      verification: { passed: true, reason: "ok" },
    });
    const { projection } = runAll(log.events);
    const markers = projection
      .getSnapshot()
      .rows.window.filter(
        (row) => row.kind === "timelineMarker" && row.marker.type === "goalVerify",
      );
    expect(markers).toHaveLength(1);
    expect(markers[0]).toMatchObject({ marker: { iteration: 1, outcome: "pass" } });
  });

  it("GV-terminal-only: boundary can also be created if the final state arrives first (no started, no goal state)", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TargetCompletionVerification, {
      targetId: "target-1",
      status: "completed",
      verificationId: "only-terminal",
      goalIteration: 3,
      verification: { passed: false, reason: "tests are still missing" },
    });
    const { projection } = runAll(log.events);
    const marker = projection
      .getSnapshot()
      .rows.window.find((row) => row.kind === "timelineMarker" && row.marker.type === "goalVerify");
    expect(marker).toMatchObject({
      marker: { iteration: 3, outcome: "notSatisfied", detail: "tests are still missing" },
    });
  });

  it("GV-late-anchor: After verify is late to the next round, anchor back to the verified round by anchorTurnId", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "Q1" }, { turnId: "turn-1" });
    log.push(
      SessionEventType.TurnComplete,
      { response: "", tokenCount: 0, toolCallCount: 0, duration: 100, resultType: "success" },
      { turnId: "turn-1" },
    );
    log.push(SessionEventType.TurnStarted, { turnNumber: 2, input: "Q2" }, { turnId: "turn-2" });
    // Late verify: The event itself belongs during turn-2, but the payload is anchored to turn-1.
    log.push(SessionEventType.TargetCompletionVerification, {
      targetId: "target-1",
      status: "started",
      verificationId: "late-1",
      goalIteration: 1,
      anchorTurnId: "turn-1",
    });
    const { projection } = runAll(log.events);
    const marker = projection
      .getSnapshot()
      .rows.window.find((row) => row.kind === "timelineMarker" && row.marker.type === "goalVerify");
    // UI grouped by turnId: anchor back to turn-1 instead of falling into turn-2 or "turn-unknown".
    expect(marker?.turnId).toBe("turn-1");
  });
});

describe("Desktop Hook invocation projection", () => {
  it("keeps the shared Hook event enum aligned with Coding contracts", () => {
    expect(new Set(hookInvocationRowSchema.shape.hookEventName.options)).toEqual(
      new Set(Object.values(HookEventName)),
    );
  });

  const descriptor = {
    clientVisible: true as const,
    sourceKind: "user" as const,
    sourcePath: "/Users/example/.pixcode/cli/config.json",
    executionType: "process" as const,
    executionMode: "foreground" as const,
    commandDisplay: "node hooks/check.mjs",
    timeoutMs: 5_000,
  };

  it("HK08/HK10 projects safe Hook summaries into the authoritative real turn", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1_000 });
    log.push(
      SessionEventType.HookRunStarted,
      {
        descriptor,
        hookEventName: "SessionStart",
        hookIndex: 0,
        hookCount: 1,
        hookInvocationId: "startup-hook",
        hookRunId: "startup-run",
        startedAt: 1_700_000_002_000,
      },
      { turnId: "runtime-turn-before-product-mapping" },
    );
    log.push(
      SessionEventType.HookRunCompleted,
      {
        descriptor,
        durationMs: 10,
        hookEventName: "SessionStart",
        hookIndex: 0,
        hookCount: 1,
        hookInvocationId: "startup-hook",
        hookRunId: "startup-run",
        outcome: "success",
        startedAt: 1_700_000_002_000,
      },
      { turnId: "runtime-turn-before-product-mapping" },
    );
    const beforeTurn = runAll(log.events).projection.getSnapshot();
    expect(beforeTurn.rows.window.some((row) => row.kind === "hookInvocation")).toBe(false);

    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run" }, { turnId: "turn-1" });
    log.push(
      SessionEventType.HookRunStarted,
      {
        descriptor,
        hookEventName: "PreToolUse",
        hookIndex: 0,
        hookCount: 1,
        hookInvocationId: "tool-hook",
        hookRunId: "tool-run",
        startedAt: 1_700_000_003_000,
        toolCallId: "tool-1",
        toolName: "Write",
      },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.HookRunCompleted,
      {
        descriptor,
        durationMs: 20,
        hookEventName: "PreToolUse",
        hookIndex: 0,
        hookCount: 1,
        hookInvocationId: "tool-hook",
        hookRunId: "tool-run",
        outcome: "success",
        startedAt: 1_700_000_003_000,
        toolCallId: "tool-1",
        toolName: "Write",
      },
      { turnId: "turn-1" },
    );

    const { projection } = runAll(log.events);
    const hookRows = projection
      .getSnapshot()
      .rows.window.filter((row) => row.kind === "hookInvocation");
    expect(hookRows.map((row) => row.turnId)).toEqual(["turn-1", "turn-1"]);
    expect(hookRows[0]).toMatchObject({
      hookEventName: "SessionStart",
      executions: [
        expect.objectContaining({
          didExecute: true,
          displayName: "node · check.mjs",
          sourceKind: "user",
        }),
      ],
    });
    expect(hookRows[1]).toMatchObject({
      hookEventName: "PreToolUse",
      anchorToolCallId: "tool-1",
      executions: [
        expect.objectContaining({
          didExecute: true,
          displayName: "node · check.mjs",
          sourceKind: "user",
          toolName: "Write",
        }),
      ],
    });
    expect(JSON.stringify(hookRows)).not.toMatch(/commandDisplay|sourcePath/u);
    expect(projection.getSnapshot().rows.window.map((row) => row.turnId)).not.toContain(
      "session-hooks:session-1",
    );
  });

  it("HK09 distinguishes admission-only blocked from a Hook that executed and blocked", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default" });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run" }, { turnId: "turn-1" });
    log.push(
      SessionEventType.HookRunBlocked,
      {
        descriptor,
        hookEventName: "PreToolUse",
        hookIndex: 0,
        hookCount: 2,
        hookInvocationId: "mixed-hook",
        hookRunId: "admission-blocked",
        outcome: "blocked",
        startedAt: 1_700_000_003_000,
      },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.HookRunStarted,
      {
        descriptor,
        hookEventName: "PreToolUse",
        hookIndex: 1,
        hookCount: 2,
        hookInvocationId: "mixed-hook",
        hookRunId: "executed-block",
        startedAt: 1_700_000_003_010,
      },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.HookRunBlocked,
      {
        descriptor,
        durationMs: 8,
        hookEventName: "PreToolUse",
        hookIndex: 1,
        hookCount: 2,
        hookInvocationId: "mixed-hook",
        hookRunId: "executed-block",
        blockReason: "blocked by workspace policy",
        outcome: "blocked",
        startedAt: 1_700_000_003_010,
      },
      { turnId: "turn-1" },
    );

    const row = runAll(log.events)
      .projection.getSnapshot()
      .rows.window.find((candidate) => candidate.kind === "hookInvocation");
    expect(row).toMatchObject({
      state: "completed",
      executions: [
        expect.objectContaining({ hookRunId: "admission-blocked", didExecute: false }),
        expect.objectContaining({
          hookRunId: "executed-block",
          didExecute: true,
          outcome: "blocked",
          blockReason: "blocked by workspace policy",
        }),
      ],
    });
  });

  it("HK-UP-02 projects an executed UserPromptSubmit block into the chat error", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1_000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "blocked prompt" },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.HookRunStarted,
      {
        descriptor,
        hookEventName: "UserPromptSubmit",
        hookIndex: 0,
        hookCount: 1,
        hookInvocationId: "prompt-hook",
        hookRunId: "prompt-run",
        startedAt: 1_700_000_003_000,
      },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.HookRunBlocked,
      {
        descriptor,
        durationMs: 12,
        hookEventName: "UserPromptSubmit",
        hookIndex: 0,
        hookCount: 1,
        hookInvocationId: "prompt-hook",
        hookRunId: "prompt-run",
        blockReason: "hooks_prompt_block",
        errorMessage:
          "python3: can't open file '/workspace/a.py': [Errno 2] No such file or directory",
        stderrPreview:
          "python3: can't open file '/workspace/a.py': [Errno 2] No such file or directory",
        outcome: "blocked",
        startedAt: 1_700_000_003_000,
      },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.TurnComplete,
      {
        response: "HOOK_PROMPT_BLOCK_REASON",
        tokenCount: 0,
        toolCallCount: 0,
        duration: 12,
        resultType: "success",
      },
      { turnId: "turn-1" },
    );

    const { projection } = runAll(log.events);
    const snapshot = projection.getSnapshot();
    expect(snapshot.control.phase).toBe("completedSuccess");
    expect(snapshot.control.lastError).toMatchObject({
      code: "fault.runtime.hookBlocked",
      message:
        "hooks_prompt_block: python3: can't open file '/workspace/a.py': [Errno 2] No such file or directory",
      detail:
        "Hook block reason: hooks_prompt_block\nHook error: python3: can't open file '/workspace/a.py': [Errno 2] No such file or directory",
      recoverable: false,
      source: "runtime",
      traceId: "trace-1",
      attribution: { source: "runtime", reason: "hook_blocked" },
    });
  });

  it.each([
    [SessionEventType.HookRunCompleted, "success"],
    [SessionEventType.HookRunFailed, "failed"],
  ] as const)("HK09 keeps terminal-only %s as not executed", (terminalType, outcome) => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default" });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run" }, { turnId: "turn-1" });
    log.push(
      terminalType,
      {
        descriptor,
        durationMs: 20,
        hookEventName: "PreToolUse",
        hookIndex: 0,
        hookCount: 1,
        hookInvocationId: `terminal-only-${outcome}`,
        hookRunId: `terminal-only-run-${outcome}`,
        outcome,
        startedAt: 1_700_000_003_000,
      },
      { turnId: "turn-1", timestampMs: 1_700_000_003_020 },
    );

    const row = runAll(log.events)
      .projection.getSnapshot()
      .rows.window.find((candidate) => candidate.kind === "hookInvocation");
    expect(row).toMatchObject({
      executions: [expect.objectContaining({ didExecute: false, outcome })],
    });
  });

  it("HK13 updates a late async terminal in place without reopening the completed turn", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default" });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run" }, { turnId: "turn-1" });
    log.push(
      SessionEventType.HookRunStarted,
      {
        descriptor: { ...descriptor, executionMode: "background" },
        hookEventName: "UserPromptSubmit",
        hookIndex: 0,
        hookCount: 1,
        hookInvocationId: "async-hook",
        hookRunId: "async-run",
        startedAt: 1_700_000_003_000,
      },
      { turnId: "turn-1", timestampMs: 1_700_000_003_000 },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "done", tokenCount: 1, toolCallCount: 0, duration: 10, resultType: "success" },
      { turnId: "turn-1", timestampMs: 1_700_000_003_010 },
    );
    log.push(
      SessionEventType.HookRunCompleted,
      {
        descriptor: { ...descriptor, executionMode: "background" },
        durationMs: 50,
        hookEventName: "UserPromptSubmit",
        hookIndex: 0,
        hookCount: 1,
        hookInvocationId: "async-hook",
        hookRunId: "async-run",
        outcome: "success",
        startedAt: 1_700_000_003_000,
      },
      { turnId: "turn-1", timestampMs: 1_700_000_003_050 },
    );

    const { deltasPerEvent, projection } = runAll(log.events);
    expect(deltasPerEvent[4]).toContainEqual(
      expect.objectContaining({
        op: "row.upserted",
        row: expect.objectContaining({ hookInvocationId: "async-hook", state: "completed" }),
      }),
    );
    expect(projection.getSnapshot().control.phase).toBe("completedSuccess");
    expect(
      projection
        .getSnapshot()
        .rows.window.filter(
          (row) => row.kind === "hookInvocation" && row.hookInvocationId === "async-hook",
        ),
    ).toHaveLength(1);
  });

  it("HK13 closes an attached started-only execution on a real runtime resume", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default" });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run" }, { turnId: "turn-1" });
    log.push(
      SessionEventType.HookRunStarted,
      {
        descriptor,
        hookEventName: "PreToolUse",
        hookIndex: 0,
        hookCount: 1,
        hookInvocationId: "started-only-hook",
        hookRunId: "started-only-run",
        startedAt: 1_700_000_002_000,
      },
      { turnId: "turn-1", timestampMs: 1_700_000_002_000 },
    );
    log.push(SessionEventType.SessionResumed, {}, { timestampMs: 1_700_000_003_000 });

    const row = runAll(log.events)
      .projection.getSnapshot()
      .rows.window.find((candidate) => candidate.kind === "hookInvocation");
    expect(row).toMatchObject({
      state: "failed",
      executions: [
        {
          didExecute: true,
          state: "failed",
          outcome: "cancelled",
          durationMs: 1_000,
        },
      ],
    });
  });

  it("HK17 does not flush a pending SessionStart summary onto a model-only compact turn", () => {
    // Bug root cause: Runtime's runSessionStartHooks is executed before /compact input parsing, and the first input is
    // /compact When SessionStart Hook is actually executed and carries compact runtime turnId; projection layer
    // flush only looks at the "next TurnStarted" and attaches the summary to the model-only maintenance turn.
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.HookRunStarted,
      {
        descriptor,
        hookEventName: "SessionStart",
        hookIndex: 0,
        hookCount: 1,
        hookInvocationId: "startup-hook",
        hookRunId: "startup-run",
        startedAt: 1_700_000_002_000,
      },
      { turnId: "turn-1", timestampMs: 1_700_000_002_000 },
    );
    log.push(
      SessionEventType.HookRunCompleted,
      {
        descriptor,
        durationMs: 10,
        hookEventName: "SessionStart",
        hookIndex: 0,
        hookCount: 1,
        hookInvocationId: "startup-hook",
        hookRunId: "startup-run",
        outcome: "success",
        startedAt: 1_700_000_002_000,
      },
      { turnId: "turn-1", timestampMs: 1_700_000_002_010 },
    );
    // compact maintenance turn: inputVisibility=model-only, no user bubble.
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "/compact", inputVisibility: "model-only" },
      { turnId: "turn-1", timestampMs: 1_700_000_003_000 },
    );
    log.push(
      SessionEventType.CompactStarted,
      {
        operationId: "op-1",
        messageId: "msg-compact",
        status: "started",
        trigger: "manual",
        display: "separator",
      },
      { turnId: "turn-1", timestampMs: 1_700_000_003_050 },
    );
    log.push(
      SessionEventType.CompactCompleted,
      {
        operationId: "op-1",
        messageId: "msg-compact",
        status: "completed",
        trigger: "manual",
        display: "separator",
      },
      { turnId: "turn-1", timestampMs: 1_700_000_004_000 },
    );
    log.push(
      SessionEventType.TurnComplete,
      {
        response: "compacted",
        tokenCount: 1,
        toolCallCount: 0,
        duration: 1_000,
        resultType: "success",
      },
      { turnId: "turn-1", timestampMs: 1_700_000_004_050 },
    );

    const afterCompact = runAll(log.events).projection.getSnapshot();
    // compact maintenance turn does not host SessionStart Summary: There must be no hook row hanging on turn-1.
    expect(afterCompact.rows.window.filter((row) => row.kind === "hookInvocation")).toHaveLength(0);

    // The next real user-visible turn is the legitimate closing target.
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 2, input: "next real prompt" },
      { turnId: "turn-2", timestampMs: 1_700_000_005_000 },
    );
    const afterRealTurn = runAll(log.events).projection.getSnapshot();
    const hookRows = afterRealTurn.rows.window.filter((row) => row.kind === "hookInvocation");
    expect(hookRows).toHaveLength(1);
    expect(hookRows[0]).toMatchObject({
      hookEventName: "SessionStart",
      turnId: "turn-2",
      executions: [expect.objectContaining({ didExecute: true })],
    });
  });

  it("HK17 keeps a SessionStart summary pending when a compact turn is the last turn", () => {
    // Only /compact and no subsequent input: the digest remains pending, no compact marker is attached, and no manufacturing is done
    // Visible timeline content (session-hooks:* synthetic turn disabled).
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.HookRunStarted,
      {
        descriptor,
        hookEventName: "SessionStart",
        hookIndex: 0,
        hookCount: 1,
        hookInvocationId: "startup-hook",
        hookRunId: "startup-run",
        startedAt: 1_700_000_002_000,
      },
      { turnId: "turn-1", timestampMs: 1_700_000_002_000 },
    );
    log.push(
      SessionEventType.HookRunCompleted,
      {
        descriptor,
        durationMs: 10,
        hookEventName: "SessionStart",
        hookIndex: 0,
        hookCount: 1,
        hookInvocationId: "startup-hook",
        hookRunId: "startup-run",
        outcome: "success",
        startedAt: 1_700_000_002_000,
      },
      { turnId: "turn-1", timestampMs: 1_700_000_002_010 },
    );
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "/compact", inputVisibility: "model-only" },
      { turnId: "turn-1", timestampMs: 1_700_000_003_000 },
    );
    log.push(
      SessionEventType.TurnComplete,
      {
        response: "compacted",
        tokenCount: 1,
        toolCallCount: 0,
        duration: 1_000,
        resultType: "success",
      },
      { turnId: "turn-1", timestampMs: 1_700_000_004_000 },
    );

    const snapshot = runAll(log.events).projection.getSnapshot();
    expect(snapshot.rows.window.filter((row) => row.kind === "hookInvocation")).toHaveLength(0);
    expect(snapshot.rows.window.map((row) => row.turnId)).not.toContain("session-hooks:session-1");
  });

  it("HK17 keeps tool Hooks of a model-only real agent turn attached to that turn", () => {
    // Return to background (2026-08-28 review): model-only ≠ maintenance turn. background_task notification wheel
    // (runtime-command-queue), subagent_message round, goal continuation round are all
    // inputVisibility="model-only" will actually run the agent wheel of the tool. HK17 first edition handlebar directly mounted on the gate
    // Intercept by currentTurnStartedModelOnly indiscriminately, resulting in these rounds of PreToolUse/PostToolUse
    // Swallowed by pending, errors are flushed to the next irrelevant user round. Maintenance turn exclude only belongs to
    // SessionStart; Tool Hook must be connected directly to the original round according to event.turnId and aligned with cold merge.
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default" });
    log.push(
      SessionEventType.TurnStarted,
      {
        turnNumber: 1,
        input: "background task completed, continue",
        inputVisibility: "model-only",
      },
      { turnId: "turn-bg", timestampMs: 1_700_000_001_000 },
    );
    log.push(
      SessionEventType.HookRunStarted,
      {
        descriptor,
        hookEventName: "PreToolUse",
        hookIndex: 0,
        hookCount: 1,
        hookInvocationId: "bg-tool-hook",
        hookRunId: "bg-tool-run",
        startedAt: 1_700_000_002_000,
        toolCallId: "tool-bg",
        toolName: "Write",
      },
      { turnId: "turn-bg", timestampMs: 1_700_000_002_000 },
    );
    log.push(
      SessionEventType.HookRunCompleted,
      {
        descriptor,
        durationMs: 15,
        hookEventName: "PreToolUse",
        hookIndex: 0,
        hookCount: 1,
        hookInvocationId: "bg-tool-hook",
        hookRunId: "bg-tool-run",
        outcome: "success",
        startedAt: 1_700_000_002_000,
        toolCallId: "tool-bg",
        toolName: "Write",
      },
      { turnId: "turn-bg", timestampMs: 1_700_000_002_015 },
    );
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 2, input: "unrelated user question" },
      { turnId: "turn-user", timestampMs: 1_700_000_003_000 },
    );

    const hookRows = runAll(log.events)
      .projection.getSnapshot()
      .rows.window.filter((row) => row.kind === "hookInvocation");
    expect(hookRows).toHaveLength(1);
    // Tool Hooks stay in the model-only real agent wheel and are not pending and migrated to the user wheel.
    expect(hookRows[0]).toMatchObject({
      hookEventName: "PreToolUse",
      turnId: "turn-bg",
      anchorToolCallId: "tool-bg",
      executions: [expect.objectContaining({ didExecute: true })],
    });
  });

  it.each([
    {
      caseName: "TurnError",
      terminal: (log: EventLog, turnId: string, at: number) =>
        log.push(
          SessionEventType.TurnError,
          { error: { type: "ProviderError", message: "rate limited" }, turnPhase: "model" },
          { turnId, timestampMs: at },
        ),
    },
    {
      caseName: "TurnComplete(cancelled)",
      terminal: (log: EventLog, turnId: string, at: number) =>
        log.push(
          SessionEventType.TurnComplete,
          {
            response: "",
            tokenCount: 0,
            toolCallCount: 0,
            duration: 100,
            resultType: "cancelled",
          },
          { turnId, timestampMs: at },
        ),
    },
  ])(
    "HK17 keeps a pending SessionStart summary off an abnormally terminated model-only turn ($caseName)",
    ({ terminal }) => {
      // SG-01: currentTurnId / currentTurnStartedModelOnly is the reducer internal side table,
      // Abnormal final states are the most easily missed life cycle boundaries. TurnError non-controlOnly path is unclear,
      // TurnComplete(cancelled) clears the side table, the two closing paths must be equivalent: pending SessionStart
      // No abnormal turns will be leaked, no dead turns will be blocked, and only the next real user turn will be returned.
      const sessionStartLifecycle = (log: EventLog, invocationId: string, at: number) => {
        log.push(
          SessionEventType.HookRunStarted,
          {
            descriptor,
            hookEventName: "SessionStart",
            hookIndex: 0,
            hookCount: 1,
            hookInvocationId: invocationId,
            hookRunId: `${invocationId}-run`,
            startedAt: at,
          },
          { turnId: "turn-mt", timestampMs: at },
        );
        log.push(
          SessionEventType.HookRunCompleted,
          {
            descriptor,
            durationMs: 5,
            hookEventName: "SessionStart",
            hookIndex: 0,
            hookCount: 1,
            hookInvocationId: invocationId,
            hookRunId: `${invocationId}-run`,
            outcome: "success",
            startedAt: at,
          },
          { turnId: "turn-mt", timestampMs: at + 5 },
        );
      };

      const log = new EventLog();
      log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
      // model-only goal continuation wheel (executionKind defaults to agent, exception is non-controlOnly).
      log.push(
        SessionEventType.TurnStarted,
        { turnNumber: 1, input: "continue goal", inputVisibility: "model-only" },
        { turnId: "turn-mt", timestampMs: 1_700_000_001_000 },
      );
      sessionStartLifecycle(log, "startup-hook", 1_700_000_002_000);
      terminal(log, "turn-mt", 1_700_000_003_000);

      // The moment when the exception is closed: pending is retained, the exception turn is not suspended, and it is not leaked into a visible row.
      const afterTerminal = runAll(log.events).projection.getSnapshot();
      expect(afterTerminal.rows.window.filter((row) => row.kind === "hookInvocation")).toHaveLength(
        0,
      );
      expect(afterTerminal.rows.window.map((row) => row.turnId)).not.toContain(
        "session-hooks:session-1",
      );

      // The next SessionStart (resume epoch) immediately after the final state must also be pending.
      // Do not directly hang a dead turn that has been terminated.
      sessionStartLifecycle(log, "resume-hook", 1_700_000_004_000);
      const afterResumeHook = runAll(log.events).projection.getSnapshot();
      expect(
        afterResumeHook.rows.window.filter((row) => row.kind === "hookInvocation"),
      ).toHaveLength(0);

      // The next real user turn ends with two pending digests and only appears in this round.
      log.push(
        SessionEventType.TurnStarted,
        { turnNumber: 2, input: "real question" },
        { turnId: "turn-real", timestampMs: 1_700_000_005_000 },
      );
      const finalRows = runAll(log.events)
        .projection.getSnapshot()
        .rows.window.filter((row) => row.kind === "hookInvocation");
      expect(finalRows.map((row) => [row.hookInvocationId, row.turnId])).toEqual([
        ["startup-hook", "turn-real"],
        ["resume-hook", "turn-real"],
      ]);
    },
  );

  it.each([
    [SessionEventType.HookRunCompleted, { durationMs: 20, outcome: "success" }],
    [SessionEventType.HookRunFailed, { durationMs: 20, outcome: "failed" }],
  ] as const)(
    "HK14 ignores late %s after its Hook branch was rewound",
    (terminalType, terminal) => {
      const log = new EventLog();
      log.push(SessionEventType.SessionCreated, { mode: "default" });
      log.push(
        SessionEventType.TurnStarted,
        { turnNumber: 1, input: "run", messageId: "user-1" },
        { turnId: "turn-1" },
      );
      log.push(
        SessionEventType.ModelStreaming,
        { kind: "text_start", delta: "", done: false, assistantMessageId: "assistant-1" },
        { turnId: "turn-1" },
      );
      log.push(
        SessionEventType.HookRunStarted,
        {
          descriptor,
          hookEventName: "PreToolUse",
          hookIndex: 0,
          hookCount: 1,
          hookInvocationId: "rewound-hook",
          hookRunId: "rewound-run",
          startedAt: 1_700_000_003_000,
        },
        { turnId: "turn-1", timestampMs: 1_700_000_003_000 },
      );
      log.push(SessionEventType.RewindTriggered, {
        targetMessageId: "assistant-1",
        scope: "conversation",
        createdMessageId: "rewind-notice",
      });
      log.push(
        terminalType,
        {
          descriptor,
          hookEventName: "PreToolUse",
          hookIndex: 0,
          hookCount: 1,
          hookInvocationId: "rewound-hook",
          hookRunId: "rewound-run",
          startedAt: 1_700_000_003_000,
          ...terminal,
        },
        { turnId: "turn-1", timestampMs: 1_700_000_003_020 },
      );

      const { deltasPerEvent, projection } = runAll(log.events);
      expect(deltasPerEvent[4]).toContainEqual({
        op: "row.removed",
        fromRowId: expect.any(Number),
      });
      expect(
        projection
          .getSnapshot()
          .rows.window.some(
            (row) => row.kind === "hookInvocation" && row.hookInvocationId === "rewound-hook",
          ),
      ).toBe(false);
      expect(deltasPerEvent[5]).not.toContainEqual(
        expect.objectContaining({
          op: "row.appended",
          row: expect.objectContaining({ hookInvocationId: "rewound-hook" }),
        }),
      );
    },
  );

  it("projects workspace Hook review only as Settings-centered pending interaction", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default" });
    const request = {
      kind: "workspaceHookReview",
      reviewFlowId: "flow-1",
      generation: 1,
      interactionId: "interaction-1",
      sessionId: "session-1",
      taskId: "session-1",
      runId: "run-1",
      workspaceIdentity: "local:/workspace",
      workspaceLabel: "workspace",
      bundleDigest: "a".repeat(64),
      createdAt: 1_700_000_001_000,
      deadlineAt: 1_700_000_601_000,
      sourceFiles: [
        {
          path: "/workspace/.pixcode/config.json",
          displayPath: ".pixcode/config.json",
          editable: true,
        },
      ],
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
    log.push(SessionEventType.WorkspaceHookReviewRequested, { request });

    const { projection } = runAll(log.events);
    expect(projection.getSnapshot().pendingInteractions).toEqual([
      {
        interactionId: "interaction-1",
        kind: "workspaceHookReview",
        anchorRowId: null,
        createdAt: request.createdAt,
        payload: request,
      },
    ]);

    log.push(SessionEventType.WorkspaceHookReviewSettled, {
      interactionId: "interaction-1",
      state: "resolved",
    });
    projection.applyEvent(log.events.at(-1)!);
    expect(projection.getSnapshot().pendingInteractions).toEqual([]);
  });

  it("superseded review generation removes only the stale interaction", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default" });
    const base = {
      kind: "workspaceHookReview",
      reviewFlowId: "flow-1",
      sessionId: "session-1",
      taskId: "session-1",
      runId: "run-1",
      workspaceIdentity: "local:/workspace",
      workspaceLabel: "workspace",
      createdAt: 1_700_000_001_000,
      deadlineAt: 1_700_000_601_000,
      sourceFiles: [],
      summary: { eventCount: 0, hookCount: 0, pendingCount: 0 },
      items: [],
      warningCode: "workspace_hooks_execute_code",
    } as const;
    log.push(SessionEventType.WorkspaceHookReviewRequested, {
      request: {
        ...base,
        generation: 1,
        interactionId: "interaction-1",
        bundleDigest: "a".repeat(64),
      },
    });
    log.push(SessionEventType.WorkspaceHookReviewSuperseded, {
      interactionId: "interaction-1",
      supersededByInteractionId: "interaction-2",
    });
    log.push(SessionEventType.WorkspaceHookReviewRequested, {
      request: {
        ...base,
        generation: 2,
        interactionId: "interaction-2",
        bundleDigest: "b".repeat(64),
      },
    });

    const { projection } = runAll(log.events);
    expect(projection.getSnapshot().pendingInteractions.map((item) => item.interactionId)).toEqual([
      "interaction-2",
    ]);
  });

  it("treats SessionResumed and the next requested review as a new runtime authority", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default" });
    const base = {
      kind: "workspaceHookReview",
      sessionId: "session-1",
      taskId: "session-1",
      runId: "run-1",
      workspaceIdentity: "local:/workspace",
      workspaceLabel: "workspace",
      createdAt: 1_700_000_001_000,
      deadlineAt: 1_700_000_601_000,
      sourceFiles: [],
      summary: { eventCount: 0, hookCount: 0, pendingCount: 0 },
      items: [],
      warningCode: "workspace_hooks_execute_code",
    } as const;
    log.push(SessionEventType.WorkspaceHookReviewRequested, {
      request: {
        ...base,
        reviewFlowId: "old-runtime-flow",
        generation: 7,
        interactionId: "old-runtime-interaction",
        bundleDigest: "a".repeat(64),
      },
    });
    log.push(SessionEventType.SessionResumed, {});

    const { projection } = runAll(log.events);
    expect(projection.getSnapshot().pendingInteractions).toEqual([]);

    log.push(SessionEventType.WorkspaceHookReviewRequested, {
      request: {
        ...base,
        reviewFlowId: "new-runtime-flow",
        generation: 1,
        interactionId: "new-runtime-interaction",
        bundleDigest: "b".repeat(64),
        createdAt: 1_700_000_002_000,
        deadlineAt: 1_700_000_602_000,
      },
    });
    projection.applyEvent(log.events.at(-1)!);
    expect(projection.getSnapshot().pendingInteractions.map((item) => item.interactionId)).toEqual([
      "new-runtime-interaction",
    ]);
  });

  it("ignores a different review flow until SessionResumed establishes a new runtime epoch", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default" });
    const base = {
      kind: "workspaceHookReview",
      generation: 1,
      sessionId: "session-1",
      taskId: "session-1",
      runId: "run-1",
      workspaceIdentity: "local:/workspace",
      workspaceLabel: "workspace",
      createdAt: 1_700_000_001_000,
      deadlineAt: 1_700_000_601_000,
      sourceFiles: [],
      summary: { eventCount: 0, hookCount: 0, pendingCount: 0 },
      items: [],
      warningCode: "workspace_hooks_execute_code",
    } as const;
    log.push(SessionEventType.WorkspaceHookReviewRequested, {
      request: {
        ...base,
        reviewFlowId: "old-flow",
        interactionId: "old-interaction",
        bundleDigest: "a".repeat(64),
      },
    });
    log.push(SessionEventType.WorkspaceHookReviewRequested, {
      request: {
        ...base,
        reviewFlowId: "new-flow",
        interactionId: "new-interaction",
        bundleDigest: "b".repeat(64),
        createdAt: 1_700_000_002_000,
        deadlineAt: 1_700_000_602_000,
      },
    });

    const { projection } = runAll(log.events);
    expect(projection.getSnapshot().pendingInteractions.map((item) => item.interactionId)).toEqual([
      "old-interaction",
    ]);
  });

  it("ignores equal-generation workspace Hook review requests with a conflicting interaction", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default" });
    const base = {
      kind: "workspaceHookReview",
      reviewFlowId: "flow-1",
      generation: 3,
      sessionId: "session-1",
      taskId: "session-1",
      runId: "run-1",
      workspaceIdentity: "local:/workspace",
      workspaceLabel: "workspace",
      createdAt: 1_700_000_001_000,
      deadlineAt: 1_700_000_601_000,
      sourceFiles: [],
      summary: { eventCount: 0, hookCount: 0, pendingCount: 0 },
      items: [],
      warningCode: "workspace_hooks_execute_code",
    } as const;
    log.push(SessionEventType.WorkspaceHookReviewRequested, {
      request: {
        ...base,
        interactionId: "interaction-authority",
        bundleDigest: "a".repeat(64),
      },
    });
    log.push(SessionEventType.WorkspaceHookReviewRequested, {
      request: {
        ...base,
        interactionId: "interaction-conflict",
        bundleDigest: "b".repeat(64),
      },
    });

    const { projection } = runAll(log.events);
    expect(projection.getSnapshot().pendingInteractions.map((item) => item.interactionId)).toEqual([
      "interaction-authority",
    ]);
  });

  it("does not project hidden internal or legacy lifecycle events", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default" });
    log.push(SessionEventType.HookRunStarted, {
      descriptor: {
        ...descriptor,
        clientVisible: false,
        sourceKind: "internal",
      },
      hookEventName: "SessionStart",
      hookIndex: 0,
      hookCount: 0,
      hookInvocationId: "mailbox-hook",
      hookRunId: "mailbox-run",
      startedAt: 1_700_000_002_000,
    });
    log.push(SessionEventType.HookRunStarted, {
      hookEventName: "SessionStart",
      hookIndex: 0,
      hookRunId: "legacy-run",
    });

    const { projection } = runAll(log.events);
    expect(projection.getSnapshot().rows.window).not.toContainEqual(
      expect.objectContaining({ kind: "hookInvocation" }),
    );
  });
});

describe("Soft access control (D2): workspaceHookAdmission snapshot projection", () => {
  it("WorkspaceHookAdmissionUpdated pendingCount>0 write snapshot.workspaceHookAdmission", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default" });
    log.push(SessionEventType.WorkspaceHookAdmissionUpdated, {
      pendingCount: 2,
      bundleDigest: "a".repeat(64),
      workspaceIdentity: "local:/workspace",
    });

    const { projection } = runAll(log.events);
    expect(projection.getSnapshot().workspaceHookAdmission).toEqual({
      pendingCount: 2,
      bundleDigest: "a".repeat(64),
      workspaceIdentity: "local:/workspace",
    });
  });

  it("WorkspaceHookAdmissionUpdated pendingCount===0 → set to null (the prompt bar disappears)", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default" });
    // First there is pending
    log.push(SessionEventType.WorkspaceHookAdmissionUpdated, {
      pendingCount: 1,
      bundleDigest: "a".repeat(64),
    });
    // Clear after settle
    log.push(SessionEventType.WorkspaceHookAdmissionUpdated, {
      pendingCount: 0,
      bundleDigest: "a".repeat(64),
    });

    const { projection } = runAll(log.events);
    expect(projection.getSnapshot().workspaceHookAdmission).toBeNull();
  });

  it("SessionResumed epoch cleanup → workspaceHookAdmission is set to null (activate and re-report after resume)", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default" });
    log.push(SessionEventType.WorkspaceHookAdmissionUpdated, {
      pendingCount: 3,
      bundleDigest: "a".repeat(64),
      workspaceIdentity: "local:/workspace",
    });
    log.push(SessionEventType.SessionResumed, {});

    const { projection } = runAll(log.events);
    expect(projection.getSnapshot().workspaceHookAdmission).toBeNull();
  });

  it("workspaceIdentity optional: when missing, the snapshot field does not contain workspaceIdentity", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default" });
    log.push(SessionEventType.WorkspaceHookAdmissionUpdated, {
      pendingCount: 1,
      bundleDigest: "b".repeat(64),
    });

    const { projection } = runAll(log.events);
    expect(projection.getSnapshot().workspaceHookAdmission).toEqual({
      pendingCount: 1,
      bundleDigest: "b".repeat(64),
    });
    expect(projection.getSnapshot().workspaceHookAdmission).not.toHaveProperty("workspaceIdentity");
  });
});

// ──CreateWorkflow run confirmation (docs/dynamic-workflow/launch.md)──

describe("workflow run confirmed ask preview", () => {
  const causalityGraph = {
    steps: [
      {
        id: "ask#1",
        kind: "ask" as const,
        label: "a",
        line: 2,
        column: 11,
        lane: "actor#1",
      },
    ],
    lanes: [{ id: "actor#1", name: "a" }],
    // The second layer is subagent-oriented: one participant card + handover edge per stage (docs/dynamic-workflow/presentation.md).
    participants: [
      { id: "unphased:actor#1", phase: "unphased", lane: "actor#1", steps: ["ask#1"] },
    ],
    handoffs: [],
    sink: ["ask#1"],
  };

  function permissionRequestedLog(display?: unknown, toolName = "CreateWorkflow"): EventLog {
    const turnId = "turn-1";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run it" }, { turnId });
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: "tc-1",
        toolName,
        input: { script: "return 1;" },
        schedule: { parallelGroups: [["tc-1"]], executionOrder: ["tc-1"] },
      },
      { turnId },
    );
    log.push(
      SessionEventType.PermissionRequested,
      {
        requestId: "req-1",
        toolCallId: "tc-1",
        toolName,
        riskLevel: "low",
        reason: "createWorkflow.runConfirmation: user must confirm running the analyzed script",
        input: { script: "return 1;" },
        // CreateWorkflow declares session-scoped confirmation-free as of 2026-09-11 (round 7); Bash use case only borrows
        // The shape of this log, the strategy is meaningless to it (projection does not look at the tool declaration, only the strategy on the event).
        optionsPolicy: "session-always-allow",
        ...(display === undefined ? {} : { display }),
      },
      { turnId },
    );
    return log;
  }

  it("Cast the display on the event to pendingInteraction, and press optionsPolicy to replace always allow with session-free confirmation.", () => {
    const log = permissionRequestedLog({
      kind: "create_workflow",
      ok: true,
      errorCount: 0,
      diagnostics: [],
      causalityGraph,
    });

    const snapshot = runAll(log.events).projection.getSnapshot();
    const toolRow = snapshot.rows.window.find((row) => row.kind === "toolCall");
    expect(toolRow).toMatchObject({
      status: "pendingApproval",
      approvalInteractionId: "req-1",
    });
    expect(snapshot.pendingInteractions).toHaveLength(1);
    const payload = snapshot.pendingInteractions[0]?.payload;
    expect(payload).toMatchObject({
      kind: "permission",
      display: { kind: "create_workflow", ok: true, causalityGraph },
    });
    // Product Verdict: Project-level always allow was cut by optionsPolicy and changed to session scope in round 7
    // Confirmation is not required; Refine will be added to v4 in the 4th round (rejected with modification comments), list = Run / Session / Deny / Refine.
    expect(
      payload?.kind === "permission" && payload.options.map((option) => option.optionId),
    ).toEqual(["allowOnce", "allowSession", "deny", "workflowRefine"]);
    const sessionOption =
      payload?.kind === "permission"
        ? payload.options.find((option) => option.optionId === "allowSession")
        : undefined;
    // kind on wire is a closed set: session options are mapped to allowAlways (GUI localized by name); optionId is as is,
    // Broker relies on it to hit accurately. response without permissionUpdates (strict schema, see spec round 7).
    expect(sessionOption).toMatchObject({
      kind: "allowAlways",
      label: "Always allow in this session",
      response: { decision: "allow" },
    });
    expect(sessionOption?.response).not.toHaveProperty("permissionUpdates");
    expect(conversationSnapshotSchema.safeParse(snapshot).success).toBe(true);
    const refineOption =
      payload?.kind === "permission"
        ? payload.options.find((option) => option.optionId === "workflowRefine")
        : undefined;
    // Static response is a normal deny: the consumer side of this option is not known (bot direct outgoing, no freeText response)
    // Degenerates into rejection; feedback escalation only occurs in the freeText special case of interaction-broker.
    expect(refineOption).toMatchObject({
      kind: "custom",
      label: "Refine",
      response: { decision: "deny" },
    });
  });

  it("The Refine option belongs only to CreateWorkflow: the permissions of other tools ask are not delivered", () => {
    const snapshot = runAll(
      permissionRequestedLog(undefined, "Bash").events,
    ).projection.getSnapshot();
    const payload = snapshot.pendingInteractions[0]?.payload;
    expect(payload?.kind).toBe("permission");
    expect(
      payload?.kind === "permission" && payload.options.map((option) => option.optionId),
    ).toEqual(["allowOnce", "allowSession", "deny"]);
  });

  it("no-always-allow strategy (SaveWorkflow) still only leaves Run / Deny", () => {
    const turnId = "turn-1";
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "save it" }, { turnId });
    log.push(
      SessionEventType.PermissionRequested,
      {
        requestId: "req-1",
        toolCallId: "tc-1",
        toolName: "SaveWorkflow",
        riskLevel: "low",
        reason: "saveWorkflow.confirmation",
        input: { name: "x", script: "return 1;" },
        optionsPolicy: "no-always-allow",
      },
      { turnId },
    );
    const payload = runAll(log.events).projection.getSnapshot().pendingInteractions[0]?.payload;
    expect(
      payload?.kind === "permission" && payload.options.map((option) => option.optionId),
    ).toEqual(["allowOnce", "deny"]);
  });

  it("Keep the plain text ask when there is no display, and the behavior of pendingApproval remains unchanged.", () => {
    const snapshot = runAll(permissionRequestedLog().events).projection.getSnapshot();
    const payload = snapshot.pendingInteractions[0]?.payload;
    expect(payload?.kind).toBe("permission");
    expect(payload && "display" in payload).toBe(false);
    expect(snapshot.rows.window.find((row) => row.kind === "toolCall")).toMatchObject({
      status: "pendingApproval",
    });
  });

  it("The display kind that the protocol cannot carry does not enter the ask payload.", () => {
    // file_diff is not in the v4 display union; direct transparent transmission will cause snapshot schema parsing to fail.
    const log = permissionRequestedLog({
      kind: "file_diff",
      filePath: "/workspace/a.ts",
      additions: 1,
      deletions: 0,
      structuredPatch: [],
    });
    const snapshot = runAll(log.events).projection.getSnapshot();
    const payload = snapshot.pendingInteractions[0]?.payload;
    expect(payload && "display" in payload).toBe(false);
    expect(conversationSnapshotSchema.safeParse(snapshot).success).toBe(true);
  });
});

// ── dwf real-time running state: engine events → session events → workflowRuns status key ──
// See docs/dynamic-workflow/presentation.md "The run state the pane draws" "workflowRuns shapes and bounds" "Final state authoritative patch".
describe("ProductProjection workflowRuns (dwf progress projection)", () => {
  const RUN_ID = "dwfrun-1";

  function progress(
    log: EventLog,
    eventType: string,
    payload: Record<string, unknown>,
    extra: Record<string, unknown> = {},
  ): SessionEvent {
    return log.push(SessionEventType.DynamicWorkflowRunProgress, {
      runId: RUN_ID,
      toolCallId: "tc-1",
      // sequence is the journal sequence (appendEvent is assigned monotonically starting from 0).
      sequence: (progressSequence[RUN_ID] = (progressSequence[RUN_ID] ?? -1) + 1),
      eventType,
      payload,
      ...extra,
    });
  }
  const progressSequence: Record<string, number> = {};

  function startedLog(caps: Record<string, unknown> = { maxConcurrency: 4 }): EventLog {
    progressSequence[RUN_ID] = -1;
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    progress(log, "run-started", { runId: RUN_ID, caps });
    return log;
  }

  function runsOf(log: EventLog) {
    return runAll(log.events).projection.getSnapshot().workflowRuns;
  }

  it("run-started creates entries: status running, usage reset to zero, snapshot passed strict schema", () => {
    const log = startedLog({ maxConcurrency: 2 });
    const snapshot = runAll(log.events).projection.getSnapshot();
    expect(snapshot.workflowRuns).toMatchObject({
      revision: 1,
      runs: [
        {
          runId: RUN_ID,
          toolCallId: "tc-1",
          status: "running",
          usage: { spentTokens: 0, nodesUsed: 0 },
          actors: [],
          nodes: [],
          lastEventSequence: 0,
        },
      ],
    });
    expect(conversationSnapshotSchema.safeParse(snapshot).success).toBe(true);
  });

  it("Node phase press (siteId, ordinal) upsert, no new entries will be added", () => {
    const log = startedLog();
    progress(log, "node-queued", {
      instance: { siteId: "ask#1", ordinal: 1 },
      kind: "ask",
      actor: { siteId: "actor#1", ordinal: 1 },
      actorSeq: 1,
    });
    progress(log, "node-dispatched", { instance: { siteId: "ask#1", ordinal: 1 } });
    progress(log, "node-repairing", {
      instance: { siteId: "ask#1", ordinal: 1 },
      attempt: 1,
      violations: [],
    });
    progress(log, "node-settled", { instance: { siteId: "ask#1", ordinal: 1 }, outcome: "ok" });

    const runs = runsOf(log);
    expect(runs?.runs[0]?.nodes).toEqual([
      {
        siteId: "ask#1",
        ordinal: 1,
        kind: "ask",
        phase: "settled",
        outcome: "ok",
        actorSiteId: "actor#1",
        actorOrdinal: 1,
      },
    ]);
  });

  it("cached hits only node-settled (no node-queued), so kind is defaulted and the entry is still established.", () => {
    const log = startedLog();
    progress(log, "node-settled", {
      instance: { siteId: "world-read#1", ordinal: 1 },
      outcome: "ok",
      cached: true,
    });
    expect(runsOf(log)?.runs[0]?.nodes).toEqual([
      { siteId: "world-read#1", ordinal: 1, phase: "settled", outcome: "ok", cached: true },
    ]);
  });

  it("actor-created creates an actor whose state is derived from its own node (three states: waiting / running / completed, decision 39)", () => {
    const log = startedLog();
    progress(
      log,
      "actor-created",
      { actor: { siteId: "actor#1", ordinal: 1 }, name: "planner" },
      { actorSessionId: "sess_dwf-1-actor.1" },
    );
    expect(runsOf(log)?.runs[0]?.actors).toEqual([
      {
        siteId: "actor#1",
        ordinal: 1,
        name: "planner",
        sessionId: "sess_dwf-1-actor.1",
        // There are no nodes yet and the run is not finalized → waiting ("No job has been sent yet"), which is not completed.
        status: "waiting",
      },
    ]);

    progress(log, "node-queued", {
      instance: { siteId: "ask#1", ordinal: 1 },
      kind: "ask",
      actor: { siteId: "actor#1", ordinal: 1 },
    });
    // dispatched means that the session is ready but the request has not yet been admitted (docs/dynamic-workflow/concurrency.md "Protocol state"): still waiting.
    progress(log, "node-dispatched", { instance: { siteId: "ask#1", ordinal: 1 } });
    expect(runsOf(log)?.runs[0]?.actors[0]?.status).toBe("waiting");
    // The model request is actually sent → running.
    progress(log, "node-executing", { instance: { siteId: "ask#1", ordinal: 1 } });
    expect(runsOf(log)?.runs[0]?.actors[0]?.status).toBe("running");

    progress(log, "node-settled", { instance: { siteId: "ask#1", ordinal: 1 }, outcome: "ok" });
    expect(runsOf(log)?.runs[0]?.actors[0]?.status).toBe("completed");
  });

  it("Usage: spentTokens directly takes the usage-updated payload, and nodesUsed is counted according to the first instance distribution.", () => {
    // docs/dynamic-workflow/authoring.md: The event comes with the total amount spent (no longer the remaining amount + derived fields),
    // Steps are counted by dispatching events (no more counting back from the upper limit - there is no upper limit). Repeated distribution of the same instance will not be counted repeatedly.
    const log = startedLog({ maxConcurrency: 4 });
    progress(log, "usage-updated", { spentTokens: 1_234 });
    progress(log, "node-dispatched", { instance: { siteId: "ask#1", ordinal: 1 } });
    progress(log, "node-dispatched", { instance: { siteId: "ask#1", ordinal: 1 } });
    progress(log, "node-dispatched", { instance: { siteId: "ask#2", ordinal: 1 } });
    expect(runsOf(log)?.runs[0]?.usage).toEqual({
      spentTokens: 1_234,
      nodesUsed: 2,
    });
  });

  /**
   * The final state event generates **workflowRun.updated`, and the settlement fact (status/error) of this run is released at once.
   *
   * Here we deliberately no longer assert that "the final state patch can be replaced by whole keys and can be closed even if all intermediate states are lost": after changing to key-level increment, the lost
   * The intermediate op is no longer supplemented by the next event - the self-healing gives way to the frame's seq continuity determination and snapshot resynchronization.
   * (If the fromSeq on the client side does not match, the entire copy will be retrieved). After all, the final state is still in this op, no one is missing.
   */
  it("run-settled produces a key-level increment of the run: the settlement fact is settled once", () => {
    const log = startedLog();
    progress(log, "node-settled", { instance: { siteId: "ask#1", ordinal: 1 }, outcome: "ok" });
    const settled = progress(log, "run-settled", {
      status: "errored",
      error: { code: "ReportCapExceeded", message: "report count exceeds the limit" },
    });

    const { projection, deltasPerEvent } = runAll(log.events);
    const terminalDeltas = deltasPerEvent[log.events.indexOf(settled)]!;
    expect(terminalDeltas).toHaveLength(1);
    const updated = terminalDeltas[0]!;
    expect(updated.op).toBe("workflowRun.updated");
    const op = updated as {
      op: "workflowRun.updated";
      runId: string;
      revision: number;
      run?: { status?: string; error?: string };
      nodes?: unknown[];
    };
    expect(op.runId).toBe(RUN_ID);
    expect(op.run).toMatchObject({ status: "errored", error: "report count exceeds the limit" });
    // The node is not moved at this step, so there is no node in this increment - the bytes on the line are proportional to the **change amount**.
    expect(op.nodes).toBeUndefined();
    expect(op.revision).toBe(projection.getSnapshot().workflowRuns?.revision);
    const run = projection.getSnapshot().workflowRuns?.runs[0];
    expect(run?.status).toBe("errored");
    expect(run?.nodes).toHaveLength(1);
  });

  it("resume: Same as runId. When run-started is recovered, the errors in the previous life will be cleared (in-process cancel→resume)", () => {
    // The run-started branch expands the old entries as they are: cancel → resume without restarting, run will be reproduced as running
    // But there is still a settlement error from the previous life - a running run while displaying the failure copy.
    const log = startedLog();
    progress(log, "run-settled", {
      status: "stopped",
      stopReason: "interrupted",
      error: { code: "Interrupted", message: "owning process exited" },
    });
    progress(log, "run-started", { runId: RUN_ID, caps: { maxConcurrency: 4 } });

    const runs = runsOf(log)?.runs ?? [];
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ runId: RUN_ID, status: "running" });
    expect(runs[0]?.error).toBeUndefined();
    expect(runs[0]?.resultPreview).toBeUndefined();
  });

  it("revision is monotonic, lastEventSequence increases with journal sequence", () => {
    const log = startedLog();
    progress(log, "node-queued", { instance: { siteId: "ask#1", ordinal: 1 }, kind: "ask" });
    progress(log, "node-dispatched", { instance: { siteId: "ask#1", ordinal: 1 } });
    const { snapshots } = runAll(log.events);
    const revisions = snapshots
      .map((snapshot) => snapshot.workflowRuns?.revision)
      .filter((revision): revision is number => revision !== undefined);
    expect(revisions).toEqual([1, 2, 3]);
    expect(snapshots.at(-1)?.workflowRuns?.runs[0]?.lastEventSequence).toBe(2);
  });

  it("The bounds of four arrays: nodes exceed the upper limit truncated and will no longer grow, and rejected instances are added to the counter.", () => {
    const rejected = 5;
    const log = startedLog();
    for (let ordinal = 1; ordinal <= WORKFLOW_RUNS_LIMITS.maxNodes + rejected; ordinal += 1) {
      progress(log, "node-queued", { instance: { siteId: "ask#1", ordinal }, kind: "ask" });
    }
    const run = runsOf(log)?.runs[0];
    expect(run?.nodes).toHaveLength(WORKFLOW_RUNS_LIMITS.maxNodes);
    expect(run?.truncated).toBe(true);
    // `truncated` can only say "something has not come in"; how many steps are missing depends on the counter, otherwise the number of steps on the page can be read
    // It will be smaller than the real number of steps, and no one can tell how much smaller it is.
    expect(run?.usage.nodesUnlisted).toBe(rejected);
    expect(run?.usage.nodesUnlistedSettled).toBeUndefined();
    // The only allowed step reading method for the reading surface = inside the table + outside the table.
    expect(workflowRunStepCounts(run!)).toEqual({
      total: WORKFLOW_RUNS_LIMITS.maxNodes + rejected,
      settled: 0,
    });
    // Instances already in the table can still continue to update their phases (only new instances will be rejected if they are out of bounds).
    progress(log, "node-dispatched", { instance: { siteId: "ask#1", ordinal: 1 } });
    expect(runsOf(log)?.runs[0]?.nodes[0]?.phase).toBe("dispatched");
    // The settlement of off-table instances must also be counted: it does not have a single node row and can only fall on the second counter.
    progress(log, "node-settled", {
      instance: { siteId: "ask#1", ordinal: WORKFLOW_RUNS_LIMITS.maxNodes + 1 },
      outcome: "ok",
    });
    const settledRun = runsOf(log)!.runs[0]!;
    expect(settledRun.usage.nodesUnlistedSettled).toBe(1);
    expect(workflowRunStepCounts(settledRun)).toEqual({
      total: WORKFLOW_RUNS_LIMITS.maxNodes + rejected,
      settled: 1,
    });
  });

  /**
   * An engine event → **One** The key level increment of this run, and only the node that has been driven.
   *
   * This is the acceptance point of the entire transformation: the old encoding will resend the entire table (16 nodes here), and the bytes on the line will therefore be the same as
   * State size is proportional to the size of the state rather than the amount of changes - O(N) bytes/event, O(N²)/run, node upper bound and wide fan-out
   * Instances of collision and loss are all downstream of this account.
   */
  it("An event is only initiated on the node, and other runs do not contain a single byte.", () => {
    const log = startedLog();
    for (let ordinal = 1; ordinal <= 16; ordinal += 1) {
      progress(log, "node-queued", { instance: { siteId: "ask#1", ordinal }, kind: "ask" });
    }
    // The second run: It has not changed in this step, so it should not appear in the increment.
    log.push(SessionEventType.DynamicWorkflowRunProgress, {
      runId: "dwfrun-other",
      sequence: 0,
      eventType: "run-started",
      payload: { runId: "dwfrun-other", caps: { maxConcurrency: 1 } },
    });
    const dispatched = progress(log, "node-dispatched", {
      instance: { siteId: "ask#1", ordinal: 7 },
    });

    const { deltasPerEvent, projection } = runAll(log.events);
    const deltas = deltasPerEvent[log.events.indexOf(dispatched)]!;
    expect(deltas).toHaveLength(1);
    const op = deltas[0] as {
      op: string;
      runId: string;
      nodes?: { siteId: string; ordinal: number; phase: string; kind?: string }[];
      run?: Record<string, unknown>;
      actors?: unknown[];
    };
    expect(op.op).toBe("workflowRun.updated");
    expect(op.runId).toBe(RUN_ID);
    expect(op.nodes).toEqual([{ siteId: "ask#1", ordinal: 7, kind: "ask", phase: "dispatched" }]);
    expect(op.actors).toBeUndefined();
    // The header only contains the real moved keys (water level and dispatch count), and does not include the entire table except nodes/actors.
    expect(Object.keys(op.run ?? {}).toSorted()).toEqual(["lastEventSequence", "usage"]);
    // After the incremental application is applied back, the authoritative state is still the product of the reduction itself (contract: byte-for-byte consistency).
    const authoritative = projection.getSnapshot().workflowRuns!;
    expect(authoritative.runs.map((run) => run.runId)).toEqual([RUN_ID, "dwfrun-other"]);
    expect(authoritative.runs[0]!.nodes).toHaveLength(16);
    expect(authoritative.runs[0]!.nodes[6]).toEqual({
      siteId: "ask#1",
      ordinal: 7,
      kind: "ask",
      phase: "dispatched",
    });
  });

  it("WorkflowRun.removed is issued when run is eliminated by the number boundary (only the producer is eliminated, and it must be said)", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    for (let index = 0; index <= WORKFLOW_RUNS_LIMITS.maxRuns; index += 1) {
      log.push(SessionEventType.DynamicWorkflowRunProgress, {
        runId: `dwfrun-${index}`,
        sequence: 0,
        eventType: "run-started",
        payload: { runId: `dwfrun-${index}`, caps: { maxConcurrency: 1 } },
      });
    }
    const { deltasPerEvent } = runAll(log.events);
    // The event in which run 9 is born simultaneously eliminates run 1: the first is eliminated, the second is born.
    const evicting = deltasPerEvent.at(-1)!;
    expect(evicting.map((delta) => delta.op)).toEqual([
      "workflowRun.removed",
      "workflowRun.updated",
    ]);
    expect((evicting[0] as { runId: string }).runId).toBe("dwfrun-0");
    expect((evicting[1] as { runId: string }).runId).toBe(`dwfrun-${WORKFLOW_RUNS_LIMITS.maxRuns}`);
  });

  it("runs ≤ 8 and eliminated by oldest", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    for (let index = 0; index < WORKFLOW_RUNS_LIMITS.maxRuns + 3; index += 1) {
      log.push(SessionEventType.DynamicWorkflowRunProgress, {
        runId: `dwfrun-${index}`,
        sequence: 0,
        eventType: "run-started",
        payload: { runId: `dwfrun-${index}`, caps: { maxConcurrency: 1 } },
      });
    }
    const runs = runAll(log.events).projection.getSnapshot().workflowRuns?.runs ?? [];
    expect(runs.map((run) => run.runId)).toEqual([
      "dwfrun-3",
      "dwfrun-4",
      "dwfrun-5",
      "dwfrun-6",
      "dwfrun-7",
      "dwfrun-8",
      "dwfrun-9",
      "dwfrun-10",
    ]);
  });

  it("Log and usage events are not included in the graph: they do not have site ids and only enter the event log.", () => {
    const log = startedLog();
    progress(log, "log", { message: "start" });
    const run = runsOf(log)?.runs[0];
    expect(run?.nodes).toEqual([]);
    expect(run?.actors).toEqual([]);
    // But it still raises lastEventSequence - the event log needs to know that something new is available.
    expect(run?.lastEventSequence).toBe(1);
  });

  // R-10: The final states of the two profiles must be consistent byte by byte, so none of the increments of workflowRuns can be filtered by the profile.
  // Removed (`profiles.ts` only filters row.delta). Desktop continuous and mobile phone replayable receive the same string of ops.
  it("Key level increments are not gated by delivery profile (documented deviation)", () => {
    const log = startedLog();
    const dispatched = progress(log, "node-dispatched", {
      instance: { siteId: "ask#1", ordinal: 1 },
    });
    const { deltasPerEvent } = runAll(log.events);
    const deltas = deltasPerEvent[log.events.indexOf(dispatched)]!;
    expect(deltas.some((delta) => delta.op === "workflowRun.updated")).toBe(true);
    for (const profile of Object.values(DELIVERY_PROFILES) as DeliveryProfile[]) {
      expect(filterConversationDeltasForProfile(deltas, profile)).toEqual(deltas);
    }
  });

  it("Repeated events of the same run are idempotent: the content remains unchanged and no delta is produced.", () => {
    const log = startedLog();
    progress(log, "node-settled", { instance: { siteId: "ask#1", ordinal: 1 }, outcome: "ok" });
    const { projection } = runAll(log.events);
    const before = projection.getSnapshot().workflowRuns?.revision;
    // Replay the same event (same sequence, same content).
    const replay = log.events.at(-1)!;
    expect(projection.applyEvent(replay)).toEqual([]);
    expect(projection.getSnapshot().workflowRuns?.revision).toBe(before);
  });

  // ── report event → reports[]（docs/dynamic-workflow/presentation.md「The run pane」)──
  // The data surface is all input to the Results area of ​​the details page; the Results area itself is pinned in the jsdom use case of packages/ui.

  it("report events are appended to reports[] in order: string as is, object as pretty JSON", () => {
    const log = startedLog();
    progress(log, "report", {
      instance: { siteId: "report#1", ordinal: 1 },
      item: "3 stale imports",
    });
    progress(log, "report", {
      instance: { siteId: "report#2", ordinal: 1 },
      item: { file: "a.ts", severity: "warn" },
    });

    const snapshot = runAll(log.events).projection.getSnapshot();
    expect(snapshot.workflowRuns?.runs[0]?.reports).toEqual([
      { siteId: "report#1", ordinal: 1, preview: "3 stale imports" },
      {
        siteId: "report#2",
        ordinal: 1,
        preview: '{\n  "file": "a.ts",\n  "severity": "warn"\n}',
      },
    ]);
    expect(conversationSnapshotSchema.safeParse(snapshot).success).toBe(true);
  });

  it("When there are zero reports, the reports key is completely absent (the entire Results area will not be rendered accordingly)", () => {
    const log = startedLog();
    progress(log, "node-queued", { instance: { siteId: "ask#1", ordinal: 1 }, kind: "ask" });
    expect(runsOf(log)?.runs[0]).not.toHaveProperty("reports");
  });

  /**
   * This item is the certificate for report and node classification: report has site identity, enters journal, and has its own RunEvent.
   * But it's not a step. The cost of mixing in nodes[] is observable - `settled/observed` of compact cards and mission islands
   * The number of steps read is nodes. A workflow that reports diligently will have an artificially high number of steps, and the status overlay will also light up one bar more.
   */
  it("report does not enter nodes[]/actors, nor does it move nodesUsed; but it raises lastEventSequence", () => {
    const log = startedLog({ maxConcurrency: 4 });
    progress(log, "node-queued", { instance: { siteId: "ask#1", ordinal: 1 }, kind: "ask" });
    progress(log, "node-dispatched", { instance: { siteId: "ask#1", ordinal: 1 } });
    progress(log, "report", { instance: { siteId: "report#1", ordinal: 1 }, item: "a finding" });

    const run = runsOf(log)?.runs[0];
    expect(run?.nodes.map((node) => node.siteId)).toEqual(["ask#1"]);
    expect(run?.actors).toEqual([]);
    expect(run?.usage.nodesUsed).toBe(1);
    expect(run?.reports).toHaveLength(1);
    // The event log needs to know that new content is available, so the water level rises as usual.
    expect(run?.lastEventSequence).toBe(3);
  });

  it("After failed settlement, reports are left as they are: retrieving half-finished products is the reason for report’s existence.", () => {
    const log = startedLog();
    progress(log, "report", { instance: { siteId: "report#1", ordinal: 1 }, item: "finding 1" });
    progress(log, "run-settled", {
      status: "errored",
      error: { code: "DriverError", message: "boom" },
    });

    const run = runsOf(log)?.runs[0];
    expect(run?.status).toBe("errored");
    expect(run?.reports).toEqual([{ siteId: "report#1", ordinal: 1, preview: "finding 1" }]);
  });

  it("Replay of the same report event (same sequence, same content) does not produce delta or duplicate entries", () => {
    const log = startedLog();
    progress(log, "report", { instance: { siteId: "report#1", ordinal: 1 }, item: "once" });
    const { projection } = runAll(log.events);
    const before = projection.getSnapshot().workflowRuns?.revision;

    expect(projection.applyEvent(log.events.at(-1)!)).toEqual([]);
    expect(projection.getSnapshot().workflowRuns?.revision).toBe(before);
    expect(projection.getSnapshot().workflowRuns?.runs[0]?.reports).toHaveLength(1);
  });

  /**
   * The deduplication key is an instance (siteId × ordinal), not an event sequence - every report call when the script replays
   * Run again. Therefore, a **new sequence** event with an existing instance only raises the water level, and never lists the same product twice.
   */
  it("New sequence with already seen instance key: water level rises, entries are not repeated", () => {
    const log = startedLog();
    progress(log, "report", { instance: { siteId: "report#1", ordinal: 1 }, item: "once" });
    progress(log, "report", { instance: { siteId: "report#1", ordinal: 1 }, item: "once" });

    const run = runsOf(log)?.runs[0];
    expect(run?.reports).toEqual([{ siteId: "report#1", ordinal: 1, preview: "once" }]);
    expect(run?.lastEventSequence).toBe(2);
  });

  it("reports reaches the upper limit of 64: new entries are rejected and truncated, existing entries are updated as usual", () => {
    const log = startedLog();
    for (let ordinal = 1; ordinal <= WORKFLOW_RUNS_LIMITS.maxReports + 3; ordinal += 1) {
      progress(log, "report", {
        instance: { siteId: "report#1", ordinal },
        item: `finding ${ordinal}`,
      });
    }
    const run = runsOf(log)?.runs[0];
    expect(run?.reports).toHaveLength(WORKFLOW_RUNS_LIMITS.maxReports);
    expect(run?.truncated).toBe(true);
    // Earlier entries are not squeezed out by later ones (elimination will make readers think that early discoveries are lost; the semantics of the boundary is to reject new ones).
    expect(run?.reports?.[0]?.preview).toBe("finding 1");

    // After hitting the boundary, the remaining keys are updated as usual: settlement and water levels are not affected.
    progress(log, "run-settled", { status: "completed" });
    const settled = runsOf(log)?.runs[0];
    expect(settled?.status).toBe("completed");
    expect(settled?.reports).toHaveLength(WORKFLOW_RUNS_LIMITS.maxReports);
  });

  it("If a single preview exceeds the bounds, it will be truncated (with an ellipsis), but it still passes strict schema.", () => {
    const log = startedLog();
    // Payload bounding has reduced a single string to 2048, so what really goes out of bounds is "objects with many keys are expanded into pretty JSON".
    const wide: Record<string, string> = {};
    for (let index = 0; index < 64; index += 1) wide[`key${index}`] = "x".repeat(64);
    progress(log, "report", { instance: { siteId: "report#1", ordinal: 1 }, item: wide });

    const snapshot = runAll(log.events).projection.getSnapshot();
    const preview = snapshot.workflowRuns?.runs[0]?.reports?.[0]?.preview ?? "";
    expect(preview.length).toBe(WORKFLOW_RUNS_LIMITS.maxReportPreviewLength);
    expect(preview.endsWith("…")).toBe(true);
    expect(conversationSnapshotSchema.safeParse(snapshot).success).toBe(true);
  });

  it("Missing instance report events are ignored (no unidentified entries are created), but the water level is still raised", () => {
    const log = startedLog();
    progress(log, "report", { item: "orphan" });
    const run = runsOf(log)?.runs[0];
    expect(run).not.toHaveProperty("reports");
    expect(run?.lastEventSequence).toBe(1);
  });
});

// Hub launches a saved workflow directly (docs/dynamic-workflow/launch.md): controlOnly launches the live projection of the wheel.
// TurnStarted(workflow_launch) → turnHeader/userInput double line origin=workflowLaunch + the same metadata,
// There is no assistant line; after TurnComplete is closed, the header changes to completed (controlOnly does not issue running/working hours).
describe("workflow-direct-launch launch wheel projection", () => {
  const workflowLaunch = {
    runId: "dwfrun-9",
    toolCallId: "launch-abc",
    name: "deep-research",
    scope: "global" as const,
    path: "/home/u/.pixcode/workflows/deep-research.ts",
    args: { topic: "adaptive concurrency" },
    description: "Deep-dive a topic",
  };

  function launchEvents(): SessionEvent[] {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      {
        turnNumber: 1,
        input: 'Started the saved workflow "deep-research" (global) as run dwfrun-9.',
        messageId: "message-launch-1",
        executionKind: "controlOnly",
        inputSource: "workflow_launch",
        workflowLaunch,
      },
      { turnId: "turn-launch" },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "", tokenCount: 0, toolCallCount: 0, duration: 0, resultType: "success" },
      { turnId: "turn-launch" },
    );
    return log.events;
  }

  it("Double lines origin=workflowLaunch with startup metadata, no assistant line", () => {
    const snapshot = runAll(launchEvents()).projection.getSnapshot();
    expect(() => conversationSnapshotSchema.parse(snapshot)).not.toThrow();

    const rows = snapshot.rows.window;
    expect(rows.map((row) => row.kind)).toEqual(["turnHeader", "userInput"]);

    const header = rows.find((row) => row.kind === "turnHeader");
    expect(header).toMatchObject({
      origin: "workflowLaunch",
      executionKind: "controlOnly",
      state: "completedSuccess",
      workflowLaunch,
    });

    const userInput = rows.find((row) => row.kind === "userInput");
    expect(userInput).toMatchObject({
      origin: "workflowLaunch",
      text: 'Started the saved workflow "deep-research" (global) as run dwfrun-9.',
      workflowLaunch,
    });

    // controlOnly: No running / activeWorks remains (the old UI will mistakenly display 0ms as "Worked for 1 second").
    expect(snapshot.control.activeWorks).toEqual([]);
  });

  it("Start the round closing to let the session leave the draft: phase into the final state, and the sessions-index summary will no longer be discarded as a draft", () => {
    // 2026-09-14 Actual machine: There is only one controlOnly startup wheel, the live projection is always draft, and the task-index syncer discards draft
    // Summary, the sidebar will not appear until it is restarted (the store seed gives the final state phase). Hot and cold must be of the same shape.
    const events = launchEvents();
    const { projection } = runAll(events.slice(0, 2));
    expect(projection.getSnapshot().control.phase).toBe("draft");
    projection.applyEvent(events[2]!);
    const control = projection.getSnapshot().control;
    expect(control.phase).toBe("completedSuccess");
    expect(control.sessionEnded).toBe(true);
    expect(control.canStop).toBe(false);
    expect(control.activeWorks).toEqual([]);
  });

  it("controlOnly rounds on non-draft sessions still do not touch session control", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "hi" }, { turnId: "turn-1" });
    log.push(
      SessionEventType.TurnComplete,
      { response: "", tokenCount: 0, toolCallCount: 0, duration: 5, resultType: "cancelled" },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 2, input: "/goal x", executionKind: "controlOnly" },
      { turnId: "turn-2" },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "", tokenCount: 0, toolCallCount: 0, duration: 0, resultType: "success" },
      { turnId: "turn-2" },
    );
    const snapshot = runAll(log.events).projection.getSnapshot();
    // The interrupt final state of the previous round is retained, and the success of the control round does not overwrite it.
    expect(snapshot.control.phase).toBe("completedInterrupted");
  });
});

// docs/dynamic-workflow/transcript-and-notifications.md: epilogueStart on TurnStarted falls as is
// userInput line; when absent there is no such key on the line (the old transcription remains verbatim).
describe("epilogueStart for userInput line (hot path)", () => {
  it("Transparent transmission TurnStarted.epilogueStart; key is not written when absent", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "Summarize\n\n---\nStandard", epilogueStart: 9 },
      { turnId: "turn-1" },
    );
    log.push(SessionEventType.TurnStarted, { turnNumber: 2, input: "plain" }, { turnId: "turn-2" });
    const { projection } = runAll(log.events);
    const rows = projection.getSnapshot().rows.window.filter((row) => row.kind === "userInput");
    expect(rows[0]).toMatchObject({ text: "Summarize\n\n---\nStandard", epilogueStart: 9 });
    expect(rows[1]).not.toHaveProperty("epilogueStart");
  });
});
