import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ModelErrorCode,
  ModelFailureReason,
  type Logger,
  type ModelNetworkStatusEvent,
  type ModelRequestTarget,
  type ModelRequestAdmission,
  type ModelRequestAdmissionTicket,
  type ModelStreamEvent,
} from "@pixcode/contracts";
import type { AiSdkModelRuntime } from "../src/model/runner-runtime.js";
import { readAdmissionRetryCooldownMs } from "../src/model/request-admission.js";
import {
  applyAdmissionRetryCooldown,
  retryDelayWithAdmissionCooldown,
} from "../src/model/runner-retry.js";
import { executeAdapterGenerateText, executeAdapterStreamText } from "./test-adapter-model.js";

/** The old adapter directly returns AsyncIterableIterator; the fixture returns AsyncIterable, here its iterator is taken to drive step by step. */
function iterateAdapterStream(
  ...args: Parameters<typeof executeAdapterStreamText>
): AsyncIterator<Awaited<ReturnType<typeof executeAdapterStreamText>> extends AsyncIterable<infer T> ? T : never> {
  return executeAdapterStreamText(...args)[Symbol.asyncIterator]();
}
import {
  TestAiSdkModelAdapter as AiSdkModelAdapter,
  TestProviderConfigFixture,
} from "./test-provider-config.js";

// docs/dynamic-workflow/concurrency.md "One ticket per request attempt": The runner acquires before issuing each attempt and releases at the end;
// The ticket is a state event sink specific to this attempt; tickets are not held during the backoff sleep.

interface FakeTicket {
  events: ModelNetworkStatusEvent[];
  releases: number;
  releasedAt?: number;
}

interface FakeAdmission extends ModelRequestAdmission {
  acquires: Array<{ at: number; model: ModelRequestTarget; signal?: AbortSignal }>;
  tickets: FakeTicket[];
  log: string[];
}

function fakeAdmission(options: { blockForever?: boolean } = {}): FakeAdmission {
  const admission: FakeAdmission = {
    acquires: [],
    tickets: [],
    log: [],
    acquire({ model, signal }) {
      admission.acquires.push({ at: Date.now(), model, ...(signal ? { signal } : {}) });
      admission.log.push(`acquire#${admission.acquires.length}`);
      if (options.blockForever) {
        return new Promise<ModelRequestAdmissionTicket>((_resolve, reject) => {
          if (signal?.aborted) {
            reject(signal.reason);
            return;
          }
          signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
        });
      }
      const record: FakeTicket = { events: [], releases: 0 };
      admission.tickets.push(record);
      const index = admission.tickets.length;
      const ticket: ModelRequestAdmissionTicket = {
        publish(event) {
          record.events.push(event);
        },
        release() {
          record.releases += 1;
          record.releasedAt = Date.now();
          admission.log.push(`release#${index}`);
        },
      };
      return Promise.resolve(ticket);
    },
  };
  return admission;
}

function registry(): TestProviderConfigFixture {
  return new TestProviderConfigFixture({
    providers: {
      test: {
        kind: "custom",
        createLanguageModel: (modelId) => ({ modelId }) as never,
      },
    },
  });
}

function usage(inputTokens: number, outputTokens: number) {
  return {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    inputTokenDetails: { noCacheTokens: inputTokens, cacheReadTokens: undefined, cacheWriteTokens: undefined },
    outputTokenDetails: { textTokens: outputTokens, reasoningTokens: undefined },
  };
}

function apiError(
  message: string,
  options: { isRetryable: boolean; responseHeaders?: Record<string, string>; statusCode: number },
): Error {
  return Object.assign(new Error(message), {
    isRetryable: options.isRetryable,
    responseHeaders: options.responseHeaders,
    statusCode: options.statusCode,
  });
}

async function* stream(chunks: unknown[]) {
  for (const chunk of chunks) yield chunk;
}

async function* failingStream(error: unknown) {
  throw error;
}

const okChunks = () => [
  { type: "start" },
  { type: "text-start", id: "t" },
  { type: "text-delta", id: "t", text: "hello" },
  { type: "text-end", id: "t" },
  { type: "finish", finishReason: "stop", totalUsage: usage(1, 1) },
];

describe("runner request admission (generate)", () => {
  it("acquires once per attempt, forwards exactly that attempt's events, releases before the backoff sleep", async () => {
    const admission = fakeAdmission();
    const events: ModelNetworkStatusEvent[] = [];
    let attempts = 0;
    const runtime: AiSdkModelRuntime = {
      async generateText() {
        attempts += 1;
        admission.log.push(`generate#${attempts}`);
        if (attempts === 1) {
          // Without Retry-After: Let the local backoff (backoffMs) take effect so that you can "release before sleep".
          throw apiError("rate limited", { isRetryable: true, statusCode: 429 });
        }
        return { text: "ok", finishReason: "stop", usage: usage(1, 1), totalUsage: usage(1, 1) } as never;
      },
      streamText() {
        throw new Error("not used");
      },
    };
    const backoffMs = 80;
    const adapter = new AiSdkModelAdapter({
      registry: registry(),
      retry: { baseDelayMs: backoffMs, jitter: false, maxAttempts: 2, maxDelayMs: backoffMs },
      runtime,
    });

    const result = await executeAdapterGenerateText(adapter, {
      providerId: "test" as never,
      modelId: "model-a" as never,
      messages: [{ role: "user", content: "Ping" }],
      modelRequestAdmission: admission,
      statusSink: { publish: (event) => void events.push(event) },
    });

    expect(result.text).toBe("ok");
    expect(admission.acquires).toHaveLength(2);
    expect(String(admission.acquires[0]!.model.modelId)).toBe("model-a");
    expect(admission.log).toEqual(["acquire#1", "generate#1", "release#1", "acquire#2", "generate#2", "release#2"]);
    expect(admission.tickets.map((ticket) => ticket.releases)).toEqual([1, 1]);
    expect(admission.tickets[0]!.events.map((event) => event.type)).toEqual([
      "model_request_started",
      "model_request_failed",
      "model_retry_scheduled",
    ]);
    expect(admission.tickets[1]!.events.map((event) => event.type)).toEqual([
      "model_request_started",
      "model_request_completed",
    ]);
    // No tickets are held during the backoff period: there is an entire backoff between the second acquire and the first release.
    expect(admission.acquires[1]!.at - admission.tickets[0]!.releasedAt!).toBeGreaterThanOrEqual(backoffMs - 10);
    // The request-level sink receives all events as usual (tickets are delivered in parallel and are not replaced).
    expect(events.map((event) => event.type)).toEqual([
      "model_request_started",
      "model_request_failed",
      "model_retry_scheduled",
      "model_request_started",
      "model_request_completed",
    ]);
  });

  it("releases the ticket exactly once when the attempt throws a permanent failure", async () => {
    const admission = fakeAdmission();
    const runtime: AiSdkModelRuntime = {
      async generateText() {
        throw apiError("bad request", { isRetryable: false, statusCode: 400 });
      },
      streamText() {
        throw new Error("not used");
      },
    };
    const adapter = new AiSdkModelAdapter({
      registry: registry(),
      retry: { baseDelayMs: 0, jitter: false, maxAttempts: 3, maxDelayMs: 0 },
      runtime,
    });
    await expect(
      executeAdapterGenerateText(adapter, {
        providerId: "test" as never,
      modelId: "model-a" as never,
        messages: [{ role: "user", content: "Ping" }],
        modelRequestAdmission: admission,
      }),
    ).rejects.toBeInstanceOf(Error);
    expect(admission.acquires).toHaveLength(1);
    expect(admission.tickets[0]!.releases).toBe(1);
    expect(admission.tickets[0]!.events.map((event) => event.type)).toEqual([
      "model_request_started",
      "model_request_failed",
    ]);
    expect(admission.tickets[0]!.events[1]).toMatchObject({ retryable: false });
  });

  it("cancels while waiting for admission like a cancelled backoff: connect-phase cancelled failure, no request sent", async () => {
    const admission = fakeAdmission({ blockForever: true });
    const events: ModelNetworkStatusEvent[] = [];
    let attempts = 0;
    const runtime: AiSdkModelRuntime = {
      async generateText() {
        attempts += 1;
        return { text: "never", finishReason: "stop", usage: usage(1, 1), totalUsage: usage(1, 1) } as never;
      },
      streamText() {
        throw new Error("not used");
      },
    };
    const adapter = new AiSdkModelAdapter({
      registry: registry(),
      retry: { baseDelayMs: 0, jitter: false, maxAttempts: 2, maxDelayMs: 0 },
      runtime,
    });
    const controller = new AbortController();
    const pending = executeAdapterGenerateText(adapter, {
      abortSignal: controller.signal,
      providerId: "test" as never,
      modelId: "model-a" as never,
      messages: [{ role: "user", content: "Ping" }],
      modelRequestAdmission: admission,
      statusSink: { publish: (event) => void events.push(event) },
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(admission.acquires).toHaveLength(1);
    controller.abort();
    const error = await pending.catch((cause: unknown) => cause);
    expect(error).toMatchObject({
      code: ModelErrorCode.ModelRequestCancelled,
      context: { errorPhase: "connect", reason: ModelFailureReason.Cancelled },
    });
    expect(attempts).toBe(0);
    expect(events.map((event) => event.type)).toEqual(["model_request_failed"]);
    expect(events[0]).toMatchObject({ reason: ModelFailureReason.Cancelled, retryable: false });
  });

  it("is a no-op when the request carries no admission", async () => {
    const events: ModelNetworkStatusEvent[] = [];
    const runtime: AiSdkModelRuntime = {
      async generateText() {
        return { text: "ok", finishReason: "stop", usage: usage(1, 1), totalUsage: usage(1, 1) } as never;
      },
      streamText() {
        throw new Error("not used");
      },
    };
    const adapter = new AiSdkModelAdapter({
      registry: registry(),
      retry: { baseDelayMs: 0, jitter: false, maxAttempts: 2, maxDelayMs: 0 },
      runtime,
    });
    const result = await executeAdapterGenerateText(adapter, {
      providerId: "test" as never,
      modelId: "model-a" as never,
      messages: [{ role: "user", content: "Ping" }],
      statusSink: { publish: (event) => void events.push(event) },
    });
    expect(result.text).toBe("ok");
    expect(events.map((event) => event.type)).toEqual(["model_request_started", "model_request_completed"]);
  });
});

describe("runner request admission (stream)", () => {
  it("acquires once per attempt, forwards that attempt's events, releases before the backoff sleep", async () => {
    const admission = fakeAdmission();
    let attempts = 0;
    const runtime: AiSdkModelRuntime = {
      async generateText() {
        throw new Error("not used");
      },
      streamText() {
        attempts += 1;
        admission.log.push(`stream#${attempts}`);
        if (attempts === 1) {
          return {
            fullStream: failingStream(apiError("rate limited", { isRetryable: true, statusCode: 429 })),
          } as never;
        }
        return { fullStream: stream(okChunks()) } as never;
      },
    };
    const backoffMs = 80;
    const adapter = new AiSdkModelAdapter({
      registry: registry(),
      retry: { baseDelayMs: backoffMs, jitter: false, maxAttempts: 2, maxDelayMs: backoffMs },
      runtime,
    });

    const seen: ModelStreamEvent[] = [];
    for await (const event of executeAdapterStreamText(adapter, {
      providerId: "test" as never,
      modelId: "model-a" as never,
      messages: [{ role: "user", content: "Ping" }],
      modelRequestAdmission: admission,
    })) {
      seen.push(event);
    }

    expect(seen.map((event) => event.type)).toEqual(["start", "text_start", "text_delta", "text_end", "finish"]);
    expect(admission.log).toEqual(["acquire#1", "stream#1", "release#1", "acquire#2", "stream#2", "release#2"]);
    expect(admission.tickets.map((ticket) => ticket.releases)).toEqual([1, 1]);
    expect(admission.tickets[0]!.events.map((event) => event.type)).toEqual([
      "model_request_started",
      "model_request_failed",
      "model_retry_scheduled",
    ]);
    expect(admission.tickets[1]!.events.map((event) => event.type)).toEqual([
      "model_request_started",
      "model_request_completed",
    ]);
    expect(admission.acquires[1]!.at - admission.tickets[0]!.releasedAt!).toBeGreaterThanOrEqual(backoffMs - 10);
  });

  it("releases the ticket when the consumer abandons the stream early", async () => {
    const admission = fakeAdmission();
    const runtime: AiSdkModelRuntime = {
      async generateText() {
        throw new Error("not used");
      },
      streamText() {
        return { fullStream: stream(okChunks()) } as never;
      },
    };
    const adapter = new AiSdkModelAdapter({
      registry: registry(),
      retry: { baseDelayMs: 0, jitter: false, maxAttempts: 2, maxDelayMs: 0 },
      runtime,
    });
    const iterator = iterateAdapterStream(adapter, {
      providerId: "test" as never,
      modelId: "model-a" as never,
      messages: [{ role: "user", content: "Ping" }],
      modelRequestAdmission: admission,
    });
    const first = await iterator.next();
    expect(first.done).toBe(false);
    await iterator.return(undefined);
    expect(admission.acquires).toHaveLength(1);
    expect(admission.tickets[0]!.releases).toBe(1);
    expect(admission.tickets[0]!.events[0]?.type).toBe("model_request_started");
  });

  it("cancels while waiting for admission with a connect-phase cancelled failure", async () => {
    const admission = fakeAdmission({ blockForever: true });
    let attempts = 0;
    const runtime: AiSdkModelRuntime = {
      async generateText() {
        throw new Error("not used");
      },
      streamText() {
        attempts += 1;
        return { fullStream: stream(okChunks()) } as never;
      },
    };
    const adapter = new AiSdkModelAdapter({
      registry: registry(),
      retry: { baseDelayMs: 0, jitter: false, maxAttempts: 2, maxDelayMs: 0 },
      runtime,
    });
    const controller = new AbortController();
    const iterator = iterateAdapterStream(adapter, {
      abortSignal: controller.signal,
      providerId: "test" as never,
      modelId: "model-a" as never,
      messages: [{ role: "user", content: "Ping" }],
      modelRequestAdmission: admission,
    });
    const pending = iterator.next();
    await new Promise((resolve) => setTimeout(resolve, 5));
    controller.abort();
    const error = await pending.catch((cause: unknown) => cause);
    expect(error).toMatchObject({
      code: ModelErrorCode.ModelRequestCancelled,
      context: { errorPhase: "connect", reason: ModelFailureReason.Cancelled },
    });
    expect(attempts).toBe(0);
  });
});

// v3 Decision 44: tryAcquire fast path misses → runner sends queued, gets ticket → admitted (with queuing time);
// Hit or port has no fast path → send none.

interface QueueingAdmission extends ModelRequestAdmission {
  tryAcquires: number;
  grant: () => void;
}

/** Ports with fast paths: `fastHits` are queued after fast path hits; queuing is honored by test `grant()`. */
function queueingAdmission(options: { fastHits?: number; hasFastPath?: boolean } = {}): QueueingAdmission {
  const hasFastPath = options.hasFastPath ?? true;
  let fastHits = options.fastHits ?? 0;
  let pending: (() => void) | undefined;
  const ticket = (): ModelRequestAdmissionTicket => ({ publish() {}, release() {} });
  const admission: QueueingAdmission = {
    tryAcquires: 0,
    grant: () => {
      pending?.();
      pending = undefined;
    },
    acquire({ signal }) {
      return new Promise<ModelRequestAdmissionTicket>((resolve, reject) => {
        if (signal?.aborted) {
          reject(signal.reason);
          return;
        }
        signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
        pending = () => resolve(ticket());
      });
    },
  };
  if (hasFastPath) {
    admission.tryAcquire = () => {
      admission.tryAcquires += 1;
      if (fastHits > 0) {
        fastHits -= 1;
        return ticket();
      }
      return undefined;
    };
  }
  return admission;
}

function okRuntime(): AiSdkModelRuntime {
  return {
    async generateText() {
      return { text: "ok", finishReason: "stop", usage: usage(1, 1), totalUsage: usage(1, 1) } as never;
    },
    streamText() {
      return { fullStream: stream(okChunks()) } as never;
    },
  };
}

describe("runner request admission — queued / admitted status event (v3 decision 44)", () => {
  it("generate: fast path miss → queued → get ticket admitted(queuedMs) → started → completed", async () => {
    const admission = queueingAdmission();
    const events: ModelNetworkStatusEvent[] = [];
    const adapter = new AiSdkModelAdapter({
      registry: registry(),
      retry: { baseDelayMs: 0, jitter: false, maxAttempts: 2, maxDelayMs: 0 },
      runtime: okRuntime(),
    });
    const pending = executeAdapterGenerateText(adapter, {
      providerId: "test" as never,
      modelId: "model-a" as never,
      messages: [{ role: "user", content: "Ping" }],
      modelRequestAdmission: admission,
      statusSink: { publish: (event) => void events.push(event) },
    });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(admission.tryAcquires).toBe(1);
    expect(events.map((event) => event.type)).toEqual(["model_request_queued"]);
    admission.grant();
    const result = await pending;
    expect(result.text).toBe("ok");
    expect(events.map((event) => event.type)).toEqual([
      "model_request_queued",
      "model_request_admitted",
      "model_request_started",
      "model_request_completed",
    ]);
    const admitted = events[1] as Extract<ModelNetworkStatusEvent, { type: "model_request_admitted" }>;
    expect(admitted.queuedMs).toBeGreaterThanOrEqual(25);
    // The events at both ends have the same requestId as the rest of the event in the attempt: the consumer can put them into the same chain.
    expect(events.every((event) => event.requestId === events[0]!.requestId)).toBe(true);
  });

  it("stream: the same order", async () => {
    const admission = queueingAdmission();
    const events: ModelNetworkStatusEvent[] = [];
    const adapter = new AiSdkModelAdapter({
      registry: registry(),
      retry: { baseDelayMs: 0, jitter: false, maxAttempts: 2, maxDelayMs: 0 },
      runtime: okRuntime(),
    });
    const iterator = iterateAdapterStream(adapter, {
      providerId: "test" as never,
      modelId: "model-a" as never,
      messages: [{ role: "user", content: "Ping" }],
      modelRequestAdmission: admission,
      statusSink: { publish: (event) => void events.push(event) },
    });
    const first = iterator.next();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(events.map((event) => event.type)).toEqual(["model_request_queued"]);
    admission.grant();
    await first;
    for await (const _event of { [Symbol.asyncIterator]: () => iterator }) {
      // drain
    }
    expect(events.map((event) => event.type)).toEqual([
      "model_request_queued",
      "model_request_admitted",
      "model_request_started",
      "model_request_completed",
    ]);
  });

  it("Fast path hit: no queued/admitted", async () => {
    const admission = queueingAdmission({ fastHits: 1 });
    const events: ModelNetworkStatusEvent[] = [];
    const adapter = new AiSdkModelAdapter({
      registry: registry(),
      retry: { baseDelayMs: 0, jitter: false, maxAttempts: 2, maxDelayMs: 0 },
      runtime: okRuntime(),
    });
    await executeAdapterGenerateText(adapter, {
      providerId: "test" as never,
      modelId: "model-a" as never,
      messages: [{ role: "user", content: "Ping" }],
      modelRequestAdmission: admission,
      statusSink: { publish: (event) => void events.push(event) },
    });
    expect(admission.tryAcquires).toBe(1);
    expect(events.map((event) => event.type)).toEqual(["model_request_started", "model_request_completed"]);
  });

  it("The port does not have a fast path: it cannot distinguish between queuing and release, and it will not be sent.", async () => {
    const admission = queueingAdmission({ hasFastPath: false });
    const events: ModelNetworkStatusEvent[] = [];
    const adapter = new AiSdkModelAdapter({
      registry: registry(),
      retry: { baseDelayMs: 0, jitter: false, maxAttempts: 2, maxDelayMs: 0 },
      runtime: okRuntime(),
    });
    const pending = executeAdapterGenerateText(adapter, {
      providerId: "test" as never,
      modelId: "model-a" as never,
      messages: [{ role: "user", content: "Ping" }],
      modelRequestAdmission: admission,
      statusSink: { publish: (event) => void events.push(event) },
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    admission.grant();
    await pending;
    expect(events.map((event) => event.type)).toEqual(["model_request_started", "model_request_completed"]);
  });

  it("Canceled in queue: After queued, only canceled failed in connect phase, but not admitted.", async () => {
    const admission = queueingAdmission();
    const events: ModelNetworkStatusEvent[] = [];
    const adapter = new AiSdkModelAdapter({
      registry: registry(),
      retry: { baseDelayMs: 0, jitter: false, maxAttempts: 2, maxDelayMs: 0 },
      runtime: okRuntime(),
    });
    const controller = new AbortController();
    const pending = executeAdapterGenerateText(adapter, {
      abortSignal: controller.signal,
      providerId: "test" as never,
      modelId: "model-a" as never,
      messages: [{ role: "user", content: "Ping" }],
      modelRequestAdmission: admission,
      statusSink: { publish: (event) => void events.push(event) },
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: ModelErrorCode.ModelRequestCancelled });
    expect(events.map((event) => event.type)).toEqual(["model_request_queued", "model_request_failed"]);
    expect(events[1]).toMatchObject({ reason: ModelFailureReason.Cancelled });
  });
});

// Refer to cooling down when the main agent (observer) retries (docs/dynamic-workflow/concurrency.md "Where the port is bound"):
// The first request is issued immediately as usual; only the retry backoff reads the `retryCooldownMs` of the port, waiting to get max (local backoff, remaining cooldown),
// The cooling part is capped at 5 minutes; during the waiting period, retry_scheduled will be sent as usual and abort will be responded as usual.

/** fakeAdmission with `retryCooldownMs`: records the cooling time and model identity of each read, and logs it once read. */
function cooldownAdmission(cooldownMs: number) {
  const admission = fakeAdmission();
  const reads: Array<{ at: number; model: ModelRequestTarget }> = [];
  admission.retryCooldownMs = ({ model }) => {
    reads.push({ at: Date.now(), model });
    admission.log.push(`cooldown#${reads.length}`);
    return cooldownMs;
  };
  return { admission, reads };
}

/** Streaming runtime where the first attempt fails with 429 (without Retry-After) and then succeeds; `asErrorChunk` lets 429 arrive with an SSE error chunk. */
function rateLimitedOnceStreamRuntime(
  admission: FakeAdmission,
  options: { asErrorChunk?: boolean } = {},
): AiSdkModelRuntime {
  let attempts = 0;
  return {
    async generateText() {
      throw new Error("not used");
    },
    streamText() {
      attempts += 1;
      admission.log.push(`stream#${attempts}`);
      if (attempts === 1) {
        const error = apiError("rate limited", { isRetryable: true, statusCode: 429 });
        return {
          fullStream: options.asErrorChunk
            ? stream([{ type: "start" }, { type: "error", error }])
            : failingStream(error),
        } as never;
      }
      return { fullStream: stream(okChunks()) } as never;
    },
  };
}

async function drainStream(
  adapter: AiSdkModelAdapter,
  admission: FakeAdmission,
  events: ModelNetworkStatusEvent[],
  abortSignal?: AbortSignal,
): Promise<ModelStreamEvent[]> {
  const seen: ModelStreamEvent[] = [];
  for await (const event of executeAdapterStreamText(adapter, {
    ...(abortSignal ? { abortSignal } : {}),
    providerId: "test" as never,
    modelId: "model-a" as never,
    messages: [{ role: "user", content: "Ping" }],
    modelRequestAdmission: admission,
    statusSink: { publish: (event) => void events.push(event) },
  })) {
    seen.push(event);
  }
  return seen;
}

function retryScheduledDelays(events: ModelNetworkStatusEvent[]): number[] {
  return events.flatMap((event) => (event.type === "model_retry_scheduled" ? [event.delayMs] : []));
}

describe("runner request admission — master agent retry reference cooldown", () => {
  it("The first request does not read the cooldown and is sent immediately; retry until max (backoff, remaining cooldown)", async () => {
    const cooldownMs = 150;
    const backoffMs = 20;
    const { admission, reads } = cooldownAdmission(cooldownMs);
    const events: ModelNetworkStatusEvent[] = [];
    const adapter = new AiSdkModelAdapter({
      registry: registry(),
      retry: { baseDelayMs: backoffMs, jitter: false, maxAttempts: 2, maxDelayMs: backoffMs },
      runtime: rateLimitedOnceStreamRuntime(admission),
    });

    const startedAt = Date.now();
    const seen = await drainStream(adapter, admission, events);

    expect(seen.map((event) => event.type)).toContain("finish");
    // No read cooldown is issued before the first attempt: cooldown only goes into the backoff of retries.
    expect(admission.log).toEqual([
      "acquire#1",
      "stream#1",
      "cooldown#1",
      "release#1",
      "acquire#2",
      "stream#2",
      "release#2",
    ]);
    expect(admission.acquires[0]!.at - startedAt).toBeLessThan(50);
    expect(reads).toHaveLength(1);
    expect(reads[0]!.model).toEqual({ providerId: "test", modelId: "model-a" });
    // What retry_scheduled reports is the actual waiting (the interface displays "Waiting" accordingly), and no tickets are held during the withdrawal period.
    expect(retryScheduledDelays(events)).toEqual([cooldownMs]);
    expect(admission.acquires[1]!.at - admission.tickets[0]!.releasedAt!).toBeGreaterThanOrEqual(
      cooldownMs - 10,
    );
  });

  it.each([
    { name: "cooldown already expired (port reports 0)", cooldownMs: 0 },
    { name: "remaining cooldown shorter than backoff", cooldownMs: 10 },
  ])("Only use local backoff when $name", async ({ cooldownMs }) => {
    const backoffMs = 60;
    const { admission } = cooldownAdmission(cooldownMs);
    const events: ModelNetworkStatusEvent[] = [];
    const adapter = new AiSdkModelAdapter({
      registry: registry(),
      retry: { baseDelayMs: backoffMs, jitter: false, maxAttempts: 2, maxDelayMs: backoffMs },
      runtime: rateLimitedOnceStreamRuntime(admission),
    });

    await drainStream(adapter, admission, events);

    expect(retryScheduledDelays(events)).toEqual([backoffMs]);
  });

  it("The current limit sent by SSE error chunk (a common form of account provider 1302) also waits until the remaining cooldown", async () => {
    const cooldownMs = 120;
    const { admission } = cooldownAdmission(cooldownMs);
    const events: ModelNetworkStatusEvent[] = [];
    const adapter = new AiSdkModelAdapter({
      registry: registry(),
      retry: { baseDelayMs: 0, jitter: false, maxAttempts: 2, maxDelayMs: 0 },
      runtime: rateLimitedOnceStreamRuntime(admission, { asErrorChunk: true }),
    });

    const seen = await drainStream(adapter, admission, events);

    expect(seen.map((event) => event.type)).toContain("finish");
    expect(retryScheduledDelays(events)).toEqual([cooldownMs]);
    expect(admission.acquires[1]!.at - admission.tickets[0]!.releasedAt!).toBeGreaterThanOrEqual(
      cooldownMs - 10,
    );
  });

  it("The waiting time is capped at 5 minutes; while waiting, abort ends immediately, and retry_scheduled is issued first as usual.", async () => {
    const { admission } = cooldownAdmission(30 * 60_000);
    const events: ModelNetworkStatusEvent[] = [];
    const controller = new AbortController();
    const adapter = new AiSdkModelAdapter({
      registry: registry(),
      retry: { baseDelayMs: 0, jitter: false, maxAttempts: 2, maxDelayMs: 0 },
      runtime: rateLimitedOnceStreamRuntime(admission),
    });

    const pending = drainStream(adapter, admission, events, controller.signal);
    while (!events.some((event) => event.type === "model_retry_scheduled")) {
      await new Promise((resolve) => setTimeout(resolve, 1));
    }
    const abortedAt = Date.now();
    controller.abort();
    const error = await pending.catch((cause: unknown) => cause);

    expect(Date.now() - abortedAt).toBeLessThan(1_000);
    expect(error).toMatchObject({
      code: ModelErrorCode.ModelRequestCancelled,
      context: { errorPhase: "connect", reason: ModelFailureReason.Cancelled },
    });
    expect(retryScheduledDelays(events)).toEqual([5 * 60_000]);
    expect(events.map((event) => event.type)).toEqual([
      "model_request_started",
      "model_request_failed",
      "model_retry_scheduled",
      "model_request_failed",
    ]);
    // No second request was made.
    expect(admission.acquires).toHaveLength(1);
  });

  it("The generate path also waits until max (backoff, remaining cooldown)", async () => {
    const cooldownMs = 120;
    const { admission, reads } = cooldownAdmission(cooldownMs);
    const events: ModelNetworkStatusEvent[] = [];
    let attempts = 0;
    const runtime: AiSdkModelRuntime = {
      async generateText() {
        attempts += 1;
        if (attempts === 1) {
          throw apiError("rate limited", { isRetryable: true, statusCode: 429 });
        }
        return {
          text: "ok",
          finishReason: "stop",
          usage: usage(1, 1),
          totalUsage: usage(1, 1),
        } as never;
      },
      streamText() {
        throw new Error("not used");
      },
    };
    const adapter = new AiSdkModelAdapter({
      registry: registry(),
      retry: { baseDelayMs: 10, jitter: false, maxAttempts: 2, maxDelayMs: 10 },
      runtime,
    });

    const result = await executeAdapterGenerateText(adapter, {
      providerId: "test" as never,
      modelId: "model-a" as never,
      messages: [{ role: "user", content: "Ping" }],
      modelRequestAdmission: admission,
      statusSink: { publish: (event) => void events.push(event) },
    });

    expect(result.text).toBe("ok");
    expect(reads).toHaveLength(1);
    expect(retryScheduledDelays(events)).toEqual([cooldownMs]);
    expect(admission.acquires[1]!.at - admission.tickets[0]!.releasedAt!).toBeGreaterThanOrEqual(
      cooldownMs - 10,
    );
  });
});

describe("applyAdmissionRetryCooldown / readAdmissionRetryCooldownMs", () => {
  it("The cooldown will only prolong the wait, and the cooldown part will be capped at 5 minutes; the local retreat itself will not be affected", () => {
    expect(applyAdmissionRetryCooldown(2_000, 0)).toBe(2_000);
    expect(applyAdmissionRetryCooldown(2_000, 500)).toBe(2_000);
    expect(applyAdmissionRetryCooldown(2_000, 9_000)).toBe(9_000);
    expect(applyAdmissionRetryCooldown(2_000, 60 * 60_000)).toBe(5 * 60_000);
    expect(applyAdmissionRetryCooldown(2_000, Number.NaN)).toBe(2_000);
  });

  it("When the port is not implemented, reports a negative number or a non-limited value, it is counted as 0.", () => {
    const model = { providerId: "p", modelId: "m" };
    const port = (value: number): ModelRequestAdmission => ({
      acquire: () => Promise.reject(new Error("not used")),
      retryCooldownMs: () => value,
    });
    expect(readAdmissionRetryCooldownMs(undefined, model)).toBe(0);
    expect(readAdmissionRetryCooldownMs(fakeAdmission(), model)).toBe(0);
    expect(readAdmissionRetryCooldownMs(port(-5), model)).toBe(0);
    expect(readAdmissionRetryCooldownMs(port(Number.POSITIVE_INFINITY), model)).toBe(0);
    expect(readAdmissionRetryCooldownMs(port(1_500), model)).toBe(1_500);
  });
});

describe("retryDelayWithAdmissionCooldown — positive jitter when cooling down and waiting", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const statusContext = { providerId: "p", modelId: "m" } as never;
  const port = (cooldownMs: number): ModelRequestAdmission => ({
    acquire: () => Promise.reject(new Error("not used")),
    retryCooldownMs: () => cooldownMs,
  });

  it("Cooldown is extended and the wait is turned on with jitter: add up to 20% jitter for no more than 5 seconds later, never before cooldown", () => {
    const random = vi.spyOn(Math, "random");
    random.mockReturnValue(1);
    expect(
      retryDelayWithAdmissionCooldown({
        admission: port(10_000),
        backoffMs: 2_000,
        jitter: true,
        statusContext,
      }),
    ).toEqual({ admissionCooldownMs: 10_000, backoffMs: 2_000, delayMs: 12_000 });
    // The gear is capped for 5 seconds: 60s, with a maximum of 5s added to the cooldown.
    expect(
      retryDelayWithAdmissionCooldown({
        admission: port(60_000),
        backoffMs: 0,
        jitter: true,
        statusContext,
      }).delayMs,
    ).toBe(65_000);
    random.mockReturnValue(0);
    expect(
      retryDelayWithAdmissionCooldown({
        admission: port(10_000),
        backoffMs: 2_000,
        jitter: true,
        statusContext,
      }).delayMs,
    ).toBe(10_000);
  });

  it("Total wait with jitter still does not exceed 5 minutes", () => {
    vi.spyOn(Math, "random").mockReturnValue(1);
    expect(
      retryDelayWithAdmissionCooldown({
        admission: port(4 * 60_000 + 58_000),
        backoffMs: 0,
        jitter: true,
        statusContext,
      }).delayMs,
    ).toBe(5 * 60_000);
    expect(
      retryDelayWithAdmissionCooldown({
        admission: port(60 * 60_000),
        backoffMs: 0,
        jitter: true,
        statusContext,
      }).delayMs,
    ).toBe(5 * 60_000);
  });

  it("There is no prolonged waiting for cooling, or the jitter is turned off, or the port does not report cooling: waiting is local backoff, and no jitter is superimposed.", () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(1);
    expect(
      retryDelayWithAdmissionCooldown({
        admission: port(1_000),
        backoffMs: 2_000,
        jitter: true,
        statusContext,
      }).delayMs,
    ).toBe(2_000);
    expect(
      retryDelayWithAdmissionCooldown({
        admission: port(0),
        backoffMs: 2_000,
        jitter: true,
        statusContext,
      }).delayMs,
    ).toBe(2_000);
    expect(
      retryDelayWithAdmissionCooldown({
        admission: fakeAdmission(),
        backoffMs: 2_000,
        jitter: true,
        statusContext,
      }).delayMs,
    ).toBe(2_000);
    expect(
      retryDelayWithAdmissionCooldown({
        admission: port(10_000),
        backoffMs: 2_000,
        jitter: false,
        statusContext,
      }).delayMs,
    ).toBe(10_000);
    // None of the above branches should draw random numbers (the jitter of the backoff has already been drawn in calculateRetryDelay).
    expect(random).not.toHaveBeenCalled();
  });

  it("In runner: when jitter is turned on, retry_scheduled reports cooling + jitter, but it actually takes this long.", async () => {
    vi.spyOn(Math, "random").mockReturnValue(1);
    const cooldownMs = 150;
    const { admission } = cooldownAdmission(cooldownMs);
    const events: ModelNetworkStatusEvent[] = [];
    const adapter = new AiSdkModelAdapter({
      registry: registry(),
      // Local backoff = 10 × (0.5 + 1 × 0.5) = 10, which is much less than the cooldown.
      retry: { baseDelayMs: 10, jitter: true, maxAttempts: 2, maxDelayMs: 10 },
      runtime: rateLimitedOnceStreamRuntime(admission),
    });

    await drainStream(adapter, admission, events);

    // 150 + min(150 × 20%, 5s) = 180.
    expect(retryScheduledDelays(events)).toEqual([180]);
    expect(admission.acquires[1]!.at - admission.tickets[0]!.releasedAt!).toBeGreaterThanOrEqual(
      170,
    );
  });
});

describe("model.retry.delay.resolved log: superimposed cooling time admissionCooldownMs and backoffMs", () => {
  type Captured = { message: string; context?: Record<string, unknown> };
  const captureLogger = (entries: Captured[]): Logger => {
    const logger: Logger = {
      child: () => logger,
      debug: () => {},
      error: () => {},
      info: () => {},
      warn: (message, context) => void entries.push({ message, context: context as never }),
    };
    return logger;
  };
  const retryDelayLog = (entries: Captured[]) =>
    entries.find((entry) => entry.context?.event === "model.retry.delay.resolved")?.context;

  it.each([
    {
      name: "cooldown extended the wait",
      cooldownMs: 150,
      expected: { admissionCooldownMs: 150, backoffMs: 20, delayMs: 150 },
    },
    { name: "port reports 0", cooldownMs: 0, expected: { delayMs: 20 } },
  ])("$name", async ({ cooldownMs, expected }) => {
    const entries: Captured[] = [];
    const { admission } = cooldownAdmission(cooldownMs);
    const adapter = new AiSdkModelAdapter({
      logger: captureLogger(entries),
      registry: registry(),
      retry: { baseDelayMs: 20, jitter: false, maxAttempts: 2, maxDelayMs: 20 },
      runtime: rateLimitedOnceStreamRuntime(admission),
    });

    await drainStream(adapter, admission, []);

    const log = retryDelayLog(entries);
    expect(log).toMatchObject({ ...expected, canRetry: true, status: "waiting" });
    if (cooldownMs === 0) {
      expect(log).not.toHaveProperty("admissionCooldownMs");
      expect(log).not.toHaveProperty("backoffMs");
    }
  });
});

describe("Empty completion Retry: Refer to admission cooling, return the ticket before retreating, and the manager signal remains unchanged", () => {
  function emptyThenOkGenerate(admission: FakeAdmission): AiSdkModelRuntime {
    let attempts = 0;
    return {
      async generateText() {
        attempts += 1;
        admission.log.push(`generate#${attempts}`);
        if (attempts === 1) {
          return { finishReason: "other", text: "", usage: usage(0, 0) } as never;
        }
        return {
          text: "recovered",
          finishReason: "stop",
          usage: usage(1, 1),
          totalUsage: usage(1, 1),
        } as never;
      },
      streamText() {
        throw new Error("not used");
      },
    };
  }

  function emptyThenOkStream(admission: FakeAdmission): AiSdkModelRuntime {
    let attempts = 0;
    return {
      async generateText() {
        throw new Error("not used");
      },
      streamText() {
        attempts += 1;
        admission.log.push(`stream#${attempts}`);
        if (attempts === 1) {
          return {
            fullStream: stream([
              { type: "start" },
              { type: "finish", finishReason: "other", totalUsage: usage(0, 0) },
            ]),
          } as never;
        }
        return { fullStream: stream(okChunks()) } as never;
      },
    };
  }

  const backoffMs = 20;
  const retryOptions = {
    baseDelayMs: backoffMs,
    jitter: false,
    maxAttempts: 3,
    maxDelayMs: backoffMs,
  };

  it("generate: retry until max (backoff, remaining cooldown), cooldown is only read before retrying, the ticket is returned before sleep and only visible is started", async () => {
    const cooldownMs = 150;
    const { admission, reads } = cooldownAdmission(cooldownMs);
    const events: ModelNetworkStatusEvent[] = [];
    const adapter = new AiSdkModelAdapter({
      registry: registry(),
      retry: retryOptions,
      runtime: emptyThenOkGenerate(admission),
    });

    const result = await executeAdapterGenerateText(adapter, {
      providerId: "test" as never,
      modelId: "model-a" as never,
      messages: [{ role: "user", content: "Ping" }],
      modelRequestAdmission: admission,
      statusSink: { publish: (event) => void events.push(event) },
    });

    expect(result.text).toBe("recovered");
    expect(reads).toHaveLength(1);
    expect(admission.log).toEqual([
      "acquire#1",
      "generate#1",
      "cooldown#1",
      "release#1",
      "acquire#2",
      "generate#2",
      "release#2",
    ]);
    expect(retryScheduledDelays(events)).toEqual([cooldownMs]);
    expect(admission.acquires[1]!.at - admission.tickets[0]!.releasedAt!).toBeGreaterThanOrEqual(
      cooldownMs - 10,
    );
    // Two status events do not vote tickets: the manager's signal for this attempt is still release, that is, ended.
    expect(admission.tickets[0]!.events.map((event) => event.type)).toEqual([
      "model_request_started",
    ]);
    expect(admission.tickets[0]!.releases).toBe(1);
    // The request-level status report received failed → retry_scheduled as usual (the interface displays retrying as usual).
    expect(events.map((event) => event.type)).toEqual([
      "model_request_started",
      "model_request_failed",
      "model_retry_scheduled",
      "model_request_started",
      "model_request_completed",
    ]);
  });

  it("stream: also wait until the remaining cooldown and sleep before returning the ticket", async () => {
    const cooldownMs = 150;
    const { admission, reads } = cooldownAdmission(cooldownMs);
    const events: ModelNetworkStatusEvent[] = [];
    const adapter = new AiSdkModelAdapter({
      registry: registry(),
      retry: retryOptions,
      runtime: emptyThenOkStream(admission),
    });

    const seen = await drainStream(adapter, admission, events);

    expect(seen.map((event) => event.type)).toContain("finish");
    expect(reads).toHaveLength(1);
    expect(admission.log).toEqual([
      "acquire#1",
      "stream#1",
      "cooldown#1",
      "release#1",
      "acquire#2",
      "stream#2",
      "release#2",
    ]);
    expect(retryScheduledDelays(events)).toEqual([cooldownMs]);
    expect(admission.acquires[1]!.at - admission.tickets[0]!.releasedAt!).toBeGreaterThanOrEqual(
      cooldownMs - 10,
    );
    expect(admission.tickets[0]!.events.map((event) => event.type)).toEqual([
      "model_request_started",
    ]);
  });

  it("Ports that do not report cooling (sub-agent/workflow): waiting is still local backoff, and is also returned before sleep", async () => {
    const admission = fakeAdmission();
    const events: ModelNetworkStatusEvent[] = [];
    const slowBackoffMs = 80;
    const adapter = new AiSdkModelAdapter({
      registry: registry(),
      retry: {
        baseDelayMs: slowBackoffMs,
        jitter: false,
        maxAttempts: 3,
        maxDelayMs: slowBackoffMs,
      },
      runtime: emptyThenOkGenerate(admission),
    });

    await executeAdapterGenerateText(adapter, {
      providerId: "test" as never,
      modelId: "model-a" as never,
      messages: [{ role: "user", content: "Ping" }],
      modelRequestAdmission: admission,
      statusSink: { publish: (event) => void events.push(event) },
    });

    expect(retryScheduledDelays(events)).toEqual([slowBackoffMs]);
    expect(admission.log).toEqual([
      "acquire#1",
      "generate#1",
      "release#1",
      "acquire#2",
      "generate#2",
      "release#2",
    ]);
    expect(admission.acquires[1]!.at - admission.tickets[0]!.releasedAt!).toBeGreaterThanOrEqual(
      slowBackoffMs - 10,
    );
    expect(admission.tickets[0]!.events.map((event) => event.type)).toEqual([
      "model_request_started",
    ]);
  });
});
