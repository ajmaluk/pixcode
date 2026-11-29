import type {
  LoadCliMcpFromUserDirectoryRequest,
  LoadCliMcpFromUserDirectoryResult,
  McpDataSyncPayload,
  SaveCliMcpToUserDirectoryRequest,
  PixCodeAgentMcpServer,
  PixCodeMcpDisconnectResult,
  PixCodeMcpListMode,
  PixCodeMcpListResult,
  WorkspaceMcpTrustDecision,
  PixCodeWorkspaceMcpTrustResult,
} from "@pixcode/shared";
import { ServiceChannels } from "@pixcode/shared";
import type { IDataSyncCategoryService } from "../data-sync/contract.js";
import { createServiceDescriptor } from "../descriptors.js";

/**
 * MCP channel: Setting page configuration read and write + data synchronization (IDataSyncCategoryService, docs/remote/data-sync.md "MCP server").
 */
export interface IMcpSyncService extends IDataSyncCategoryService<McpDataSyncPayload> {
  loadMcpFromUserDirectory(
    request?: LoadCliMcpFromUserDirectoryRequest,
  ): Promise<LoadCliMcpFromUserDirectoryResult>;
  /**
   * Workspace MCP server running status list (original UI directly adjusts pixcodeAgentService’s
   * mcp/list). The real connect/listTools check must happen in the agent process (PATH/cwd is
   * workspace environment), this service is just the injection surface of the UI - the host consumption of mcp/list words is gathered into one implementation.
   */
  listWorkspaceMcpServerStatuses(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    mcpServers?: PixCodeAgentMcpServer[];
    mode?: PixCodeMcpListMode;
  }): Promise<PixCodeMcpListResult>;
  disconnectWorkspaceMcpServer?(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    serverName: string;
    clearOAuthCredentials?: boolean;
  }): Promise<PixCodeMcpDisconnectResult>;
  setWorkspaceMcpTrust?(params: WorkspaceMcpTrustDecision): Promise<PixCodeWorkspaceMcpTrustResult>;
  saveMcpToUserDirectory(payload: SaveCliMcpToUserDirectoryRequest): Promise<void>;
}

export const IMcpSyncService = createServiceDescriptor<IMcpSyncService>(ServiceChannels.McpSync);
