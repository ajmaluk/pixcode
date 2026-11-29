import type { McpAppsAppToolCallResult, McpAppsAppToolDescriptor } from "@pixcode/shared/mcp-apps";
import type { McpUiPluginScope } from "./resourceContract.js";

/**
 * The renderer → agent parameter shape of App-Provided Tools (isomorphic to the `pixcodeMcpUi*AppTool*` schema of `@pixcode/shared`).
 * Instance identity = sandbox scope + generation, the same triple as the resource subscription; mailbox delivery is also addressed by it.
 */
export interface McpUiAppToolInstance {
  scopeId: string;
  generation: number;
}
export interface McpUiRegisterAppToolsParams extends McpUiPluginScope, McpUiAppToolInstance {
  tools: McpAppsAppToolDescriptor[];
}
export interface McpUiRegisterAppToolsResult {
  tools: Array<{ name: string; modelName: string }>;
}
export interface McpUiUnregisterAppToolsParams extends McpUiPluginScope, McpUiAppToolInstance {}
export interface McpUiUnregisterAppToolsResult {
  removed: number;
}
export interface McpUiAppToolCallParams extends McpUiPluginScope, McpUiAppToolInstance {
  callId: string;
}
export interface McpUiResolveAppToolCallParams extends McpUiAppToolCallParams {
  result?: McpAppsAppToolCallResult;
  error?: { message: string };
}
export interface McpUiAppToolAcceptedResult {
  accepted: boolean;
}
