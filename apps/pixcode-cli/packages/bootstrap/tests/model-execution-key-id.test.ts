import { describe, expect, it } from "vitest";
import { pixcodeSessionSendParamsSchema } from "@pixcode/shared";
import { createModelExecutionContext } from "../src/pixcode-protocol/model-execution.js";

describe("Request Period Key ID Execution Context", () => {
  it("The protocol and frozen projection retain the real ID and do not add it to the model header.", async () => {
    const requestAuth = { apiKey: "pat", apiKeyId: "real-key-id", accountScope: "a".repeat(64) };
    const execution = createModelExecutionContext(
      pixcodeSessionSendParamsSchema.shape.modelExecution
        .unwrap()
        .parse({ selectionScope: "execution", requestAuth }),
    );
    const value = await execution.requestDependencies?.requestAuth?.source?.resolve({
      attempt: 1,
      providerId: "account:pixcode-off-peak",
      modelId: "glm",
    });
    expect(value).toEqual(requestAuth);
    expect(Object.isFrozen(value)).toBe(true);
  });

  it("Pass the selectionFallback declaration intact, including the fallback target declared by the initiator", () => {
    // The return target must reach the core completely: in cold recovery race conditions, the runtime may not have a permanent option, which is the only basis for return.
    const selectionFallback = {
      providerId: "account:pixcode-highspeed-card",
      rules: [
        { reason: "highspeed_card_expired" as const, providerErrorCode: "3402" },
        { reason: "highspeed_request_failed" as const },
      ],
      target: {
        providerId: "account:pixcode-team-coding-plan",
        modelId: "GLM-5.3",
        options: { reasoningLevel: "low" },
      },
    };
    const execution = createModelExecutionContext(
      pixcodeSessionSendParamsSchema.shape.modelExecution
        .unwrap()
        .parse({ selectionScope: "execution", selectionFallback }),
    );
    expect(execution.selectionFallback).toEqual(selectionFallback);
  });
});
