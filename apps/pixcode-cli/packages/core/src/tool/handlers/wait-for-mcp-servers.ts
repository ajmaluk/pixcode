// ============================================================
// WaitForMcpServers Tool Handler
// ============================================================
// There is no connection announcement when ToolSearch is closed; the model uses this tool to wait for the MCP server that is still connected. Waiting and sorting by
// The McpServerWaitPort injected by the runtime is completed (read-only session view, no connection or authorization is initiated), and this handler only performs projection.
// The description and result text are fixed bytes. For rules, see docs/mcp-async-tool-catalog-cache.md "When ToolSearch is closed".

import {
  WAIT_FOR_MCP_SERVERS_TOOL_NAME,
  WaitForMcpServersInputJsonSchema,
  WaitForMcpServersInputSchema,
  WaitForMcpServersOutputJsonSchema,
  WaitForMcpServersOutputSchema,
  type ModelMessageContent,
} from "@pixcode/contracts";
import type { ToolEntry, ToolHandler, ToolHandlerFailure } from "../types.js";

/** Ports wait up to 5 seconds; allow margin for classification and projection. */
const WAIT_FOR_MCP_SERVERS_TIMEOUT_MS = 15_000;
const WAIT_FOR_MCP_SERVERS_MODEL_BYTES = 10_000;
/** Business failure code; start from 41 to avoid the range used by other tools. */
const WAIT_FOR_MCP_SERVERS_UNAVAILABLE_ERROR_CODE = 41;

export const WAIT_FOR_MCP_SERVERS_DESCRIPTION = [
  "Wait for MCP servers that are still connecting and whose tools are not",
  "yet in your tool list. Pass `servers` to wait for specific ones, or omit",
  "it to wait for all pending servers (once none is pending, a call without",
  "`servers` reports any server that failed to connect or is not configured).",
  "",
  "If the user's request needs tools from a still-connecting server, call this",
  "tool to wait for it. Once it connects, its tools will be added to your tool",
  "list and you can use them directly. Returns ready=true when servers are",
  "ready, ready=false if they failed to connect, need authentication, or are",
  "disabled.",
  "",
  "You do not need to ask the user for confirmation to use this tool.",
].join("\n");

/** One line per group, empty groups are omitted; the order is fixed. */
const RESULT_GROUPS = [
  ["connected", "Connected (their tools are now available — call them directly)"],
  ["failed", "Failed to connect"],
  ["stillPending", "Still connecting (try again or proceed without)"],
  ["needsAuth", "Needs authentication (ask the user to authorize them in the PixCode MCP settings)"],
  ["disabled", "Disabled (ask the user to enable them in the PixCode MCP settings)"],
  ["unknown", "Unknown (no MCP server with this name is configured)"],
] as const;

const waitForMcpServersHandler: ToolHandler = async (input, context) => {
  const { servers } = WaitForMcpServersInputSchema.parse(input);
  if (!context.mcpServerWaitPort) {
    return {
      result: false,
      errorCode: WAIT_FOR_MCP_SERVERS_UNAVAILABLE_ERROR_CODE,
      message: "mcp_server_wait_unavailable: this session has no MCP servers to wait for.",
    } satisfies ToolHandlerFailure;
  }
  return context.mcpServerWaitPort.waitForServers(servers, context.abortSignal);
};

function formatWaitForMcpServersModelContent(output: unknown): ModelMessageContent {
  const parsed = WaitForMcpServersOutputSchema.safeParse(output);
  if (!parsed.success) return "WaitForMcpServers returned an invalid result.";
  const result = parsed.data;
  return [
    `ready: ${result.ready}`,
    ...RESULT_GROUPS.flatMap(([key, label]) =>
      result[key].length ? [`${label}: ${result[key].join(", ")}`] : [],
    ),
  ].join("\n");
}

export const waitForMcpServersToolEntry: ToolEntry = {
  capability: "Wait for MCP servers that are still connecting",
  metadata: {
    // Permanent: Appears only when ToolSearch is closed. There is no search entry for lazy loading.
    shouldDefer: false,
    name: WAIT_FOR_MCP_SERVERS_TOOL_NAME,
    description: WAIT_FOR_MCP_SERVERS_DESCRIPTION,
    readOnly: true,
    destructive: false,
    // Not concurrent: not executed in advance during the streaming phase, and the waiting results will be settled in the order of reply.
    concurrentSafe: false,
    timeoutMs: WAIT_FOR_MCP_SERVERS_TIMEOUT_MS,
    maxOutputBytes: WAIT_FOR_MCP_SERVERS_MODEL_BYTES,
    sideEffectScope: "none",
    riskLevel: "low",
    needsApproval: false,
  },
  handler: waitForMcpServersHandler,
  inputSchema: WaitForMcpServersInputJsonSchema,
  outputSchema: WaitForMcpServersOutputJsonSchema,
  runtimeInputSchema: WaitForMcpServersInputSchema,
  runtimeOutputSchema: WaitForMcpServersOutputSchema,
  formatModelContent: formatWaitForMcpServersModelContent,
  permission: {
    permission: "waitForMcpServers",
    reason: "WaitForMcpServers only waits for configured MCP servers that are already connecting",
    riskLevel: "low",
    sideEffectScope: "none",
    needsApproval: false,
    patternSources: ["toolName"],
    alwaysAllowPatternSources: ["toolName"],
    denyPriority: "beforeAsk",
  },
  resultBudget: {
    maxInlineBytes: WAIT_FOR_MCP_SERVERS_MODEL_BYTES,
    maxModelBytes: WAIT_FOR_MCP_SERVERS_MODEL_BYTES,
    strategy: "truncate",
    preview: { maxBytes: WAIT_FOR_MCP_SERVERS_MODEL_BYTES, direction: "head" },
  },
  timeout: {
    kind: "timed",
    defaultMs: WAIT_FOR_MCP_SERVERS_TIMEOUT_MS,
    maxMs: WAIT_FOR_MCP_SERVERS_TIMEOUT_MS,
    allowCallOverride: false,
  },
  cancellation: {
    supported: true,
    cleanup: "none",
    userVisibleMessage: "Stopped waiting for MCP servers; their connections continue",
  },
  trace: {
    required: true,
    propagateToAdapters: false,
    recordInput: "summary",
    recordOutput: "summary",
  },
};
