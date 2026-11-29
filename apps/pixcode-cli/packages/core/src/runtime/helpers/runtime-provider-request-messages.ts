import { buildToolExposure } from "../../tool/search/exposure.js";
import type { ToolSearchMcpState, ModelToolContract } from "@pixcode/contracts";
import type { RuntimeMessageEntry } from "../../agent/message-history.js";
import type { ToolRegistry } from "../../tool/registry.js";
import type { Model } from "../deps.js";
import type { AgentRuntimeConfig } from "../types.js";
import {
  buildProviderRequestMessages,
  type ProviderRequestMessageProjectionResult,
} from "./provider-request-messages.js";

/** The only judgment on whether this request goes through MCS: the provider projection is shared with the Harness copy of the system prompt. */
export function shouldUseMidConversationSystem(
  config: Pick<AgentRuntimeConfig, "midConversationSystem">,
  model: Pick<Model, "properties">,
): boolean {
  return (
    config.midConversationSystem?.mode === "force" || model.properties.supportsMidConversationSystem
  );
}

/** Unique derivation of model request capabilities to projection parameters. */
function requestCapabilityProjectionOptions(model: Pick<Model, "requestCapabilities">) {
  const capabilities = model.requestCapabilities;
  return {
    foldRemindersIntoToolResults: capabilities?.foldRemindersIntoToolResults === true,
    dropReasoningOnlyOrBlankAssistants: capabilities?.dropReasoningOnlyOrBlankAssistants === true,
  };
}

type RequestRuntime = {
  readonly mcpServerStatusFacts?: ToolSearchMcpState;
  readonly config: Pick<AgentRuntimeConfig, "midConversationSystem" | "toolSearch">;
};

interface MessageProjectionInput {
  entries: readonly RuntimeMessageEntry[];
  applyCacheControl?: boolean;
  skipCacheWrite?: boolean;
  model: Model;
  loadedToolCallIds?: ReadonlySet<string>;
}

// Bug root cause: When the auxiliary request assembled history and tools respectively, the reference was retained according to the model capability but tools: [] was sent.
// Request preparation must first make a ToolSearch decision using the full scope directory before providing matching results to the projection and sender.
export function prepareRuntimeProviderRequest(
  runtime: RequestRuntime,
  input: MessageProjectionInput & {
    tools: readonly ModelToolContract[];
    registry?: Pick<ToolRegistry, "get">;
    prompt?: string;
  },
) {
  const exposure = buildToolExposure({
    model: input.model,
    mode: runtime.config.toolSearch?.mode,
    tools: input.tools,
    registry: input.registry,
    entries: input.entries,
    mcp: runtime.mcpServerStatusFacts,
  });
  const projection = buildRuntimeProviderRequestMessages(runtime, {
    entries:
      input.prompt === undefined
        ? exposure.entries
        : [...exposure.entries, { message: { role: "user", content: input.prompt } }],
    model: input.model,
    loadedToolCallIds: exposure.loadedToolCallIds,
    applyCacheControl: input.applyCacheControl,
    skipCacheWrite: input.skipCacheWrite,
  });
  return {
    request: {
      messages: projection.messages,
      tools: exposure.tools,
      toolSearchEnabled: exposure.context.mode === "native",
    },
    delivery: exposure.delivery,
    projection,
    entries: exposure.entries,
    // Valid search result callID in this request: Only Native will derive a success prompt based on this.
    loadedToolCallIds: exposure.loadedToolCallIds,
    toolSearch: exposure.context,
    reason: exposure.reason,
  };
}

// Only messages are rendered for reuse by record projections and historical estimates of prepared requests; tool enablement status is not re-guessed.
export function buildRuntimeProviderRequestMessages(
  runtime: RequestRuntime,
  input: MessageProjectionInput,
): ProviderRequestMessageProjectionResult {
  return buildProviderRequestMessages({
    ...input,
    useMidConversationSystem: shouldUseMidConversationSystem(runtime.config, input.model),
    ...requestCapabilityProjectionOptions(input.model),
  });
}
