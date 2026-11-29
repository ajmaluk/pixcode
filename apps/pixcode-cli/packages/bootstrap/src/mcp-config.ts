import type {
  McpPort,
  McpConfigurationSnapshot,
  McpServerConfig,
  McpServerStatus,
  McpStdioServerConfig,
} from "@pixcode/contracts";
import {
  getCapturedPixCodeCuaBrokerCredentials,
  isPixCodeCuaMcpCommand,
  isPixCodeCuaMcpPackageArg,
  PIXCODE_CUA_BROKER_SOCKET_ENV_KEY,
  PIXCODE_CUA_NODE_REPL_HOST_ENV_KEY,
  PIXCODE_CUA_OFFICIAL_PLUGIN_ID,
  PIXCODE_CUA_PLUGIN_AUTHORITY_ENV_KEY,
  PIXCODE_PLUGIN_ID_ENV_KEY,
} from "@pixcode/shared";

export { PIXCODE_CUA_BROKER_SOCKET_ENV_KEY as PIXCODE_CUA_BROKER_SOCKET_ENV } from "@pixcode/shared";
// Environment variable names are retained for old diagnostic scripts to read; the migrated configuration path will not be used to launch the standalone CUA MCP.
export const PIXCODE_CUA_BROKER_UNAVAILABLE_ENV = "PIXCODE_CUA_PERMISSION_BROKER_UNAVAILABLE";
// The CLI entry will first clean up the broker credentials; the shared node_repl's trusted configuration then restores them from the in-process captured snapshot.
function resolvePixCodeCuaBrokerSocket(): string | undefined {
  // captured takes precedence; stale sockets remaining during runtime cannot overwrite trusted snapshots.
  return (
    getCapturedPixCodeCuaBrokerCredentials().socket ||
    process.env[PIXCODE_CUA_BROKER_SOCKET_ENV_KEY]?.trim()
  );
}

function resolvePixCodeCuaBrokerToken(): string | undefined {
  return undefined;
}

const NODE_REPL_SERVER_NAME = "node_repl";
const REFRESH_MARKER_ENV = "PIXCODE_CUA_PERMISSION_BROKER_REFRESH_MARKER";

/**
 * Derive official CUA provenance from the in-memory plugin registry rather than
 * from serializable MCP fields. A user/project override replaces the config
 * object in `configuredServers`, so copied names, commands, and env values do
 * not inherit the bundled plugin's authority.
 */
export function resolveTrustedOfficialCuaServerNames(
  configuredServers: Record<string, McpServerConfig>,
  pluginServers: Record<string, McpServerConfig>,
): Set<string> {
  return new Set(
    Object.entries(pluginServers)
      .filter(
        ([name, config]) =>
          configuredServers[name] === config &&
          config.type === "stdio" &&
          config.env?.[PIXCODE_PLUGIN_ID_ENV_KEY]?.trim().toLowerCase() ===
            PIXCODE_CUA_OFFICIAL_PLUGIN_ID,
      )
      .map(([name]) => name),
  );
}

export async function listMcpServerStatuses(
  mcpPort: McpPort | undefined,
  servers: Record<string, McpServerConfig>,
  untrustedServerNames: ReadonlySet<string> = new Set(),
): Promise<Record<string, McpServerStatus>> {
  const liveStatuses = mcpPort ? await mcpPort.status() : {};
  const updatedAt = new Date().toISOString();
  const statuses: Record<string, McpServerStatus> = {};

  for (const [name, config] of Object.entries(servers)) {
    // After migration, the old pixcode-cua MCP is only a historical configuration and no longer enters state projection; CUA
    // Hosted by shared node_repl to prevent the settings page from continuing to display the deleted server as available.
    if (isRetiredCuaMcpServer(name, config)) continue;
    const configuredStatus = getConfiguredServerStatus(name, config, untrustedServerNames);
    statuses[name] = liveStatuses[name] ?? {
      status: configuredStatus,
      transport: config.type,
      toolCount: 0,
      updatedAt,
    };
  }

  for (const [name, status] of Object.entries(liveStatuses)) {
    if (!(name in statuses) && !isRetiredCuaMcpServer(name, servers[name])) statuses[name] = status;
  }

  return statuses;
}

export function omitMcpServers(
  servers: Record<string, McpServerConfig>,
  omittedNames: ReadonlySet<string>,
  trustedOfficialCuaServerNames: ReadonlySet<string> = new Set(),
): Record<string, McpServerConfig> {
  const kept = Object.fromEntries(
    Object.entries(servers).filter(
      ([name, config]) => !omittedNames.has(name) && !isRetiredCuaMcpServer(name, config),
    ),
  );

  return injectPixCodeCuaBrokerMcpServers(
    kept,
    resolvePixCodeCuaBrokerSocket(),
    resolvePixCodeCuaBrokerToken(),
    trustedOfficialCuaServerNames,
  );
}

export function injectPixCodeCuaBrokerMcpServers(
  servers: Record<string, McpServerConfig>,
  socketPath: string | undefined,
  token: string | undefined = undefined,
  trustedOfficialCuaServerNames: ReadonlySet<string> = new Set(),
): Record<string, McpServerConfig> {
  const normalizedSocketPath = socketPath?.trim();
  const normalizedToken = token?.trim();

  let changed = false;
  const next: Record<string, McpServerConfig> = {};
  for (const [name, config] of Object.entries(servers)) {
    if (isRetiredCuaMcpServer(name, config)) {
      changed = true;
      continue;
    }
    if (
      name !== NODE_REPL_SERVER_NAME ||
      !normalizedSocketPath ||
      !trustedOfficialCuaServerNames.has(name)
    ) {
      next[name] = config;
      continue;
    }
    const injected = injectCuaCredentialsIntoNodeRepl(
      config,
      normalizedSocketPath,
      normalizedToken,
    );
    next[name] = injected;
    changed ||= injected !== config;
  }

  return changed ? next : servers;
}

function injectCuaCredentialsIntoNodeRepl(
  config: McpServerConfig,
  socketPath: string,
  token: string | undefined,
): McpServerConfig {
  if (config.type !== "stdio") return config;
  const captured = getCapturedPixCodeCuaBrokerCredentials();
  const pluginAuthority = captured.pluginAuthority;
  // CLI runtime env will be cleaned before bootstrap. marker must take a private credential snapshot like socket/token,
  // Otherwise, although the broker survives after SDK migration, permission refresh will still stop silently.
  const refreshMarker = captured.refreshMarker || process.env[REFRESH_MARKER_ENV]?.trim();
  return {
    ...config,
    env: {
      ...config.env,
      [PIXCODE_CUA_BROKER_SOCKET_ENV_KEY]: socketPath,
      ...(refreshMarker ? { [REFRESH_MARKER_ENV]: refreshMarker } : {}),
      ...(pluginAuthority ? { [PIXCODE_CUA_PLUGIN_AUTHORITY_ENV_KEY]: pluginAuthority } : {}),
      [PIXCODE_CUA_NODE_REPL_HOST_ENV_KEY]: "1",
      [PIXCODE_PLUGIN_ID_ENV_KEY]: PIXCODE_CUA_OFFICIAL_PLUGIN_ID,
    },
  };
}

function isPixCodeCuaStdioServer(
  name: string,
  config: McpServerConfig,
): config is McpStdioServerConfig {
  if (config.type !== "stdio") return false;
  if (name === "computer-use") return true;
  // The MCP server with built-in official pixcode-cua plugin goes to __pixcode-plugin-host, and command is Helper
  // (non-pixcode-cua), args are [pixcode.cjs, __pixcode-plugin-host, server.js] (non-pixcode-cua package arg),
  // None of the three name/command/args above match. _plugin id is authoritatively written to env by adapters resolver
  // (manifest/user env cannot be overridden), use it to identify the official plugin server.
  if (
    config.env?.[PIXCODE_PLUGIN_ID_ENV_KEY]?.trim().toLowerCase() === PIXCODE_CUA_OFFICIAL_PLUGIN_ID
  ) {
    return true;
  }
  // Determine a single source of truth that shares @pixcode/shared with desktop/services to avoid two injection entries from drifting.
  if (isPixCodeCuaMcpCommand(config.command)) return true;
  return (config.args ?? []).some(isPixCodeCuaMcpPackageArg);
}

function isRetiredCuaMcpServer(name: string, config: McpServerConfig | undefined): boolean {
  // node_repl is the single supported CUA host and may share the CUA plugin's
  // authority marker; all other CUA-shaped MCP entries are retired.
  return (
    name !== NODE_REPL_SERVER_NAME && config !== undefined && isPixCodeCuaStdioServer(name, config)
  );
}

function getConfiguredServerStatus(
  name: string,
  config: McpServerConfig,
  untrustedServerNames: ReadonlySet<string>,
): McpServerStatus["status"] {
  if (config.enabled === false) return "disabled";
  return untrustedServerNames.has(name) ? "untrusted" : "disconnected";
}

function getConfiguredServerError(
  name: string,
  config: McpServerConfig,
  untrustedServerNames: ReadonlySet<string>,
): string | undefined {
  if (config.enabled === false || !untrustedServerNames.has(name)) return undefined;
  return "Project MCP server requires explicit connection before use.";
}

/** User override plug-in, host identity is finally merged; shared for first load and hot update. */
export function resolveEffectiveMcpConfiguration(input: {
  enabled: boolean;
  servers: Record<string, McpServerConfig>;
  pluginServers?: Record<string, McpServerConfig>;
  explicit?: Partial<McpConfigurationSnapshot>;
  builtInServers?: Record<string, McpServerConfig>;
  computerUse?: boolean;
}): { configuredServers: Record<string, McpServerConfig>; mcp: McpConfigurationSnapshot } {
  const configured = {
    ...input.pluginServers,
    ...(input.explicit?.servers ?? input.servers),
    ...input.builtInServers,
  };
  const trusted = resolveTrustedOfficialCuaServerNames(configured, input.pluginServers ?? {});
  const bridgeNames = new Set(trusted);
  if (input.computerUse && configured.node_repl) bridgeNames.add("node_repl");
  return {
    configuredServers: configured,
    mcp: {
      enabled: input.explicit?.enabled ?? input.enabled,
      servers: omitMcpServers(configured, new Set(), bridgeNames),
      trustedOfficialCuaServerNames: [...trusted],
    },
  };
}
