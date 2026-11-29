import { it, expect, afterEach } from "vitest";
import { LocalTtftRecorder } from "../src/pixcode-protocol-v4/local-ttft/contract.js";
// The CLI test portal only scans tests/; this is where the module public contract test cases are executed.
import "../src/pixcode-protocol-v4/local-ttft/contract.test.js";

const recorders: LocalTtftRecorder[] = [];
function createRecorder(...args: ConstructorParameters<typeof LocalTtftRecorder>) {
  const recorder = new LocalTtftRecorder(...args);
  recorders.push(recorder);
  return recorder;
}
afterEach(() => {
  for (const recorder of recorders) recorder.clear();
  recorders.length = 0;
});

it("Local diagnostics keep checkpoints of received commands before admission wait", () => {
  const facts: unknown[] = [];
  const recorder = createRecorder(
    () => 100,
    undefined,
    (fact) => facts.push(fact),
  );
  recorder.receive(
    {
      commandId: "input",
      clientId: "client",
      sessionId: "session",
      type: "sendText",
      payload: {},
      issuedAt: 90,
      ttft: { version: 1, observationId: "e0b15fc2-3a50-4d73-854d-61fa148cbfd0", localOnly: true },
    },
    false,
  );
  expect(facts).toEqual([
    expect.objectContaining({
      commandId: "input",
      receivedAt: 100,
      localOnly: true,
    }),
  ]);
  expect(facts[0]).not.toHaveProperty("admittedAt");
});

it("The execution boundary edge TurnStarted carries the original clock, and the preceding hooks are not counted as queued.", () => {
  let now = 100;
  const recorder = createRecorder(() => now);
  recorder.receive(
    {
      commandId: "input",
      clientId: "client",
      sessionId: "session",
      type: "sendText",
      payload: {},
      issuedAt: 100,
      ttft: { version: 1, observationId: "e0b15fc2-3a50-4d73-854d-61fa148cbfd0" },
    },
    false,
  );
  now = 110;
  recorder.admitted("input");
  now = 250;
  recorder.fact(
    {
      version: 1,
      eventId: "event",
      eventSeq: 1,
      occurredAt: 250,
      kind: "turn.started",
      sessionId: "session",
      sourceCommandId: "input",
      turnId: "turn",
    },
    120,
  );
  expect(recorder.forSession("session")?.executionAt).toBe(120);
});

it("Non-retryable final failures are not disguised as retries occurring", () => {
  const recorder = createRecorder(() => 100);
  recorder.receive(
    {
      commandId: "input",
      clientId: "client",
      sessionId: "session",
      type: "sendText",
      payload: {},
      issuedAt: 100,
      ttft: { version: 1, observationId: "e0b15fc2-3a50-4d73-854d-61fa148cbfd0" },
    },
    false,
  );
  const base = {
    version: 1 as const,
    eventId: "event",
    eventSeq: 1,
    occurredAt: 100,
    sessionId: "session",
    sourceCommandId: "input",
    turnId: "turn",
  };
  recorder.fact({ ...base, kind: "turn.started" }, 100);
  const request = {
    ...base,
    kind: "model.request.status" as const,
    querySource: "main_turn",
    requestId: "req",
    providerId: "p",
    modelId: "m",
    transport: "sse",
    attempt: 1,
    maxAttempts: 1,
  };
  recorder.fact({ ...request, status: "model_request_started" });
  recorder.fact({
    ...request,
    status: "model_request_failed",
    retryable: false,
    reason: "unauthorized",
  });
  expect(recorder.forSession("session")?.excluded).toBeUndefined();
  recorder.output("session", "turn", "text");
  expect(recorder.forSession("session")?.outputAt).toBeUndefined();
  recorder.fact({ ...base, kind: "turn.terminal", status: "failed" });
  expect(recorder.forSession("session")?.terminal).toBe("failed");
});

it("Queuing will not preempt input during execution. Retry attempt continues the original starting point and accepts the second output.", () => {
  let now = 100;
  const recorder = createRecorder(() => now);
  const envelope = (id: string) => ({
    commandId: id,
    clientId: "client",
    sessionId: "session",
    type: "sendText" as const,
    payload: {},
    issuedAt: now,
    ttft: { version: 1 as const, observationId: "e0b15fc2-3a50-4d73-854d-61fa148cbfd0" },
  });
  recorder.receive(envelope("input"), false);
  recorder.admitted("input");
  const base = {
    version: 1 as const,
    eventId: "start",
    eventSeq: 1,
    occurredAt: now,
    sessionId: "session",
    sourceCommandId: "input",
    turnId: "turn",
  };
  recorder.fact({ ...base, kind: "turn.started" }, 110);
  recorder.receive(envelope("queued"), true);
  expect(recorder.forSession("session")?.commandId).toBe("input");
  const request = {
    ...base,
    kind: "model.request.status" as const,
    querySource: "main_turn",
    requestId: "req1",
    providerId: "p",
    modelId: "m",
    transport: "sse",
    attempt: 1,
    maxAttempts: 2,
  };
  now = 120;
  recorder.fact({ ...request, status: "model_request_started" });
  now = 150;
  recorder.fact({
    ...request,
    status: "model_request_failed",
    reason: "rate_limit",
    retryable: true,
  });
  recorder.fact({
    ...request,
    status: "model_retry_scheduled",
    delayMs: 50,
    nextAttempt: 2,
    reason: "rate_limit",
  });
  now = 200;
  recorder.fact({ ...request, requestId: "req2", attempt: 2, status: "model_request_started" });
  now = 250;
  recorder.output("session", "turn", "text");
  expect(recorder.forSession("session")).toMatchObject({
    commandId: "input",
    requestAt: 120,
    outputAt: 250,
  });
  expect(recorder.forSession("session")?.excluded).toBeUndefined();
  expect(
    recorder.forSession("session")?.details?.filter((detail) => detail.stage === "attempt"),
  ).toMatchObject([
    { requestId: "req1", start: 120, end: 150, outcome: "failed" },
    { requestId: "req2", start: 200, end: 250, outcome: "first_output" },
  ]);
});

it("In the preparation phase, the subscription only observes the original input. In the repetition phase, independent intervals are retained and the subscription is unsubscribed after the end.", async () => {
  const { beginLocalTurnPreparation } = await import("@pixcode/contracts");
  const recorder = createRecorder();
  recorder.receive(
    {
      commandId: "prep-input",
      clientId: "c",
      sessionId: "s",
      type: "sendText",
      payload: {},
      issuedAt: 0,
      ttft: { version: 1, observationId: "e0b15fc2-3a50-4d73-854d-61fa148cbfd0" },
    },
    false,
  );
  const trace = { queryId: "prep-input", sessionId: "s", turnId: "t" };
  const context = beginLocalTurnPreparation(trace, "context");
  const hooks = beginLocalTurnPreparation(trace, "hooks");
  hooks();
  context();
  beginLocalTurnPreparation({ ...trace, queryId: "other-input" }, "hooks")();
  const facts = recorder.forSession("s");
  expect(facts?.details?.map((item) => item.stage)).toEqual(["context", "hooks"]);
  expect(facts?.details?.every((item) => item.end !== undefined)).toBe(true);
  expect(new Set(facts?.details?.map((item) => item.id)).size).toBe(2);
  recorder.clear();
  expect(() => beginLocalTurnPreparation(trace, "hooks")()).not.toThrow();
});

it("Immediately guides independent classification, and the compressed model does not remember user output", async () => {
  const { SessionEventType, createSessionEvent, createSessionId, createTurnId } =
    await import("@pixcode/contracts");
  const sessionId = createSessionId();
  const turnId = createTurnId();
  const recorder = createRecorder(() => 100);
  const envelope = (commandId: string) => ({
    commandId,
    clientId: "c",
    sessionId,
    type: "sendText" as const,
    payload: {},
    issuedAt: 0,
    ttft: { version: 1 as const, observationId: "e0b15fc2-3a50-4d73-854d-61fa148cbfd0" },
  });
  recorder.receive(envelope("main"), false);
  const base = {
    version: 1 as const,
    eventId: "e",
    eventSeq: 1,
    occurredAt: 100,
    sessionId,
    turnId,
    sourceCommandId: "main",
  };
  recorder.fact({ ...base, kind: "turn.started" }, 100);
  const request = {
    ...base,
    kind: "model.request.status" as const,
    requestId: "req",
    providerId: "p",
    modelId: "m",
    transport: "sse",
    attempt: 1,
    maxAttempts: 2,
  };
  recorder.fact({ ...request, querySource: "main_turn", status: "model_request_started" });
  recorder.fact({
    ...request,
    requestId: "compact",
    querySource: "compact",
    status: "model_request_started",
  });
  recorder.output(sessionId, turnId, "text");
  expect(recorder.forSession(sessionId)?.outputAt).toBeUndefined();
  recorder.receive(envelope("guide"), true);
  recorder.event(
    sessionId,
    createSessionEvent(
      SessionEventType.TurnSteerQueued,
      sessionId,
      { inputId: "guide", pendingInputId: "queue_guide", delivery: "guide" },
      { turnId },
    ),
  );
  recorder.event(
    sessionId,
    createSessionEvent(
      SessionEventType.TurnSteerDrained,
      sessionId,
      {
        pendingInputIds: ["queue_guide"],
        drainedInputs: [{ pendingInputId: "queue_guide", delivery: "guide" }],
      },
      { turnId },
    ),
  );
  expect(recorder.forSession(sessionId, "guide")?.sendMode).toBe("guided");
  expect(recorder.forSession(sessionId, "guide")?.outputAt).toBeUndefined();
  recorder.clear();
});

it("When the segment budget is full, the main request and output are still recorded, and truncation is clearly marked.", async () => {
  const { beginLocalTurnPreparation } = await import("@pixcode/contracts");
  const recorder = createRecorder();
  recorder.receive(
    {
      commandId: "bounded",
      clientId: "c",
      sessionId: "s",
      type: "sendText",
      payload: {},
      issuedAt: Date.now(),
      ttft: { version: 1, observationId: "e0b15fc2-3a50-4d73-854d-61fa148cbfd0" },
    },
    false,
  );
  for (let i = 0; i < 70; i++)
    beginLocalTurnPreparation({ queryId: "bounded", sessionId: "s", turnId: "t" }, "hooks")();
  recorder.fact({
    version: 1,
    eventId: "model",
    eventSeq: 1,
    occurredAt: Date.now(),
    sessionId: "s",
    sourceCommandId: "bounded",
    turnId: "t",
    kind: "model.request.status",
    querySource: "main_turn",
    requestId: "request",
    providerId: "p",
    modelId: "m",
    transport: "sse",
    attempt: 1,
    maxAttempts: 1,
    status: "model_request_started",
  });
  recorder.output("s", "t", "text");
  expect(recorder.forSession("s")?.details).toHaveLength(64);
  expect(recorder.forSession("s")).toMatchObject({ truncated: true, outputKind: "text" });
  expect(recorder.forSession("s")?.outputAt).toBeDefined();
});
