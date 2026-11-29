import { runWithModelInvocationContext } from "@pixcode/contracts";
import { TestAiSdkModelAdapter, TestProviderConfigFixture } from "./test-provider-config.js";
import { describe, expect, it, vi } from "vitest";
import { refreshOffPeakRequestAuth } from "../src/model/off-peak-request-auth.js";
const scope = "a".repeat(64);
const auth = {
  apiKey: "pixcode-jwt",
  accountScope: scope,
  apiKeyId: "old-key-id",
  headers: {
    Authorization: "Bearer pixcode-jwt",
    "X-Coding-Plan-Api-Key": "old-pat",
    "X-Off-Peak-Ticket-ID": "ticket",
    "account-project": "project",
  },
};
const input = { providerId: "account:pixcode-off-peak", modelId: "glm", attempt: 1 };
const accountAccess = { type: "account", accountType: "account-provider", mode: "off-peak" } as const;

describe("PAT is refreshed every time the model is requested during idle time.", () => {
  it("Resolve to owner every time, update PAT and keep the ticket and identity header of this round", async () => {
    let generation = 0;
    const refresh = vi.fn(async () => ({
      headersApplied: true,
      requestAuth: {
        apiKey: `pat-${++generation}`,
        apiKeyId: `key-id-${generation}`,
        accountScope: scope,
      },
    }));
    for (const attempt of [1, 2]) {
      const result = await refreshOffPeakRequestAuth({
        auth,
        input: { ...input, attempt },
        accountAccess,
        refresh,
      });
      expect(result).toEqual({
        ...auth,
        apiKeyId: `key-id-${attempt}`,
        headers: { ...auth.headers, "X-Coding-Plan-Api-Key": `pat-${attempt}` },
      });
    }
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(refresh.mock.calls[0]?.[0]).toMatchObject({
      expectedAccountScope: scope,
      accountAccess,
    });
  });
  it("Missing owner or refusal to refresh must not inherit static PAT", async () => {
    await expect(refreshOffPeakRequestAuth({ auth, input, accountAccess })).rejects.toThrow();
    await expect(
      refreshOffPeakRequestAuth({
        auth,
        input,
        accountAccess,
        refresh: async () => {
          throw new Error("scope changed");
        },
      }),
    ).rejects.toThrow("scope changed");
    await expect(
      refreshOffPeakRequestAuth({
        auth,
        input,
        accountAccess,
        refresh: async () => ({
          headersApplied: true,
          requestAuth: { apiKey: "other-pat", accountScope: "b".repeat(64) },
        }),
      }),
    ).rejects.toThrow();
  });
  it("Preserve mock static injection without real Token", async () => {
    const refresh = vi.fn();
    const mock = { apiKey: "mock", headers: { "X-Coding-Plan-Api-Key": "mock" } };
    expect(await refreshOffPeakRequestAuth({ auth: mock, input, accountAccess, refresh })).toBe(
      mock,
    );
    expect(refresh).not.toHaveBeenCalled();
  });
});

it("The real runner's continuous requests for the same idle model are also refreshed to the owner, not only the first dispatch refresh", async () => {
  // Prepare the test dependencies during the file loading phase, and the assertion only tests the refresh of each request, excluding cold loading time.
  const seen: string[] = [];
  const adapter = new TestAiSdkModelAdapter({
    registry: new TestProviderConfigFixture({
      providers: {
        idle: {
          kind: "anthropic",
          accountMode: "off-peak",
          baseURL: "https://pixcode.uthakkan.in/api/v1/off-peak/anthropic",
        },
      },
    }),
    runtime: {
      async generateText(options) {
        seen.push(new Headers(options.headers).get("X-Coding-Plan-Api-Key")!);
        expect(new Headers(options.headers).get("X-Off-Peak-Ticket-ID")).toBe("ticket");
        return {
          text: "ok",
          finishReason: "stop",
          usage: { inputTokens: 1, outputTokens: 1 },
          totalUsage: { inputTokens: 1, outputTokens: 1 },
        } as never;
      },
      streamText() {
        throw Error("unused");
      },
    },
  });
  const model = adapter.createModel({
    providerId: "idle",
    modelId: "glm",
    accountMode: "off-peak",
    requestDependencies: { requestAuth: { source: { resolve: async () => auth } } },
  });
  let count = 0;
  const refresh = vi.fn(async (request) => {
    expect(request.expectedAccountScope).toBe(scope);
    expect(request.accountAccess.mode).toBe("off-peak");
    return {
      headersApplied: true,
      requestAuth: { apiKey: `fresh-${++count}`, accountScope: scope },
    };
  });
  for (const _ of [1, 2]) {
    await runWithModelInvocationContext({ refreshRuntimeHeadersBeforeAttempt: refresh }, () =>
      model.generateText({ messages: [{ role: "user", content: "continue" }] }),
    );
  }
  expect(seen).toEqual(["fresh-1", "fresh-2"]);
});
