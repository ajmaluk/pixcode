import type {
  JsonSchema,
  ModelInputMessage,
  ModelId,
  ModelProviderId,
  ModelStreamEvent,
  ModelTextResult,
  ModelToolContract,
} from "./index.js";
import { modelSelectionSchema, type ModelSelection } from "@pixcode/shared/model-selection";
import type { ModelPropertiesData, ModelOptionSpecsData } from "@pixcode/shared/model-config";
import type { ToolSearchCapability } from "../tools/tool-search.js";

export type { ModelSelection } from "@pixcode/shared/model-selection";

// Only CLI public type names are retained, fields are from the same data schema, Provider configuration definitions are not copied.
export type {
  ModelInputFormatData as ModelInputFormat,
  ModelOutputFormatData as ModelOutputFormat,
  EnumOptionSpecData as EnumOptionSpec,
  LimitOptionSpecData as LimitOptionSpec,
} from "@pixcode/shared/model-config";
export type ModelOptionSpecs = ModelOptionSpecsData;
export type ModelProperties = ModelPropertiesData;
export type ModelPropertiesInput = ModelProperties;

export interface ModelOptions {
  reasoningLevel?: string;
  maxOutputTokens?: number;
}

export interface ModelRequest {
  toolSearchEnabled?: boolean;
  messages: ModelInputMessage[];
  tools?: ModelToolContract[];
  responseJsonSchema?: JsonSchema;
  options?: ModelOptions;
  abortSignal?: AbortSignal;
}

// The first stage uses the results and stream event fields that have been normalized by the Provider SDK;
// The old names are only retained within the Adapter compatibility boundary, and business calls use the following two names uniformly.
export type ModelResult = ModelTextResult;
export type ModelEvent = ModelStreamEvent;

export interface Model {
  readonly requestCapabilities?: {
    readonly toolSearch?: ToolSearchCapability;
    /** This is true when the protocol combines the tool result and the subsequent user text into the same message, and the projection merges the following reminder into the tool result accordingly. */
    readonly foldRemindersIntoToolResults?: boolean;
    /** This is true when the protocol request does not include a reply with no tool calls and no visible content (only thoughts and blank text). Such replies will be deleted in the first step of projection. */
    readonly dropReasoningOnlyOrBlankAssistants?: boolean;
  };
  readonly providerId: ModelProviderId;
  readonly modelId: ModelId;
  readonly displayName?: string;
  readonly properties: ModelProperties;
  readonly optionSpecs: ModelOptionSpecs;
  readonly options: ModelOptions;

  bind(options?: ModelOptions): Model;
  generateText(request: ModelRequest): Promise<ModelResult>;
  streamText(request: ModelRequest): AsyncIterable<ModelEvent>;
}

/** Data fields of Model (excluding calling methods). */
export type ModelDescriptor = Omit<Model, "bind" | "generateText" | "streamText">;

// The key table is forced to be fully written by type: When the Model adds a new data field and it is not registered here, the type check fails.
const MODEL_DESCRIPTOR_KEYS = {
  requestCapabilities: true,
  providerId: true,
  modelId: true,
  displayName: true,
  properties: true,
  optionSpecs: true,
  options: true,
} as const satisfies Record<keyof ModelDescriptor, true>;

/**
 * The decorator that wraps the Model uses it to copy all the data fields and only implements the calling method itself.
 * Reason for repair: When manually copying the decorator field by field, the requestCapabilities added later were missed in the idle package, and the idle wheel was not incorporated.
 * tool_result and ToolSearch do not support processing by protocol, and two request forms appear in the same session.
 */
export function modelDescriptorOf(model: Model): ModelDescriptor {
  const descriptor: Partial<Record<keyof ModelDescriptor, unknown>> = {};
  for (const key of Object.keys(MODEL_DESCRIPTOR_KEYS) as Array<keyof ModelDescriptor>) {
    if (model[key] !== undefined) descriptor[key] = model[key];
  }
  return descriptor as ModelDescriptor;
}

/** Verify the current ModelSelection value; the old database format is only converted during versioned migration, not during normal reading. */
export function parseModelSelectionValue(value: unknown): ModelSelection | undefined {
  const parsed = modelSelectionSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}
