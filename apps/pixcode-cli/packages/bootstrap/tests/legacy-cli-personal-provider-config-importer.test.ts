import { describe, expect, it } from "vitest";
import { ModelConfigRules, ProviderConfigMap } from "@pixcode/provider";
import {
  importLegacyCliConfiguredDefault,
  importLegacyCliPersonalProviderConfig,
} from "../src/app/legacy-cli-personal-provider-config-importer.js";

function encoded(update: { providers: ProviderConfigMap; models: ModelConfigRules }): any {
  return {
    schemaVersion: 1,
    providers: update.providers.toJSON(),
    models: update.models.toJSON(),
  };
}

// The new storage format is bucketed by rule type, and provider names are separated from configurations; retired flat DTOs are no longer asserted.
const emptyModelRules = {
  builtinProviderModelRules: [],
  manualProviderModelRules: [],
  modelApiRules: [],
  modelRules: [],
  providerSiteRules: [],
  templateModelRules: [],
};

describe("importLegacyCliPersonalProviderConfig", () => {
  it("Standalone discards built-in and account package configurations like Desktop", () => {
    const update = importLegacyCliPersonalProviderConfig({
      input: {
        provider: {
          "builtin:retired-coding-plan": {
            kind: "anthropic",
            source: "custom",
            options: { apiKey: "discard", apiKeyRequired: false },
            models: { old: {} },
          },
          "builtin:retired-api": {
            kind: "anthropic",
            source: "custom",
            name: "old",
            options: { apiKey: " kept ", baseURL: "https://old.test" },
            models: { old: {} },
          },
          "builtin:retired": { kind: "anthropic", source: "builtin", options: { apiKey: "" } },
          "account:retired-start-plan": {
            kind: "anthropic",
            source: "custom",
            options: { apiKey: "discard" },
          },
          "legacy-builtin": {
            kind: "anthropic",
            source: "builtin",
            options: { apiKey: "discard" },
          },
        },
      },
    });
    expect(update.providers.keys()).toEqual([]);
  });

  it("Only providers explicitly declared in the old user file are projected as Personal Config", () => {
    const update = importLegacyCliPersonalProviderConfig({
      input: {
        model: "custom/model-a",
        provider: {
          custom: {
            kind: "openai-compatible",
            name: "Custom API",
            options: {
              apiKey: "secret",
              baseURL: "https://custom.example.com/v1",
              includeUsage: false,
            },
            models: {
              "model-a": {
                headers: { "X-Model-Route": "legacy" },
                limit: { context: 128_000, output: 16_000 },
                modalities: { input: ["text", "image", "video"] },
                reasoning: {
                  enabled: true,
                  levels: ["low", "high"],
                  defaultLevel: "high",
                  providerOptionsByLevel: {
                    low: { openaiCompatible: { reasoningEffort: "low" } },
                    high: { openaiCompatible: { reasoningEffort: "high" } },
                  },
                },
                structured_output: true,
                tool_call: true,
              },
            },
          },
        },
      },
    });

    expect(encoded(update)).toEqual({
      schemaVersion: 1,
      providers: [
        {
          providerId: "custom",
          providerName: "Custom API",
          config: {
            group: "standard-personal",
            access: { type: "api-key", apiKey: "secret" },
            api: {
              type: "openai-chat-completions",
              baseUrl: "https://custom.example.com/v1",
            },
            personalModelIds: ["model-a"],
            modelOrder: ["model-a"],
          },
        },
      ],
      models: {
        ...emptyModelRules,
        builtinProviderModelRules: [
          {
            providerId: "custom",
            modelId: "model-a",
            config: {
              properties: {
                contextWindow: 128_000,
              },
              optionSpecs: { maxOutputTokens: { max: 16_000 } },
            },
          },
        ],
      },
    });
  });

  it("Do not migrate content with only model selection and no provider definition to Provider", () => {
    const update = importLegacyCliPersonalProviderConfig({
      input: { model: "missing/model-a" },
    });

    expect(encoded(update)).toEqual({
      schemaVersion: 1,
      providers: [],
      models: emptyModelRules,
    });
  });

  it("Do not migrate the retired ZAPI in the old CLI to Personal Provider", () => {
    const update = importLegacyCliPersonalProviderConfig({
      input: {
        provider: {
          "builtin:zapi": {
            kind: "anthropic",
            options: { baseURL: "https://retired.example.com", apiKey: "retired" },
            models: { retired: {} },
          },
          custom: {
            kind: "openai-compatible",
            options: { baseURL: "https://custom.example.com", apiKey: "current" },
            models: { current: {} },
          },
        },
      },
    });

    expect(update.providers.keys()).toEqual(["custom"]);
  });

  it("Ignore any fields in old model options that have no formal semantics", () => {
    const update = importLegacyCliPersonalProviderConfig({
      input: {
        provider: {
          custom: {
            kind: "openai-compatible",
            options: {
              apiKey: "secret",
              baseURL: "https://custom.example.com/v1",
            },
            models: {
              "model-a": {
                limit: { context: 128_000, output: 16_000 },
                options: {
                  openaiCompatible: {
                    reasoningSummary: "auto",
                    metadata: { source: "legacy" },
                  },
                },
              },
              "model-b": {
                options: { reasoningSummary: "concise" },
              },
            },
          },
        },
      },
    });

    expect(encoded(update).models.builtinProviderModelRules[0]?.config).not.toHaveProperty(
      "requestParameters",
    );
    expect(encoded(update).models.builtinProviderModelRules).toHaveLength(1);
  });

  it("Migrate options.max_tokens but do not expand any extra_body fields", () => {
    const update = importLegacyCliPersonalProviderConfig({
      input: {
        provider: {
          custom: {
            kind: "openai-compatible",
            options: {
              apiKey: "secret",
              baseURL: "https://custom.example.com/v1",
            },
            models: {
              direct: {
                options: { max_tokens: 24_000 },
              },
              wrapped: {
                options: {
                  extra_body: { max_tokens: 12_000, reasoning_format: "parsed" },
                },
              },
            },
          },
        },
      },
    });

    expect(update.models.getExact("custom", "direct")?.toJSON()).toEqual({
      optionSpecs: { maxOutputTokens: { max: 24_000 } },
    });
    expect(update.models.getExact("custom", "wrapped")).toBeUndefined();
  });

  it("Ignore reasoning replay metadata without producing consumers", () => {
    const update = importLegacyCliPersonalProviderConfig({
      input: {
        provider: {
          custom: {
            kind: "openai-compatible",
            options: {
              apiKey: "secret",
              baseURL: "https://custom.example.com/v1",
            },
            models: {
              "model-a": {
                interleaved: { field: "reasoning_content" },
                reasoningContentField: "reasoning_content",
              },
            },
          },
        },
      },
    });

    expect(update.providers.get("custom")).toBeDefined();
    expect(encoded(update).models).toEqual(emptyModelRules);
  });

  it("No API Key Provider remains in the compatibility link until the formal type is established", () => {
    expect(() =>
      importLegacyCliPersonalProviderConfig({
        input: {
          provider: {
            local: {
              kind: "openai-compatible",
              options: {
                apiKeyRequired: false,
                baseURL: "http://127.0.0.1:11434/v1",
              },
              models: { "model-a": {} },
            },
          },
        },
      }),
    ).toThrow(/local/);
  });
});

describe("importLegacyCliConfiguredDefault", () => {
  it("Migrate the main model of the old user file to Environment Configured Default", () => {
    expect({
      schemaVersion: 1,
      configuredDefault: importLegacyCliConfiguredDefault({
        model: {
          main: "custom/model-a",
          lite: "custom/model-b",
        },
      }),
    }).toEqual({
      schemaVersion: 1,
      configuredDefault: {
        providerId: "custom",
        modelId: "model-a",
      },
    });
  });

  it("No migration document is generated when there is no explicit model", () => {
    expect(importLegacyCliConfiguredDefault({ provider: {} })).toBeNull();
  });

  it("Do not migrate the retired ZAPI to Environment Configured Default", () => {
    expect(importLegacyCliConfiguredDefault({ model: "builtin:zapi/retired" })).toBeNull();
  });
});
