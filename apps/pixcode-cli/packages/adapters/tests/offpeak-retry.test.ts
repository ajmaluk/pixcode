import { describe, expect, it } from "vitest";
import type { AiSdkModelRuntime } from "../src/model/runner.js";
import { ProviderBusinessError } from "../src/model/model-execution.js";
import {
  TestAiSdkModelAdapter as AiSdkModelAdapter,
  TestProviderConfigFixture,
} from "./test-provider-config.js";
import {
  OFF_PEAK_QUEUE_WAIT_CAP_MS,
  OFF_PEAK_QUEUE_WAIT_DEFAULT_MS,
  OFF_PEAK_TICKET_EXPIRED_MARKER,
  resolveOffPeakFailureDecision,
} from "../src/model/offpeak-retry.js";
import type { ClassifiedModelFailure } from "../src/model/failure-classifier.js";
import {
  ModelErrorCode,
  ModelFailureReason,
  ModelRetryReason,
  type ModelNetworkStatusEvent,
  type ModelRequestAdmission,
} from "@pixcode/contracts";
import { executeAdapterGenerateText, executeAdapterStreamText } from "./test-adapter-model.js";

const TEST_QUEUE_PROVIDER_ID = "configured-queue-provider";

// off-peak queuing protocol: 429/3105 waives the retry budget; 3102/3106 retains the original code and notifies the Host to end the task.
// The semantics only take effect for idle plan providers. Ordinary providers use existing budgets - both sides must have regression proofs.

function offPeakRegistryConfig() {
  return {
    providers: {
      [TEST_QUEUE_PROVIDER_ID]: {
        kind: "anthropic" as const,
        apiKey: "jwt-token",
        baseURL: "http://127.0.0.1:9/api/v1/off-peak/anthropic",
        headers: { "X-Off-Peak-Ticket-ID": "ticket-1" },
      },
      "plain-provider": {
        kind: "anthropic" as const,
        apiKey: "key",
        baseURL: "http://127.0.0.1:9/plain",
      },
    },
  };
}

function usage(inputTokens: number, outputTokens: number) {
  return { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens };
}

function queue429(retryAfterSeconds: number): ProviderBusinessError {
  return new ProviderBusinessError({
    providerCode: "3105",
    providerId: TEST_QUEUE_PROVIDER_ID,
    providerKind: "anthropic",
    providerMessage: "model concurrency saturated",
    responseHeaders: { "retry-after": String(retryAfterSeconds) },
    responseStatus: 429,
    statusCode: 429,
  });
}

function ticketUnavailable(code: string | number = "3102"): ProviderBusinessError {
  return new ProviderBusinessError({
    providerCode: code,
    providerId: TEST_QUEUE_PROVIDER_ID,
    providerKind: "anthropic",
    providerMessage: "ticket unavailable",
    responseStatus: 400,
    statusCode: 400,
  });
}

function makeAdapter(runtime: AiSdkModelRuntime, maxAttempts: number) {
  return new AiSdkModelAdapter({
    registry: new TestProviderConfigFixture(offPeakRegistryConfig()),
    retry: { baseDelayMs: 0, jitter: false, maxAttempts },
    runtime,
  });
}

describe("off-peak queued retry (generate path)", () => {
  it("429/3105 Exemption retry budget: The number of failures far exceeds maxAttempts and detection continues until admission.", async () => {
    let calls = 0;
    const runtime: AiSdkModelRuntime = {
      async generateText() {
        calls += 1;
        if (calls <= 4) throw queue429(0); // retry-after 0 seconds: test zero wait
        return {
          text: "done",
          finishReason: "stop",
          usage: usage(1, 1),
          totalUsage: usage(1, 1),
        } as never;
      },
      streamText() {
        throw new Error("not used");
      },
    };
    const adapter = makeAdapter(runtime, 2); // Budget only 2 times
    const result = await executeAdapterGenerateText(adapter, {
      providerId: TEST_QUEUE_PROVIDER_ID as never,
      modelId: "GLM-5.2" as never,
      accountMode: "off-peak",
      messages: [{ role: "user", content: "ping" }],
    });
    expect(result.text).toBe("done");
    expect(calls).toBe(5); // 4 queues + 1 success > maxAttempts=2
  });

  it("Queuing does not eat up the real error budget: real 5xx after queuing detection still has full budget", async () => {
    let calls = 0;
    const runtime: AiSdkModelRuntime = {
      async generateText() {
        calls += 1;
        if (calls <= 3) throw queue429(0); // 3 queues (if included in the budget, maxAttempts=3 has been exhausted)
        if (calls === 4) {
          throw Object.assign(new Error("upstream 500"), {
            isRetryable: true,
            statusCode: 500,
          });
        }
        return {
          text: "done",
          finishReason: "stop",
          usage: usage(1, 1),
          totalUsage: usage(1, 1),
        } as never;
      },
      streamText() {
        throw new Error("not used");
      },
    };
    const adapter = makeAdapter(runtime, 3);
    const result = await executeAdapterGenerateText(adapter, {
      providerId: TEST_QUEUE_PROVIDER_ID as never,
      modelId: "GLM-5.2" as never,
      accountMode: "off-peak",
      messages: [{ role: "user", content: "ping" }],
    });
    expect(result.text).toBe("done");
    expect(calls).toBe(5);
  });

  it.each(["3102", "3106"])("400/%s fails with a stable marker and keeps the original error code", async (code) => {
    const runtime: AiSdkModelRuntime = {
      async generateText() {
        throw ticketUnavailable(code);
      },
      streamText() {
        throw new Error("not used");
      },
    };
    const adapter = makeAdapter(runtime, 5);
    const error = await executeAdapterGenerateText(adapter, {
      providerId: TEST_QUEUE_PROVIDER_ID as never,
      modelId: "GLM-5.2" as never,
      accountMode: "off-peak",
      messages: [{ role: "user", content: "ping" }],
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain(OFF_PEAK_TICKET_EXPIRED_MARKER);
    expect(error).toMatchObject({ context: { providerCode: code } });
  });

  it("Regression: 429 for normal provider still subject to maxAttempts budget", async () => {
    let calls = 0;
    const runtime: AiSdkModelRuntime = {
      async generateText() {
        calls += 1;
        throw Object.assign(new Error("rate limited"), {
          isRetryable: true,
          statusCode: 429,
          responseHeaders: { "retry-after": "0" },
        });
      },
      streamText() {
        throw new Error("not used");
      },
    };
    const adapter = makeAdapter(runtime, 2);
    await expect(
      executeAdapterGenerateText(adapter, {
        providerId: "plain-provider" as never,
        modelId: "some-model" as never,
        messages: [{ role: "user", content: "ping" }],
      }),
    ).rejects.toBeInstanceOf(Error);
    expect(calls).toBe(2); // Budget as usual
  });
});

describe("off-peak queued retry (stream path)", () => {
  it("429/3105 before the first block of SSE will be exempted from budget retry, and the outflow will be normal after admission.", async () => {
    let calls = 0;
    const runtime: AiSdkModelRuntime = {
      generateText() {
        throw new Error("not used");
      },
      streamText() {
        calls += 1;
        if (calls <= 3) {
          return {
            // eslint-disable-next-line require-yield -- an error is thrown when the simulation flow is started
            fullStream: (async function* () {
              throw queue429(0);
            })(),
          } as never;
        }
        return {
          fullStream: (async function* () {
            yield { type: "text-delta", id: "t1", text: "done" };
            yield { type: "finish", finishReason: "stop", totalUsage: usage(1, 1) };
          })(),
        } as never;
      },
    };
    const adapter = makeAdapter(runtime, 2);
    const events: unknown[] = [];
    for await (const event of executeAdapterStreamText(adapter, {
      providerId: TEST_QUEUE_PROVIDER_ID as never,
      modelId: "GLM-5.2" as never,
      accountMode: "off-peak",
      messages: [{ role: "user", content: "ping" }],
    })) {
      events.push(event);
    }
    expect(calls).toBe(4); // 3 queues + 1 success > maxAttempts=2
    expect(events.some((e) => (e as { type: string }).type === "text_delta")).toBe(true);
  });

  it.each(["3102", "3106"])("stream %s failure carries the expiry marker", async (code) => {
    const runtime: AiSdkModelRuntime = {
      generateText() {
        throw new Error("not used");
      },
      streamText() {
        return {
          // eslint-disable-next-line require-yield -- an error is thrown when the simulation flow is started
          fullStream: (async function* () {
            throw ticketUnavailable(code);
          })(),
        } as never;
      },
    };
    const adapter = makeAdapter(runtime, 5);
    const iterate = async () => {
      for await (const _event of executeAdapterStreamText(adapter, {
        providerId: TEST_QUEUE_PROVIDER_ID as never,
        modelId: "GLM-5.2" as never,
        accountMode: "off-peak",
        messages: [{ role: "user", content: "ping" }],
      })) {
        // drain
      }
    };
    const error = await iterate().catch((e: unknown) => e);
    expect((error as Error).message).toContain(OFF_PEAK_TICKET_EXPIRED_MARKER);
    expect(error).toMatchObject({ context: { providerCode: code } });
  });
});

describe("Off-peak queue waiting does not add admission cooling (the main agent retry reference cooling only applies to ordinary retries)", () => {
  /** Report an admission port with a 60-second cooldown: being read will drag the queued probe to one minute, so it is asserted that it has not been read even once. */
  function cooldownPort() {
    const reads: number[] = [];
    const admission: ModelRequestAdmission = {
      acquire: () => Promise.resolve({ publish() {}, release() {} }),
      retryCooldownMs: () => {
        reads.push(Date.now());
        return 60_000;
      },
    };
    return { admission, reads };
  }
  const retryDelays = (events: ModelNetworkStatusEvent[]) =>
    events.flatMap((event) => (event.type === "model_retry_scheduled" ? [event.delayMs] : []));

  it("generate: queue 429, press Retry-After detection as usual, no reading cooling", async () => {
    let calls = 0;
    const runtime: AiSdkModelRuntime = {
      async generateText() {
        calls += 1;
        if (calls <= 2) throw queue429(0);
        return {
          text: "done",
          finishReason: "stop",
          usage: usage(1, 1),
          totalUsage: usage(1, 1),
        } as never;
      },
      streamText() {
        throw new Error("not used");
      },
    };
    const { admission, reads } = cooldownPort();
    const events: ModelNetworkStatusEvent[] = [];
    const result = await executeAdapterGenerateText(makeAdapter(runtime, 2), {
      providerId: TEST_QUEUE_PROVIDER_ID as never,
      modelId: "GLM-5.2" as never,
      accountMode: "off-peak",
      messages: [{ role: "user", content: "ping" }],
      modelRequestAdmission: admission,
      statusSink: { publish: (event) => void events.push(event) },
    });
    expect(result.text).toBe("done");
    expect(reads).toEqual([]);
    expect(retryDelays(events)).toEqual([0, 0]);
  });

  it("stream: queue 429, still press Retry-After detection, no reading cooling", async () => {
    let calls = 0;
    const runtime: AiSdkModelRuntime = {
      generateText() {
        throw new Error("not used");
      },
      streamText() {
        calls += 1;
        if (calls <= 2) {
          return {
            // eslint-disable-next-line require-yield -- an error is thrown when the simulation flow is started
            fullStream: (async function* () {
              throw queue429(0);
            })(),
          } as never;
        }
        return {
          fullStream: (async function* () {
            yield { type: "text-delta", id: "t1", text: "done" };
            yield { type: "finish", finishReason: "stop", totalUsage: usage(1, 1) };
          })(),
        } as never;
      },
    };
    const { admission, reads } = cooldownPort();
    const events: ModelNetworkStatusEvent[] = [];
    for await (const _event of executeAdapterStreamText(makeAdapter(runtime, 2), {
      providerId: TEST_QUEUE_PROVIDER_ID as never,
      modelId: "GLM-5.2" as never,
      accountMode: "off-peak",
      messages: [{ role: "user", content: "ping" }],
      modelRequestAdmission: admission,
      statusSink: { publish: (event) => void events.push(event) },
    })) {
      // drain
    }
    expect(calls).toBe(3);
    expect(reads).toEqual([]);
    expect(retryDelays(events)).toEqual([0, 0]);
  });
});

describe("resolveOffPeakFailureDecision pure function", () => {
  const baseFailure: ClassifiedModelFailure = {
    code: ModelErrorCode.ModelRateLimited,
    message: "rate limited",
    reason: ModelFailureReason.RateLimited,
    retryReason: ModelRetryReason.RateLimited,
    retryable: true,
    retryAfterMs: undefined,
    statusCode: 429,
  };

  it("Clamp: min(Retry-After, 5min); default 60s", () => {
    expect(
      resolveOffPeakFailureDecision({
        offPeak: true,
        failure: { ...baseFailure, retryAfterMs: 120_000 },
        error: queue429(120),
      }),
    ).toEqual({ kind: "queued", delayMs: 120_000 });
    // Hourly Retry-After is clamped to 5 minutes (the existing MAX_REASONABLE is the rejection threshold and must be clamped here, D24)
    expect(
      resolveOffPeakFailureDecision({
        offPeak: true,
        failure: { ...baseFailure, retryAfterMs: 3_600_000 },
        error: queue429(3600),
      }),
    ).toEqual({ kind: "queued", delayMs: OFF_PEAK_QUEUE_WAIT_CAP_MS });
    expect(
      resolveOffPeakFailureDecision({
        offPeak: true,
        failure: baseFailure,
        error: queue429(0),
      }),
    ).toEqual({ kind: "queued", delayMs: OFF_PEAK_QUEUE_WAIT_DEFAULT_MS });
  });

  it("Undeclared off-peak-queue protocols are always null (zero impact)", () => {
    expect(
      resolveOffPeakFailureDecision({
        offPeak: false,
        failure: baseFailure,
        error: queue429(10),
      }),
    ).toBeNull();
  });

  it.each(["3102", 3102, "3106", 3106])("expiry code %s accepts both numeric and string responses", (code) => {
    expect(
      resolveOffPeakFailureDecision({
        offPeak: true,
        failure: { ...baseFailure, statusCode: 400 },
        error: ticketUnavailable(code),
      }),
    ).toEqual({ kind: "ticketExpired" });
  });

  it("3104 The invalid ticket is not expired, and the ordinary provider 3106 does not follow the free time agreement.", () => {
    expect(
      resolveOffPeakFailureDecision({
        offPeak: true,
        failure: { ...baseFailure, statusCode: 400 },
        error: ticketUnavailable("3104"),
      }),
    ).toBeNull();
    expect(
      resolveOffPeakFailureDecision({
        offPeak: false,
        failure: { ...baseFailure, statusCode: 400 },
        error: ticketUnavailable("3106"),
      }),
    ).toBeNull();
  });

  it("Compatible with the 3001 ticket unavailability code of the old gateway during the rolling release period", () => {
    expect(
      resolveOffPeakFailureDecision({
        offPeak: true,
        failure: { ...baseFailure, statusCode: 400 },
        error: ticketUnavailable("3001"),
      }),
    ).toEqual({ kind: "ticketExpired" });
  });
});
