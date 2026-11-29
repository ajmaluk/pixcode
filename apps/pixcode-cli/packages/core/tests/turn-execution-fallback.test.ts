import { describe, expect, it } from "vitest";
import { ModelErrorCode, ModelProtocolError, ModelRetryBudget } from "@pixcode/contracts";
import {
  matchExecutionSelectionCreationFallback,
  matchExecutionSelectionFallback,
  resolveExecutionFallbackCandidates,
} from "../src/runtime/methods/turn-execution-fallback.js";
import { resolveExecutionModelRetryBudget } from "../src/runtime/methods/turn-model.js";

// docs/highspeed/highspeed-card-spec.md §2.2: Any failure of the acceleration request will return to the session model; when the card expires, the reason will be given separately according to 3402.
const HIGHSPEED_PROVIDER_ID = "account:pixcode-highspeed-card";
const SESSION_PROVIDER_ID = "builtin:pixcode-coding-plan";
const CARD_EXPIRED_CODE = "3402";
const declaration = {
  providerId: HIGHSPEED_PROVIDER_ID,
  rules: [
    { reason: "highspeed_card_expired" as const, providerErrorCode: CARD_EXPIRED_CODE },
    { reason: "highspeed_request_failed" as const },
  ],
};

/** Error shape after adapter normalization: attribution fields are all in context. */
function adapterError(
  context: Record<string, unknown>,
  message = "Model request failed.",
  code = "model_request_failed",
): Error {
  return Object.assign(new Error(message), {
    code,
    context: {
      providerId: HIGHSPEED_PROVIDER_ID,
      modelId: "GLM-5.3",
      source: "provider",
      ...context,
    },
    name: "AiSdkModelAdapterError",
  });
}

function match(
  error: unknown,
  overrides: Partial<Parameters<typeof matchExecutionSelectionFallback>[0]> = {},
) {
  return matchExecutionSelectionFallback({
    error,
    executionProviderId: HIGHSPEED_PROVIDER_ID,
    selectionFallback: declaration,
    turnAborted: false,
    ...overrides,
  });
}

describe("matchExecutionSelectionFallback", () => {
  it("The card expiration error code hits the first rule, the reason is highspeed_card_expired and brings back attribution", () => {
    expect(match(adapterError({ providerCode: CARD_EXPIRED_CODE, statusCode: 400 }))).toEqual({
      reason: "highspeed_card_expired",
      providerErrorCode: CARD_EXPIRED_CODE,
      statusCode: 400,
    });
  });

  it.each([
    ["401 auth failure", { statusCode: 401, reason: "auth_failed", retryable: false }],
    ["429 rate limit", { statusCode: 429, reason: "rate_limited", retryable: true }],
    ["5xx", { statusCode: 503, reason: "server_error", retryable: true }],
    ["network error (no HTTP status, no business code)", { reason: "network_error", retryable: true }],
    ["stream idle timeout", { reason: "stream_idle_timeout", retryable: true }],
    ["other business code", { providerCode: "1234", statusCode: 400 }],
  ])("%s hits the catch-all rule, the reason is highspeed_request_failed", (_label, context) => {
    expect(match(adapterError(context))?.reason).toBe("highspeed_request_failed");
  });

  it("There will be no return when there is no declaration, the user cancels, or the model in this step is not the declaration provider.", () => {
    const error = adapterError({ statusCode: 500 });
    expect(match(error, { selectionFallback: undefined })).toBeUndefined();
    expect(match(error, { turnAborted: true })).toBeUndefined();
    expect(match(error, { executionProviderId: SESSION_PROVIDER_ID })).toBeUndefined();
  });

  it("Do not return when failed attribution clearly points to another provider", () => {
    expect(
      match(adapterError({ providerId: SESSION_PROVIDER_ID, statusCode: 500 })),
    ).toBeUndefined();
  });

  it("Failures without upstream attribution or attribution to the local runtime will not be returned.", () => {
    expect(match(new Error("event store append failed"))).toBeUndefined();
    expect(
      match(adapterError({ source: "runtime", reason: "persistence_failed" })),
    ).toBeUndefined();
  });

  it("The context hyperwindow is not returned and handed over to reactive compact.", () => {
    expect(
      match(
        adapterError(
          { reason: "context_exceeded", statusCode: 400 },
          "Model request exceeded the provider context window.",
          "model_context_exceeded",
        ),
      ),
    ).toBeUndefined();
  });

  it("When only error code rules are declared, other failures will not be returned; the first hit of the rules is in the order of declaration.", () => {
    const expiredOnly = { providerId: HIGHSPEED_PROVIDER_ID, rules: [declaration.rules[0]!] };
    expect(
      match(adapterError({ statusCode: 500 }), { selectionFallback: expiredOnly }),
    ).toBeUndefined();
    expect(
      match(adapterError({ providerCode: CARD_EXPIRED_CODE }), { selectionFallback: expiredOnly })
        ?.reason,
    ).toBe("highspeed_card_expired");
    // Placing the baggage rules at the front will obscure the error code rules at the back: the order of declaration is the priority.
    const catchAllFirst = {
      providerId: HIGHSPEED_PROVIDER_ID,
      rules: [declaration.rules[1]!, declaration.rules[0]!],
    };
    expect(
      match(adapterError({ providerCode: CARD_EXPIRED_CODE }), { selectionFallback: catchAllFirst })
        ?.reason,
    ).toBe("highspeed_request_failed");
  });
});

describe("matchExecutionSelectionCreationFallback", () => {
  it.each([ModelErrorCode.ProviderNotFound, ModelErrorCode.ModelNotFound])(
    "%s falls back only when the execution Selection matches the declared provider",
    (code) => {
      const error = new ModelProtocolError(code, "selection unavailable");
      expect(
        matchExecutionSelectionCreationFallback({
          error,
          selection: { providerId: HIGHSPEED_PROVIDER_ID, modelId: "GLM-5.3" },
          selectionFallback: declaration,
          selectionScope: "execution",
        }),
      ).toEqual({ reason: "highspeed_selection_unavailable" });
      expect(
        matchExecutionSelectionCreationFallback({
          error,
          selection: { providerId: SESSION_PROVIDER_ID, modelId: "GLM-5.3" },
          selectionFallback: declaration,
          selectionScope: "execution",
        }),
      ).toBeUndefined();
    },
  );

  it("Normal Selection and other creation errors are not returned", () => {
    const selection = { providerId: HIGHSPEED_PROVIDER_ID, modelId: "GLM-5.3" };
    expect(
      matchExecutionSelectionCreationFallback({
        error: new ModelProtocolError(ModelErrorCode.ProviderNotFound, "missing"),
        selection,
        selectionFallback: declaration,
        selectionScope: undefined,
      }),
    ).toBeUndefined();
    expect(
      matchExecutionSelectionCreationFallback({
        error: new ModelProtocolError(ModelErrorCode.InvalidModelRequest, "invalid"),
        selection,
        selectionFallback: declaration,
        selectionScope: "execution",
      }),
    ).toBeUndefined();
  });
});

describe("resolveExecutionFallbackCandidates", () => {
  // spec §2.2: The return target first takes the target declared by the initiator (the submission selection when drawing cards), and then takes the runtime session resident Selection.
  const target = {
    providerId: SESSION_PROVIDER_ID,
    modelId: "GLM-5.3",
    options: { reasoningLevel: "low" },
  };
  const resident = { providerId: "user-provider", modelId: "user-model" };

  it("First take the declared target, then take the session resident Selection", () => {
    expect(
      resolveExecutionFallbackCandidates({
        declaredTarget: target,
        executionProviderId: HIGHSPEED_PROVIDER_ID,
        sessionSelection: resident,
      }),
    ).toEqual([
      { source: "declared_target", selection: target },
      { source: "session_selection", selection: resident },
    ]);
  });

  it("When there is no target, only the session-resident Selection remains; when there is no target, there are no candidates.", () => {
    expect(
      resolveExecutionFallbackCandidates({
        declaredTarget: undefined,
        executionProviderId: HIGHSPEED_PROVIDER_ID,
        sessionSelection: resident,
      }),
    ).toEqual([{ source: "session_selection", selection: resident }]);
    expect(
      resolveExecutionFallbackCandidates({
        declaredTarget: undefined,
        executionProviderId: HIGHSPEED_PROVIDER_ID,
        sessionSelection: undefined,
      }),
    ).toEqual([]);
  });

  it("The candidate cannot be the execution provider itself in this round; only one of the same candidates is retained", () => {
    // Returning the same failed endpoint will only fail again; the target mistakenly declared as an acceleration provider will be ignored directly.
    expect(
      resolveExecutionFallbackCandidates({
        declaredTarget: { providerId: HIGHSPEED_PROVIDER_ID, modelId: "GLM-5.3" },
        executionProviderId: HIGHSPEED_PROVIDER_ID,
        sessionSelection: target,
      }),
    ).toEqual([{ source: "session_selection", selection: target }]);
    expect(
      resolveExecutionFallbackCandidates({
        declaredTarget: target,
        executionProviderId: HIGHSPEED_PROVIDER_ID,
        sessionSelection: { ...target, options: { ...target.options } },
      }),
    ).toEqual([{ source: "declared_target", selection: target }]);
  });
});

describe("resolveExecutionModelRetryBudget", () => {
  it("With a fallback declaration and Selection points to the execution handle of the declaration provider 0 retries", () => {
    expect(
      resolveExecutionModelRetryBudget({
        selection: { providerId: HIGHSPEED_PROVIDER_ID, modelId: "GLM-5.3" },
        selectionFallback: declaration,
      }),
    ).toBe(ModelRetryBudget.SingleAttempt);
  });

  it("If there is no declaration, no Selection or Selection is not a declared provider, the default budget will be used.", () => {
    expect(
      resolveExecutionModelRetryBudget({
        selection: { providerId: HIGHSPEED_PROVIDER_ID, modelId: "GLM-5.3" },
        selectionFallback: undefined,
      }),
    ).toBeUndefined();
    expect(
      resolveExecutionModelRetryBudget({
        selection: { providerId: SESSION_PROVIDER_ID, modelId: "GLM-5.3" },
        selectionFallback: declaration,
      }),
    ).toBeUndefined();
    expect(
      resolveExecutionModelRetryBudget({ selection: undefined, selectionFallback: declaration }),
    ).toBeUndefined();
  });
});
