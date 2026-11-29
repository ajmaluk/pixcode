import { describe, expect, it, vi } from "vitest";
import { APICallError } from "@ai-sdk/provider";
import { AccountRequestRetry } from "../src/model/account-request-retry.js";
import type { AiSdkModelTextRequest, ResolvedAiSdkModel } from "../src/model/runner-runtime.js";

const scope = "a".repeat(64);
const rejected = new APICallError({
  message: "Unauthorized",
  statusCode: 401,
  url: "https://model.test",
  requestBodyValues: {},
});
function fixture(
  mode = "individual-coding-plan",
  refresh = vi.fn(async () => ({
    headersApplied: true,
    requestAuth: { apiKey: "pat-1", accountScope: scope },
  })),
) {
  const request = {
    refreshRuntimeHeadersBeforeAttempt: refresh,
  } as unknown as AiSdkModelTextRequest;
  const retry = new AccountRequestRetry(request, { accountAccess: { mode } } as ResolvedAiSdkModel);
  const run = () =>
    retry.prepareRequest(request).refreshRuntimeHeadersBeforeAttempt!({
      attempt: 1,
      providerId: "account",
      modelId: "model",
    });
  return { retry, run, refresh, request };
}
describe("PAT requests a restore", () => {
  it("After 401, the original scope and failed PAT fingerprint are carried, at most once", async () => {
    const { retry, run, refresh } = fixture();
    await run();
    expect(retry.claim(rejected)).toBe(true);
    expect(retry.extraAttempts).toBe(1);
    await run();
    expect(refresh.mock.calls[1]?.[0]).toMatchObject({
      expectedAccountScope: scope,
      rejectedProjectTokenFingerprint: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
    expect(retry.claim(rejected)).toBe(false);
  });
  it.each(["start-plan", "highspeed"])("%s does not enter PAT recovery", async (mode) => {
    const { retry, run } = fixture(mode);
    await run();
    expect(retry.claim(rejected)).toBe(false);
  });
  it("Committed output, 403, not returned to PAT scope, and cancellation are not restored", async () => {
    const { retry, run } = fixture();
    await run();
    expect(retry.claim(rejected, true)).toBe(false);
    expect(
      retry.claim(
        new APICallError({
          message: "Forbidden",
          statusCode: 403,
          url: "https://model.test",
          requestBodyValues: {},
        }),
      ),
    ).toBe(false);
    const manual = fixture(
      "individual-coding-plan",
      vi.fn(async () => ({ headersApplied: true, requestAuth: { apiKey: "manual" } })) as never,
    );
    await manual.run();
    expect(manual.retry.claim(rejected)).toBe(false);
    const cancelled = fixture();
    await cancelled.run();
    const controller = new AbortController();
    cancelled.request.abortSignal = controller.signal;
    controller.abort();
    expect(cancelled.retry.claim(rejected)).toBe(false);
  });
  it("Do not initiate a second model request when renewing the certificate in response to a scope change", async () => {
    let calls = 0;
    const { retry, run } = fixture(
      "team-coding-plan",
      vi.fn(async () => ({
        headersApplied: true,
        requestAuth: { apiKey: "pat", accountScope: ++calls === 1 ? scope : "b".repeat(64) },
      })),
    );
    await run();
    expect(retry.claim(rejected)).toBe(true);
    await expect(run()).rejects.toThrow("project_token_scope_invalidated");
  });
});
