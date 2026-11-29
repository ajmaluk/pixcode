import type { McpServerConfig } from "@pixcode/contracts";
import type { PixCodeProtocolMcpServer } from "@pixcode/shared";

export function protocolMcpServersToRuntimeMcpConfig(
  servers: PixCodeProtocolMcpServer[] | undefined,
): { enabled: true; servers: Record<string, McpServerConfig> } | undefined {
  if (!servers || servers.length === 0) {
    return undefined;
  }

  const runtimeServers: Record<string, McpServerConfig> = {};
  for (const server of servers) {
    if ("command" in server) {
      runtimeServers[server.name] = {
        type: "stdio",
        ...(server.scope ? { source: { kind: server.scope } } : {}),
        ...(server.cwd ? { cwd: server.cwd } : {}),
        command: server.command,
        args: server.args,
        env: Object.fromEntries(server.env.map(({ name, value }) => [name, value])),
        // PixCode Protocol's mcpServers is a complete overlay configuration for session/runtime and status queries.
        // If timeoutMs is not restored here, the timeout saved by the UI will be lost before the real tool is initialized or mcp/list is detected.
        ...(server.alwaysLoad !== undefined ? { alwaysLoad: server.alwaysLoad } : {}),
        ...(server.timeoutMs !== undefined ? { timeoutMs: server.timeoutMs } : {}),
        ...(server.isolation !== undefined ? { isolation: server.isolation } : {}),
        ...(server.protocolVersion !== undefined
          ? { protocolVersion: server.protocolVersion }
          : {}),
      };
      continue;
    }
    runtimeServers[server.name] = {
      type: server.type,
      ...(server.scope ? { source: { kind: server.scope } } : {}),
      url: server.url,
      headers: Object.fromEntries(server.headers.map(({ name, value }) => [name, value])),
      ...(server.oauth !== undefined ? { oauth: server.oauth } : {}),
      ...(server.alwaysLoad !== undefined ? { alwaysLoad: server.alwaysLoad } : {}),
      // HTTP/SSE MCP also reuses the same protocol coverage link and needs to retain the same timeout as stdio.
      ...(server.timeoutMs !== undefined ? { timeoutMs: server.timeoutMs } : {}),
      ...(server.isolation !== undefined ? { isolation: server.isolation } : {}),
      ...(server.protocolVersion !== undefined ? { protocolVersion: server.protocolVersion } : {}),
    };
  }

  return { enabled: true, servers: runtimeServers };
}
