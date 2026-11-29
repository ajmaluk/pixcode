import { createHash } from "node:crypto";
import { dirname } from "node:path";
import type {
  DataSyncImportItem,
  DataSyncImportResult,
  DataSyncImportResultItem,
  McpDataSyncPayload,
  McpServerConfig,
} from "@pixcode/shared";
import { updateJsonObjectFile } from "#src/fs/atomicFileUtils.js";
import {
  cloneMcpConfig,
  collectEffectiveUserMcpRecords,
  getUserPixCodeMcpConfigPath,
  normalizeMcpNameKey,
  readServerEnabled,
  readPixCodeServerMap,
  resolveUserHomeDir,
  rewriteFilesystemMcpConfig,
  setServerEnabled,
  writePixCodeServerMap,
  type McpPathRewrite,
  type UserMcpRecord,
} from "#src/mcp-sync/mcpSyncService.js";
import { checkRemoteSyncDirectoryWriteAccess } from "#src/remote-sync/remoteSyncWriteAccess.js";
import type { IDataSyncCategoryService } from "./contract.js";
import { errorMessage, stableStringify } from "./syncUtils.js";

/** Enabled status fields excluded from comparison (including legacy enable). */
const ENABLED_STATE_KEYS = new Set(["enabled", "enable"]);
const COMPAT_CONFIG_ERROR =
  "target uses the ~/.agents/mcp.json compatibility config; pushing would disable it";

interface ResolvedUserMcp {
  byKey: Map<string, UserMcpRecord>;
  /** There is no server in `.pixcode`, the actual one that takes effect is `~/.agents/mcp.json`. */
  usesCompatConfig: boolean;
}

/** Align according to lowercase server name; keep the first item with the same key. */
async function resolveUserMcp(): Promise<ResolvedUserMcp> {
  const records = await collectEffectiveUserMcpRecords();
  const byKey = new Map<string, UserMcpRecord>();
  for (const record of records) {
    const key = normalizeMcpNameKey(record.name);
    if (!byKey.has(key)) byKey.set(key, record);
  }
  return { byKey, usesCompatConfig: records[0]?.source === "agents" };
}

/** Hash of normalized JSON (key sorted, exclusion enabled). */
function hashMcpConfig(config: unknown): string {
  const comparable =
    config && typeof config === "object" && !Array.isArray(config)
      ? Object.fromEntries(Object.entries(config).filter(([key]) => !ENABLED_STATE_KEYS.has(key)))
      : config;
  return createHash("sha256").update(stableStringify(comparable)).digest("hex");
}

/**
 * Applies an import to the server map obtained by rereading before writing. Only change the server:
 * Create a new name with source enabled status and retain the original case name; overwrite and retain the existing name and enabled status of the target.
 */
function applyImportItem(
  servers: Record<string, Record<string, unknown>>,
  item: DataSyncImportItem,
  payloadItem: McpDataSyncPayload["items"][number] | undefined,
  paths: McpPathRewrite,
): DataSyncImportResultItem {
  const failed = (error: string) => ({ key: item.key, status: "failed" as const, error });
  if (!payloadItem) return failed("mcp server is missing from the sync payload");
  if (normalizeMcpNameKey(payloadItem.name) !== item.key) {
    return failed("mcp server name does not match the sync key");
  }
  const existingName = Object.keys(servers).find((name) => normalizeMcpNameKey(name) === item.key);
  const config = rewriteFilesystemMcpConfig(
    payloadItem.name,
    cloneMcpConfig(payloadItem.config),
    paths,
  );
  if (item.mode === "createOnly") {
    // After the list is loaded, a server with the same name appears on the target end: no writing, prompting to refresh and try again.
    if (existingName !== undefined) return { key: item.key, status: "conflict" };
    servers[payloadItem.name] = setServerEnabled(config, payloadItem.enabled) as Record<
      string,
      unknown
    >;
    return { key: item.key, status: "created" };
  }
  if (existingName === undefined) return { key: item.key, status: "conflict" };
  const existing = servers[existingName]!;
  if (!item.expectedTargetHash || hashMcpConfig(existing) !== item.expectedTargetHash) {
    return { key: item.key, status: "conflict" };
  }
  servers[existingName] = setServerEnabled(config, readServerEnabled(existing)) as Record<
    string,
    unknown
  >;
  return { key: item.key, status: "updated" };
}

/** The data synchronization method of MCP classification is combined into the mcp-sync channel by createMcpSyncService (the same implementation at both ends). */
export function createMcpDataSyncMethods(): IDataSyncCategoryService<McpDataSyncPayload> {
  return {
    async listSyncItems() {
      const { byKey, usesCompatConfig } = await resolveUserMcp();
      return {
        // The hash is not returned in the list: the source end must be rewritten according to the target end home before comparison, see getSyncContentHashes.
        items: [...byKey].map(([key, record]) => ({
          key,
          name: record.name,
          enabled: record.enabled,
        })),
        homeDir: resolveUserHomeDir(),
        ...(usesCompatConfig ? { importBlockedReason: "target-compat-config" as const } : {}),
      };
    },

    async getSyncContentHashes(params) {
      const { byKey } = await resolveUserMcp();
      const sourceHomeDir = resolveUserHomeDir();
      const hashes: Record<string, string> = {};
      for (const key of params.keys) {
        const record = byKey.get(key);
        if (!record) continue;
        // Source side: First rewrite the configuration into the target side path and then calculate it. The filesystem MCP will not be judged to be inconsistent due to different homes.
        const config: McpServerConfig = params.targetHomeDir
          ? rewriteFilesystemMcpConfig(record.name, cloneMcpConfig(record.config), {
              sourceHomeDir,
              targetHomeDir: params.targetHomeDir,
              sourceWorkspacePath: params.workspace?.sourceWorkspacePath,
              targetWorkspacePath: params.workspace?.targetWorkspacePath,
            })
          : record.config;
        hashes[key] = hashMcpConfig(config);
      }
      return { hashes };
    },

    async checkSyncWriteAccess() {
      return await checkRemoteSyncDirectoryWriteAccess(dirname(getUserPixCodeMcpConfigPath()));
    },

    async exportSyncItems(params) {
      const { byKey } = await resolveUserMcp();
      return {
        sourceHomeDir: resolveUserHomeDir(),
        // Only the entry with project context is passed; workspace rewriting is done only when the target side has both.
        ...(params.workspace
          ? {
              sourceWorkspacePath: params.workspace.sourceWorkspacePath,
              targetWorkspacePath: params.workspace.targetWorkspacePath,
            }
          : {}),
        items: params.keys.map((key) => {
          const record = byKey.get(key);
          if (!record) throw new Error(`mcp sync item not found: ${key}`);
          return {
            key,
            name: record.name,
            config: cloneMcpConfig(record.config),
            enabled: record.enabled,
          };
        }),
      };
    },

    async importSyncItems(params): Promise<DataSyncImportResult> {
      const failAll = (error: string): DataSyncImportResult => ({
        results: params.items.map((item) => ({ key: item.key, status: "failed", error })),
      });
      try {
        // When the remote end is only using the ~/.agents compatible configuration, writing .pixcode will make it invalid as a whole: the entire class is rejected.
        if ((await resolveUserMcp()).usesCompatConfig) return failAll(COMPAT_CONFIG_ERROR);
        const payloadByKey = new Map(params.payload.items.map((item) => [item.key, item]));
        const paths: McpPathRewrite = {
          sourceHomeDir: params.payload.sourceHomeDir,
          sourceWorkspacePath: params.payload.sourceWorkspacePath,
          targetHomeDir: resolveUserHomeDir(),
          targetWorkspacePath: params.payload.targetWorkspacePath,
        };
        let results: DataSyncImportResultItem[] = [];
        // Reread before writing → only change the selected server → atomic replacement (0600); when the file is damaged, an error is thrown and no writing is performed.
        await updateJsonObjectFile(getUserPixCodeMcpConfigPath(), (config) => {
          const servers = { ...readPixCodeServerMap(config) };
          results = params.items.map((item) =>
            applyImportItem(servers, item, payloadByKey.get(item.key), paths),
          );
          const changed = results.some(
            (result) => result.status === "created" || result.status === "updated",
          );
          return changed ? writePixCodeServerMap(config, servers) : config;
        });
        return { results };
      } catch (error) {
        return failAll(errorMessage(error));
      }
    },
  };
}
