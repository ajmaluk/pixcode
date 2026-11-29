// ============================================================
// WebSearch Tool
// ============================================================

import {
  CoreErrorType,
  WEBSEARCH_PROVIDER_NATIVE_SPEC,
  WEBSEARCH_TOOL_CONTRACT,
  WEB_SEARCH_BUDGET_EXHAUSTED_ERROR_CODE,
  WebSearchInputJsonSchema,
  WebSearchInputSchema,
  WebSearchOutputJsonSchema,
  WebSearchOutputSchema,
  createCoreError,
  runWithModelInvocationContext,
  toWebSearchProviderNativeArgs,
  type ModelStreamEvent,
  type ModelTextResult,
  type ModelToolCall,
  type ModelUsage,
  type ModelToolContract,
  type WebSearchInput,
  type WebSearchOutput,
} from "@pixcode/contracts";
import type {
  ToolEntry,
  ToolHandler,
  ToolHandlerFailure,
  ToolInputValidationResult,
} from "../types.js";
import { auxiliaryModelOptions } from "../../model/auxiliary-model-options.js";
import { buildWebSearchOutput, formatWebSearchModelContent } from "./websearch-results.js";
import { webSearchTraceFromContext } from "./websearch-support.js";

const WEBSEARCH_TOOL_NAME = "WebSearch";
const PROVIDER_WEBSEARCH_TOOL_NAME = "web_search";
const DEFAULT_TIMEOUT_MS = 60_000;
const DEFAULT_MAX_USES = 8;
const WEBSEARCH_DOMAIN_FILTER_CONFLICT_ERROR_CODE = 2;

// The current month is not written into the description: the model learns the month from the current date in the session, the description remains stable byte by byte, and the tools cache is not invalidated across months.
const WEBSEARCH_PROVIDER_DESCRIPTION = [
  "Search the web. Returns result blocks with titles and URLs. US-only.",
  "",
  "- The current month is (provided in the conversation below) — use this when searching for recent information.",
  "- `allowed_domains` / `blocked_domains` filter results.",
  '- After answering from results, end with a "Sources:" list of the URLs you used as markdown links.',
].join("\n");

const webSearchHandler: ToolHandler<WebSearchInput, WebSearchOutput | ToolHandlerFailure> = async (input, context) => {
  // The input after the hook is rewritten no longer passes validateInput, and the same check is used here to reject it again.
  const invalid = validateWebSearchInput(input);
  if (!invalid.result) return invalid;
  const startedAt = Date.now();
  const model = context.model;

  if (!model) {
    throw createCoreError(CoreErrorType.ConfigurationError, "Model is required for WebSearch", {
      context: { toolCallId: context.toolCallId, toolName: WEBSEARCH_TOOL_NAME },
      recoverable: false,
    });
  }

  if (!model.properties.supportsNativeWebSearch) {
    throw createCoreError(
      CoreErrorType.ConfigurationError,
      "Current model does not support native WebSearch",
      {
        context: { toolCallId: context.toolCallId, toolName: WEBSEARCH_TOOL_NAME },
        recoverable: true,
      },
    );
  }

  // Dynamic workflow subagent per-ask Budget(docs: execution-engine.md"Search budget”).
  // Cause: The model will continue to send WebSearch after degradation in a long turn (actually measured about 2,000 times for a sub-agent in 77 minutes,
  // The query degenerates into meaningless words), and the loop itself is designed to have no limit on the number of times, and nothing will stop it.
  // The deduction is placed after the capability verification and before the request is sent: excess calls do not generate any internal model requests; the port is deducted synchronously.
  // Parallel calls in the same batch are counted accurately. Return failure instead of normal result: the output schema does not carry the rejected field,
  // And tool_usage's error count allows budget hits to be observed without new events.
  const charge = context.webSearchBudget?.charge();
  if (charge?.kind === "exhausted") {
    return {
      result: false,
      errorCode: WEB_SEARCH_BUDGET_EXHAUSTED_ERROR_CODE,
      message: charge.message,
    } satisfies ToolHandlerFailure;
  }

  const request: Parameters<typeof model.streamText>[0] = {
    messages: [
      {
        role: "system",
        content: "You are an assistant for performing a web search tool use.",
      },
      {
        role: "user",
        content: `Perform a web search for the query: ${input.query}`,
      },
    ],
    tools: [createProviderNativeWebSearchContract(input)],
    // The account provider's Anthropic-compatible endpoint rejects named forced web_search tool_choice (1210).
    // Here we keep automatic selection, relying on single tool requests and prompts to trigger provider-native searches.
    options: {
      ...auxiliaryModelOptions(model),
      maxOutputTokens: Math.min(4096, model.optionSpecs.maxOutputTokens.max),
    },
    abortSignal: context.abortSignal,
  };

  // The non-streaming JSON of the account provider Anthropic compatible endpoint will be passed inside the provider
  // The web_search result is returned as assistant-side bare tool_result, and the AI ​​SDK will
  // Invalid JSON response is thrown during the verification phase. Flow-through reuses existing SSE compat.
  const result = await collectWebSearchStreamResult({
    events: runWithModelInvocationContext(
      {
        metadata: {
          traceId: context.traceId,
          sessionId: context.sessionId,
          turnId: context.turnId,
          toolCallId: context.toolCallId,
          toolName: WEBSEARCH_TOOL_NAME,
          querySource: "web_search_tool",
        },
        modelCall: { operation: "web_search" },
        // statusSink is not set here: the context.model handed over by the executor already has a default session event outlet.
        traceContext: webSearchTraceFromContext(context),
      },
      () => model.streamText(request),
    ),
  });

  return buildWebSearchOutput(input, result, startedAt);
};

/**
 * Reason for repair: Two domain names are given at the same time. It was originally only expressed by refine of the runtime schema. The handler does not parse the input and the request is handed over as it is.
 * provider, no error will be reported locally. See 13-websearch.md for rules and text; both arrays must be non-empty to be given at the same time.
 */
function validateWebSearchInput(input: unknown): ToolInputValidationResult {
  const { allowed_domains: allowed, blocked_domains: blocked } = (input ?? {}) as {
    allowed_domains?: unknown;
    blocked_domains?: unknown;
  };
  if (!Array.isArray(allowed) || !Array.isArray(blocked) || !allowed.length || !blocked.length) {
    return { result: true };
  }
  return {
    result: false,
    errorCode: WEBSEARCH_DOMAIN_FILTER_CONFLICT_ERROR_CODE,
    message: "Error: Cannot specify both allowed_domains and blocked_domains in the same request",
  };
}

export const webSearchToolEntry: ToolEntry = {
  ...WEBSEARCH_TOOL_CONTRACT,
  providerNative: undefined,
  metadata: {
    name: WEBSEARCH_TOOL_NAME,
    searchHint: "search the web for current information",
    description: WEBSEARCH_PROVIDER_DESCRIPTION,
    readOnly: true,
    destructive: false,
    concurrentSafe: true,
    timeoutMs: DEFAULT_TIMEOUT_MS,
    maxOutputBytes: 20_000,
    sideEffectScope: "network",
    riskLevel: "low",
    needsApproval: false,
  },
  handler: webSearchHandler as ToolHandler,
  validateInput: validateWebSearchInput,
  formatModelContent: formatWebSearchModelContent,
  inputSchema: WebSearchInputJsonSchema,
  outputSchema: WebSearchOutputJsonSchema,
  runtimeInputSchema: WebSearchInputSchema,
  runtimeOutputSchema: WebSearchOutputSchema,
};

function createProviderNativeWebSearchContract(input: WebSearchInput): ModelToolContract {
  return {
    name: PROVIDER_WEBSEARCH_TOOL_NAME,
    capability: "web_search",
    description: "Provider-native web search used internally by the WebSearch tool",
    executionMode: "providerNative",
    providerNative: {
      ...WEBSEARCH_PROVIDER_NATIVE_SPEC,
      args: toWebSearchProviderNativeArgs(input, {
        maxUses: DEFAULT_MAX_USES,
      }),
    },
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
      },
      required: ["query"],
    },
    outputSchema: { type: "object" },
  };
}

async function collectWebSearchStreamResult(input: {
  events: AsyncIterable<ModelStreamEvent>;
}): Promise<ModelTextResult> {
  let text = "";
  let finishReason = "unknown";
  let providerMetadata: Record<string, unknown> | undefined;
  let usage: ModelUsage = {};
  const toolCalls: ModelToolCall[] = [];

  for await (const event of input.events) {
    switch (event.type) {
      case "text_delta":
        text += event.text;
        break;
      case "tool_call":
        toolCalls.push(event.toolCall);
        break;
      case "finish":
        finishReason = event.finishReason;
        usage = event.usage;
        providerMetadata = event.providerMetadata;
        break;
      case "error":
        throw normalizeStreamError(event.error);
    }
  }

  return {
    finishReason,
    providerMetadata,
    text,
    toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
    usage,
  };
}

function normalizeStreamError(error: unknown): Error {
  if (error instanceof Error) {
    return error;
  }

  return createCoreError(CoreErrorType.ModelError, "WebSearch stream failed", {
    context: { error },
    recoverable: true,
  });
}
