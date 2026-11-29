/**
 * v3 regression scenario (docs/dynamic-workflow/concurrency.md "Where the port is bound"): deep-research form——
 * Each of the 6 sub-agents sends 1 turn request + 3 parallel tool-side requests, all of which are admitted through the runtime layer (decision 42/43).
 * provider at 8 concurrency or above 429. Three things nailed it: provider observed inflight never exceeds manager cap; first 429 immediately
 * Cut the cap (no more one-minute blind spots where the manager cannot see tool traffic); queue requests queued/admitted (Decision 44).
 * True manager + true adapter runner + false provider; the access port of each sub-agent is narrowly wrapped by the driver.
 */

import { describe, expect, it } from "vitest";
import {
  ModelRetryBudget,
  runWithModelInvocationContext,
  type ModelNetworkStatusEvent,
  type ModelRequestAdmission,
  type ModelStatusSink,
} from "@pixcode/contracts";
import {
  AiSdkModelAdapter,
  ProviderBusinessError,
  type AiSdkModelRuntime,
} from "@pixcode/adapters/model";
import {
  ApiKeyAccessConfig,
  ModelConfig,
  ModelInputFormatConfig,
  ModelOptionSpecsConfig,
  ModelOutputFormatConfig,
  ModelPropertiesConfig,
  ProviderApiConfig,
  ProviderConfig,
  type RegistryModelConfig,
  type RegistryProviderConfig,
} from "@pixcode/provider";
import { createActorModelActivity } from "../src/app/workflow-driver-concurrency.js";
import {
  createWorkflowConcurrencyGovernor,
  workflowConcurrencyKey,
} from "../src/app/workflow-concurrency-governor.js";

const DEFAULT_CONCURRENCY = 13;
const PROVIDER_LIMIT = 8;
const ACTORS = 6;
const TOOL_REQUESTS_PER_ACTOR = 3;

/** After the provider is refactored, the adapter only consumes the complete single Provider/Model Config; here is the smallest fake provider manually assembled. */
function testProviderConfig(providerId: string): RegistryProviderConfig {
  return new ProviderConfig({
    access: new ApiKeyAccessConfig({ apiKey: "test-api-key" }),
    api: new ProviderApiConfig({
      baseUrl: "https://adapter.test/v1",
      type: "openai-chat-completions",
    }),
    builtinModelIds: [],
    enabled: true,
    id: providerId,
    personalModelIds: [],
    name: providerId,
    visibility: "visible",
  }) as RegistryProviderConfig;
}

function testModelConfig(): RegistryModelConfig {
  return new ModelConfig({
    enabled: true,
    properties: new ModelPropertiesConfig({
      requiresMfjsToolSchema: false,
      contextWindow: 200_000,
      inputFormat: new ModelInputFormatConfig({
        supportsText: true,
        supportsImage: false,
        supportsVideo: false,
        supportsAudio: false,
        supportsPdf: false,
      }),
      outputFormat: new ModelOutputFormatConfig({ supportsText: true }),
      supportsToolCall: true,
      supportsJsonSchemaOutput: true,
      supportsNativeWebSearch: false,
      supportsMidConversationSystem: true,
    }),
    optionSpecs: new ModelOptionSpecsConfig({
      maxOutputTokens: { max: 1_000_000, map: '{"max_completion_tokens": maxOutputTokens}' },
      reasoningLevel: { values: ["disabled"], map: "{}" },
    }),
  }) as RegistryModelConfig;
}

function usage(n: number) {
  return {
    inputTokens: n,
    outputTokens: n,
    totalTokens: 2 * n,
    inputTokenDetails: {
      noCacheTokens: n,
      cacheReadTokens: undefined,
      cacheWriteTokens: undefined,
    },
    outputTokenDetails: { textTokens: n, reasoningTokens: undefined },
  };
}

describe("workflow concurrency — tool-side model requests also pass through the gate (v3 decision 42/43/44)", () => {
  it("6 subagents × (1 turn + 3 tool requests): provider is in flight ≤ cap, the first 429 will be cut, and the queued person will send queued/admitted", async () => {
    const governor = createWorkflowConcurrencyGovernor({ defaultConcurrency: DEFAULT_CONCURRENCY });
    const key = workflowConcurrencyKey({ providerId: "prov", modelId: "alpha" } as never);

    let inFlight = 0;
    let maxInFlight = 0;
    let rateLimited = 0;
    let capAtFirst429: number | undefined;
    const capAboveProviderObserved: number[] = [];
    const runtime: AiSdkModelRuntime = {
      async generateText() {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        const cap = governor.snapshot(key)?.cap ?? DEFAULT_CONCURRENCY;
        if (inFlight > cap) capAboveProviderObserved.push(inFlight);
        try {
          if (inFlight > PROVIDER_LIMIT) {
            rateLimited += 1;
            capAtFirst429 ??= cap;
            throw Object.assign(new Error("rate limited"), { isRetryable: true, statusCode: 429 });
          }
          await new Promise((resolve) => setTimeout(resolve, 15));
          return {
            text: "ok",
            finishReason: "stop",
            usage: usage(1),
            totalUsage: usage(1),
          } as never;
        } finally {
          inFlight -= 1;
        }
      },
      streamText() {
        throw new Error("not used");
      },
    };
    const adapter = new AiSdkModelAdapter({
      retry: { baseDelayMs: 5, jitter: false, maxAttempts: 20, maxDelayMs: 5 },
      runtime,
    });
    const model = adapter.createModel({
      providerId: "prov",
      modelId: "alpha",
      providerConfig: testProviderConfig("prov"),
      modelConfig: testModelConfig(),
      options: { maxOutputTokens: 32_000, reasoningLevel: "disabled" },
    });

    const events: ModelNetworkStatusEvent[] = [];
    const requests: Promise<unknown>[] = [];
    for (let actor = 0; actor < ACTORS; actor += 1) {
      const activity = createActorModelActivity({
        port: governor,
        runId: "run-deep-research",
        handlers: { onWaiting: () => {}, onExecuting: () => {} },
      });
      // The access port and status are combined by calling the context to the runner (adapters/src/model/runner.ts puts the entire context into the request).
      const statusSink: ModelStatusSink = { publish: (event) => void events.push(event) };
      const send = (querySource: string, toolCallId?: string) =>
        runWithModelInvocationContext(
          {
            metadata: { querySource, ...(toolCallId === undefined ? {} : { toolCallId }) },
            modelRequestAdmission: activity.admission as ModelRequestAdmission,
            statusSink,
          },
          () => model.generateText({ messages: [{ role: "user", content: "Ping" }] }),
        );
      requests.push(send("workflow_child"));
      for (let tool = 0; tool < TOOL_REQUESTS_PER_ACTOR; tool += 1) {
        requests.push(send("web_search_tool", `tc-${actor}-${tool}`));
      }
    }
    await Promise.all(requests);

    // What the provider sees in flight never exceeds the manager's current cap (that is, it never exceeds the ceiling).
    expect(capAboveProviderObserved).toEqual([]);
    expect(maxInFlight).toBeLessThanOrEqual(DEFAULT_CONCURRENCY);
    // The first 429 hits the ceiling, after which the cap immediately drops below the ceiling - no more invisible traffic.
    expect(rateLimited).toBeGreaterThan(0);
    expect(capAtFirst429).toBe(DEFAULT_CONCURRENCY);
    const snapshot = governor.snapshot(key)!;
    expect(snapshot.cap).toBeLessThan(DEFAULT_CONCURRENCY);
    // 24 requests for 13 slots: at least someone queued up, and everyone in the queue got a ticket.
    const queued = events.filter((event) => event.type === "model_request_queued");
    const admitted = events.filter((event) => event.type === "model_request_admitted");
    expect(queued.length).toBeGreaterThan(0);
    expect(admitted.length).toBe(queued.length);
    // Tool-side requests did go through the floodgates: some of them were queued.
    expect(queued.some((event) => event.querySource === "web_search_tool")).toBe(true);
    expect(snapshot.inFlight).toBe(0);
  });
});

/**
 * Regression scenario of final state design (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md): Start Plan gateway is at the upper limit of user concurrency
 * Business code 3008 (`user concurrency limit exceeded`) is returned, and the classifier determines it as `retryable:false` (the main dialog
 * banner decision). The workflow traffic has an unlimited budget, and the runner changes the policy table: 3008 = retry - the request does not fail,
 * Feed the manager with retry_scheduled{rate_limited}, cap converges below the upper limit, and all 24 requests are completed.
 */
describe("workflow concurrency — Start Plan 3008 retries rather than fails within the workflow", () => {
  it("6 subagents × (1 turn + 3 tool requests): none failed, cap converged, each 3008 followed by a retry_scheduled", async () => {
    const governor = createWorkflowConcurrencyGovernor({ defaultConcurrency: DEFAULT_CONCURRENCY });
    const key = workflowConcurrencyKey({ providerId: "prov", modelId: "alpha" } as never);

    let inFlight = 0;
    let concurrencyLimited = 0;
    const runtime: AiSdkModelRuntime = {
      async generateText() {
        inFlight += 1;
        try {
          if (inFlight > PROVIDER_LIMIT) {
            concurrencyLimited += 1;
            throw new ProviderBusinessError({
              providerCode: "3008",
              providerId: "prov",
              providerKind: "openai-compatible",
              providerMessage: "user concurrency limit exceeded",
              responseStatus: 429,
              statusCode: 429,
            });
          }
          await new Promise((resolve) => setTimeout(resolve, 15));
          return {
            text: "ok",
            finishReason: "stop",
            usage: usage(1),
            totalUsage: usage(1),
          } as never;
        } finally {
          inFlight -= 1;
        }
      },
      streamText() {
        throw new Error("not used");
      },
    };
    const adapter = new AiSdkModelAdapter({
      // The bounded budget is intentionally very small: 3008 If you still use the retryable:false of the classifier, it will fail immediately.
      retry: { baseDelayMs: 5, jitter: false, maxAttempts: 2, maxDelayMs: 5 },
      runtime,
    });
    const model = adapter.createModel({
      providerId: "prov",
      modelId: "alpha",
      providerConfig: testProviderConfig("prov"),
      modelConfig: testModelConfig(),
      options: { maxOutputTokens: 32_000, reasoningLevel: "disabled" },
    });

    const events: ModelNetworkStatusEvent[] = [];
    const requests: Promise<unknown>[] = [];
    for (let actor = 0; actor < ACTORS; actor += 1) {
      const activity = createActorModelActivity({
        port: governor,
        runId: "run-start-plan",
        handlers: { onWaiting: () => {}, onExecuting: () => {} },
      });
      const statusSink: ModelStatusSink = { publish: (event) => void events.push(event) };
      const send = (querySource: string, toolCallId?: string) =>
        runWithModelInvocationContext(
          {
            metadata: { querySource, ...(toolCallId === undefined ? {} : { toolCallId }) },
            modelRequestAdmission: activity.admission as ModelRequestAdmission,
            // The budget calls the context (the runtime layer of the core is bound by taskType; here it is directly given to the workflow gear).
            modelRetryBudget: ModelRetryBudget.Unbounded,
            statusSink,
          },
          () => model.generateText({ messages: [{ role: "user", content: "Ping" }] }),
        );
      requests.push(send("workflow_child"));
      for (let tool = 0; tool < TOOL_REQUESTS_PER_ACTOR; tool += 1) {
        requests.push(send("web_search_tool", `tc-${actor}-${tool}`));
      }
    }
    const results = await Promise.allSettled(requests);

    // None fail: 3008 within the workflow is a retry, not a termination.
    expect(results.filter((result) => result.status === "rejected")).toEqual([]);
    expect(concurrencyLimited).toBeGreaterThan(0);
    // The manager got the signal: the cap converged below the ceiling.
    const snapshot = governor.snapshot(key)!;
    expect(snapshot.cap).toBeLessThan(DEFAULT_CONCURRENCY);
    expect(snapshot.inFlight).toBe(0);
    // Each 3008 is reported as a retryable failure + a retry_scheduled{rate_limited}; there is no terminating failed.
    const failed = events.filter((event) => event.type === "model_request_failed");
    expect(failed.length).toBe(concurrencyLimited);
    expect(failed.every((event) => event.retryable === true)).toBe(true);
    const scheduled = events.filter((event) => event.type === "model_retry_scheduled");
    expect(scheduled.length).toBe(concurrencyLimited);
    expect(scheduled.every((event) => event.reason === "rate_limited")).toBe(true);
  });
});

/**
 * Master agent retry reference cooling closed loop (docs/dynamic-workflow/concurrency.md "Where the port is bound"):
 * truth controller observer + truth adapter runner. The cooling left by other requests on the bucket, the first request of the main agent will not be viewed, and retry will wait;
 * When the master agent hits the wall alone, it leaves its own estimated cooldown without stretching its own next retry.
 */
describe("workflow concurrency — master agent retry reference same bucket cooling (true manager + true runner)", () => {
  const MODEL = { providerId: "prov", modelId: "alpha" };

  function mainAgentHarness(options: {
    failures: number;
    backoffMs: number;
    /** Number of times a physics request returns an empty completion with zero output (since 1). */
    emptyAt?: number[];
  }) {
    const governor = createWorkflowConcurrencyGovernor({ defaultConcurrency: DEFAULT_CONCURRENCY });
    const calls: number[] = [];
    const runtime: AiSdkModelRuntime = {
      async generateText() {
        calls.push(Date.now());
        if (options.emptyAt?.includes(calls.length)) {
          return { finishReason: "other", text: "", usage: usage(0) } as never;
        }
        if (calls.length <= options.failures) {
          throw Object.assign(new Error("rate limited"), { isRetryable: true, statusCode: 429 });
        }
        return { text: "ok", finishReason: "stop", usage: usage(1), totalUsage: usage(1) } as never;
      },
      streamText() {
        throw new Error("not used");
      },
    };
    const adapter = new AiSdkModelAdapter({
      retry: {
        backoffFactor: 1,
        baseDelayMs: options.backoffMs,
        jitter: false,
        maxAttempts: options.failures + 2,
        maxDelayMs: options.backoffMs,
      },
      runtime,
    });
    const model = adapter.createModel({
      ...MODEL,
      providerConfig: testProviderConfig(MODEL.providerId),
      modelConfig: testModelConfig(),
      options: { maxOutputTokens: 32_000, reasoningLevel: "disabled" },
    });
    const events: ModelNetworkStatusEvent[] = [];
    const sendAsMainAgent = () =>
      runWithModelInvocationContext(
        {
          metadata: { querySource: "main_turn" },
          modelRequestAdmission: governor.observer(),
          statusSink: { publish: (event) => void events.push(event) },
        },
        () => model.generateText({ messages: [{ role: "user", content: "Ping" }] }),
      );
    const retryDelays = () =>
      events.flatMap((event) => (event.type === "model_retry_scheduled" ? [event.delayMs] : []));
    return { governor, calls, events, sendAsMainAgent, retryDelays };
  }

  it("The sub-agent's 1302 leaves estimated cooling: the main agent sends out the first request immediately, and retries until the cooling-off ends; the gate of the sub-agent pool remains open as usual.", async () => {
    const { governor, calls, sendAsMainAgent, retryDelays } = mainAgentHarness({
      failures: 1,
      backoffMs: 5,
    });
    const key = workflowConcurrencyKey(MODEL as never);
    const subagents = governor.sessionSubagents("parent");
    // A sub-agent request hits 1302 without Retry-After, and its own backoff is 400ms.
    const subagentTicket = await subagents.acquire({ model: MODEL });
    void subagentTicket.publish({
      type: "model_retry_scheduled",
      reason: "rate_limited",
      delayMs: 400,
      nextAttempt: 2,
      message: "1302",
    } as never);
    expect(governor.snapshot(key)?.cooldownUntil).toBeUndefined();

    const startedAt = Date.now();
    await sendAsMainAgent();

    // The first request does not see the cooldown.
    expect(calls[0]! - startedAt).toBeLessThan(50);
    // What the retry waits for is the remaining cooldown (about 400ms), not the 5ms local backoff.
    const [delay] = retryDelays();
    expect(delay).toBeGreaterThan(300);
    expect(delay).toBeLessThanOrEqual(400);
    expect(calls[1]! - calls[0]!).toBeGreaterThanOrEqual(delay! - 10);
    // It is estimated that the cooling is only given to the main agent: the controller is not cooled, and the fast path of the child agent pool is hit as usual.
    expect(governor.snapshot(key)?.cooldownUntil).toBeUndefined();
    const again = subagents.tryAcquire!({ model: MODEL });
    expect(again).toBeDefined();
    again!.release();
  });

  it("The main agent hits the wall alone: ​​the retry wait is the same as the local backoff sequence, and its estimated cooling time does not extend itself.", async () => {
    const backoffMs = 40;
    const { retryDelays, sendAsMainAgent } = mainAgentHarness({ failures: 3, backoffMs });
    await sendAsMainAgent();
    expect(retryDelays()).toEqual([backoffMs, backoffMs, backoffMs]);
  });

  it("Empty completion retry also waits until the cooling of the same bucket ends (the second physical request will not be earlier than the cooling)", async () => {
    const { governor, calls, sendAsMainAgent, retryDelays } = mainAgentHarness({
      failures: 0,
      backoffMs: 5,
      emptyAt: [1],
    });
    const subagentTicket = await governor.sessionSubagents("parent").acquire({ model: MODEL });
    void subagentTicket.publish({
      type: "model_retry_scheduled",
      reason: "rate_limited",
      delayMs: 400,
      nextAttempt: 2,
      message: "1302",
    } as never);

    await sendAsMainAgent();

    expect(calls).toHaveLength(2);
    const [delay] = retryDelays();
    expect(delay).toBeGreaterThan(300);
    expect(delay).toBeLessThanOrEqual(400);
    expect(calls[1]! - calls[0]!).toBeGreaterThanOrEqual(delay! - 10);
  });

  it("Empty completion Retry does not change the manager signal: still press ended to settle, the successful streak will not be cleared, and will return to zero on the fly", async () => {
    const { governor, sendAsMainAgent } = mainAgentHarness({
      failures: 0,
      backoffMs: 5,
      emptyAt: [2],
    });
    const key = workflowConcurrencyKey(MODEL as never);
    await sendAsMainAgent(); // The first physical request was successful: streak 1
    await sendAsMainAgent(); // The 2nd empty completion (ended, streak does not move) → the 3rd success: streak 2
    const snapshot = governor.snapshot(key)!;
    expect(snapshot.successStreak).toBe(2);
    expect(snapshot.cap).toBe(DEFAULT_CONCURRENCY);
    expect(snapshot.inFlight).toBe(0);
  });
});
