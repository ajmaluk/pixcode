// project-token-network-retry: When cold cache certificate replacement encounters network disconnection/timeout, the Host originally responded with headersApplied:false.
// Agent treats RuntimeHeadersRefreshError as non-retryable and the entire round fails before the first model attempt.
// (Feedback ZCT-2122890271808978944, etc., `reason=unknown retryable=false`).
// Real link: AiSdkModelAdapter → runner-stream / runner-generate → resolveModelForAttempt;
// Replaces only outer boundaries: the Host's refreshRuntimeHeadersBeforeAttempt port with the model runtime.
import { APICallError } from "@ai-sdk/provider";
import { ModelErrorCode, type ModelStatusEvent } from "@pixcode/contracts";
import { PIXCODE_PROVIDER_PROJECT_TOKEN_NETWORK_ERROR } from "@pixcode/shared";
import { describe, expect, it } from "vitest";
import type { AiSdkModelRuntime } from "../src/model/runner.js";
import {
  TestAiSdkModelAdapter as AiSdkModelAdapter,
  TestProviderConfigFixture,
} from "./test-provider-config.js";
import { executeAdapterGenerateText, executeAdapterStreamText } from "./test-adapter-model.js";

const PROVIDER_ID = "account:pixcode-individual-coding-plan";
const NETWORK = "project_token_network_error";
const TIMEOUT = "project_token_timeout";
// -32031 is a non-retry error that Agent wraps headersApplied:false into, see provider-runtime-headers.ts.
const NOT_APPLIED = -32031;

function hostFailure(message: string, code: number): Error {
  return Object.assign(new Error(message), { code });
}

function refreshFailingTimes(failures: number, message: string, code: number) {
  const attempts: number[] = [];
  return {
    attempts,
    async refresh({ attempt }: { attempt: number }) {
      attempts.push(attempt);
      if (attempts.length <= failures) throw hostFailure(message, code);
      return { headersApplied: true, requestAuth: { apiKey: "project-token" } };
    },
  };
}

function runtime(upstream: { calls: number }): AiSdkModelRuntime {
  return {
    async generateText() {
      upstream.calls += 1;
      return { text: "done", finishReason: "stop", usage: usage(), totalUsage: usage() } as never;
    },
    streamText() {
      upstream.calls += 1;
      return {
        fullStream: (async function* () {
          yield { type: "text-delta", id: "t1", text: "done" };
          yield { type: "finish", finishReason: "stop", totalUsage: usage() };
        })(),
      } as never;
    },
  };
}

function adapterFor(upstream: { calls: number }, maxAttempts: number) {
  return new AiSdkModelAdapter({
    registry: new TestProviderConfigFixture({
      providers: {
        [PROVIDER_ID]: {
          kind: "anthropic",
          apiKey: "initial",
          baseURL: "https://api.anthropic.com/api/anthropic",
        },
      },
    }),
    retry: { baseDelayMs: 0, jitter: false, maxAttempts, maxDelayMs: 0 },
    runtime: runtime(upstream),
  });
}

async function runStream(options: {
  maxAttempts: number;
  failures: number;
  message: string;
  code: number;
}) {
  const upstream = { calls: 0 };
  const statusEvents: ModelStatusEvent[] = [];
  const port = refreshFailingTimes(options.failures, options.message, options.code);
  let text = "";
  const error = await (async () => {
    for await (const event of executeAdapterStreamText(adapterFor(upstream, options.maxAttempts), {
      providerId: PROVIDER_ID as never,
      modelId: "GLM-5.3" as never,
      accountMode: "individual-coding-plan",
      messages: [{ role: "user", content: "Ping" }],
      statusSink: { publish: (event) => statusEvents.push(event) },
      refreshRuntimeHeadersBeforeAttempt: port.refresh,
    })) {
      if (event.type === "text_delta") text += event.text;
    }
  })().then(
    () => undefined,
    (caught: unknown) => caught as Error,
  );
  const retries = statusEvents.flatMap((event) =>
    event.type === "model_retry_scheduled" ? [event] : [],
  );
  return { error, port, retries, text, upstream };
}

describe("Project Token Network/Timeout Failure Reuse Model Retry Budget", () => {
  for (const message of [NETWORK, TIMEOUT]) {
    it(`stream: ${message} backs off and retries on network_error, then the turn succeeds after recovery`, async () => {
      const result = await runStream({
        maxAttempts: 3,
        failures: 2,
        message,
        code: PIXCODE_PROVIDER_PROJECT_TOKEN_NETWORK_ERROR,
      });
      expect(result.error).toBeUndefined();
      expect(result.text).toBe("done");
      expect(result.port.attempts).toEqual([1, 2, 3]);
      expect(result.upstream.calls).toBe(1);
      expect(result.retries.map((event) => event.reason)).toEqual([
        "network_error",
        "network_error",
      ]);
      // The interface selects text by errorCode; "Rereading request verification configuration" cannot be used.
      expect(
        result.retries.some(
          (event) => event.errorCode === ModelErrorCode.ModelRequestVerificationConfigNetwork,
        ),
      ).toBe(false);
    });
  }

  it("stream: Continuous failure will end with the original error code after exhausting the existing budget, and no model request will be sent.", async () => {
    const result = await runStream({
      maxAttempts: 3,
      failures: 99,
      message: NETWORK,
      code: PIXCODE_PROVIDER_PROJECT_TOKEN_NETWORK_ERROR,
    });
    expect(result.error?.message).toBe(NETWORK);
    expect(result.port.attempts).toEqual([1, 2, 3]);
    expect(result.upstream.calls).toBe(0);
    expect(result.retries).toHaveLength(2);
  });

  it("The old response form (headersApplied:false) will not automatically retry even if the text is the same.", async () => {
    for (const message of [NETWORK, TIMEOUT]) {
      const result = await runStream({ maxAttempts: 3, failures: 99, message, code: NOT_APPLIED });
      expect(result.error?.message).toBe(message);
      expect(result.port.attempts).toEqual([1]);
      expect(result.retries).toHaveLength(0);
    }
  });

  it("Other certificate replacement failure codes keep failing immediately.", async () => {
    for (const message of [
      "project_token_http_503",
      "project_token_http_401",
      "project_token_invalid_response",
      "project_token_scope_invalidated",
    ]) {
      const result = await runStream({ maxAttempts: 3, failures: 99, message, code: NOT_APPLIED });
      expect(result.error?.message).toBe(message);
      expect(result.port.attempts).toEqual([1]);
      expect(result.retries).toHaveLength(0);
    }
  });

  it("generate: Retry the same error as a network error", async () => {
    const upstream = { calls: 0 };
    const port = refreshFailingTimes(1, NETWORK, PIXCODE_PROVIDER_PROJECT_TOKEN_NETWORK_ERROR);
    const result = await executeAdapterGenerateText(adapterFor(upstream, 2), {
      providerId: PROVIDER_ID as never,
      modelId: "GLM-5.3" as never,
      accountMode: "individual-coding-plan",
      messages: [{ role: "user", content: "Ping" }],
      refreshRuntimeHeadersBeforeAttempt: port.refresh,
    });
    expect(result.text).toBe("done");
    expect(port.attempts).toEqual([1, 2]);
    expect(upstream.calls).toBe(1);
  });

  it("401 Recovery for certificate replacement and network disconnection: merged into the network_error budget, and re-issued as a normal request next time", async () => {
    // 401 recovery re-issuance encounters network disconnection/timeout, which is also a transmission failure; the Host has deleted the cache of the rejected PAT.
    // The next attempt without the failure fingerprint will only get a new PAT. The recovery budget has been used, so no more 401 recovery is required.
    const scope = "a".repeat(64);
    let modelCalls = 0;
    const statusEvents: ModelStatusEvent[] = [];
    const adapter = new AiSdkModelAdapter({
      registry: new TestProviderConfigFixture({
        providers: {
          [PROVIDER_ID]: {
            kind: "anthropic",
            apiKey: "initial",
            baseURL: "https://api.anthropic.com/api/anthropic",
          },
        },
      }),
      retry: { baseDelayMs: 0, jitter: false, maxAttempts: 3, maxDelayMs: 0 },
      runtime: {
        async generateText() {
          modelCalls += 1;
          if (modelCalls === 1)
            throw new APICallError({
              message: "Unauthorized",
              statusCode: 401,
              url: "https://api.anthropic.com/api/anthropic",
              requestBodyValues: {},
            });
          return { text: "done", finishReason: "stop", usage: usage(), totalUsage: usage() } as never;
        },
        streamText() {
          throw new Error("not used");
        },
      },
    });
    const calls: { rejected: boolean; expectedScope: boolean }[] = [];
    let recoveryFailed = false;
    const result = await executeAdapterGenerateText(adapter, {
      providerId: PROVIDER_ID as never,
      modelId: "GLM-5.3" as never,
      accountMode: "individual-coding-plan",
      messages: [{ role: "user", content: "Ping" }],
      statusSink: { publish: (event) => statusEvents.push(event) },
      refreshRuntimeHeadersBeforeAttempt: async (input) => {
        calls.push({
          rejected: Boolean(input.rejectedProjectTokenFingerprint),
          expectedScope: Boolean(input.expectedAccountScope),
        });
        if (input.rejectedProjectTokenFingerprint && !recoveryFailed) {
          recoveryFailed = true;
          throw hostFailure(NETWORK, PIXCODE_PROVIDER_PROJECT_TOKEN_NETWORK_ERROR);
        }
        return {
          headersApplied: true,
          requestAuth: { apiKey: `pat-${calls.length}`, accountScope: scope },
        };
      },
    });
    expect(result.text).toBe("done");
    expect(calls).toEqual([
      { rejected: false, expectedScope: false },
      { rejected: true, expectedScope: true },
      { rejected: false, expectedScope: false },
    ]);
    expect(modelCalls).toBe(2);
    expect(
      statusEvents.flatMap((event) => (event.type === "model_retry_scheduled" ? [event.reason] : [])),
    ).toContain("network_error");
  });

  it("Cancellation while waiting: no more certificates will be exchanged, and no model requests will be issued.", async () => {
    const upstream = { calls: 0 };
    const controller = new AbortController();
    const attempts: number[] = [];
    const adapter = new AiSdkModelAdapter({
      registry: new TestProviderConfigFixture({
        providers: {
          [PROVIDER_ID]: {
            kind: "anthropic",
            apiKey: "initial",
            baseURL: "https://api.anthropic.com/api/anthropic",
          },
        },
      }),
      // Enter a 60-second backoff after the first failure; cancellation must end immediately, rather than waiting until the next license renewal.
      retry: { baseDelayMs: 60_000, jitter: false, maxAttempts: 3, maxDelayMs: 60_000 },
      runtime: runtime(upstream),
    });
    const request = executeAdapterGenerateText(adapter, {
      providerId: PROVIDER_ID as never,
      modelId: "GLM-5.3" as never,
      accountMode: "individual-coding-plan",
      messages: [],
      abortSignal: controller.signal,
      statusSink: {
        publish: (event) => {
          if (event.type === "model_retry_scheduled") controller.abort();
        },
      },
      refreshRuntimeHeadersBeforeAttempt: async ({ attempt }) => {
        attempts.push(attempt);
        throw hostFailure(NETWORK, PIXCODE_PROVIDER_PROJECT_TOKEN_NETWORK_ERROR);
      },
    });
    await expect(request).rejects.toThrow();
    expect(attempts).toEqual([1]);
    expect(upstream.calls).toBe(0);
  });
});

function usage() {
  return {
    inputTokens: 1,
    outputTokens: 1,
    totalTokens: 2,
    inputTokenDetails: {
      noCacheTokens: 1,
      cacheReadTokens: undefined,
      cacheWriteTokens: undefined,
    },
    outputTokenDetails: { textTokens: 1, reasoningTokens: undefined },
  };
}
