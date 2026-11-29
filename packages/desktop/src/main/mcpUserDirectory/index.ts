/**
 * MCP User Directory Module - Main Entrance
 */

import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import type {
  CliMcpSource,
  LoadCliMcpFromUserDirectoryRequest,
  LoadCliMcpFromUserDirectoryResult,
  McpScope,
  SettingsDirectoryLocation,
  SettingsDirectorySource,
  NativeMcpServerRecord,
  SaveCliMcpToUserDirectoryRequest,
} from "@pixcode/shared";
import { readJsonObjectFileForUpdate, updateJsonObjectFile } from "@pixcode/services/node";
import type { McpConfigKeyName } from "./types.js";
import { isRecord } from "./utils.js";
import { migrateLegacyCommonMcp } from "./legacy.js";
import { logger } from "../logger.js";

// Re-export types and functions
export type { McpConfigKeyName, OpenCodeMcpServerConfig, McpSourceDescriptor } from "./types.js";
export { MCP_SOURCE_DESCRIPTORS, getSourceDescriptor } from "./types.js";
export { migrateLegacyCommonMcp } from "./legacy.js";

interface DirectoryMcpDescriptor {
  source: CliMcpSource;
  directorySource: SettingsDirectorySource;
  userConfigDirSegments: string[];
  workspaceConfigDirSegments: string[];
  fileName: string;
  format: "json";
  configKeyName: McpConfigKeyName;
}

const PIXCODE_MCP_DESCRIPTOR: DirectoryMcpDescriptor = {
  source: "zcodeagentmcp",
  directorySource: "pixcode",
  userConfigDirSegments: [".pixcode", "cli"],
  workspaceConfigDirSegments: [".pixcode"],
  fileName: "config.json",
  format: "json",
  configKeyName: "mcp.servers",
};
const ENABLED_KEY = "enabled";
// Historical legacy: In the early days of the desktop, the deactivation status was written as enable, and the CLI contract field (contracts McpServerConfigBase)
// It is always enabled, resulting in two sets of calibers appearing on the same server, and it is still pulled up by the agent after it is disabled.
// Now the read and write logic only recognizes enabled, and only one-time migration is retained here; the entire block is deleted after the stock configuration is cleared.
const LEGACY_ENABLE_KEY = "enable";

const AGENTS_MCP_DESCRIPTOR: DirectoryMcpDescriptor = {
  source: "zcodeagentmcp",
  directorySource: "agents",
  userConfigDirSegments: [".agents"],
  workspaceConfigDirSegments: [".agents"],
  fileName: "mcp.json",
  format: "json",
  configKeyName: "mcpServers",
};

function resolveUserHomeDir(): string {
  const envHome = process.env.HOME?.trim() || process.env.USERPROFILE?.trim();
  return envHome && envHome.length > 0 ? envHome : homedir();
}

const DIRECTORY_MCP_DESCRIPTORS: readonly DirectoryMcpDescriptor[] = [
  PIXCODE_MCP_DESCRIPTOR,
  AGENTS_MCP_DESCRIPTOR,
];

function buildDirectoryConfigPath(
  descriptor: DirectoryMcpDescriptor,
  scope: Exclude<McpScope, "common">,
  workspacePath?: string,
): string {
  const baseDir = scope === "user" ? resolveUserHomeDir() : workspacePath;
  if (!baseDir) {
    throw new Error(
      `Missing workspace path for ${descriptor.directorySource} workspace MCP config`,
    );
  }
  const segments =
    scope === "user" ? descriptor.userConfigDirSegments : descriptor.workspaceConfigDirSegments;
  return join(baseDir, ...segments, descriptor.fileName);
}

function getUserCliConfigPath(): string {
  return buildDirectoryConfigPath(PIXCODE_MCP_DESCRIPTOR, "user");
}

function buildDirectoryMcpLocation(
  descriptor: DirectoryMcpDescriptor,
  scope: Exclude<McpScope, "common">,
  workspacePath?: string,
): SettingsDirectoryLocation {
  const filePath = buildDirectoryConfigPath(descriptor, scope, workspacePath);
  return {
    source: descriptor.directorySource,
    scope: scope === "workspace" ? "project" : "user",
    directoryPath: dirname(filePath),
    ...(workspacePath ? { projectPath: workspacePath } : {}),
  };
}

function readServerMapFromJson(
  parsed: Record<string, unknown>,
  configKeyName: McpConfigKeyName,
): Record<string, Record<string, unknown>> {
  if (configKeyName === "mcp.servers") {
    const mcp = parsed.mcp;
    if (!mcp || typeof mcp !== "object" || Array.isArray(mcp)) {
      return {};
    }
    const servers = (mcp as Record<string, unknown>).servers;
    return servers && typeof servers === "object" && !Array.isArray(servers)
      ? (servers as Record<string, Record<string, unknown>>)
      : {};
  }

  const rawServerMap = parsed[configKeyName];
  return rawServerMap && typeof rawServerMap === "object" && !Array.isArray(rawServerMap)
    ? (rawServerMap as Record<string, Record<string, unknown>>)
    : {};
}

function writeServerMapToJson(
  current: Record<string, unknown>,
  configKeyName: McpConfigKeyName,
  servers: Record<string, Record<string, unknown>>,
): Record<string, unknown> {
  if (configKeyName !== "mcp.servers") {
    return {
      ...current,
      [configKeyName]: servers,
    };
  }

  const currentMcp =
    current.mcp && typeof current.mcp === "object" && !Array.isArray(current.mcp)
      ? (current.mcp as Record<string, unknown>)
      : {};
  return {
    ...current,
    mcp: {
      ...currentMcp,
      servers,
    },
  };
}

function readServerEnabled(config: Record<string, unknown>): boolean {
  return config[ENABLED_KEY] !== false;
}

function setServerEnabled(
  config: Record<string, unknown>,
  enabled: boolean,
): Record<string, unknown> {
  // Enable is the default state, and redundant fields will not be written to the disk; at the same time, clear any remaining legacy enable.
  // Avoid contradictory configurations such as enable:false + enabled:true.
  const { [LEGACY_ENABLE_KEY]: _legacyEnable, [ENABLED_KEY]: _enabled, ...rest } = config;
  if (enabled) {
    return rest;
  }
  return { ...rest, [ENABLED_KEY]: false };
}

function migrateLegacyEnableFlag(serverMap: Record<string, Record<string, unknown>>): {
  servers: Record<string, Record<string, unknown>>;
  changed: boolean;
} {
  let changed = false;
  const migrated: Record<string, Record<string, unknown>> = {};

  for (const [name, config] of Object.entries(serverMap)) {
    if (!isRecord(config) || !(LEGACY_ENABLE_KEY in config)) {
      migrated[name] = config;
      continue;
    }
    changed = true;
    // When two fields conflict, "disable" shall prevail: writing enable:false on the desktop will not clean up the remaining external imports.
    // enabled:true, if you press enabled Taking the value will turn off the user. server Pull up again.
    const disabled = config[LEGACY_ENABLE_KEY] === false || config[ENABLED_KEY] === false;
    migrated[name] = setServerEnabled(config, !disabled);
  }

  return { servers: migrated, changed };
}

function removeLegacyMcpEnabledOverride(
  config: Record<string, unknown>,
  location: SettingsDirectoryLocation,
  name: string,
): { config: Record<string, unknown>; changed: boolean } {
  if (!isRecord(config.mcp) || !isRecord(config.mcp[location.directoryPath])) {
    return { config, changed: false };
  }

  const mcpConfig = isRecord(config.mcp) ? { ...config.mcp } : {};
  const pathConfig = isRecord(mcpConfig[location.directoryPath])
    ? { ...(mcpConfig[location.directoryPath] as Record<string, unknown>) }
    : {};
  if (!(name in pathConfig)) {
    return { config, changed: false };
  }

  delete pathConfig[name];

  if (Object.keys(pathConfig).length > 0) {
    mcpConfig[location.directoryPath] = pathConfig;
  } else {
    delete mcpConfig[location.directoryPath];
  }

  return {
    config: {
      ...config,
      mcp: mcpConfig,
    },
    changed: true,
  };
}

function findDescriptorByLocation(location: SettingsDirectoryLocation): DirectoryMcpDescriptor {
  const descriptor = DIRECTORY_MCP_DESCRIPTORS.find(
    (item) => item.directorySource === location.source,
  );
  if (!descriptor) {
    throw new Error(`Unsupported MCP settings directory source: ${location.source}`);
  }
  return descriptor;
}

// Repair: The three writing methods of the settings page originally used relaxed reading (read failure, JSON damage or the root node is not an object are treated as empty objects),
// If you use atomic write to disk without setting permissions, the entire config.json (provider, MCP secret) will be flushed down to only the MCP field, and the permissions will follow the umask.
// Now updateJsonObjectFile is unified: strict reading (error thrown when damaged, bytes unchanged) + reread before writing + atomic replacement (0600).
// If there are no changes, use strict read judgment and return directly without creating or rewriting the file.
async function cleanupLegacyMcpEnabledOverride(
  location: SettingsDirectoryLocation,
  name: string,
): Promise<void> {
  const filePath = getUserCliConfigPath();
  if (
    !removeLegacyMcpEnabledOverride(await readJsonObjectFileForUpdate(filePath), location, name)
      .changed
  ) {
    return;
  }
  await updateJsonObjectFile(
    filePath,
    (current) => removeLegacyMcpEnabledOverride(current, location, name).config,
  );
}

async function writeServerEnabledToFile(
  descriptor: DirectoryMcpDescriptor,
  location: SettingsDirectoryLocation,
  name: string,
  enabled: boolean,
): Promise<void> {
  const scope: Exclude<McpScope, "common"> = location.scope === "project" ? "workspace" : "user";
  const workspacePath = scope === "workspace" ? location.projectPath : undefined;
  const filePath = buildDirectoryConfigPath(descriptor, scope, workspacePath);
  const hasServer = (current: Record<string, unknown>) =>
    isRecord(readServerMapFromJson(current, descriptor.configKeyName)[name]);
  if (!hasServer(await readJsonObjectFileForUpdate(filePath))) {
    return;
  }

  await updateJsonObjectFile(filePath, (current) => {
    if (!hasServer(current)) {
      return current;
    }
    const serverMap = readServerMapFromJson(current, descriptor.configKeyName);
    // MCP itself already has the mcp.servers/mcpServers structure; the disabled state is written in the server configuration object.
    // Avoid writing the directory path to the top level of mcp and mixing it with the real MCP configuration.
    const nextServerMap = {
      ...serverMap,
      [name]: setServerEnabled(serverMap[name]!, enabled),
    };
    const next = writeServerMapToJson(current, descriptor.configKeyName, nextServerMap);
    return removeLegacyMcpEnabledOverride(next, location, name).config;
  });
}

async function readDirectoryServersFromFile(
  descriptor: DirectoryMcpDescriptor,
  scope: Exclude<McpScope, "common">,
  workspacePath?: string,
): Promise<NativeMcpServerRecord[]> {
  const filePath = buildDirectoryConfigPath(descriptor, scope, workspacePath);

  try {
    const raw = await readFile(filePath, "utf-8");
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const migration = migrateLegacyEnableFlag(
      readServerMapFromJson(parsed, descriptor.configKeyName),
    );
    const serverMap = migration.servers;

    if (migration.changed) {
      // Fold the existing enable into enabled on the spot and delete it to the disk, so the user will not be aware of it; no file will be written when there is no remaining, ensuring idempotence.
      // Failure to write to the disk (read-only directory, insufficient permissions, etc.) should not block loading: the memory result is already of the correct caliber, and the next load will be retried.
      try {
        await updateJsonObjectFile(filePath, (current) =>
          writeServerMapToJson(
            current,
            descriptor.configKeyName,
            migrateLegacyEnableFlag(readServerMapFromJson(current, descriptor.configKeyName))
              .servers,
          ),
        );
      } catch (error) {
        logger.warn("[mcp-user-directory] legacy enable migration failed:", filePath, error);
      }
    }

    const location = buildDirectoryMcpLocation(descriptor, scope, workspacePath);
    return Object.entries(serverMap).map(([name, config]) => ({
      source: descriptor.source,
      scope,
      name,
      config,
      enabled: readServerEnabled(config),
      projectPath: scope === "workspace" ? workspacePath : undefined,
      location,
      file: {
        format: descriptor.format,
        filePath,
      },
    }));
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return [];
    }
    // Parsing/permission failure does not mean that there is no MCP configuration; swallowing the exception will cause the renderer to put the empty list
    // Pass the replace path as an explicit configuration to disconnect the already running server.
    throw error;
  }
}

async function readDirectoryServersFromPreferredSources(
  scope: Exclude<McpScope, "common">,
  workspacePath?: string,
): Promise<NativeMcpServerRecord[]> {
  const pixcodeServers = await readDirectoryServersFromFile(
    PIXCODE_MCP_DESCRIPTOR,
    scope,
    workspacePath,
  );
  // `.pixcode` is a strong priority source; as long as it is read from the MCP server, `.agents` with the same scope will no longer participate.
  if (pixcodeServers.length > 0) {
    return pixcodeServers;
  }
  return readDirectoryServersFromFile(AGENTS_MCP_DESCRIPTOR, scope, workspacePath);
}

/** Reread the server map of `.pixcode` before writing, only change the server involved in update, and keep other fields as they are. */
async function updatePixCodeServersInFile(
  scope: Exclude<McpScope, "common">,
  workspacePath: string | undefined,
  update: (servers: Record<string, Record<string, unknown>>) => void,
): Promise<void> {
  const filePath = buildDirectoryConfigPath(PIXCODE_MCP_DESCRIPTOR, scope, workspacePath);
  const key = PIXCODE_MCP_DESCRIPTOR.configKeyName;
  await updateJsonObjectFile(filePath, (current) => {
    const servers = { ...migrateLegacyEnableFlag(readServerMapFromJson(current, key)).servers };
    update(servers);
    return writeServerMapToJson(current, key, servers);
  });
}

export async function loadCliMcpFromUserDirectory(
  request?: LoadCliMcpFromUserDirectoryRequest,
): Promise<LoadCliMcpFromUserDirectoryResult> {
  const servers: NativeMcpServerRecord[] = [];

  // After removing other providers, PixCode Agent only reads according to the directory convention; first workspace, then user.
  if (request?.workspacePath) {
    servers.push(
      ...(await readDirectoryServersFromPreferredSources("workspace", request.workspacePath)),
    );
  }

  servers.push(...(await readDirectoryServersFromPreferredSources("user", request?.workspacePath)));

  return { servers };
}

export async function saveCliMcpToUserDirectory(
  payload: SaveCliMcpToUserDirectoryRequest,
): Promise<void> {
  if (payload.action === "set-enabled") {
    if (typeof payload.enabled !== "boolean") {
      throw new Error("Missing enabled value for MCP set-enabled action");
    }
    const scope: Exclude<McpScope, "common"> = payload.projectPath ? "workspace" : "user";
    const location =
      payload.location ??
      buildDirectoryMcpLocation(PIXCODE_MCP_DESCRIPTOR, scope, payload.projectPath);
    await writeServerEnabledToFile(
      findDescriptorByLocation(location),
      location,
      payload.name,
      payload.enabled,
    );
    await cleanupLegacyMcpEnabledOverride(location, payload.name);
    return;
  }

  const scope: Exclude<McpScope, "common"> = payload.projectPath ? "workspace" : "user";
  const config = payload.action === "upsert" ? payload.config : undefined;
  if (payload.action === "upsert" && !config) {
    throw new Error("Missing MCP config for upsert action");
  }
  await updatePixCodeServersInFile(scope, payload.projectPath, (servers) => {
    if (config) {
      servers[payload.name] = config as Record<string, unknown>;
    } else {
      delete servers[payload.name];
    }
  });
}
