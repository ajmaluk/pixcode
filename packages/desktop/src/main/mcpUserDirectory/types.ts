/**
 * MCP User Catalog Module - Type and Constant Definitions
 */

import type { CliMcpSource, McpFileFormat } from "@pixcode/shared";

/**
 * MCP configuration key type
 * - mcpServers: Common JSON directory format (.agents/mcp.json)
 * - mcp.servers: pixcode CLI config.json format
 */
export type McpConfigKeyName = "mcpServers" | "mcp" | "mcp_servers" | "mcp.servers";

/**
 * OpenCode MCP configuration format
 * OpenCode uses a special configuration format:
 * - The key name is "mcp" instead of "mcpServers"
 * - command is in array format ["npx", "-y", "server"] instead of separate command + args
 * - There must be a type field ("local" or "remote")
 */
export interface OpenCodeMcpServerConfig {
  type: "local" | "remote";
  command?: string[];
  url?: string;
  env?: Record<string, string>;
  headers?: Record<string, string>;
}

export interface McpSourceDescriptor {
  source: CliMcpSource;
  configDirSegments: string[];
  fileName: string;
  format: McpFileFormat;
  configKeyName: McpConfigKeyName;
}

export const MCP_SOURCE_DESCRIPTORS: McpSourceDescriptor[] = [
  {
    source: "zcodeagentmcp",
    configDirSegments: [".pixcode", "cli"],
    fileName: "config.json",
    format: "json",
    configKeyName: "mcp.servers",
  },
];

export function getSourceDescriptor(source: CliMcpSource): McpSourceDescriptor {
  const descriptor = MCP_SOURCE_DESCRIPTORS.find((item) => item.source === source);
  if (!descriptor) {
    throw new Error(`Unsupported MCP source: ${source}`);
  }
  return descriptor;
}
