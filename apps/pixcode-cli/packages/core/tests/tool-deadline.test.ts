import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SessionEventType,
  createRootTraceContext,
  createSessionId,
  createToolCallId,
  createTurnId,
  getCurrentModelInvocationContext,
  runWithModelInvocationContext,
  type Model,
  type ModelNetworkStatusEvent,
  type ModelStatusSink,
  type SessionEvent,
} from "@pixcode/contracts";
import { PermissionService, defaultPermissionConfig } from "../src/permission/service.js";
import { createToolExecutor } from "../src/tool/executor.js";
import { ToolDeadline, observeToolAdmissionClock } from "../src/tool/executor/timeout.js";
import { createToolRegistry } from "../src/tool/registry.js";
import type { ToolEntry, ToolExecutionContext } from "../src/tool/types.js";

// docs/dynamic-workflow/concurrency.md "Tool-side requests": The time for model requests inside the tool to be queued in front of the admission gate
// The tool timeout is not counted - the timeout is for "the provider is down", not "our own queue leader".

afterEach(() => {
  vi.useRealTimers();
});

describe("ToolDeadline", () => {
  it("There is no timeout during the pause period, and the remaining time after resumption is conserved. queuedMs is the cumulative queuing time.", () => {
    vi.useFakeTimers();
    const deadline = new ToolDeadline(1000);
    let expired = false;
    deadline.start(() => {
      expired = true;
    });
    vi.advanceTimersByTime(300);
    deadline.pause();
    vi.advanceTimersByTime(5000);
    expect(expired).toBe(false);
    deadline.resume();
    expect(deadline.queuedMs).toBe(5000);
    vi.advanceTimersByTime(650);
    expect(expired).toBe(false);
    vi.advanceTimersByTime(60);
    expect(expired).toBe(true);
  });

  it("Multiple requests concurrently access the union: the count is reset to zero before continuing; the pause before start also takes effect", () => {
    vi.useFakeTimers();
    const deadline = new ToolDeadline(100);
    let expired = false;
    deadline.pause();
    deadline.start(() => {
      expired = true;
    });
    deadline.pause();
    vi.advanceTimersByTime(1000);
    deadline.resume();
    vi.advanceTimersByTime(1000);
    expect(expired).toBe(false);
    deadline.resume();
    vi.advanceTimersByTime(99);
    expect(expired).toBe(false);
    vi.advanceTimersByTime(2);
    expect(expired).toBe(true);
    expect(deadline.queuedMs).toBe(2000);
  });

  it("Tools without timeout: only accumulate queuing time, never expire; no longer triggered after clear", () => {
    vi.useFakeTimers();
    const untimed = new ToolDeadline(undefined);
    let expired = false;
    untimed.start(() => {
      expired = true;
    });
    untimed.pause();
    vi.advanceTimersByTime(10_000);
    untimed.resume();
    expect(expired).toBe(false);
    expect(untimed.queuedMs).toBe(10_000);

    const cleared = new ToolDeadline(50);
    cleared.start(() => {
      expired = true;
    });
    cleared.clear();
    vi.advanceTimersByTime(100);
    expect(expired).toBe(false);
  });

  it("observeToolAdmissionClock only recognizes queued / admitted of this toolCallId", () => {
    vi.useFakeTimers();
    const deadline = new ToolDeadline(100);
    let expired = false;
    deadline.start(() => {
      expired = true;
    });
    const status = (type: string, toolCallId: string): SessionEvent =>
      ({
        type: SessionEventType.ModelNetworkStatus,
        payload: { type, toolCallId },
      }) as unknown as SessionEvent;
    observeToolAdmissionClock(status("model_request_queued", "other"), "mine", deadline);
    vi.advanceTimersByTime(60);
    observeToolAdmissionClock(status("model_request_queued", "mine"), "mine", deadline);
    vi.advanceTimersByTime(1000);
    expect(expired).toBe(false);
    observeToolAdmissionClock(status("model_request_admitted", "mine"), "mine", deadline);
    vi.advanceTimersByTime(45);
    expect(expired).toBe(true);
    // Non-state events do not move the clock.
    observeToolAdmissionClock(
      { type: SessionEventType.ToolCallStarted, payload: {} } as unknown as SessionEvent,
      "mine",
      deadline,
    );
  });
});

describe("tool executor pauses the deadline while a tool-side request is queued", () => {
  function slowEntry(input: {
    name: string;
    timeoutMs: number;
    run: (context: ToolExecutionContext) => Promise<void>;
  }): ToolEntry {
    return {
      capability: "test",
      metadata: {
        name: input.name,
        description: "test tool",
        readOnly: true,
        destructive: false,
        concurrentSafe: true,
        timeoutMs: input.timeoutMs,
        maxOutputBytes: 1000,
        sideEffectScope: "none",
        riskLevel: "low",
        needsApproval: false,
      },
      handler: async (_input: unknown, context: ToolExecutionContext) => {
        await input.run(context);
        return { ok: true };
      },
      inputSchema: { type: "object", properties: {} },
      outputSchema: { type: "object", properties: { ok: { type: "boolean" } } },
    } as unknown as ToolEntry;
  }

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  async function run(entry: ToolEntry, emitted: SessionEvent[] = []) {
    const sessionId = createSessionId("deadline-exec");
    const turnId = createTurnId("deadline-exec");
    const traceContext = createRootTraceContext({ sessionId, turnId });
    const registry = createToolRegistry();
    registry.register(entry);
    const executor = createToolExecutor({
      emitEvent: async (event) => {
        emitted.push(event);
      },
      permissionService: new PermissionService(defaultPermissionConfig),
      registry,
      sessionId,
      turnId,
      traceContext,
    });
    return executor.execute(
      { id: createToolCallId("deadline-call"), input: {}, name: entry.metadata.name },
      { traceContext },
    );
  }

  const statusEvent = (
    context: ToolExecutionContext,
    type: string,
    extra: Record<string, unknown> = {},
  ): SessionEvent =>
    ({
      id: `evt-${type}`,
      sessionId: context.sessionId,
      turnId: context.turnId,
      type: SessionEventType.ModelNetworkStatus,
      timestamp: new Date(),
      traceId: context.traceId,
      sequenceNumber: 0,
      payload: { type, toolCallId: context.toolCallId, ...extra },
    }) as unknown as SessionEvent;

  it("A tool that queues for 120ms still succeeds under a 60ms timeout: the queue is not timed and events are transparently transmitted as usual", async () => {
    const emitted: SessionEvent[] = [];
    const entry = slowEntry({
      name: "QueuedTool",
      timeoutMs: 60,
      run: async (context) => {
        await context.emitEvent!(statusEvent(context, "model_request_queued"));
        await sleep(120);
        await context.emitEvent!(statusEvent(context, "model_request_admitted", { queuedMs: 120 }));
        await sleep(20);
      },
    });
    const result = await run(entry, emitted);
    expect(result.success).toBe(true);
    expect(
      emitted.filter((event) => event.type === SessionEventType.ModelNetworkStatus),
    ).toHaveLength(2);
  });

  it("The same 120ms without queuing (no queued events) → timeout", async () => {
    const entry = slowEntry({
      name: "SlowTool",
      timeoutMs: 60,
      run: async () => {
        await sleep(120);
      },
    });
    const result = await run(entry);
    expect(result.success).toBe(false);
    expect(result.error?.message).toContain("timed out after 60ms");
  });

  it("The queued event called by other tools does not pause the clock of this call.", async () => {
    const entry = slowEntry({
      name: "OtherQueuedTool",
      timeoutMs: 60,
      run: async (context) => {
        await context.emitEvent!({
          ...statusEvent(context, "model_request_queued"),
          payload: { type: "model_request_queued", toolCallId: "someone-else" },
        } as SessionEvent);
        await sleep(120);
      },
    });
    const result = await run(entry);
    expect(result.success).toBe(false);
    expect(result.error?.message).toContain("timed out after 60ms");
  });
});

// Decision 48: The context.model passed by the executor to the handler has its own default session event exit. Call site (such as WebFetch processing)
// Even without setting statusSink, your queue can be seen by deadline and driver; the calling point has set its own reservation.
describe("tool executor gives tool-side model calls a default status sink", () => {
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  /** Fake model: Each time generateText goes "queuing for 120ms → released → completed", the event is sent to the statusSink of the current calling context. */
  function queueingModel(): Model {
    const publish = async (event: Record<string, unknown>) => {
      const sink = getCurrentModelInvocationContext()?.statusSink;
      const metadata = getCurrentModelInvocationContext()?.metadata ?? {};
      await sink?.publish({
        toolCallId: metadata.toolCallId,
        ...event,
      } as unknown as ModelNetworkStatusEvent);
    };
    const model = {
      providerId: "fake",
      modelId: "fake-model",
      displayName: "fake",
      properties: {},
      optionSpecs: { maxOutputTokens: { max: 1000 } },
      options: {},
      bind: () => model,
      generateText: async () => {
        await publish({ type: "model_request_queued" });
        await sleep(120);
        await publish({ type: "model_request_admitted", queuedMs: 120 });
        await sleep(20);
        await publish({ type: "model_request_completed", durationMs: 20 });
        return { text: "ok", toolCalls: [], usage: {}, finishReason: "stop" };
      },
      streamText: () => {
        throw new Error("not used");
      },
    };
    return model as unknown as Model;
  }

  function fetchLikeEntry(input: {
    name: string;
    timeoutMs: number;
    statusSink?: ModelStatusSink;
  }): ToolEntry {
    return {
      capability: "test",
      metadata: {
        name: input.name,
        description: "test tool",
        readOnly: true,
        destructive: false,
        concurrentSafe: true,
        timeoutMs: input.timeoutMs,
        maxOutputBytes: 1000,
        sideEffectScope: "none",
        riskLevel: "low",
        needsApproval: false,
      },
      // The same shape as webfetch-processing.ts: only "Why adjust" is set, and statusSink is not set.
      handler: async (_input: unknown, context: ToolExecutionContext) => {
        const result = await runWithModelInvocationContext(
          {
            metadata: { querySource: "web_fetch_processing", toolCallId: context.toolCallId },
            ...(input.statusSink === undefined ? {} : { statusSink: input.statusSink }),
          },
          () => context.model!.generateText({ messages: [], tools: [], options: {} }),
        );
        return { ok: result.text === "ok" };
      },
      inputSchema: { type: "object", properties: {} },
      outputSchema: { type: "object", properties: { ok: { type: "boolean" } } },
    } as unknown as ToolEntry;
  }

  async function run(entry: ToolEntry, emitted: SessionEvent[]) {
    const sessionId = createSessionId("sink-exec");
    const turnId = createTurnId("sink-exec");
    const traceContext = createRootTraceContext({ sessionId, turnId });
    const registry = createToolRegistry();
    registry.register(entry);
    const executor = createToolExecutor({
      emitEvent: async (event) => {
        emitted.push(event);
      },
      model: queueingModel(),
      permissionService: new PermissionService(defaultPermissionConfig),
      registry,
      sessionId,
      turnId,
      traceContext,
    });
    return executor.execute(
      { id: createToolCallId("sink-call"), input: {}, name: entry.metadata.name },
      { traceContext },
    );
  }

  it("The call point does not set a statusSink: the queued event enters the session with this toolCallId, and the tool with a 60ms timeout is queued for 120ms and still succeeds", async () => {
    const emitted: SessionEvent[] = [];
    const result = await run(fetchLikeEntry({ name: "FetchLike", timeoutMs: 60 }), emitted);
    expect(result.success).toBe(true);
    const statuses = emitted.filter((event) => event.type === SessionEventType.ModelNetworkStatus);
    expect(statuses.map((event) => (event.payload as { type: string }).type)).toEqual([
      "model_request_queued",
      "model_request_admitted",
      "model_request_completed",
    ]);
    for (const event of statuses) {
      expect((event.payload as { toolCallId?: string }).toolCallId).toBe(
        createToolCallId("sink-call"),
      );
      expect(event.sessionId).toBe(createSessionId("sink-exec"));
    }
  });

  it("The call point has its own statusSink: the default outlet does not override it, and events only go to the sink of the call point.", async () => {
    const emitted: SessionEvent[] = [];
    const own: ModelNetworkStatusEvent[] = [];
    const result = await run(
      fetchLikeEntry({
        name: "OwnSink",
        timeoutMs: 1000,
        statusSink: {
          publish: async (event) => {
            own.push(event);
          },
        },
      }),
      emitted,
    );
    expect(result.success).toBe(true);
    expect(own.map((event) => event.type)).toEqual([
      "model_request_queued",
      "model_request_admitted",
      "model_request_completed",
    ]);
    expect(emitted.filter((event) => event.type === SessionEventType.ModelNetworkStatus)).toEqual(
      [],
    );
  });
});
