// ============================================================
// Model/AgentRuntime fixture for bootstrap testing (according to the fixture of the same name in core/tests)
// ============================================================
// After the provider is refactored, AgentRuntime only creates the Model through ModelFactory/ModelSelection, without direct injection.
// adapter" compatible path. DWF's driver/run service test still uses a scripted adapter to express the actor's response.
// Here it is packaged as a test ModelFactory, and a default selection is given to the runtime - the same shape as the core fixture.
// bootstrap cannot reference core's tests/ directory across packages, so make a copy.

import {
  createModelId,
  createModelProviderId,
  getCurrentModelInvocationContext,
  type Model,
  type ModelEvent,
  type ModelInputFormat,
  type ModelInvocationContext,
  type ModelOptions,
  type ModelProperties,
  type ModelRequest,
  type ModelResult,
  type ModelSelection,
} from "@pixcode/contracts";
import { AgentRuntime, type AgentRuntimeConfig, type AgentRuntimeDeps } from "@pixcode/core";

type RuntimeModelFactory = NonNullable<AgentRuntimeDeps["modelFactory"]>;
type RuntimeModelFactoryInput = Parameters<RuntimeModelFactory>[0];

export function createTestInputFormat(override: Partial<ModelInputFormat> = {}): ModelInputFormat {
  return {
    supportsText: true,
    supportsImage: true,
    supportsVideo: true,
    supportsAudio: false,
    supportsPdf: true,
    ...override,
  };
}

export function createTestModelFormatProperties(inputFormat: Partial<ModelInputFormat> = {}) {
  return {
    inputFormat: createTestInputFormat(inputFormat),
    outputFormat: { supportsText: true as const },
  };
}

export function createTestRuntimeModel(input: {
  contextWindow?: number;
  generateText: (request: ModelRequest) => Promise<ModelResult>;
  inputFormat?: Partial<ModelInputFormat>;
  maxOutputTokens?: number;
  modelId?: string;
  providerId?: string;
  properties?: ModelProperties;
  propertyOverrides?: Partial<ModelProperties>;
  options?: ModelOptions;
}): Model {
  const maxOutputTokens = input.maxOutputTokens ?? 32_000;
  const options = {
    maxOutputTokens,
    reasoningLevel: "disabled",
    ...input.options,
  };
  const model: Model = {
    providerId: createModelProviderId(input.providerId ?? "test"),
    modelId: createModelId(input.modelId ?? "model"),
    properties:
      input.properties ??
      ({
        contextWindow: input.contextWindow ?? 200_000,
        ...createTestModelFormatProperties(input.inputFormat),
        supportsToolCall: true,
        supportsJsonSchemaOutput: true,
        supportsNativeWebSearch: false,
        supportsMidConversationSystem: true,
        ...input.propertyOverrides,
      } satisfies ModelProperties),
    optionSpecs: {
      reasoningLevel: { values: ["disabled"] },
      maxOutputTokens: { max: maxOutputTokens },
    },
    options,
    bind(nextOptions) {
      return createTestRuntimeModel({ ...input, options: { ...options, ...nextOptions } });
    },
    generateText: input.generateText,
    async *streamText(request) {
      const result = await input.generateText(request);
      if (result.text) {
        yield { id: "test-text", type: "text_start" };
        yield { id: "test-text", type: "text_delta", text: result.text };
        yield { id: "test-text", type: "text_end" };
      }
      yield {
        type: "finish",
        finishReason: result.finishReason,
        usage: result.usage,
      };
    },
  };
  return model;
}

export interface TestModelExecutionObservation {
  factoryInput: RuntimeModelFactoryInput;
  invocationContext: ModelInvocationContext | undefined;
  model: Pick<Model, "providerId" | "modelId" | "options">;
}

export function createTestModelFactory(implementation: {
  generateText?: (
    request: ModelRequest,
    observation: TestModelExecutionObservation,
  ) => Promise<ModelResult>;
  onCreate?: (input: RuntimeModelFactoryInput) => void;
  maxOutputTokens?: number | ((input: RuntimeModelFactoryInput) => number);
  properties?: Partial<ModelProperties>;
  reasoningLevels?: readonly string[] | null;
  streamText?: (
    request: ModelRequest,
    observation: TestModelExecutionObservation,
  ) => AsyncIterable<ModelEvent>;
}): RuntimeModelFactory {
  return (input) => {
    implementation.onCreate?.(input);
    const observe = (options: ModelOptions): TestModelExecutionObservation => ({
      factoryInput: input,
      invocationContext: getCurrentModelInvocationContext(),
      model: {
        providerId: createModelProviderId(input.selection.providerId),
        modelId: createModelId(input.selection.modelId),
        options,
      },
    });
    const maxOutputTokens =
      typeof implementation.maxOutputTokens === "function"
        ? implementation.maxOutputTokens(input)
        : (implementation.maxOutputTokens ?? 32_000);
    const createModel = (options: ModelOptions): Model => {
      const generateText =
        implementation.generateText === undefined
          ? async () => {
              throw new Error("test Model does not implement generateText");
            }
          : (request: ModelRequest) => implementation.generateText!(request, observe(options));
      const model = createTestRuntimeModel({
        generateText,
        maxOutputTokens,
        modelId: input.selection.modelId,
        options,
        propertyOverrides: {
          supportsMidConversationSystem: false,
          ...implementation.properties,
        },
        providerId: input.selection.providerId,
      });
      const reasoningLevels =
        implementation.reasoningLevels === null
          ? (["disabled"] as const)
          : (implementation.reasoningLevels ?? (["low", "high"] as const));
      return Object.freeze({
        ...model,
        optionSpecs: Object.freeze({
          ...model.optionSpecs,
          reasoningLevel: Object.freeze({
            values: Object.freeze([...reasoningLevels]),
          }),
        }),
        bind(nextOptions) {
          return createModel({ ...options, ...nextOptions });
        },
        ...(implementation.streamText
          ? {
              streamText: (request: ModelRequest) =>
                implementation.streamText!(request, observe(options)),
            }
          : {}),
      });
    };
    return createModel({
      ...input.selection.options,
      reasoningLevel:
        input.selection.options?.reasoningLevel ??
        (implementation.reasoningLevels === null
          ? ["disabled"]
          : (implementation.reasoningLevels ?? ["low", "high"])
        ).at(-1)!,
    });
  };
}

type TestModelAdapter = {
  generateText: (request: ModelRequest) => Promise<ModelResult>;
  streamText?: (request: ModelRequest) => AsyncIterable<ModelEvent>;
};

type TestRuntimeConfig = Omit<AgentRuntimeConfig, "modelSelection"> &
  Partial<Pick<AgentRuntimeConfig, "modelSelection">>;
type TestRuntimeDeps = Omit<AgentRuntimeDeps, "modelFactory"> &
  Partial<Pick<AgentRuntimeDeps, "modelFactory">> & {
    /** Scripted adapter: packaged into test ModelFactory; ignored when modelFactory is given. */
    modelAdapter?: TestModelAdapter;
  };

export function createTestModelSelection(
  input: string | ModelSelection,
  options?: ModelSelection["options"],
): ModelSelection {
  if (typeof input !== "string") {
    return {
      providerId: input.providerId,
      modelId: input.modelId,
      ...(input.options ? { options: { ...input.options } } : {}),
    };
  }
  const separator = input.indexOf("/");
  if (separator <= 0 || separator === input.length - 1) {
    throw new Error(`Test model selection must be provider-qualified: ${input}`);
  }
  return {
    providerId: input.slice(0, separator),
    modelId: input.slice(separator + 1),
    ...(options ? { options: { ...options } } : {}),
  };
}

/** Package the scripted adapter into a test ModelFactory (same conversion as createTestAgentRuntime). */
export function createTestModelFactoryFromAdapter(modelAdapter: TestModelAdapter): RuntimeModelFactory {
  return createTestModelFactory({
    generateText: (request) => modelAdapter.generateText(request),
    ...(modelAdapter.streamText
      ? { streamText: (request) => modelAdapter.streamText!(request) }
      : {}),
  });
}

/**
 * Low-level runtime tests also explicitly go through the ModelFactory/ModelSelection contract:
 * The default selection is `test/default-runtime-model`, and the default Model is not connected to the Internet.
 */
export function createTestAgentRuntime(
  sessionId: ConstructorParameters<typeof AgentRuntime>[0],
  config: TestRuntimeConfig,
  deps: TestRuntimeDeps,
): AgentRuntime {
  const modelSelection =
    config.modelSelection ?? createTestModelSelection("test/default-runtime-model");
  const { modelAdapter, ...runtimeDeps } = deps;
  const modelFactory =
    deps.modelFactory ??
    (modelAdapter ? createTestModelFactoryFromAdapter(modelAdapter) : createTestModelFactory({}));
  return new AgentRuntime(sessionId, { ...config, modelSelection }, { ...runtimeDeps, modelFactory });
}
