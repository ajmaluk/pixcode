import { ServiceChannels } from "@pixcode/shared";
import type { McpAppsAppToolCallResult, McpAppsAppToolDescriptor } from "@pixcode/shared/mcp-apps";
import { createServiceDescriptor } from "../descriptors.js";
import type { PluginUiPluginScope } from "./contract.js";

/**
 * App-Provided Tools' renderer → agent channel. Page instance identity = session + sandbox scope + generation (same triple as resource subscription).
 * The registration is replaced as a whole by the instance; the model call reaches the rendering end through the instance mailbox (`pluginUi.appToolCall` live increment), and the claim/return is idempotent according to callId.
 * The registration table, exposure collection and calls to be executed are uniquely held by the agent, and this service does not save the state.
 */
export interface PluginUiAppToolInstanceParams extends PluginUiPluginScope {
  scopeId: string;
  generation: number;
}
export interface PluginUiRegisterAppToolsParams extends PluginUiAppToolInstanceParams {
  tools: McpAppsAppToolDescriptor[];
}
export interface PluginUiRegisterAppToolsResult {
  tools: Array<{ name: string; modelName: string }>;
}
export interface PluginUiAppToolCallParams extends PluginUiAppToolInstanceParams {
  callId: string;
}
export interface PluginUiResolveAppToolCallParams extends PluginUiAppToolCallParams {
  result?: McpAppsAppToolCallResult;
  error?: { message: string };
}
export interface PluginUiAppToolAcceptedResult {
  accepted: boolean;
}

export interface IPluginUiAppToolsService {
  /** The result of the page `tools/list` replaces the registration of this instance in its entirety; returns the actual name exposed to the model. Missing dependency (web/remote) throws unavailable. */
  registerAppTools(params: PluginUiRegisterAppToolsParams): Promise<PluginUiRegisterAppToolsResult>;
  /** Log out when the instance is destroyed; return `{ removed: 0 }` when there is no agent or the session is closed. */
  unregisterAppTools(params: PluginUiAppToolInstanceParams): Promise<{ removed: number }>;
  /** Claim the calls to be executed in the mailbox; only if the first claim is successful, then tools/call will be sent to the page. */
  claimAppToolCall(params: PluginUiAppToolCallParams): Promise<PluginUiAppToolAcceptedResult>;
  /** Return page results or errors; unclaimed/ended calls return `{ accepted: false }`. */
  resolveAppToolCall(
    params: PluginUiResolveAppToolCallParams,
  ): Promise<PluginUiAppToolAcceptedResult>;
}

export const IPluginUiAppToolsService = createServiceDescriptor<IPluginUiAppToolsService>(
  ServiceChannels.PluginUiAppTools,
);
