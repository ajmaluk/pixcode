import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { findOfficialMcpReservedHeaders } from "@pixcode/shared";
import type {
  McpOAuthConfig,
  McpServerConfig,
  McpServerConfigBase,
  PluginDiagnostic,
  PluginManifest,
  PluginOptionValues,
} from "@pixcode/contracts";
import { PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE } from "@pixcode/contracts";
import { PIXCODE_PLUGIN_ID_ENV_KEY } from "@pixcode/shared";
import type { LoadedPlugin } from "./types.js";
import {
  isNotFoundError,
  isPluginOptionValue,
  isRecord,
  resolveInside,
  rethrowPluginMaterialInterrupt,
} from "./helpers.js";
import { buildOfficialProvenance, parsePixCodeOfficialAuth } from "./mcp-official-auth.js";

const SUPPORTED_MCP_TYPES = new Set(["stdio", "http", "sse"]);
const TEMPLATE_PATTERN = /\$\{([^}]+)\}/g;
const ENVIRONMENT_VARIABLE_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

export async function loadPluginMcpServerDefinitions(input: {
  diagnostics: PluginDiagnostic[];
  loaded: LoadedPlugin;
}): Promise<Record<string, unknown>> {
  const servers: Record<string, unknown> = {};
  // Read serially in the order of declaration, and the server with the same name declared later will overwrite the server declared first.
  for (const source of pluginMcpSources(input))
    Object.assign(
      servers,
      typeof source === "string" ? await loadMcpServersFromFile(source, input) : source,
    );
  return servers;
}

export function resolvePluginMcpServers(input: {
  dataPath: string;
  definitions: Record<string, unknown>;
  diagnostics: PluginDiagnostic[];
  env: Record<string, string | undefined>;
  loaded: LoadedPlugin;
  options: PluginOptionValues;
  workingDirectory: string;
}): Record<string, McpServerConfig> {
  const merged = input.definitions;
  const context = createVariableContext(input);
  const result: Record<string, McpServerConfig> = {};

  for (const [name, server] of Object.entries(merged)) {
    try {
      result[toNamespacedServerName(input.loaded, name)] = resolveMcpServerConfig(server, context, {
        mcpKey: name,
        pluginId: input.loaded.id,
      });
    } catch (error) {
      input.diagnostics.push({
        code:
          error instanceof PluginVariableError
            ? "plugin_variable_missing"
            : "plugin_mcp_server_disabled",
        message: error instanceof Error ? error.message : `Invalid MCP server: ${name}`,
        path: input.loaded.manifestPath,
        pluginId: input.loaded.id,
        severity: "error",
      });
    }
  }

  return result;
}

function toNamespacedServerName(loaded: LoadedPlugin, serverName: string): string {
  return `plugin:${loaded.manifest.name}:${serverName}`;
}

/** Plug-in discovery and MCP configuration loading share the same declaration order and path verification, and the reading method is determined by the caller. */
export function pluginMcpSources(input: {
  diagnostics: PluginDiagnostic[];
  loaded: LoadedPlugin;
}): Array<string | Record<string, unknown>> {
  return [
    join(input.loaded.rootPath, ".mcp.json"),
    ...mcpSourcesFromSpec(input.loaded.manifest.mcpServers, input),
  ];
}

function mcpSourcesFromSpec(
  spec: unknown,
  input: {
    diagnostics: PluginDiagnostic[];
    loaded: LoadedPlugin;
  },
): Array<string | Record<string, unknown>> {
  if (spec === undefined) return [];
  if (typeof spec === "string") {
    const path = resolveInside(input.loaded.rootPath, spec);
    if (!path) {
      input.diagnostics.push({
        code: "plugin_component_path_invalid",
        message: `Plugin mcpServers path escapes plugin root: ${spec}`,
        path: input.loaded.manifestPath,
        pluginId: input.loaded.id,
        severity: "error",
      });
      return [];
    }
    return [path];
  }
  if (Array.isArray(spec)) {
    return spec.flatMap((item) => mcpSourcesFromSpec(item, input));
  }
  return [normalizeMcpServersShape(spec, input)];
}

async function loadMcpServersFromFile(
  path: string,
  input: {
    diagnostics: PluginDiagnostic[];
    loaded: LoadedPlugin;
  },
): Promise<Record<string, unknown>> {
  try {
    return normalizeMcpServersShape(
      input.loaded.materials
        ? await input.loaded.materials.json(path)
        : JSON.parse(await readFile(path, "utf8")),
      input,
    );
  } catch (error) {
    rethrowPluginMaterialInterrupt(error);
    if (isNotFoundError(error)) return {};
    input.diagnostics.push({
      code: "plugin_mcp_read_failed",
      message: error instanceof Error ? error.message : `Failed to read MCP config: ${path}`,
      path,
      pluginId: input.loaded.id,
      severity: "error",
    });
    return {};
  }
}

export function normalizeMcpServersShape(
  value: unknown,
  input: {
    diagnostics: PluginDiagnostic[];
    loaded: LoadedPlugin;
  },
): Record<string, unknown> {
  if (!isRecord(value)) {
    input.diagnostics.push({
      code: "plugin_mcp_invalid",
      message: "Plugin MCP config must be an object",
      path: input.loaded.manifestPath,
      pluginId: input.loaded.id,
      severity: "error",
    });
    return {};
  }
  const servers = isRecord(value.mcpServers) ? value.mcpServers : value;
  return Object.fromEntries(Object.entries(servers).filter(([, config]) => isRecord(config)));
}

interface VariableContext {
  dataPath: string;
  env: Record<string, string | undefined>;
  loaded: LoadedPlugin;
  options: PluginOptionValues;
  userConfigDefaults: PluginOptionValues;
  workingDirectory: string;
}

function createVariableContext(input: {
  dataPath: string;
  env: Record<string, string | undefined>;
  loaded: LoadedPlugin;
  options: PluginOptionValues;
  workingDirectory: string;
}): VariableContext {
  return {
    dataPath: input.dataPath,
    env: input.env,
    loaded: input.loaded,
    options: input.options,
    userConfigDefaults: getUserConfigDefaults(input.loaded.manifest),
    workingDirectory: input.workingDirectory,
  };
}

function getUserConfigDefaults(manifest: PluginManifest): PluginOptionValues {
  const defaults: PluginOptionValues = {};
  for (const [key, option] of Object.entries(manifest.userConfig ?? {})) {
    if (isPluginOptionValue(option.default)) defaults[key] = option.default;
  }
  return defaults;
}

function resolveMcpServerConfig(
  server: unknown,
  context: VariableContext,
  identity: { mcpKey: string; pluginId: string },
): McpServerConfig {
  if (!isRecord(server)) throw new Error("MCP server config must be an object");
  const type = typeof server.type === "string" ? server.type : inferMcpType(server);
  if (!SUPPORTED_MCP_TYPES.has(type)) throw new Error(`Unsupported MCP transport: ${type}`);
  // Reason for repair: The configuration of each transport was rebuilt separately and alwaysLoad was missed, causing the plug-in resident tool to be delayed.
  // Common fields are only parsed here; sources are classified by marketplace and are compatible with the official CDN plug-in whose source is cache.
  const official = context.loaded.marketplace === PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE;
  const baseConfig: McpServerConfigBase = {
    alwaysLoad: typeof server.alwaysLoad === "boolean" ? server.alwaysLoad : undefined,
    enabled: typeof server.enabled === "boolean" ? server.enabled : undefined,
    // The server shared by the workspace needs to divide the status according to _meta.session_id, and only trust the official plug-in to do so.
    // (Documentation plug-in view panel spec §8); declarations of other plug-ins are ignored and session isolation is maintained.
    isolation:
      official && (server.isolation === "workspace" || server.isolation === "session")
        ? server.isolation
        : undefined,
    timeoutMs: typeof server.timeoutMs === "number" ? server.timeoutMs : undefined,
    source: { kind: official ? "builtin" : "plugin" },
  };

  // pixcode_official allows http and stdio, disables the MCP if sse appears, and does not silently ignore it - silently will make the configuration author think that the authentication has taken effect.
  //
  // The reason why stdio can be released is that the request is issued by the plug-in process itself, and the identity header is issued with the _meta of each outbound protocol message.
  // (See adapters/src/mcp/index.ts). sse does not have a corresponding channel and continues to be rejected.
  const officialAuth = parsePixCodeOfficialAuth(server.auth, identity.mcpKey);
  if (officialAuth && type !== "http" && type !== "stdio") {
    throw new Error(
      `MCP server ${identity.mcpKey}: ${officialAuth.type} auth requires type "http" or "stdio", got "${type}"`,
    );
  }

  if (type === "stdio") {
    const command = requireString(server.command, "stdio MCP server requires command");
    // stdio does not follow the OAuth branch, and declares oauth to be an invalid configuration; like http, it does not make priority decisions and is directly disabled.
    if (officialAuth && server.oauth !== undefined) {
      throw new Error(
        `MCP server ${identity.mcpKey}: ${officialAuth.type} auth cannot be combined with oauth`,
      );
    }
    const env = resolveStringRecord(
      {
        CLAUDE_PROJECT_DIR: context.workingDirectory,
        PIXCODE_PLUGIN_DATA: context.dataPath,
        PIXCODE_PLUGIN_ROOT: context.loaded.rootPath,
        PIXCODE_PROJECT_DIR: context.workingDirectory,
        CLAUDE_PLUGIN_DATA: context.dataPath,
        CLAUDE_PLUGIN_ROOT: context.loaded.rootPath,
        ...(isRecord(server.env) ? server.env : {}),
      },
      context,
      { allowSensitive: true },
    );
    // The plugin manifest can customize the env, but the plugin identity must be authoritatively written by the resolver (loaded.id comes from the local plugin
    // registry, not a serializable configuration), it cannot be obtained by a third party forging the official pixcode-cua identity and should only be injected into
    // Broker credentials for the built-in plugin. Overwrite manifest env after spread to ensure user/manifest cannot be overwritten.
    env[PIXCODE_PLUGIN_ID_ENV_KEY] = context.loaded.id;
    return {
      ...baseConfig,
      type: "stdio",
      command: resolveTemplate(command, context, { allowSensitive: false }),
      args: Array.isArray(server.args)
        ? server.args
            .filter((arg): arg is string => typeof arg === "string")
            .map((arg) => resolveTemplate(arg, context, { allowSensitive: false }))
        : undefined,
      cwd:
        typeof server.cwd === "string"
          ? resolveTemplate(server.cwd, context, { allowSensitive: false })
          : undefined,
      env,
      ...(officialAuth
        ? {
            auth: officialAuth,
            // Provenance is generated by the host; even if the official field is written in .mcp.json, it will be overwritten here.
            official: buildOfficialProvenance(identity),
          }
        : {}),
    };
  }

  const url = requireString(server.url, `${type} MCP server requires url`);
  const headers = isRecord(server.headers)
    ? resolveStringRecord(server.headers, context, { allowSensitive: true })
    : undefined;
  const oauth = resolveMcpOAuthConfig(server.oauth, context);

  if (officialAuth) {
    // No priority decision is made in the first stage: stating two authentications at the same time is a configuration error and is directly disabled.
    if (oauth) {
      throw new Error(
        `MCP server ${identity.mcpKey}: ${officialAuth.type} auth cannot be combined with oauth`,
      );
    }
    // Reserved headers are only intercepted under the official authentication path. Common/third-party MCP statically carrying authorization is an existing legal usage.
    // Global interception can cause regressions.
    const reserved = findOfficialMcpReservedHeaders(headers);
    if (reserved.length > 0) {
      throw new Error(
        `MCP server ${identity.mcpKey}: static headers must not contain reserved header(s): ${reserved.join(", ")}`,
      );
    }
    return {
      ...baseConfig,
      type: "http",
      url: resolveTemplate(url, context, { allowSensitive: false }),
      headers,
      auth: officialAuth,
      // Provenance is generated by the host; even if the official field is written in .mcp.json, it will be overwritten here.
      official: buildOfficialProvenance(identity),
    };
  }

  return {
    ...baseConfig,
    type,
    url: resolveTemplate(url, context, { allowSensitive: false }),
    headers,
    oauth,
  } as McpServerConfig;
}

/**
 * The implementation of strictly parsing `auth` has been moved to mcp-official-auth.ts (mcp.ts is max-lines capped).
 */
function resolveMcpOAuthConfig(
  value: unknown,
  context: VariableContext,
): McpOAuthConfig | undefined {
  if (!isRecord(value)) return undefined;
  if (value.type === "client_credentials") {
    return {
      type: "client_credentials",
      clientId: resolveTemplate(
        requireString(value.clientId, "MCP OAuth client_credentials requires clientId"),
        context,
        { allowSensitive: false },
      ),
      clientSecret: resolveTemplate(
        requireString(value.clientSecret, "MCP OAuth client_credentials requires clientSecret"),
        context,
        { allowSensitive: true },
      ),
      ...(typeof value.clientName === "string"
        ? {
            clientName: resolveTemplate(value.clientName, context, { allowSensitive: false }),
          }
        : {}),
      ...(typeof value.scope === "string"
        ? {
            scope: resolveTemplate(value.scope, context, { allowSensitive: false }),
          }
        : {}),
    };
  }
  if (value.type === "authorization_code") {
    return {
      type: "authorization_code",
      ...(typeof value.clientId === "string"
        ? {
            clientId: resolveTemplate(value.clientId, context, { allowSensitive: false }),
          }
        : {}),
      ...(typeof value.clientSecret === "string"
        ? {
            clientSecret: resolveTemplate(value.clientSecret, context, { allowSensitive: true }),
          }
        : {}),
      ...(typeof value.clientName === "string"
        ? {
            clientName: resolveTemplate(value.clientName, context, { allowSensitive: false }),
          }
        : {}),
      ...(typeof value.redirectPath === "string"
        ? {
            redirectPath: resolveTemplate(value.redirectPath, context, { allowSensitive: false }),
          }
        : {}),
      ...(typeof value.scope === "string"
        ? {
            scope: resolveTemplate(value.scope, context, { allowSensitive: false }),
          }
        : {}),
    };
  }
  throw new Error(`Unsupported MCP OAuth type: ${String(value.type)}`);
}

function inferMcpType(server: Record<string, unknown>): string {
  return typeof server.command === "string" ? "stdio" : "http";
}

function requireString(value: unknown, message: string): string {
  if (typeof value === "string" && value.length > 0) return value;
  throw new Error(message);
}

function resolveStringRecord(
  record: Record<string, unknown>,
  context: VariableContext,
  options: { allowSensitive: boolean },
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(record)) {
    if (typeof value === "string") result[key] = resolveTemplate(value, context, options);
  }
  return result;
}

function resolveTemplate(
  value: string,
  context: VariableContext,
  options: { allowSensitive: boolean },
): string {
  return value.replace(TEMPLATE_PATTERN, (match, name: string) => {
    switch (name) {
      case "CLAUDE_PLUGIN_ROOT":
      case "PIXCODE_PLUGIN_ROOT":
        return context.loaded.rootPath;
      case "CLAUDE_PLUGIN_DATA":
      case "PIXCODE_PLUGIN_DATA":
        return context.dataPath;
      case "CLAUDE_PROJECT_DIR":
      case "PIXCODE_PROJECT_DIR":
        return context.workingDirectory;
      case "CLAUDE_CODE_SESSION_ID":
      case "CLAUDE_SESSION_ID":
      case "PIXCODE_SESSION_ID":
        throw new PluginVariableError(
          `Plugin variable requires a runtime session context: ${name}`,
        );
      case "CLAUDE_SKILL_DIR":
      case "PIXCODE_SKILL_DIR":
        throw new PluginVariableError(`Plugin variable requires a skill context: ${name}`);
      default:
        break;
    }

    if (name.startsWith("user_config.")) {
      const key = name.slice("user_config.".length);
      if (
        context.loaded.manifest.userConfig?.[key]?.sensitive === true &&
        !options.allowSensitive
      ) {
        throw new PluginVariableError(
          `Sensitive plugin user_config value cannot be used in this field: ${key}`,
        );
      }
      const configValue = context.options[key] ?? context.userConfigDefaults[key];
      if (configValue === undefined) {
        throw new PluginVariableError(`Missing plugin user_config value: ${key}`);
      }
      return String(configValue);
    }
    if (name.startsWith("PIXCODE_")) {
      const envValue = context.env[name];
      if (envValue === undefined)
        throw new PluginVariableError(`Missing environment variable: ${name}`);
      return envValue;
    }
    if (options.allowSensitive && ENVIRONMENT_VARIABLE_NAME_PATTERN.test(name)) {
      // token. Only parse in sensitive sinks to avoid secrets being expanded into args, URLs, or other visible fields.
      const envValue = context.env[name];
      if (envValue === undefined)
        throw new PluginVariableError(`Missing environment variable: ${name}`);
      return envValue;
    }

    return match;
  });
}

class PluginVariableError extends Error {}
