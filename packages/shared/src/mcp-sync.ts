import type { McpServerConfig } from "./mcp.js";

export type McpSyncSource = "pixcode" | "agents";

/** Data sync: output of MCP export and input to import. The target side rewrites paths based on these source paths. */
export interface McpDataSyncPayload {
  sourceHomeDir: string;
  /** Passed only by entry points with workspace context; workspace rewriting runs only when both are present. */
  sourceWorkspacePath?: string;
  targetWorkspacePath?: string;
  items: Array<{
    key: string;
    /** Original-case server name; used as-is when creating a new entry. */
    name: string;
    config: McpServerConfig;
    enabled: boolean;
  }>;
}
