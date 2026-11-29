import { APICallError } from "ai";
import { describe, expect, it } from "vitest";
import type { ModelInputMessage } from "@pixcode/contracts";
import { ProviderBusinessError } from "../src/model/model-execution.js";
import {
  isOpenAiEncryptedReasoningRejection,
  repairReasoningHistoryAfterRejection,
} from "../src/model/reasoning-history-normalization.js";

const BAD_REQUEST = 400;
const INVALID_ENCRYPTED_CONTENT_CODE = "invalid_encrypted_content";

describe("OpenAI Responses Encrypted Inference Rejection Identification", () => {
  it.each([
    // If the copy fails to match the copy, it can only be identified by error codes.
    [
      "providerCode of ProviderBusinessError",
      businessError(BAD_REQUEST, INVALID_ENCRYPTED_CONTENT_CODE, "Bad Request"),
    ],
    [
      "unnormalized error body code",
      apiCallError(BAD_REQUEST, "Bad Request", { code: INVALID_ENCRYPTED_CONTENT_CODE }),
    ],
    [
      "validation failure text without a code",
      apiCallError(BAD_REQUEST, "The encrypted content for item rs_1 could not be verified."),
    ],
    [
      "expired text without a code",
      apiCallError(BAD_REQUEST, "reasoning `encrypted_content` has expired"),
    ],
  ])("Identify %s", (_name, error) => {
    expect(isOpenAiEncryptedReasoningRejection(error)).toBe(true);
  });

  it.each([
    // 400 for non-inference models with include: It needs to be solved by not sending include. It is useless to delete the ciphertext and try again.
    [
      "non-reasoning models do not support encrypted content",
      apiCallError(BAD_REQUEST, "Encrypted content is not supported with this model."),
    ],
    ["non-400 status", businessError(500, INVALID_ENCRYPTED_CONTENT_CODE)],
    ["other 400", businessError(BAD_REQUEST, "invalid_value", "Invalid value for 'input'.")],
  ])("Rejected without treating %s as ciphertext", (_name, error) => {
    expect(isOpenAiEncryptedReasoningRejection(error)).toBe(false);
  });

  it("Only openai types perform ciphertext repair", () => {
    const messages = encryptedHistory();
    const error = businessError(BAD_REQUEST, INVALID_ENCRYPTED_CONTENT_CODE);

    expect(repairReasoningHistoryAfterRejection(messages, error, "anthropic")).toBe(undefined);
    expect(repairReasoningHistoryAfterRejection(messages, error, "openai-compatible")).toBe(
      undefined,
    );
    expect(repairReasoningHistoryAfterRejection(messages, error, "openai")).toEqual([
      messages[0],
      { ...messages[1], content: [{ type: "text", text: "done" }] },
    ]);
  });
});

function businessError(
  status: number,
  providerCode: string,
  message = "The encrypted content for item rs_1 could not be verified.",
): ProviderBusinessError {
  return new ProviderBusinessError({
    providerCode,
    providerId: "fixture",
    providerKind: "openai",
    providerMessage: message,
    responseStatus: status,
  });
}

function apiCallError(
  status: number,
  message: string,
  error: { code?: string } = {},
): APICallError {
  const body = {
    error: { message, type: "invalid_request_error", param: null, code: null, ...error },
  };
  return new APICallError({
    data: body,
    message,
    requestBodyValues: {},
    responseBody: JSON.stringify(body),
    statusCode: status,
    url: "https://gateway.example.com/v1/responses",
  });
}

function encryptedHistory(): ModelInputMessage[] {
  return [
    { role: "user", content: "hi" },
    {
      role: "assistant",
      content: [
        {
          type: "reasoning",
          text: "thought",
          providerOptions: { openai: { itemId: "rs_1", reasoningEncryptedContent: "enc" } },
        },
        { type: "text", text: "done" },
      ],
    },
  ];
}
