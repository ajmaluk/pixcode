import type { McpTrackedProcess } from "@pixcode/adapters";
import type { PixCodeProcessChildProcessesResult } from "@pixcode/shared";
import { resolveOfficialPluginNameByHostMcpServerName } from "../app/official-plugin-definitions.js";

/**
 * `process/childProcesses`: Organize the child process mapping in the MCP process registry memory into protocol results.
 * Only attribution completion (builtin host MCP → official plug-in name) is performed, and no I/O is performed; CPU/memory sampling is completed by the desktop Host.
 */
export function listChildProcesses(
  tracked: readonly McpTrackedProcess[],
): PixCodeProcessChildProcessesResult {
  return {
    processes: tracked.map((process) => {
      const pluginName =
        process.pluginName ??
        (process.mcpSource === "builtin"
          ? resolveOfficialPluginNameByHostMcpServerName(process.serverName)
          : undefined);
      return {
        pid: process.pid,
        serverName: process.serverName,
        mcpSource: process.mcpSource,
        ...(pluginName ? { pluginName } : {}),
      };
    }),
  };
}
