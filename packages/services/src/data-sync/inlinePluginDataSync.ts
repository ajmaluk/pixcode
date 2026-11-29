import { randomUUID } from "node:crypto";
import { mkdir, readdir, realpath, rename, rm } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import {
  pickPortablePluginOptions,
  type DataSyncImportItem,
  type DataSyncImportResultItem,
  type DataSyncListItem,
  type PluginDataSyncPayload,
} from "@pixcode/shared";
import { pathExists, updateJsonObjectFile } from "#src/fs/atomicFileUtils.js";
import { createServiceLogger } from "#src/logger/serviceLogger.js";
import {
  createPluginSyncArchive,
  extractPluginSyncArchive,
} from "#src/plugin-sync/pluginSyncArchive.js";
import { resolvePluginSyncPathWithin } from "#src/plugin-sync/pluginSyncPath.js";
import {
  createShortHash,
  getUserPixCodeConfigPath,
  getUserPixCodePluginRoot,
  normalizePluginIdKey,
  readPluginManifestInfo,
  readUserPluginConfigState,
  resolveUserHomeDir,
  toSafeDirectoryName,
  type PluginManifestInfo,
} from "#src/plugin-sync/pluginSyncService.js";
import { checkRemoteSyncDirectoriesWriteAccess } from "#src/remote-sync/remoteSyncWriteAccess.js";
import type { IDataSyncCategoryService } from "./contract.js";
import {
  hashDirectoryContent,
  hasSymlinkWithin,
  isPathWithin,
  scanDirectoryContent,
} from "./directoryContent.js";
import { errorMessage } from "./syncUtils.js";

const logger = createServiceLogger("plugin-data-sync");

/**
 * `data/` in the plug-in directory is the running data of this end: it is not exported, does not participate in signing and hashing, and the `data/` of the target end is retained when overwriting.
 * (The plug-in data directory when CLI is running is in `~/.pixcode/cli/plugins/data/<id>`, which is not in the plug-in directory and will not be touched by synchronization.)
 */
const PLUGIN_DATA_DIRECTORY = "data";
const CONTENT_OPTIONS = { excludeTopLevel: [PLUGIN_DATA_DIRECTORY] } as const;

interface ResolvedInlinePlugin {
  key: string;
  manifest: PluginManifestInfo;
  /** The path registered in plugins.dirs (after resolve, realpath is not taken); replace this location when overwriting. */
  configuredPath: string;
  /** Content root: realpath of configuredPath. */
  contentRoot: string;
  enabled: boolean;
  options: Record<string, unknown>;
  /** The reason why it cannot be overwritten when used as a target. */
  overwriteBlockedReason?: "external-directory" | "target-symlink";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function inlinePluginKey(manifest: PluginManifestInfo): string {
  return normalizePluginIdKey(manifest.pluginId);
}

/**
 * Align inline plugins registered in plugins.dirs by `name@inline` (lowercase); directory names only indicate location.
 * When the same id is repeated, the first item is retained, which is consistent with "duplicate plug-ins are ignored" when the CLI is running.
 */
async function resolveInlinePlugins(): Promise<Map<string, ResolvedInlinePlugin>> {
  const config = await readUserPluginConfigState();
  const pluginRoot = getUserPixCodePluginRoot();
  const result = new Map<string, ResolvedInlinePlugin>();
  for (const rawDir of config.dirs) {
    const configuredPath = resolve(rawDir);
    const contentRoot = await realpath(configuredPath).catch(() => null);
    if (!contentRoot) continue;
    const manifest = await readPluginManifestInfo(contentRoot);
    if (!manifest) continue;
    const key = inlinePluginKey(manifest);
    if (result.has(key)) continue;
    const overwriteBlockedReason = !isPathWithin(pluginRoot, configuredPath)
      ? ("external-directory" as const)
      : (await hasSymlinkWithin(pluginRoot, configuredPath))
        ? ("target-symlink" as const)
        : undefined;
    const options = config.options[manifest.pluginId];
    result.set(key, {
      key,
      manifest,
      configuredPath,
      contentRoot,
      enabled: config.enabledOverrides.get(key) ?? true,
      options: isRecord(options) ? options : {},
      ...(overwriteBlockedReason ? { overwriteBlockedReason } : {}),
    });
  }
  return result;
}

export function createInlinePluginDataSyncMethods(options: {
  maxItemBytes: number;
}): IDataSyncCategoryService<PluginDataSyncPayload> {
  const { maxItemBytes } = options;

  async function listItem(plugin: ResolvedInlinePlugin): Promise<DataSyncListItem> {
    const scan = await scanDirectoryContent(plugin.contentRoot, CONTENT_OPTIONS);
    return {
      key: plugin.key,
      name: plugin.manifest.name,
      pluginId: plugin.manifest.pluginId,
      ...(plugin.manifest.description ? { description: plugin.manifest.description } : {}),
      ...(plugin.manifest.version ? { version: plugin.manifest.version } : {}),
      signature: { fileCount: scan.fileCount, totalBytes: scan.totalBytes },
      enabled: plugin.enabled,
      ...(scan.totalBytes > maxItemBytes
        ? { exportBlockedReason: "size-limit" as const }
        : scan.containsSymlink
          ? { exportBlockedReason: "contains-symlink" as const }
          : {}),
      ...(plugin.overwriteBlockedReason
        ? { overwriteBlockedReason: plugin.overwriteBlockedReason }
        : {}),
    };
  }

  /** Over-limit items are not hashed (Performance Measure 3). */
  async function hashPlugin(plugin: ResolvedInlinePlugin): Promise<string | undefined> {
    const scan = await scanDirectoryContent(plugin.contentRoot, CONTENT_OPTIONS);
    return scan.totalBytes > maxItemBytes
      ? undefined
      : await hashDirectoryContent(plugin.contentRoot, CONTENT_OPTIONS);
  }

  /**
   * Create a new location:`~/.pixcode/plugins/<Source directory name>`;Add short hash suffix when occupied (directory name does not participate in alignment).
   * Repair: It turns out that you first use existsSync to select the location and then rename. existsSync follows the soft chain, and the dangling soft chain is regarded as an empty position.
   * Afterwards, rename fails and the item fails directly; there is also a race condition between checking and writing. Now rename directly to the preferred location,
   * After failure, use lstat to confirm that it is "already occupied" and then change the position with the suffix. Other errors will be thrown as is.
   */
  async function moveToCreateTarget(
    extractedPath: string,
    targetRoot: string,
    directoryName: string,
  ): Promise<string> {
    const preferred = resolvePluginSyncPathWithin(targetRoot, directoryName);
    await mkdir(dirname(preferred), { recursive: true });
    try {
      await rename(extractedPath, preferred);
      return preferred;
    } catch (error) {
      if (!(await pathExists(preferred))) throw error;
    }
    const fallback = resolvePluginSyncPathWithin(
      targetRoot,
      toSafeDirectoryName(`${directoryName}-${createShortHash(randomUUID()).slice(0, 8)}`),
    );
    await rename(extractedPath, fallback);
    return fallback;
  }

  async function importOne(params: {
    item: DataSyncImportItem;
    index: number;
    payloadItem: PluginDataSyncPayload["items"][number] | undefined;
    incomingRoot: string;
    tempRoot: string;
    targetRoot: string;
    current: Map<string, ResolvedInlinePlugin>;
    /** Called when restore fails: the original content is retained in the temporary directory and cannot be deleted. */
    keepTempRoot: () => void;
  }): Promise<DataSyncImportResultItem & { created?: CreatedPlugin }> {
    const { item, payloadItem, current } = params;
    const failed = (error: string) => ({ key: item.key, status: "failed" as const, error });
    if (!payloadItem) return failed("plugin is missing from the sync payload");
    const extractedPath = resolvePluginSyncPathWithin(
      params.incomingRoot,
      payloadItem.directoryName,
    );
    const manifest = await readPluginManifestInfo(extractedPath);
    if (!manifest) return failed("plugin manifest is missing");
    if (inlinePluginKey(manifest) !== item.key) {
      return failed("plugin id does not match the sync key");
    }
    // Defense: Data/ has been excluded from the source export. Delete it again to ensure that the target’s operating data will not be brought in or overwritten.
    await rm(join(extractedPath, PLUGIN_DATA_DIRECTORY), { recursive: true, force: true });
    const existing = current.get(item.key);

    if (item.mode === "createOnly") {
      // After the list is loaded, the same id plug-in appears on the target end: not written, prompting to refresh and try again.
      if (existing) return { key: item.key, status: "conflict" };
      try {
        const targetPath = await moveToCreateTarget(
          extractedPath,
          params.targetRoot,
          payloadItem.directoryName,
        );
        return {
          key: item.key,
          status: "created",
          created: { path: targetPath, manifest, payloadItem },
        };
      } catch (error) {
        return failed(errorMessage(error));
      }
    }

    if (!existing) return { key: item.key, status: "conflict" };
    if (existing.overwriteBlockedReason) {
      return failed(`target cannot be overwritten: ${existing.configuredPath}`);
    }
    // Repair: The overwrite is the entire directory replacement. It originally did not check other plugins (such as suite/child) registered in the directory in plugins.dirs.
    // After replacement, these independent entries are deleted or overwritten by the source version (when the source also has children, but the user does not check child).
    // The parent directory hash contains subdirectories, and expectedTargetHash cannot prevent this. Now rejects before hash check: the entry fails and the directory is not moved.
    const nested = [...current.values()].find(
      (plugin) =>
        plugin !== existing && isPathWithin(existing.configuredPath, plugin.configuredPath),
    );
    if (nested) {
      return failed(`target directory contains another plugin: ${nested.configuredPath}`);
    }
    const currentHash = await hashDirectoryContent(existing.configuredPath, CONTENT_OPTIONS);
    if (!item.expectedTargetHash || currentHash !== item.expectedTargetHash) {
      return { key: item.key, status: "conflict" };
    }
    // Overwrite: The new directory has been extracted to the temporary directory on the same disk. Rename the original directory to the backup, move the data/ in the backup to the new directory, and then replace the new directory;
    // If the replacement fails, data/ and backup will be changed back to their original positions, and the target will remain the same. The enabled status and options are in config.json and will not be changed if overridden.
    const backupPath = join(params.tempRoot, `backup-${params.index}`);
    const backupData = join(backupPath, PLUGIN_DATA_DIRECTORY);
    const incomingData = join(extractedPath, PLUGIN_DATA_DIRECTORY);
    try {
      await rename(existing.configuredPath, backupPath);
    } catch (error) {
      return failed(errorMessage(error));
    }
    let dataMoved = false;
    try {
      try {
        await rename(backupData, incomingData);
        dataMoved = true;
      } catch (error) {
        // There is no data/ on the target side: directly change to the new directory (without first existsSync and then rename).
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
      await rename(extractedPath, existing.configuredPath);
      return { key: item.key, status: "updated" };
    } catch (error) {
      const message = errorMessage(error);
      // Fix: The exception was thrown directly when the restore failed, the temporary directory was finally deleted, and the backup (original content) and data/ were lost.
      // Now restore step by step. If any step fails, keep the temporary directory. If the item fails, the location of the content will be written in the reason.
      const kept: string[] = [];
      if (dataMoved) {
        await rename(incomingData, backupData).catch(() => {
          kept.push(`plugin data kept at ${incomingData}`);
        });
      }
      await rename(backupPath, existing.configuredPath).catch(() => {
        kept.push(`original content kept at ${backupPath}`);
      });
      if (kept.length === 0) return failed(message);
      params.keepTempRoot();
      logger.error(
        undefined,
        "Plugin overwrite failed and restore failed, temporary directory retained",
        {
          target: existing.configuredPath,
          kept,
          error: message,
        },
      );
      return failed(`${message}; restoring the original failed, ${kept.join(", ")}`);
    }
  }

  return {
    async listSyncItems() {
      const plugins = await resolveInlinePlugins();
      return {
        items: await Promise.all([...plugins.values()].map((plugin) => listItem(plugin))),
        homeDir: resolveUserHomeDir(),
      };
    },

    async getSyncContentHashes(params) {
      const plugins = await resolveInlinePlugins();
      const hashes: Record<string, string> = {};
      await Promise.all(
        params.keys.map(async (key) => {
          const plugin = plugins.get(key);
          const hash = plugin ? await hashPlugin(plugin) : undefined;
          if (hash) hashes[key] = hash;
        }),
      );
      return { hashes };
    },

    async checkSyncWriteAccess() {
      // Create a new plugins.dirs where the plugin directory and config.json will be written.
      return await checkRemoteSyncDirectoriesWriteAccess([
        getUserPixCodePluginRoot(),
        dirname(getUserPixCodeConfigPath()),
      ]);
    },

    async exportSyncItems(params) {
      const plugins = await resolveInlinePlugins();
      const usedDirectoryNames = new Set<string>();
      const selected = await Promise.all(
        params.keys.map(async (key) => {
          const plugin = plugins.get(key);
          if (!plugin) throw new Error(`plugin sync item not found: ${key}`);
          const scan = await scanDirectoryContent(plugin.contentRoot, CONTENT_OPTIONS);
          if (scan.totalBytes > maxItemBytes) {
            throw new Error(`plugin exceeds the size limit: ${scan.totalBytes}/${maxItemBytes}`);
          }
          if (scan.containsSymlink) throw new Error(`plugin contains a symbolic link: ${key}`);
          return plugin;
        }),
      );
      const items = selected.map((plugin) => {
        let directoryName = toSafeDirectoryName(
          basename(plugin.contentRoot) || plugin.manifest.name,
        );
        if (usedDirectoryNames.has(directoryName)) {
          directoryName = toSafeDirectoryName(
            `${directoryName}-${createShortHash(plugin.contentRoot).slice(0, 8)}`,
          );
        }
        usedDirectoryNames.add(directoryName);
        return { plugin, directoryName };
      });
      // Pack top-level entries one by one, skipping data/.
      const entries = (
        await Promise.all(
          items.map(async ({ plugin, directoryName }) =>
            (await readdir(plugin.contentRoot))
              .filter((name) => name !== PLUGIN_DATA_DIRECTORY)
              .map((name) => ({
                sourcePath: join(plugin.contentRoot, name),
                archivePath: `${directoryName}/${name}`,
              })),
          ),
        )
      ).flat();
      const archive = await createPluginSyncArchive({
        entries,
        metadata: {
          plugins: items.map(({ plugin, directoryName }) => ({
            name: plugin.manifest.name,
            pluginId: plugin.manifest.pluginId,
            directoryName,
          })),
        },
      });
      if (archive.byteLength > maxItemBytes) {
        throw new Error(`plugin sync archive exceeds limit: ${archive.byteLength}/${maxItemBytes}`);
      }
      return {
        archive,
        sourceHomeDir: resolveUserHomeDir(),
        items: items.map(({ plugin, directoryName }) => ({
          key: plugin.key,
          pluginId: plugin.manifest.pluginId,
          directoryName,
          enabled: plugin.enabled,
          options: pickPortablePluginOptions(plugin.options, plugin.manifest.userConfig),
        })),
      };
    },

    async importSyncItems(params) {
      if (params.payload.archive.byteLength > maxItemBytes) {
        throw new Error(
          `plugin sync archive exceeds limit: ${params.payload.archive.byteLength}/${maxItemBytes}`,
        );
      }
      const targetRoot = getUserPixCodePluginRoot();
      await mkdir(targetRoot, { recursive: true });
      // The temporary directory is placed in the plug-in root and is guaranteed to be on the same disk as the target. Rename is an atomic replacement. Plug-ins are only found by plugins.dirs, and the directory will not be read.
      const tempRoot = join(targetRoot, `.sync-tmp-${randomUUID()}`);
      const incomingRoot = join(tempRoot, "incoming");
      let keepTempRoot = false;
      try {
        await extractPluginSyncArchive(params.payload.archive, incomingRoot, {
          maxExtractedBytes: maxItemBytes,
        });
        const current = await resolveInlinePlugins();
        const payloadByKey = new Map(params.payload.items.map((item) => [item.key, item]));
        const results: Array<DataSyncImportResultItem & { created?: CreatedPlugin }> = [];
        for (const [index, item] of params.items.entries()) {
          results.push(
            await importOne({
              item,
              index,
              payloadItem: payloadByKey.get(item.key),
              incomingRoot,
              tempRoot,
              targetRoot,
              current,
              keepTempRoot: () => {
                keepTempRoot = true;
              },
            }),
          );
        }
        await registerCreatedPlugins(results);
        return { results: results.map(({ created: _created, ...result }) => result) };
      } finally {
        if (!keepTempRoot) await rm(tempRoot, { recursive: true, force: true });
      }
    },
  };
}

interface CreatedPlugin {
  path: string;
  manifest: PluginManifestInfo;
  payloadItem: PluginDataSyncPayload["items"][number];
}

/**
 * The newly created plug-in directory will be discovered by the Agent only if it is registered to plugins.dirs: dirs, enablement status and security options are written once.
 * The enabled status is brought with the source status according to general rules; options are filtered again according to the target side (just written manifest) schema and then merged.
 * When the writing of config.json fails (for example, the file is damaged), the newly created directory will be deleted and marked as failed to avoid leaving unregistered semi-synchronized directories.
 */
async function registerCreatedPlugins(
  results: Array<DataSyncImportResultItem & { created?: CreatedPlugin }>,
): Promise<void> {
  const created = results.filter((result) => result.status === "created" && result.created);
  if (created.length === 0) return;
  try {
    await updateJsonObjectFile(getUserPixCodeConfigPath(), (config) => {
      const plugins: Record<string, unknown> = isRecord(config.plugins) ? config.plugins : {};
      const dirs = Array.isArray(plugins.dirs)
        ? plugins.dirs.filter((dir): dir is string => typeof dir === "string")
        : [];
      const enabledPlugins = isRecord(plugins.enabledPlugins) ? { ...plugins.enabledPlugins } : {};
      const pluginOptions = isRecord(plugins.options) ? { ...plugins.options } : {};
      for (const { created: entry } of created) {
        const { path, manifest, payloadItem } = entry!;
        if (!dirs.some((dir) => resolve(dir) === path)) dirs.push(path);
        const id = manifest.pluginId;
        // Remove old enabled overrides with the same id (different cases count), and the effective status of the new item is consistent with the source.
        for (const existingId of Object.keys(enabledPlugins)) {
          if (normalizePluginIdKey(existingId) === normalizePluginIdKey(id)) {
            delete enabledPlugins[existingId];
          }
        }
        if (!payloadItem.enabled) enabledPlugins[id] = false;
        const portable = pickPortablePluginOptions(payloadItem.options, manifest.userConfig);
        if (Object.keys(portable).length > 0) {
          pluginOptions[id] = {
            ...(isRecord(pluginOptions[id]) ? pluginOptions[id] : {}),
            ...portable,
          };
        }
      }
      const nextPlugins: Record<string, unknown> = { ...plugins, dirs };
      if (Object.keys(enabledPlugins).length > 0) nextPlugins.enabledPlugins = enabledPlugins;
      else delete nextPlugins.enabledPlugins;
      if (Object.keys(pluginOptions).length > 0) nextPlugins.options = pluginOptions;
      return { ...config, plugins: nextPlugins };
    });
  } catch (error) {
    for (const result of created) {
      await rm(result.created!.path, { recursive: true, force: true });
      result.status = "failed";
      result.error = errorMessage(error);
    }
  }
}
