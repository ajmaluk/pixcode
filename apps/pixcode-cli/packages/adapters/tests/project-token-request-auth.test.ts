import { generateText } from "ai";
import { describe, expect, it } from "vitest";
import { createRegistryProviderConfig, parseProviderConfig } from "@pixcode/provider";
import { AiSdkModelExecution } from "../src/model/model-execution.js";

const TOKEN = [
  Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT", sign_type: "SIGN" })).toString(
    "base64url",
  ),
  Buffer.from(JSON.stringify({ token_use: "project_access", sub: "test-account" })).toString(
    "base64url",
  ),
  "synthetic_signature_only_for_test",
].join(".");
const API_TYPES = ["anthropic-messages", "openai-chat-completions", "openai-responses"] as const;
const OPTIONS = { reasoningLevel: "disabled", maxOutputTokens: 64 };
const STATIC_HEADERS = [
  { Authorization: "Bearer old-key", "x-api-key": "old-key" },
  { authorization: "Bearer old-key", "X-API-KEY": "old-key" },
  { AuThOrIzAtIoN: "Bearer old-key", "X-Api-Key": "old-key" },
];

function fixture(
  apiType: (typeof API_TYPES)[number],
  access: Record<string, unknown>,
  headers: Record<string, string>,
) {
  const requests: Request[] = [];
  const execution = new AiSdkModelExecution(
    {
      env: {},
      defaultHeaders: { AUTHORIZATION: "Bearer default-old-key", "X-API-KEY": "default-old-key" },
    },
    {
      // Old fixtures relied on incomplete credentials to bypass validation; here a neutral port is injected and the security contract is verified by an independent use case.
      requestSecurityState: {
        createExecution: () => ({
          protectTransport: ({ transport }) => transport,
          take: () => [],
        }),
      },
      transport: async (input, init) => {
        requests.push(new Request(input, init));
        // Captures the real SDK final request header; does not access the network and does not rely on the successful response format of each protocol.
        return Response.json(
          { error: { type: "invalid_request_error", message: "captured" } },
          { status: 400 },
        );
      },
    },
  );
  const provider = createRegistryProviderConfig(
    parseProviderConfig({
      group: "standard-personal",
      access,
      api: { type: apiType, baseUrl: "https://model.example/api/anthropic", headers },
    }),
  );
  if (!provider.ok) throw new Error("invalid auth fixture");
  const bound = execution.bindModel({
    providerId: "auth-fixture",
    modelId: "GLM-5.3",
    providerConfig: provider.config,
    supportsJsonSchemaOutput: false,
    optionSpecs: { reasoningLevel: { map: "{}" }, maxOutputTokens: { map: "{}" } },
  });
  return { requests, bound };
}

async function capture(model: Parameters<typeof generateText>[0]["model"]) {
  await expect(generateText({ model, prompt: "test", maxRetries: 0 })).rejects.toThrow();
}

describe.each(API_TYPES)("%s account authentication at request time", (apiType) => {
  it.each(["individual-coding-plan", "team-coding-plan"] as const)(
    "%s PAT overrides static auth headers; rotation does not change the bound config",
    async (mode) => {
      for (const stale of STATIC_HEADERS) {
        const headers = { ...stale, "X-Session-ID": "session", "X-Custom": "keep" };
        const original = { ...headers };
        const { requests, bound } = fixture(
          apiType,
          { type: "account", accountType: "account-provider", mode, entitled: true },
          headers,
        );
        const tokens = [TOKEN, TOKEN.replace("test", "next")];
        for (const apiKey of tokens) {
          await capture(bound.resolveRequest({ options: OPTIONS, requestAuth: { apiKey } }).model);
        }
        expect(requests).toHaveLength(2);
        requests.forEach((request, index) => {
          expect(request.headers.get("authorization")).toBe(`Bearer ${tokens[index]}`);
          expect(request.headers.get("x-api-key")).toBe(
            apiType === "anthropic-messages" ? tokens[index] : null,
          );
          expect(request.headers.get("x-session-id")).toBe("session");
          expect(request.headers.get("x-custom")).toBe("keep");
        });
        expect(headers).toEqual(original);
      }
    },
  );

  // The account-coding-plan-api-key access type has been removed in the Provider refactoring (the schema only has api-key | account),
  // Only the manual Key use cases that still exist are kept here.
  it.each(["api-key"] as const)(
    "%s preserves custom auth headers",
    async (type) => {
      // The access type determines the priority of the authentication header; the manual Key must retain the caller's custom header.
      const { requests, bound } = fixture(apiType, { type, apiKey: TOKEN }, STATIC_HEADERS[0]!);
      await capture(
        bound.resolveRequest({ options: OPTIONS, requestAuth: { apiKey: TOKEN } }).model,
      );
      expect(requests).toHaveLength(1);
      expect(requests[0]!.headers.get("authorization")).toBe("Bearer old-key");
      expect(requests[0]!.headers.get("x-api-key")).toBe("old-key");
    },
  );
});

describe("Dynamic identity header of account owner", () => {
  it.each(["start-plan", "off-peak", "highspeed"] as const)(
    "%s preserves separate JWT and ticket headers",
    async (mode) => {
      const { requests, bound } = fixture(
        "anthropic-messages",
        { type: "account", accountType: "account-provider", mode, entitled: true },
        STATIC_HEADERS[0]!,
      );
      await capture(
        bound.resolveRequest({
          options: OPTIONS,
          requestAuth: {
            apiKey: "runtime-jwt",
            headers: {
              Authorization: "Bearer owner-jwt",
              "X-API-KEY": "owner-key",
              "X-Off-Peak-Ticket-ID": "ticket",
            },
          },
        }).model,
      );
      expect(requests).toHaveLength(1);
      expect(requests[0]!.headers.get("authorization")).toBe("Bearer owner-jwt");
      expect(requests[0]!.headers.get("x-api-key")).toBe("owner-key");
      expect(requests[0]!.headers.get("x-off-peak-ticket-id")).toBe("ticket");
    },
  );
});
