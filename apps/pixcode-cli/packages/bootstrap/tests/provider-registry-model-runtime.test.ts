import type { CreateAiSdkModelOptions } from "@pixcode/adapters/model";
import { ModelErrorCode, ModelProtocolError, type Model } from "@pixcode/contracts";
import {
  ModelConfig,
  ModelOptionSpecsConfig,
  ModelPropertiesConfig,
  ProviderApiConfig,
  ProviderConfig,
  ProviderRegistry,
  AccountAccessConfig,
  type Provider,
} from "@pixcode/provider";
import { describe, expect, it, vi } from "vitest";
import { ApiProviderModelRuntime } from "../src/app/provider-registry-model-runtime.js";
import {
  createAccountProviderConfig,
  createApiKeyProviderConfig,
} from "./provider-config-fixtures.js";

const properties = new ModelPropertiesConfig({
  requiresMfjsToolSchema: false,
  contextWindow: 200_000,
  inputFormat: {
    supportsText: true,
    supportsImage: true,
    supportsVideo: true,
    supportsAudio: false,
    supportsPdf: false,
  },
  outputFormat: { supportsText: true },
  supportsToolCall: true,
  supportsJsonSchemaOutput: true,
  supportsNativeWebSearch: false,
  supportsMidConversationSystem: true,
});

function modelConfig(): ModelConfig {
  return new ModelConfig({
    enabled: true,
    visibility: "visible",
    properties,
    optionSpecs: new ModelOptionSpecsConfig({
      reasoningLevel: {
        values: ["low", "high"],
        map: '{"reasoning_effort":reasoningLevel}',
      },
      maxOutputTokens: {
        max: 32_000,
        map: '{"max_completion_tokens":maxOutputTokens}',
      },
    }),
  });
}

function provider(
  providerId = "api-provider",
  config = createApiKeyProviderConfig({
    apiFormat: "openai-chat-completions",
    apiKey: "test-key",
    baseURL: "https://api.example.com",
    models: ["model-a"],
  }),
): Provider {
  return { providerId, config, models: [{ modelId: "model-a", config: modelConfig() }] };
}

function fakeModel(): Model {
  return {
    providerId: "api-provider" as Model["providerId"],
    modelId: "model-a" as Model["modelId"],
    properties: properties as Model["properties"],
    optionSpecs: modelConfig().optionSpecs as Model["optionSpecs"],
    options: { maxOutputTokens: 8_000 },
    bind() {
      return this;
    },
    async generateText() {
      throw new Error("not used");
    },
    streamText() {
      throw new Error("not used");
    },
  };
}

function selection(providerId = "api-provider") {
  return { providerId, modelId: "model-a", options: { reasoningLevel: "high" } };
}

function captureRuntime(registry: ProviderRegistry) {
  const created: CreateAiSdkModelOptions[] = [];
  const expected = fakeModel();
  const runtime = new ApiProviderModelRuntime({
    registry,
    modelAdapter: {
      createModel(options) {
        created.push(options);
        return expected;
      },
    },
  });
  runtime.start();
  return { created, expected, runtime };
}

describe("ApiProviderModelRuntime", () => {
  it("Pass the Registry's complete Provider / Model Config to the Adapter as is", () => {
    const registry = new ProviderRegistry([provider()]);
    const { created, expected, runtime } = captureRuntime(registry);
    expect(runtime.modelFactory({ selection: selection() })).toBe(expected);
    expect(created[0]).toMatchObject({
      providerId: "api-provider",
      modelId: "model-a",
      options: { reasoningLevel: "high" },
    });
    expect(created[0]?.options).not.toHaveProperty("maxOutputTokens");
    expect(created[0]?.providerConfig).toBe(registry.getProvider("api-provider")?.config);
    expect(created[0]?.modelConfig).toBe(registry.getModel("api-provider", "model-a")?.config);
  });

  it("Registry updates only affect Models created afterward", () => {
    const first = provider();
    const registry = new ProviderRegistry([first]);
    const { created, runtime } = captureRuntime(registry);
    runtime.modelFactory({ selection: selection() });
    const second = provider(
      "api-provider",
      createApiKeyProviderConfig({
        apiFormat: "openai-responses",
        apiKey: "second-key",
        baseURL: "https://second.example.com",
        models: ["model-a"],
      }),
    );
    registry.replace([second], "test update");
    runtime.modelFactory({ selection: selection() });
    expect(created[0]?.providerConfig).toBe(first.config);
    expect(created[1]?.providerConfig).toBe(second.config);
  });

  it("Account Provider directly passes account access configuration", () => {
    const account = provider(
      "account-provider",
      createAccountProviderConfig({
        apiFormat: "anthropic-messages",
        baseURL: "https://account.example.com",
        models: ["model-a"],
      }),
    );
    const { created, runtime } = captureRuntime(new ProviderRegistry([account]));
    runtime.modelFactory({ selection: selection("account-provider") });
    expect(created[0]?.providerConfig).toBe(account.config);
    expect(created[0]?.providerConfig.access).toMatchObject({
      type: "account",
    });
  });

  it("Off-Peak Provider binds the request authentication Source provided by the caller", () => {
    const requestProvider = provider(
      "request-provider",
      new ProviderConfig({
        access: new AccountAccessConfig({ accountType: "pixcode", mode: "off-peak" }),
        api: new ProviderApiConfig({
          type: "anthropic-messages",
          baseUrl: "https://request.example.com",
        }),
        builtinModelIds: ["model-a"],
        personalModelIds: [],
        visibility: "hidden",
      }),
    );
    const source = { resolve: vi.fn() };
    const { created, runtime } = captureRuntime(new ProviderRegistry([requestProvider]));
    runtime.modelFactory({
      selection: selection("request-provider"),
      requestDependencies: { requestAuth: { source } },
    });
    expect(created[0]?.requestDependencies?.requestAuth?.source).toBe(source);
  });

  it("Highspeed Card Provider is also bound to the execution scope request authentication Source", () => {
    // Regression: The access.mode of the accelerator card is "highspeed", and it shares the visa-free gateway with Off-Peak but the credentials are dynamic in this round.
    // The issued JWT + card ID header. If highspeed is omitted here, the source will be lost when creating the Model, and the runner
    // Model_request_auth_missing will be thrown before sending (this round of acceleration requests cannot be sent at all).
    const highspeedProvider = provider(
      "account:pixcode-highspeed-card",
      new ProviderConfig({
        access: new AccountAccessConfig({ accountType: "account-provider", mode: "highspeed" }),
        api: new ProviderApiConfig({
          type: "anthropic-messages",
          baseUrl: "https://highspeed.example.com",
        }),
        builtinModelIds: ["model-a"],
        personalModelIds: [],
        visibility: "hidden",
      }),
    );
    const source = { resolve: vi.fn() };
    const { created, runtime } = captureRuntime(new ProviderRegistry([highspeedProvider]));
    runtime.modelFactory({
      selection: selection("account:pixcode-highspeed-card"),
      requestDependencies: { requestAuth: { source } },
    });
    expect(created[0]?.requestDependencies?.requestAuth?.source).toBe(source);
  });

  it("Account modes other than Off-Peak/Highspeed do not forward the execution scope Source", () => {
    // Access control boundary: Static authentication modes such as Coding Plan do not consume the execution scope requestAuth to avoid putting the source
    // Unconditionally transparently transmitted to all account providers (to prevent access control from being mistakenly relaxed into permanent forwarding).
    const codingPlanProvider = provider(
      "coding-plan-provider",
      createAccountProviderConfig({
        apiFormat: "anthropic-messages",
        baseURL: "https://coding-plan.example.com",
        models: ["model-a"],
        mode: "individual-coding-plan",
      }),
    );
    const source = { resolve: vi.fn() };
    const { created, runtime } = captureRuntime(new ProviderRegistry([codingPlanProvider]));
    runtime.modelFactory({
      selection: selection("coding-plan-provider"),
      requestDependencies: { requestAuth: { source } },
    });
    expect(created[0]?.requestDependencies).toBeUndefined();
  });

  it("Missing Model does not fall back to old fact source when Registry owns Provider", () => {
    const { runtime } = captureRuntime(new ProviderRegistry([provider()]));
    expect(() =>
      runtime.modelFactory({
        selection: { providerId: "api-provider", modelId: "missing" },
      }),
    ).toThrow("Model does not exist in Provider Registry");
  });

  it("If Provider is missing, an error will be reported directly.", () => {
    const { runtime } = captureRuntime(new ProviderRegistry([provider()]));
    expect(() => runtime.modelFactory({ selection: selection("missing") })).toThrow(
      "Provider: missing does not exist in Provider Registry",
    );
  });

  it("Reject unsupported reasoning levels before creation and do not enter the Adapter", () => {
    const { created, runtime } = captureRuntime(new ProviderRegistry([provider()]));

    expect(() =>
      runtime.modelFactory({
        selection: {
          providerId: "api-provider",
          modelId: "model-a",
          options: { reasoningLevel: "max" },
        },
      }),
    ).toThrowError(
      expect.objectContaining<ModelProtocolError>({
        code: ModelErrorCode.InvalidModelRequest,
        message: 'Reasoning effort "max" is not supported by api-provider/model-a',
      }),
    );
    expect(created).toEqual([]);
  });
});
