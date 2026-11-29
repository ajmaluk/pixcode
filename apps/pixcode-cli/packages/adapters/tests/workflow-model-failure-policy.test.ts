import { describe, expect, it } from "vitest";
import { ModelErrorCode, ModelFailureReason, ModelRetryBudget } from "@pixcode/contracts";
import { AiSdkModelAdapterError } from "../src/model/errors.js";
import type { ClassifiedModelFailure } from "../src/model/failure-classifier.js";
import {
  WORKFLOW_UNRECOGNIZED_CODE_MAX_CONSECUTIVE,
  inspectWorkflowModelFailure,
  isPlausibleQuotaResetAt,
  nextUnrecognizedCodeStreak,
  parseQuotaResetAt,
  resolveWorkflowModelFailurePolicy,
  retryAllowedByFailurePolicy,
} from "../src/model/workflow-model-failure-policy.js";

// apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Terminal states": Stop set one line at a time, and retry everything else.
function failure(
  overrides: Partial<ClassifiedModelFailure> & Pick<ClassifiedModelFailure, "reason">,
): ClassifiedModelFailure {
  return {
    code: ModelErrorCode.ModelRequestFailed,
    message: "x",
    retryReason: "network_error",
    retryable: false,
    ...overrides,
  };
}

describe("resolveWorkflowModelFailurePolicy", () => {
  it("Stop set: Authentication / Not configured / Model unavailable / Invalid request / Quota", () => {
    expect(
      resolveWorkflowModelFailurePolicy(failure({ reason: ModelFailureReason.AuthFailed }), "1006"),
    ).toEqual({
      decision: "stop",
      kind: "auth",
    });
    expect(
      resolveWorkflowModelFailurePolicy(failure({ reason: ModelFailureReason.AuthFailed }), "3007"),
    ).toEqual({
      decision: "stop",
      kind: "auth",
    });
    expect(
      resolveWorkflowModelFailurePolicy(
        failure({ reason: ModelFailureReason.ProviderNotConfigured }),
        undefined,
      ),
    ).toEqual({ decision: "stop", kind: "not_configured" });
    expect(
      resolveWorkflowModelFailurePolicy(
        failure({ code: ModelErrorCode.ModelConfigMissing, reason: ModelFailureReason.Unknown }),
        undefined,
      ),
    ).toEqual({ decision: "stop", kind: "not_configured" });
    expect(
      resolveWorkflowModelFailurePolicy(
        failure({ code: ModelErrorCode.ModelNotFound, reason: ModelFailureReason.InvalidRequest }),
        "3006",
      ),
    ).toEqual({ decision: "stop", kind: "model_unavailable" });
    expect(
      resolveWorkflowModelFailurePolicy(
        failure({
          code: ModelErrorCode.InvalidModelRequest,
          reason: ModelFailureReason.InvalidRequest,
        }),
        "3001",
      ),
    ).toEqual({ decision: "stop", kind: "invalid_request" });
    expect(
      resolveWorkflowModelFailurePolicy(
        failure({
          code: ModelErrorCode.InvalidModelRequest,
          reason: ModelFailureReason.InvalidRequest,
          statusCode: 400,
        }),
        undefined,
      ),
    ).toEqual({ decision: "stop", kind: "invalid_request" });
    // 1005 is invalid_request in the classifier: quota is determined by code, before reason.
    expect(
      resolveWorkflowModelFailurePolicy(
        failure({ reason: ModelFailureReason.InvalidRequest }),
        "1005",
      ),
    ).toEqual({
      decision: "stop",
      kind: "quota",
    });
  });

  it("The concurrency limit is 3008/3009/3010 and everything else is retry (including classifiers that cannot be retried)", () => {
    for (const code of ["3008", "3009", "3010"]) {
      expect(
        resolveWorkflowModelFailurePolicy(
          failure({
            code: ModelErrorCode.ModelRateLimited,
            reason: ModelFailureReason.RateLimited,
            retryable: false,
          }),
          code,
        ),
      ).toEqual({ decision: "retry" });
    }
    for (const reason of [
      ModelFailureReason.RateLimited,
      ModelFailureReason.ProviderOverloaded,
      ModelFailureReason.ServerError,
      ModelFailureReason.NetworkError,
      ModelFailureReason.Timeout,
      ModelFailureReason.StreamIdleTimeout,
      ModelFailureReason.Unknown,
      ModelFailureReason.TlsError,
      ModelFailureReason.ProxyError,
    ]) {
      expect(resolveWorkflowModelFailurePolicy(failure({ reason }), undefined)).toEqual({
        decision: "retry",
      });
    }
    for (const code of ["1008", "1314", "1315", "2007"]) {
      expect(
        resolveWorkflowModelFailurePolicy(failure({ reason: ModelFailureReason.Unknown }), code),
      ).toEqual({
        decision: "retry",
      });
    }
    // Response parsing failures are also marked as invalid_request by the classifier, but that is not the provider rejecting the request: ask again.
    expect(
      resolveWorkflowModelFailurePolicy(
        failure({
          code: ModelErrorCode.InvalidModelResponse,
          reason: ModelFailureReason.InvalidRequest,
        }),
        undefined,
      ),
    ).toEqual({ decision: "retry" });
  });

  it("context exceeded and canceled each have their own rulings", () => {
    expect(
      resolveWorkflowModelFailurePolicy(
        failure({ reason: ModelFailureReason.ContextExceeded }),
        "1261",
      ),
    ).toEqual({
      decision: "context_exceeded",
    });
    expect(
      resolveWorkflowModelFailurePolicy(
        failure({ reason: ModelFailureReason.Cancelled }),
        undefined,
      ),
    ).toEqual({
      decision: "cancelled",
    });
  });
});

describe("retryAllowedByFailurePolicy", () => {
  const busy = failure({
    code: ModelErrorCode.ModelRateLimited,
    reason: ModelFailureReason.RateLimited,
    retryable: false,
  });
  it("Bounded budget is still retryable for reading classifiers (the main dialogue remains unchanged)", () => {
    expect(retryAllowedByFailurePolicy(busy, undefined, "3008")).toBe(false);
    expect(retryAllowedByFailurePolicy(busy, ModelRetryBudget.Default, "3008")).toBe(false);
    expect(retryAllowedByFailurePolicy({ ...busy, retryable: true }, undefined, undefined)).toBe(
      true,
    );
  });
  it("Uncapped budget read strategy table", () => {
    expect(retryAllowedByFailurePolicy(busy, ModelRetryBudget.Unbounded, "3008")).toBe(true);
    expect(
      retryAllowedByFailurePolicy(
        failure({ reason: ModelFailureReason.AuthFailed }),
        ModelRetryBudget.Unbounded,
        "1006",
      ),
    ).toBe(false);
    expect(retryAllowedByFailurePolicy(busy, ModelRetryBudget.Unbounded, "1308")).toBe(false);
  });
});

describe("inspectWorkflowModelFailure", () => {
  it("Read adapter errors by shape (either directly or with a layer of cause), bringing out the facts required to spell ProviderStop", () => {
    const adapterError = new AiSdkModelAdapterError(
      ModelErrorCode.ModelRateLimited,
      "[1308] 已达到 5 小时的使用上限",
      {
        context: {
          reason: "rate_limited",
          retryable: false,
          providerCode: 1308,
          providerId: "account:pixcode-account-plan",
          modelId: "glm-5.3",
          retryAfterMs: 60_000,
        },
      },
    );
    const direct = inspectWorkflowModelFailure(adapterError);
    expect(direct).toMatchObject({
      policy: { decision: "stop", kind: "quota" },
      reason: "rate_limited",
      providerCode: "1308",
      providerId: "account:pixcode-account-plan",
      modelId: "glm-5.3",
      rawMessage: "[1308] 已达到 5 小时的使用上限",
    });
    expect(direct?.resetAt).toBeGreaterThan(Date.now());
    const wrapped = new Error("Subagent turn failed", { cause: adapterError });
    expect(inspectWorkflowModelFailure(wrapped)?.policy).toEqual({
      decision: "stop",
      kind: "quota",
    });
  });

  it("The upper limit of concurrency is retry; non-model layer errors return undefined", () => {
    const busy = new AiSdkModelAdapterError(
      ModelErrorCode.ModelRateLimited,
      "user concurrency limit exceeded",
      {
        context: { reason: "rate_limited", retryable: false, providerCode: "3008" },
      },
    );
    expect(inspectWorkflowModelFailure(busy)).toMatchObject({
      policy: { decision: "retry" },
      providerCode: "3008",
    });
    expect(inspectWorkflowModelFailure(new Error("tool crashed"))).toBeUndefined();
    expect(inspectWorkflowModelFailure(undefined)).toBeUndefined();
    // Adapter errors without reason (during construction) are not returned to the model layer.
    expect(
      inspectWorkflowModelFailure(
        new AiSdkModelAdapterError(ModelErrorCode.ModelRequestFailed, "x", { context: {} }),
      ),
    ).toBeUndefined();
  });
});

// Business code not recognized by the classifier (reason = unknown, such as 1113 in the 2026-10-16 incident): Originally infinite retry, a deterministic
// Server-side rejection will cause run to hang forever, leaving only stall notifications. Now it stops appearing **continuously** for the Nth time in the same request (kind
// other, can Resume); network errors, 5xx, current limiting still retry infinitely, and let the continuous count count from zero (MR! 3072 review CR-02).
describe("unrecognized provider codes", () => {
  const unknown = failure({ reason: ModelFailureReason.Unknown });
  const network = failure({ reason: ModelFailureReason.NetworkError });
  const limit = WORKFLOW_UNRECOGNIZED_CODE_MAX_CONSECUTIVE;

  /** Update the continuous count one by one according to the runner's approach, and return the strategy decision for each time. */
  function decide(sequence: readonly { failure: ClassifiedModelFailure; code?: string }[]) {
    let streak = 0;
    return sequence.map(({ failure: item, code }) => {
      streak = nextUnrecognizedCodeStreak(streak, item, code);
      return resolveWorkflowModelFailurePolicy(item, code, streak).decision;
    });
  }

  it("is 10 in a row", () => {
    expect(limit).toBe(10);
  });

  it("retries below the limit and stops at it", () => {
    expect(resolveWorkflowModelFailurePolicy(unknown, "1113", limit - 1)).toEqual({
      decision: "retry",
    });
    expect(resolveWorkflowModelFailurePolicy(unknown, "1113", limit)).toEqual({
      decision: "stop",
      kind: "other",
    });
    expect(resolveWorkflowModelFailurePolicy(unknown, "1314", limit + 5)).toEqual({
      decision: "stop",
      kind: "other",
    });
  });

  it("counts only consecutive unknown codes: any other failure starts the count again", () => {
    expect(nextUnrecognizedCodeStreak(0, unknown, "1113")).toBe(1);
    expect(nextUnrecognizedCodeStreak(4, unknown, "1113")).toBe(5);
    expect(nextUnrecognizedCodeStreak(4, network, undefined)).toBe(0);
    expect(nextUnrecognizedCodeStreak(4, unknown, undefined)).toBe(0);
    expect(nextUnrecognizedCodeStreak(4, network, "1234")).toBe(0);
  });

  it("does not stop on one unknown code after nine network errors", () => {
    const decisions = decide([
      ...Array.from({ length: limit - 1 }, () => ({ failure: network })),
      { failure: unknown, code: "1113" },
    ]);
    expect(decisions.every((decision) => decision === "retry")).toBe(true);
  });

  it("does not stop while unknown codes alternate with network errors", () => {
    const decisions = decide(
      Array.from({ length: limit * 3 }, (_, index) =>
        index % 2 === 0 ? { failure: unknown, code: "1113" } : { failure: network },
      ),
    );
    expect(decisions.every((decision) => decision === "retry")).toBe(true);
  });

  it("stops on the 10th unknown code in a row, even after earlier network errors", () => {
    const decisions = decide([
      { failure: network },
      { failure: network },
      ...Array.from({ length: limit }, () => ({ failure: unknown, code: "1113" })),
    ]);
    expect(decisions.slice(0, -1).every((decision) => decision === "retry")).toBe(true);
    expect(decisions.at(-1)).toBe("stop");
  });

  it("keeps retrying network, server and rate-limit failures, and an unknown reason with no code", () => {
    for (const reason of [
      ModelFailureReason.NetworkError,
      ModelFailureReason.ServerError,
      ModelFailureReason.RateLimited,
      ModelFailureReason.Timeout,
    ]) {
      expect(resolveWorkflowModelFailurePolicy(failure({ reason }), "1234", 50)).toEqual({
        decision: "retry",
      });
    }
    expect(resolveWorkflowModelFailurePolicy(unknown, undefined, 50)).toEqual({
      decision: "retry",
    });
  });

  it("caps the runner gate for workflow traffic only", () => {
    expect(
      retryAllowedByFailurePolicy(unknown, ModelRetryBudget.Unbounded, "1113", limit - 1),
    ).toBe(true);
    expect(retryAllowedByFailurePolicy(unknown, ModelRetryBudget.Unbounded, "1113", limit)).toBe(
      false,
    );
    // The bounded budget (main dialog) is still a retryable of the read-only classifier, regardless of the consecutive count.
    expect(retryAllowedByFailurePolicy(unknown, undefined, "1113", 1)).toBe(false);
  });

  it("reads the streak from the adapter error, so the driver stops where the runner gave up", () => {
    const at = (context: Record<string, unknown>) =>
      inspectWorkflowModelFailure(
        new AiSdkModelAdapterError(ModelErrorCode.ModelRequestFailed, "[1113] 账户异常", {
          context: { providerCode: 1113, reason: "unknown", retryable: false, ...context },
        }),
      )?.policy;
    expect(at({ unrecognizedCodeStreak: limit - 1 })).toEqual({ decision: "retry" });
    expect(at({ unrecognizedCodeStreak: limit })).toEqual({ decision: "stop", kind: "other" });
    // The number of attempts is no longer a criterion: on the 10th attempt, but the unknown code only appeared once in a row, try again.
    expect(at({ attempt: limit, unrecognizedCodeStreak: 1 })).toEqual({ decision: "retry" });
  });
});

// Reset time of quota stop (docs/dynamic-workflow/... "Resuming after a quota reset"): Retry-After takes priority;
// If not, read "Your quota will be reset at YYYY-MM-DD HH:MM:SS" from the provider text. The time is explained according to Beijing time——
// The copy comes from the account-provider server, and the time does not include time zone (2026-10 online sample, such as "will be reset at 2026-10-15 18:50:42").
describe("quota reset time", () => {
  const now = Date.parse("2026-10-15T08:00:00.000Z"); // Beijing time 16:00

  it("reads the reset time from the provider's message, as Beijing time", () => {
    expect(
      parseQuotaResetAt(
        "[1308] 已达到 5 小时的使用上限。您的限额将在 2026-10-15 18:50:42 重置",
        now,
      ),
    ).toBe(Date.parse("2026-10-15T10:50:42.000Z"));
    expect(
      parseQuotaResetAt("您已达到每周/每月使用上限，您的限额将在 2026-10-20 00:00:00 重置", now),
    ).toBe(Date.parse("2026-10-19T16:00:00.000Z"));
    // The complete form of the online original text: business code, copywriting, and request id each occupy a pair of square brackets; the numeric string of the request id is not a time.
    expect(
      parseQuotaResetAt(
        "[1308][已达到 5 小时的使用上限。您的限额将在 2026-10-15 18:50:42 重置。][20261015175300b9eb69fdbe0f4b93]",
        now,
      ),
    ).toBe(Date.parse("2026-10-15T10:50:42.000Z"));
  });

  it("ignores messages without a reset time, and times far outside a plausible window", () => {
    expect(parseQuotaResetAt("insufficient_quota", now)).toBeUndefined();
    expect(parseQuotaResetAt("您的限额将在 2019-01-01 00:00:00 重置", now)).toBeUndefined();
    expect(parseQuotaResetAt("您的限额将在 2027-06-01 00:00:00 重置", now)).toBeUndefined();
  });

  it("fills resetAt from the message when there is no Retry-After", () => {
    const inspected = inspectWorkflowModelFailure(
      new AiSdkModelAdapterError(
        ModelErrorCode.ModelRateLimited,
        "[1308] 已达到 5 小时的使用上限。您的限额将在 2099-01-01 00:00:00 重置",
        { context: { reason: "rate_limited", retryable: false, providerCode: "1308" } },
      ),
    );
    // 2099 is well beyond the reasonable window: better to leave it unfilled than to fill it for a ridiculous moment.
    expect(inspected?.resetAt).toBeUndefined();
    const soon = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const beijing = new Date(soon.getTime() + 8 * 60 * 60 * 1000).toISOString();
    const text = `${beijing.slice(0, 10)} ${beijing.slice(11, 19)}`;
    const fromMessage = inspectWorkflowModelFailure(
      new AiSdkModelAdapterError(
        ModelErrorCode.ModelRateLimited,
        `[1308] 已达到 5 小时的使用上限。您的限额将在 ${text} 重置`,
        { context: { reason: "rate_limited", retryable: false, providerCode: "1308" } },
      ),
    );
    expect(fromMessage?.resetAt).toBe(Math.floor(soon.getTime() / 1000) * 1000);
  });

  // MR !3072 Round 2 SG-01: Retry-After shares the same reasonable window as the original text.
  it("ignores a Retry-After outside the plausible window, and reads the message instead", () => {
    const quotaError = (retryAfterMs: number, message = "[1308] 已达到 5 小时的使用上限") =>
      inspectWorkflowModelFailure(
        new AiSdkModelAdapterError(ModelErrorCode.ModelRateLimited, message, {
          context: { reason: "rate_limited", retryable: false, providerCode: "1308", retryAfterMs },
        }),
      );
    const thirtyYears = 30 * 365 * 24 * 60 * 60 * 1000;
    for (const retryAfterMs of [thirtyYears, 36 * 24 * 60 * 60 * 1000, -60_000, 0, NaN, Infinity]) {
      expect(quotaError(retryAfterMs)?.resetAt).toBeUndefined();
    }
    // header is not credible, there are credible moments in the original text: use the original text.
    const soon = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const beijing = new Date(soon.getTime() + 8 * 60 * 60 * 1000).toISOString();
    const text = `${beijing.slice(0, 10)} ${beijing.slice(11, 19)}`;
    expect(quotaError(thirtyYears, `[1308] 您的限额将在 ${text} 重置`)?.resetAt).toBe(
      Math.floor(soon.getTime() / 1000) * 1000,
    );
    // Within the upper edge of the window (35 days), headers are used as usual.
    const before = Date.now();
    const monthly = quotaError(30 * 24 * 60 * 60 * 1000)?.resetAt;
    expect(monthly).toBeGreaterThanOrEqual(before + 30 * 24 * 60 * 60 * 1000);
  });

  it("judges plausibility with one window for both sources", () => {
    const now = Date.parse("2026-10-15T08:00:00.000Z");
    const day = 24 * 60 * 60 * 1000;
    expect(isPlausibleQuotaResetAt(now + 35 * day, now)).toBe(true);
    expect(isPlausibleQuotaResetAt(now + 35 * day + 1, now)).toBe(false);
    expect(isPlausibleQuotaResetAt(now - day, now)).toBe(true);
    expect(isPlausibleQuotaResetAt(now - day - 1, now)).toBe(false);
    expect(isPlausibleQuotaResetAt(Number.NaN, now)).toBe(false);
  });

  it("keeps Retry-After first when both are present", () => {
    const before = Date.now();
    const inspected = inspectWorkflowModelFailure(
      new AiSdkModelAdapterError(
        ModelErrorCode.ModelRateLimited,
        "[1308] 您的限额将在 2026-10-15 18:50:42 重置",
        {
          context: {
            reason: "rate_limited",
            retryable: false,
            providerCode: "1308",
            retryAfterMs: 60_000,
          },
        },
      ),
    );
    expect(inspected?.resetAt).toBeGreaterThanOrEqual(before + 60_000);
    expect(inspected?.resetAt).toBeLessThan(before + 120_000);
  });
});
