import type { CreateAiSdkModelOptions } from "@pixcode/adapters/model";
import type { Model } from "@pixcode/contracts";
import { fileURLToPath } from "node:url";
import {
  ApiKeyAccessConfig,
  ModelConfigRules,
  ProviderConfig,
  ProviderConfigMap,
  ProviderConfigResolver,
  ProviderRegistry,
  AccountAccessConfig,
  parseModelConfig,
  parseProviderConfig,
  type ProviderId,
} from "@pixcode/provider";
import {
  NodePixCodeBuiltinProviderConfigSource,
  type PixCodeBuiltinProviderConfigSnapshot,
} from "@pixcode/provider-node";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ApiProviderModelRuntime } from "../src/app/provider-registry-model-runtime.js";

const pixcodeBuiltinProviderConfigFilePath = fileURLToPath(
  new URL("../../../../../config/provider/pixcode-builtin.json", import.meta.url),
);
const source = new NodePixCodeBuiltinProviderConfigSource({
  bundledFilePath: pixcodeBuiltinProviderConfigFilePath,
  watch: false,
});
let pixcodeBuiltin: PixCodeBuiltinProviderConfigSnapshot;

beforeAll(async () => {
  pixcodeBuiltin = await source.read();
});

afterAll(() => source.dispose());

describe("Real PixCode Built-in Config to Active Model", () => {
  it("API Key Personal Overlay is assembled to the Adapter as is via Registry", () => {
    const providerId = "openai";
    const modelId = "gpt-6.1-sol";
    const registry = resolveOneBuiltinProvider(providerId, {
      personalProviders: new ProviderConfigMap([
        [
          providerId,
          // Instances copy the template when they are created; the Resolver does not implicitly inherit from the retired templateId field.
          pixcodeBuiltin.providerTemplates
            .get("openai")!
            .config.withPersonalModelIds([modelId])
            .overlay(
              new ProviderConfig({
                group: "standard-personal",
                access: new ApiKeyAccessConfig({ apiKey: "test-openai-api-key" }),
              }),
            ),
        ],
      ]),
    });
    const capture = captureRuntime(registry);

    const model = capture.runtime.modelFactory({
      selection: selectionWithHighestReasoning(registry, providerId, modelId),
    });
    const registryProvider = registry.getProvider(providerId);
    const registryModel = registry.getModel(providerId, modelId);

    expect(model).toBe(capture.models[0]);
    expect(capture.created[0]?.providerConfig).toBe(registryProvider?.config);
    expect(capture.created[0]?.modelConfig).toBe(registryModel?.config);
    expect(capture.created[0]).toMatchObject({
      providerId,
      modelId,
      providerConfig: {
        access: { type: "api-key", apiKey: "test-openai-api-key" },
        api: {
          type: pixcodeBuiltin.providerTemplates.get("openai")?.config.api?.type,
          baseUrl: pixcodeBuiltin.providerTemplates.get("openai")?.config.api?.baseUrl,
        },
      },
    });
  });

  it("After Account constrains Built-in members, it is still overwritten by Personal Overlay.", () => {
    const providerId = "account:pixcode-start-plan";
    const modelId = "GLM-5.2";
    const registry = resolveOneBuiltinProvider(providerId, {
      builtinProvider: accountBuiltinProvider("start-plan", modelId),
      models: accountModelRules(providerId, modelId),
      accountProviders: new ProviderConfigMap([
        [
          providerId,
          new ProviderConfig({
            builtinModelIds: [modelId],
            access: new AccountAccessConfig({ entitled: true }),
          }),
        ],
      ]),
      personalProviders: new ProviderConfigMap([
        [providerId, new ProviderConfig({ visibility: "hidden" })],
      ]),
    });
    const capture = captureRuntime(registry);

    capture.runtime.modelFactory({
      selection: selectionWithHighestReasoning(registry, providerId, modelId),
    });

    expect(registry.getProvider(providerId)?.models.map(({ modelId: id }) => id)).toEqual([
      modelId,
    ]);
    expect(capture.created[0]?.providerConfig).toMatchObject({
      visibility: "hidden",
      access: {
        type: "account",
        accountType: "pixcode",
        mode: "start-plan",
      },
    });
    expect(capture.created[0]?.modelConfig).toBe(registry.getModel(providerId, modelId)?.config);
  });

  it("Hiding the Request Auth Provider still creates the Model exactly from the normal Registry", () => {
    const providerId = "account:pixcode-offpeak-idle-plan";
    const modelId = "GLM-5.3";
    const registry = resolveOneBuiltinProvider(providerId, {
      builtinProvider: accountBuiltinProvider("off-peak", modelId, "hidden"),
      models: accountModelRules(providerId, modelId),
      accountProviders: new ProviderConfigMap([
        [
          providerId,
          new ProviderConfig({
            access: new AccountAccessConfig({ entitled: true }),
          }),
        ],
      ]),
    });
    const capture = captureRuntime(registry);
    const requestAuthSource = { resolve: vi.fn() };

    capture.runtime.modelFactory({
      selection: selectionWithHighestReasoning(registry, providerId, modelId),
      requestDependencies: { requestAuth: { source: requestAuthSource } },
    });

    expect(registry.getView().providers[0]).toMatchObject({
      providerId,
      config: {
        visibility: "hidden",
        access: { type: "account", accountType: "pixcode", mode: "off-peak" },
      },
    });
    expect(capture.created[0]?.requestDependencies?.requestAuth?.source).toBe(requestAuthSource);
    expect(capture.created[0]?.providerConfig).toBe(registry.getProvider(providerId)?.config);
    expect(capture.created[0]?.modelConfig).toBe(registry.getModel(providerId, modelId)?.config);
  });
});

function accountBuiltinProvider(
  mode: string,
  modelId: string,
  visibility?: "hidden",
): ProviderConfig {
  return parseProviderConfig({
    group: "account-family",
    ...(visibility ? { visibility } : {}),
    access: { type: "account", accountType: "pixcode", mode, entitled: true },
    api: { type: "anthropic-messages", baseUrl: "https://account.example.com" },
    builtinModelIds: [modelId],
  });
}

function accountModelRules(providerId: ProviderId, modelId: string): ModelConfigRules {
  return new ModelConfigRules([
    {
      type: "provider-model",
      providerId,
      modelId,
      config: parseModelConfig({
        enabled: true,
        optionSpecs: { reasoningLevel: { values: ["high"], map: "{}" } },
      }),
    },
  ]);
}

function selectionWithHighestReasoning(
  registry: ProviderRegistry,
  providerId: ProviderId,
  modelId: string,
) {
  const reasoningLevel = registry
    .getModel(providerId, modelId)
    ?.config.optionSpecs.reasoningLevel.values.at(-1);
  if (!reasoningLevel) throw new Error(`test model is missing reasoning: ${providerId}/${modelId}`);
  return { providerId, modelId, options: { reasoningLevel } };
}

function resolveOneBuiltinProvider(
  providerId: ProviderId,
  overlays: {
    builtinProvider?: ProviderConfig;
    accountProviders?: ProviderConfigMap;
    personalProviders?: ProviderConfigMap;
    models?: ModelConfigRules;
  } = {},
): ProviderRegistry {
  const provider = overlays.builtinProvider ?? pixcodeBuiltin.providers.get(providerId);
  const personalProvider = overlays.personalProviders?.get(providerId);
  if (!provider && !personalProvider) {
    throw new Error(`the Built-in Provider or Personal instance referenced by the test does not exist: ${providerId}`);
  }
  const resolution = new ProviderConfigResolver().resolve({
    pixcodeBuiltinProviders: provider
      ? new ProviderConfigMap([[providerId, provider]])
      : ProviderConfigMap.empty(),
    pixcodeBuiltinProviderTemplates: pixcodeBuiltin.providerTemplates,
    accountProviders: overlays.accountProviders ?? ProviderConfigMap.empty(),
    personalProviders: overlays.personalProviders ?? ProviderConfigMap.empty(),
    pixcodeBuiltinModelRules: pixcodeBuiltin.models,
    personalModels: overlays.models ?? ModelConfigRules.empty(),
  });
  expect(resolution.issues).toEqual([]);
  return new ProviderRegistry(resolution.registryProviders);
}

function captureRuntime(registry: ProviderRegistry) {
  const created: CreateAiSdkModelOptions[] = [];
  const models: Model[] = [];
  const runtime = new ApiProviderModelRuntime({
    registry: {
      getView: () => registry.getView(),
      getProvider: (providerId) => registry.getProvider(providerId),
      getModel: (providerId, modelId) => registry.getModel(providerId, modelId),
      validateSelection: (selection) => registry.validateSelection(selection),
      onDidChange: (listener) => registry.onDidChange(listener),
    },
    modelAdapter: {
      createModel(options) {
        created.push(options);
        const model = createCapturedModel(options);
        models.push(model);
        return model;
      },
    },
  });
  runtime.start();
  return { created, models, runtime };
}

function createCapturedModel(options: CreateAiSdkModelOptions): Model {
  const model: Model = {
    providerId: options.providerId,
    modelId: options.modelId,
    properties: options.modelConfig.properties,
    optionSpecs: options.modelConfig.optionSpecs,
    options: options.options,
    bind() {
      return model;
    },
    async generateText() {
      throw new Error("not used");
    },
    streamText() {
      throw new Error("not used");
    },
  };
  return model;
}
