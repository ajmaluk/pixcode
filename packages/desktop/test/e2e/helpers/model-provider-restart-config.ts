import {
  ApiKeyAccessConfig,
  ModelConfig,
  ModelOptionSpecsConfig,
  ModelPropertiesConfig,
  ProviderApiConfig,
  ProviderConfig,
  type ProviderApiType,
} from "@pixcode/provider";
import { NodePersonalProviderConfigRepository } from "@pixcode/provider-node";
import type { ModelSelection } from "@pixcode/shared/model-selection";

const DEFAULT_CONTEXT_WINDOW = 200_000;
const DEFAULT_MAX_OUTPUT_TOKENS = 32_000;

export async function seedPersonalDefaultModelSelection(file: string, selection: ModelSelection) {
  const repository = new NodePersonalProviderConfigRepository({
    filePath: file,
    pollingIntervalMs: false,
  });
  try {
    await repository.update((current) => ({ ...current, defaultModelSelection: selection }));
  } finally {
    repository.dispose();
  }
}

export type SeedReplayProviderModel =
  | string
  | {
      readonly contextWindow?: number;
      readonly id: string;
      readonly limit?: { readonly output?: number };
      readonly maxOutputTokens?: number;
      readonly reasoningLevel?: PersonalModelConfigSeed["reasoningLevel"];
    };

export interface PersonalModelConfigSeed {
  readonly enabled?: boolean;
  readonly reasoningLevel?: NonNullable<
    ConstructorParameters<typeof ModelOptionSpecsConfig>[0]
  >["reasoningLevel"];
  readonly contextWindow?: number;
  readonly id: string;
  readonly inputModalities?: readonly ("text" | "image" | "pdf" | "video")[];
  readonly maxOutputTokens?: number;
  readonly supportsJsonSchemaOutput?: boolean;
  readonly supportsToolCall?: boolean;
  readonly supportsMidConversationSystem?: boolean;
}

export interface PersonalProviderConfigSeed {
  readonly apiFormat: ProviderApiType;
  readonly apiKey: string;
  readonly baseURL: string;
  readonly enabled?: boolean;
  readonly headers?: Readonly<Record<string, string>>;
  readonly id: string;
  readonly label: string;
  readonly models: readonly PersonalModelConfigSeed[];
  readonly visibility?: "visible" | "hidden";
  /** Simulates a Provider created by a user from a Built-in template; model members and default access methods are provided by the template. */
  readonly templateId?: string;
}

/**
 * Write formal Personal Config for restart E2E.
 *
 * Seed directly expresses formal ProviderConfig and ModelConfig fields without going through the old Store DTO.
 */
export async function seedPersonalProviderConfig(
  file: string,
  provider: PersonalProviderConfigSeed,
) {
  // Fixed account:* Provider's Access owned by PixCode Built-in Config; to test just put
  // endpoint/model Facts cut replay, not allowed in Personal Config Write again ApiKey Access,
  // Otherwise the official schema would reject illegal combinations of "Access".
  const access = provider.id.startsWith("account:")
    ? undefined
    : new ApiKeyAccessConfig({
        apiKey: provider.apiKey,
      });
  const providerConfig = new ProviderConfig({
    group: "standard-personal",
    access,
    api: new ProviderApiConfig({
      type: provider.apiFormat,
      baseUrl: provider.baseURL,
      headers: provider.headers,
    }),
    personalModelIds: provider.models.map((model) => model.id),
    visibility: provider.visibility,
  });
  const repository = new NodePersonalProviderConfigRepository({
    filePath: file,
    pollingIntervalMs: false,
  });
  try {
    await repository.update((current) => ({
      ...current,
      providers: current.providers.setRule({
        providerId: provider.id,
        ...(provider.templateId ? { templateId: provider.templateId } : {}),
        providerName: provider.label,
        config: providerConfig,
      }),
      models: provider.models.reduce(
        (rules, model) =>
          rules.setExact(
            provider.id,
            model.id,
            modelConfigFromSeed(model, provider.apiFormat, provider.enabled ?? true),
          ),
        current.models.deleteExactForProvider(provider.id),
      ),
    }));
  } finally {
    repository.dispose();
  }
}

function modelConfigFromSeed(
  model: PersonalModelConfigSeed,
  apiFormat: ProviderApiType,
  enabled: boolean,
): ModelConfig {
  const inputs = new Set(model.inputModalities ?? ["text"]);
  const maxOutputTokens = model.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS;
  return new ModelConfig({
    // SSH targets retain their own Built-in; generic fixtures must provide complete execution facts themselves and cannot rely on native completion.
    // Model disabling must be written as officially enabled; the old visibility field will be discarded by the schema, allowing filtering cases to misdetect available models.
    enabled: enabled && model.enabled !== false,
    properties: new ModelPropertiesConfig({
      requiresMfjsToolSchema: false,
      contextWindow: model.contextWindow ?? DEFAULT_CONTEXT_WINDOW,
      inputFormat: {
        supportsText: inputs.has("text"),
        supportsImage: inputs.has("image"),
        supportsVideo: inputs.has("video"),
        supportsAudio: inputs.has("audio"),
        supportsPdf: inputs.has("pdf"),
      },
      outputFormat: { supportsText: true },
      supportsToolCall: model.supportsToolCall ?? true,
      supportsJsonSchemaOutput: model.supportsJsonSchemaOutput ?? false,
      supportsNativeWebSearch: false,
      supportsMidConversationSystem: model.supportsMidConversationSystem ?? false,
    }),
    optionSpecs: new ModelOptionSpecsConfig({
      reasoningLevel: model.reasoningLevel ?? { values: ["disabled"], map: "{}" },
      maxOutputTokens: {
        max: maxOutputTokens,
        map: maxOutputTokensMap(apiFormat),
      },
    }),
  });
}

function maxOutputTokensMap(apiFormat: ProviderApiType): string {
  switch (apiFormat) {
    case "anthropic-messages":
      return '{"max_tokens":maxOutputTokens}';
    case "openai-chat-completions":
      return '{"max_completion_tokens":maxOutputTokens}';
    case "openai-responses":
      return '{"max_output_tokens":maxOutputTokens}';
  }
}
