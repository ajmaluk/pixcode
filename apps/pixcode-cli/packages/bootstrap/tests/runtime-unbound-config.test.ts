import { describe, expect, it } from "vitest";
import { createConfig } from "@pixcode/adapters/config";
import {
  ModelConfig,
  ModelOptionSpecsConfig,
  ModelPropertiesConfig,
  ProviderRegistry,
} from "@pixcode/provider";
import type { ModelSelection } from "@pixcode/contracts";
import { resolveAppRuntimeConfig } from "../src/app/runtime-config.js";
import { createApiKeyProviderConfig } from "./provider-config-fixtures.js";

const identity = { providerId: "provider-a", modelId: "model-a" };
const complete = { ...identity, options: { reasoningLevel: "high" } };

function createRegistry() {
  return new ProviderRegistry([
    {
      providerId: identity.providerId,
      config: createApiKeyProviderConfig({
        apiFormat: "openai-chat-completions",
        apiKey: "test",
        baseURL: "https://example.test",
        models: [identity.modelId],
      }),
      models: [
        {
          modelId: identity.modelId,
          config: new ModelConfig({
            enabled: true,
            visibility: "visible",

            properties: new ModelPropertiesConfig({
              requiresMfjsToolSchema: false,
              contextWindow: 200_000,
              inputFormat: {
                supportsText: true,
                supportsImage: false,
                supportsVideo: false,
                supportsAudio: false,
                supportsPdf: false,
              },
              outputFormat: { supportsText: true },
              supportsToolCall: true,
              supportsJsonSchemaOutput: true,
              supportsNativeWebSearch: false,
              supportsMidConversationSystem: true,
            }),
            optionSpecs: new ModelOptionSpecsConfig({
              reasoningLevel: {
                values: ["low", "high"],
                map: '{"reasoning_effort":reasoningLevel}',
              },
              maxOutputTokens: {
                max: 32_000,
                map: '{"max_tokens":maxOutputTokens}',
              },
            }),
          }),
        },
      ],
    },
  ]);
}

function resolve(resume: boolean, modelSelection?: ModelSelection, registry = createRegistry()) {
  return resolveAppRuntimeConfig({
    mcpConfiguration: { enabled: false, servers: {} },
    cliStorageRoot: "/test/cli",
    configResult: createConfig({ env: {}, skipUserConfig: true, workingDirectory: "/test" }),
    options: {
      resume,
      providerRegistry: registry,
      configuredDefaultModelSelection: complete,
      runtimeConfig: { modelSelection },
    },
    subagentOutputRootDir: "/test/agents",
    workingDirectory: "/test",
  }).runtimeConfig;
}

describe("Runtime creation and unbound recovery boundaries", () => {
  it("When a new session is not configured default, the official initial recommendation is used, and historical recovery remains unbound.", () => {
    const config = resolveAppRuntimeConfig({
      mcpConfiguration: { enabled: false, servers: {} },
      cliStorageRoot: "/test/cli",
      configResult: createConfig({ env: {}, skipUserConfig: true, workingDirectory: "/test" }),
      options: { providerRegistry: createRegistry() },
      subagentOutputRootDir: "/test/agents",
      workingDirectory: "/test",
    });
    // The initial selection rules of Todo 58/88 allow Registry recommendations; the resume scenario below still prohibits default values ​​from overwriting history.
    expect(config.runtimeConfig.modelSelection).toEqual(complete);
  });
  it.each([
    undefined,
    identity,
    { ...identity, options: { reasoningLevel: "removed" } },
    { ...complete, providerId: "removed" },
    { ...complete, modelId: "removed" },
  ])("When restoring incomplete selection %j, no error will be reported and configured default will not be selected.", (selection) => {
    expect(resolve(true, selection).modelSelection).toBeUndefined();
  });
  it("Empty Registry still allows history to be restored", () => {
    expect(resolve(true, undefined, new ProviderRegistry([])).modelSelection).toBeUndefined();
  });
  it("Full selection remains intact when restoring", () => {
    expect(resolve(true, complete).modelSelection).toEqual(complete);
  });
  it("New sessions will still use configured default", () => {
    expect(resolve(false).modelSelection).toEqual(complete);
  });
});
