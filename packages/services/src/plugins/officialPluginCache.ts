import { readdir } from "node:fs/promises";
import { join } from "node:path";

export const PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE = "pixcode-plugins-official";

/**
 * Consistent with defaultEnabled in apps/pixcode-cli/packages/bootstrap/src/app/official-plugin-definitions.ts.
 * The services side (skills/commands/subagents) share this copy to avoid missing forks somewhere like pixcode-guide.
 */
export const DEFAULT_ENABLED_OFFICIAL_PLUGIN_IDS: ReadonlySet<string> = new Set([
  "browser-use@pixcode-plugins-official",
  "document-skills@pixcode-plugins-official",
  // The host does not contribute skill/command/subagent. It is listed here only to correspond to the defaultEnabled of definitions one by one.
  // (See @pixcode/shared’s comment on the collection of the same name); there is no mechanical comparison of this single test, and if you miss it, it will just fork silently.
  "node-repl-host@pixcode-plugins-official",
  "skill-creator@pixcode-plugins-official",
  "pixcode-guide@pixcode-plugins-official",
]);

export interface OfficialPluginCacheRoot {
  /** Cache directory name, which is the official plug-in name. */
  name: string;
  /** List of available versions in descending numerical order, with the first item being the latest version. */
  versionRoots: string[];
}

/**
 * Scan `<plugins storage>/cache/pixcode-plugins-official/<name>/<version>/`.
 * The built-in official plug-ins are seeded here by CLI and there is no installed_plugins.json record. They will be missed when services read-only installation records.
 * The version directory skips the CLI's backup/seed lock/temp directories and is sorted in number-aware descending order, consistent with CLI fallback selection.
 */
export async function scanOfficialPluginCacheRoots(
  pluginStorageRoot: string,
): Promise<OfficialPluginCacheRoot[]> {
  const cacheRoot = join(pluginStorageRoot, "cache", PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE);
  let pluginEntries;
  try {
    pluginEntries = await readdir(cacheRoot, { withFileTypes: true });
  } catch {
    return [];
  }

  const roots: OfficialPluginCacheRoot[] = [];
  for (const pluginEntry of pluginEntries) {
    if (!pluginEntry.isDirectory()) continue;
    const pluginDir = join(cacheRoot, pluginEntry.name);
    let versionEntries;
    try {
      versionEntries = await readdir(pluginDir, { withFileTypes: true });
    } catch {
      continue;
    }
    const versionRoots = versionEntries
      .filter((entry) => entry.isDirectory() && !isTransientCacheEntryName(entry.name))
      .map((entry) => entry.name)
      .sort((left, right) =>
        right.localeCompare(left, undefined, { numeric: true, sensitivity: "base" }),
      )
      .map((version) => join(pluginDir, version));
    if (versionRoots.length > 0) {
      roots.push({ name: pluginEntry.name, versionRoots });
    }
  }
  return roots.sort((left, right) => left.name.localeCompare(right.name));
}

function isTransientCacheEntryName(name: string): boolean {
  return name.includes(".backup") || name.includes(".seed-lock") || name.includes(".tmp-");
}
