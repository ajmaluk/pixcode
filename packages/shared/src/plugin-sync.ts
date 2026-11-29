export interface PluginSyncMarketplaceSourceArchiveExportResult {
  archive: Uint8Array;
  archiveBytes: number;
  marketplaceId: string;
  pluginNames: string[];
}

export interface PluginSyncMarketplaceSourceImportResult {
  marketplaceId: string;
  path: string;
  status: "skipped" | "synced";
}

/** Data sync: max size of a single inline plugin directory (excluding `data/`); exceeded directories are marked non-syncable without hashing. */
export const PLUGIN_DATA_SYNC_MAX_ITEM_BYTES = 50 * 1024 * 1024;

/** Data sync: result of inline plugin export, also serves as input to import. */
export interface PluginDataSyncPayload {
  archive: Uint8Array;
  sourceHomeDir: string;
  items: Array<{
    key: string;
    /** `name@inline`, preserving case, used as the key in config.json enabledPlugins / options. */
    pluginId: string;
    /** Top-level directory inside the archive. */
    directoryName: string;
    enabled: boolean;
    /** Configured, non-sensitive, non-path options matching schema on source; target filters again against its own schema. */
    options: Record<string, string | number | boolean>;
  }>;
}

export type PluginOptionSyncValue = string | number | boolean;

function isPluginOptionSchemaRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Safe subset of plugin options (shared by inline and marketplace plugins): configured, non-sensitive, non-file/dir,
 * value type matches schema. Undeclared keys are not synced. Source filters by source schema before export
 * (sensitive values never leave host); target filters by target schema before write.
 */
export function pickPortablePluginOptions(
  options: Readonly<Record<string, unknown>>,
  userConfig: Readonly<Record<string, unknown>>,
): Record<string, PluginOptionSyncValue> {
  const portable: Record<string, PluginOptionSyncValue> = {};
  for (const [key, value] of Object.entries(options)) {
    const option = userConfig[key];
    if (!isPluginOptionSchemaRecord(option) || option.sensitive === true) continue;
    if (option.type === "file" || option.type === "directory") continue;
    const expectedType = typeof option.type === "string" ? option.type : undefined;
    const valueType = typeof value;
    if (valueType !== "string" && valueType !== "number" && valueType !== "boolean") continue;
    if (expectedType && expectedType !== valueType) continue;
    portable[key] = value as PluginOptionSyncValue;
  }
  return portable;
}

/** Data sync: preflight result for marketplace plugin mirroring (Personal Source local directory sources). */
export interface PluginSyncMarketplaceMirrorInspection {
  /** Plugins that cannot be mirrored (name -> reason); lists only plugins determinably unmirrorable. */
  blocked: Record<string, "cross-marketplace-dependency">;
}
