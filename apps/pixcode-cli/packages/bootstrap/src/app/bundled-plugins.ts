import { createPluginStartupBudget } from "../plugin-startup-budget/index.js";
import { setTimeout as delay } from "node:timers/promises";
import { createHash } from "node:crypto";
import { chmod, mkdir, readdir, realpath, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { writeBundledOfficialMarketplacePartition } from "@pixcode/adapters";
import {
  PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE as OFFICIAL_PLUGIN_MARKETPLACE,
  type Logger,
  type PluginLoadOutcome,
} from "@pixcode/contracts";
import { PIXCODE_CUA_OFFICIAL_PLUGIN_ID } from "@pixcode/shared";
import {
  createOfficialPluginCacheRetryBudget,
  collectOfficialPluginSourceFiles,
  getOfficialPluginCacheRetryAttempts,
  isTransientOfficialPluginCacheFsError,
  type OfficialPluginCacheRetryBudget,
  removeOfficialPluginCacheDirectory,
  renameOfficialPluginCachePath,
  pathExists,
  readOfficialPluginBuildIdentity,
  readOfficialPluginFileFacts,
} from "./official-plugin-cache-fs.js";
import {
  OFFICIAL_PLUGIN_DEFINITIONS,
  type OfficialPluginDefinition,
} from "./official-plugin-definitions.js";
import {
  candidateBaseDirs,
  officialPluginHostPrefixArgs,
  writeOfficialPluginRuntimeManifest,
} from "./official-plugin-runtime.js";
import {
  isOfficialPluginSeedLockTimeoutError,
  withOfficialPluginSeedLock,
} from "./official-plugin-seed-lock.js";

const SEA_PLUGIN_ASSET_PREFIX = "pixcode-official-plugins/";
const SEA_PLUGIN_MANIFEST_ASSET_KEY = `${SEA_PLUGIN_ASSET_PREFIX}manifest.json`;
const SEED_MARKER_FILE = ".pixcode-plugin-seed.json";
const SEED_LOCK_TOTAL_BUDGET_MS = 15_000;

const includedTopLevelPaths = new Set([
  ".mcp.json",
  ".pixcode-plugin",
  "README.md",
  // After adding agents to the official content plug-in, the top-level whitelist of filesystem seed was not synchronized and the directory was silently pruned.
  "agents",
  "commands",
  "dist",
  "docs",
  "hooks",
  "output-styles",
  "package.json",
  // Browser skill will dynamically import scripts/browser-client.mjs from the official plug-in root directory.
  // If scripts are missing from the filesystem seed, Dev will successfully connect to node_repl but fail to import it during the first Browser Use.
  "scripts",
  "skills",
  "templates",
]);

interface OfficialPluginSeedFile {
  mode?: number;
  path: string;
  sha256?: string;
  sourcePath?: string;
}

interface OfficialPluginSeedPluginSource {
  definition: OfficialPluginDefinition;
  /** SEA holds the complete manifest; filesystem registers the manifest first and enumerates it only when copied. */
  files: OfficialPluginSeedFile[];
  hash?: string;
  /** definition The build identity read when declaring buildIdentityPath; it must be rebuilt if it changes in the same version. */
  buildIdentity?: string;
  missingSeedPaths: string[];
  rootPath?: string;
}

interface OfficialPluginSeedSource {
  kind: "filesystem" | "sea";
  plugins: OfficialPluginSeedPluginSource[];
}

interface SeaOfficialPluginManifest {
  hash: string;
  plugins: Array<{
    files: OfficialPluginSeedFile[];
    marketplace: string;
    name: string;
    version: string;
  }>;
  version: 1;
}

type SeaModule = typeof import("node:sea");

const SOURCE_REBUILD_LIMIT = 3;
// Admission only provides resource mutual exclusion; the success description is held by the injected process owner and is not put into the session or global cache.
const pendingSeeds = new Map<string, Promise<unknown>>();
interface PreparationInput {
  logger?: Logger;
  storageRoot: string;
}
export interface OfficialPluginPreparation {
  readonly signal: AbortSignal;
  readonly startupDegraded: boolean;
  resolvePlugins(resolve: () => Promise<PluginLoadOutcome>): Promise<PluginLoadOutcome>;
  prepare(input: PreparationInput): Promise<OfficialPluginDefinition[]>;
  invalidate(): void;
  dispose(): Promise<void>;
}

export function createOfficialPluginPreparation(options?: {
  startupTimeoutMs: number;
  onDegraded?: () => void;
}): OfficialPluginPreparation {
  const completed = new Map<string, { signature: string; facts: string }>();
  const pending = new Set<Promise<OfficialPluginDefinition[]>>();
  const controller = new AbortController();
  let revision = 0;
  const startup = options
    ? createPluginStartupBudget({
        timeoutMs: options.startupTimeoutMs,
        onTimeout(reason) {
          revision += 1;
          completed.clear();
          controller.abort(reason);
          options.onDegraded?.();
        },
      })
    : undefined;
  return {
    signal: controller.signal,
    get startupDegraded() {
      return startup?.degraded ?? false;
    },
    async resolvePlugins(resolve) {
      return startup ? await startup.resolvePlugins(resolve) : await resolve();
    },
    prepare(input) {
      if (controller.signal.aborted) return Promise.reject(controller.signal.reason);
      const run = withSeedAdmission(input.storageRoot, async (key) => {
        let lockDeadlineAt: number | undefined;
        let lastSourceError: unknown;
        for (let attempt = 0; attempt < SOURCE_REBUILD_LIMIT; attempt += 1) {
          controller.signal.throwIfAborted();
          try {
            const startedRevision = revision;
            const source = await resolveSeedSource(controller.signal);
            controller.signal.throwIfAborted();
            if (!source) {
              completed.delete(key);
              return [];
            }
            const signature = preparationSignature(input.storageRoot, source);
            const paths = preparationPaths(input.storageRoot, source);
            const previous = completed.get(key);
            const facts = previous ? await readOfficialPluginFileFacts(paths) : undefined;
            const reusable =
              previous?.signature === signature && facts !== undefined && previous.facts === facts;
            completed.delete(key);
            lockDeadlineAt ??= Date.now() + SEED_LOCK_TOTAL_BUDGET_MS;
            const failedSeeds = reusable
              ? []
              : await prepareBundledOfficialPlugins(
                  input,
                  source,
                  controller.signal,
                  lockDeadlineAt,
                );
            controller.signal.throwIfAborted();
            // The first verification baseline is retained when a hit occurs to avoid mistakenly recording external rewrites during the period as successful preparation.
            const preparedFacts = reusable ? facts : await readOfficialPluginFileFacts(paths);
            const current = await resolveSeedSource(controller.signal);
            controller.signal.throwIfAborted();
            // Must be reviewed within admission; invalidations and persistent external overrides cannot push old results out of bounds.
            if (
              startedRevision !== revision ||
              !current ||
              signature !== preparationSignature(input.storageRoot, current) ||
              preparedFacts !== (await readOfficialPluginFileFacts(paths))
            )
              continue;
            if (failedSeeds.length === 0 && preparedFacts !== undefined)
              completed.set(key, { signature, facts: preparedFacts });
            return failedSeeds;
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "PIXCODE_PLUGIN_SOURCES_CHANGED")
              throw error;
            lastSourceError = error;
            continue;
          }
        }
        throw Object.assign(new Error("Plugin seed sources changed", { cause: lastSourceError }), {
          code: "PIXCODE_PLUGIN_SOURCES_CHANGED",
        });
      });
      pending.add(run);
      void run.then(
        () => pending.delete(run),
        () => pending.delete(run),
      );
      return run;
    },
    invalidate() {
      revision += 1;
      completed.clear();
    },
    async dispose() {
      controller.abort();
      startup?.dispose(controller.signal.reason);
      completed.clear();
      await Promise.allSettled(pending);
    },
  };
}

async function withSeedAdmission<T>(
  storageRoot: string,
  operation: (key: string) => Promise<T>,
): Promise<T> {
  await mkdir(storageRoot, { recursive: true });
  const key = await realpath(storageRoot);
  const previous = pendingSeeds.get(key) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(() => operation(key));
  pendingSeeds.set(key, run);
  try {
    return await run;
  } finally {
    if (pendingSeeds.get(key) === run) pendingSeeds.delete(key);
  }
}

function preparationSignature(storageRoot: string, source: OfficialPluginSeedSource): string {
  return JSON.stringify([
    resolve(storageRoot),
    process.execPath,
    officialPluginHostPrefixArgs(),
    source.kind,
    source.plugins.map((plugin) => [
      plugin.definition.name,
      plugin.definition.version,
      plugin.rootPath,
      plugin.hash,
      plugin.buildIdentity,
      plugin.missingSeedPaths,
    ]),
  ]);
}

function preparationPaths(storageRoot: string, source: OfficialPluginSeedSource): string[] {
  return ["bundled-marketplace.json", "marketplace.json"]
    .map((name) => join(storageRoot, "marketplaces", OFFICIAL_PLUGIN_MARKETPLACE, name))
    .concat(
      source.plugins.flatMap((plugin) =>
        [
          SEED_MARKER_FILE,
          ".pixcode-plugin/plugin.json",
          ...(plugin.definition.requiredSeedPaths ?? []),
        ].map((path) =>
          join(officialPluginCacheRoot(storageRoot, plugin.definition), ...path.split("/")),
        ),
      ),
    );
}

async function prepareBundledOfficialPlugins(
  input: PreparationInput,
  source: OfficialPluginSeedSource,
  signal?: AbortSignal,
  seedLockDeadlineAt = Date.now() + SEED_LOCK_TOTAL_BUDGET_MS,
): Promise<OfficialPluginDefinition[]> {
  signal?.throwIfAborted();
  // Catalog/cache is an immutable product asset of the built-in plug-in; whether Runtime is loaded is determined by the suppression state of discovery.
  // It cannot be deleted or filtered in the seed stage, otherwise the component cannot be read by the details page after uninstallation and cannot be restored.
  await writeOfficialMarketplace(input.storageRoot, source);
  const retryBudget = createOfficialPluginCacheRetryBudget({ signal });
  // The cycle will continue after the lock times out and degrades; if each plug-in independently resets the 15s waiting budget, the group of legacy
  // The lock will freeze startup sync for N×15s. All plugins share the same deadline: non-contention locks are still acquired instantaneously (mkdir
  // (Budget is not checked for one success). After the budget is exhausted, the contentioned lock is immediately downgraded, and the seeding wait is capped for 15 seconds.
  const failedSeeds: OfficialPluginDefinition[] = [];
  for (const plugin of source.plugins) {
    signal?.throwIfAborted();
    const pluginId = `${plugin.definition.name}@${OFFICIAL_PLUGIN_MARKETPLACE}`;
    const targetRoot = officialPluginCacheRoot(input.storageRoot, plugin.definition);
    // The copy of the plugin next to the entry might mismatch the new definition (desktop package being upgraded, old checkout not building dist).
    // When requiredSeedPaths is missing, the seed source parsing directly throws an error. A defective plug-in restores all plug-ins together with the session.
    // Exploded together into resumeFailed. The mutilation only works on a single plug-in: reject the write cache, alert according to the existing downgrade protocol and fall back to the old available cache.
    if (plugin.missingSeedPaths.length > 0) {
      warnCacheDegraded(input.logger, {
        error: Object.assign(
          new Error(
            `Bundled official plugin ${plugin.definition.name} is missing required seed assets: ${plugin.missingSeedPaths.join(", ")}`,
          ),
          { code: "PIXCODE_PLUGIN_SEED_INCOMPLETE" },
        ),
        missingSeedPaths: plugin.missingSeedPaths,
        operation: "seed_plugin",
        pluginId,
        targetRoot,
      });
      failedSeeds.push(plugin.definition);
      continue;
    }
    try {
      await withOfficialPluginSeedLock(
        targetRoot,
        async () => {
          signal?.throwIfAborted();
          const manifestFile = plugin.files.find(
            (file) => file.path === ".pixcode-plugin/plugin.json",
          );
          if (!manifestFile)
            throw new Error(`Bundled plugin manifest is missing: ${plugin.definition.name}`);
          const sourceManifestContents = (
            await readSeedFileBytes(source, plugin, manifestFile)
          ).toString("utf8");
          // The desktop will warm up multiple workspace agents concurrently; when copying plug-in resources,
          // Multiple processes will delete each other's targets and trigger EPERM when Windows renames. After taking the lock, you must check it twice.
          // Let the waiter directly reuse the complete cache that the first process has submitted.
          if (await isSeedCurrent(targetRoot, plugin)) {
            await cleanupLegacySeedBackup(targetRoot, retryBudget);
            const manifestWritten = await tryWriteOfficialPluginRuntimeManifest({
              sourceManifestContents,
              pluginName: plugin.definition.name,
              retryBudget,
              rootPath: targetRoot,
            });
            if (manifestWritten) return;
          }

          const temporaryRoot = `${targetRoot}.tmp-${process.pid}-${Date.now()}`;
          await removeOfficialPluginCacheDirectory(temporaryRoot, retryBudget);
          await mkdir(temporaryRoot, { recursive: true });

          try {
            const files: OfficialPluginSeedFile[] =
              source.kind === "filesystem" && plugin.rootPath
                ? await collectOfficialPluginSourceFiles(
                    plugin.rootPath,
                    new Set([
                      ...includedTopLevelPaths,
                      ...(plugin.definition.runtimeTopLevelPaths ?? []),
                    ]),
                    signal,
                  )
                : plugin.files;
            for (const file of files) {
              signal?.throwIfAborted();
              const bytes = await readSeedFileBytes(source, plugin, file, signal);
              signal?.throwIfAborted();
              if (source.kind === "sea" && hashBytes(bytes) !== file.sha256) {
                throw Object.assign(
                  new Error(
                    `Bundled plugin asset hash mismatch: ${plugin.definition.name}/${file.path}`,
                  ),
                  { code: "PIXCODE_PLUGIN_SOURCES_CHANGED" },
                );
              }
              const outputPath = join(temporaryRoot, ...file.path.split("/"));
              await mkdir(dirname(outputPath), { recursive: true });
              signal?.throwIfAborted();
              await writeFile(outputPath, bytes, { signal });
              signal?.throwIfAborted();
              await chmod(outputPath, modeForSeedFile(file.path, file.mode));
            }

            signal?.throwIfAborted();
            // After deferred enumeration, the source entry may disappear between checking and copying; success markers cannot be written to incomplete directories.
            if (!(await isSeedUsable(temporaryRoot, plugin.definition))) {
              throw Object.assign(new Error("Plugin seed source became incomplete"), {
                code: "PIXCODE_PLUGIN_SOURCES_CHANGED",
              });
            }
            await writeFile(
              join(temporaryRoot, SEED_MARKER_FILE),
              JSON.stringify(seedMarker(source, plugin), null, 2),
            );
            signal?.throwIfAborted();
            await replaceSeedRoot(temporaryRoot, targetRoot, plugin, retryBudget);
            signal?.throwIfAborted();
            await writeOfficialPluginRuntimeManifest({
              sourceManifestContents,
              pluginName: plugin.definition.name,
              retryBudget,
              rootPath: targetRoot,
            });
          } catch (error) {
            try {
              // Candidate directories must also be cleaned up on budget timeouts; rm and bounded retries are still performed when the business signal has been aborted.
              const cleanupBudget = { ...retryBudget, signal: undefined, sleep: delay };
              await removeOfficialPluginCacheDirectory(temporaryRoot, cleanupBudget);
            } catch {
              // Failure to clean up the temporary directory cannot cover the real seed error; the directory name is unique and will not contaminate subsequent loads.
            }
            throw error;
          }
        },
        { signal, timeoutMs: Math.max(0, seedLockDeadlineAt - Date.now()) },
      );
    } catch (error) {
      if (
        isTransientOfficialPluginCacheFsError(error) ||
        // The seed lock waiting timeout only means that the cache lock of the same version is held by another process or left behind (on Windows
        // Legacy locks that cannot be deleted + PID reuse will prevent takeover from being triggered for a long time). seeding just refreshes the cache, the timeout must
        // Use the existing downgrade protocol to fall back to the available cache and alert, and the entire session recovery cannot be resumeFailed.
        isOfficialPluginSeedLockTimeoutError(error) ||
        // EXDEV in the overlay lower-level directory will not disappear due to retries (will not be included in the retry collection). When replacement still fails after deletion,
        // This time it just failed to refresh the cache. It must be downgraded and rolled back to the available cache, and the session cannot be restored. Overall resumeFailed.
        isCrossDeviceFsError(error) ||
        // Multiple workspace apps will seed the same official plug-in cache concurrently. current process
        // When writing the runtime manifest, the concurrent winner may have atomically replaced the entire targetRoot, along with this process
        // The temporary files are removed together, so rename returns ENOENT. Only if the new target has been certified by marker
        // Degraded when complete; continue to throw errors when the target is missing or still exists, which cannot cover up real cache corruption.
        (isNotFoundFsError(error) && (await isSeedCurrent(targetRoot, plugin)))
      ) {
        warnCacheDegraded(input.logger, {
          error,
          operation: "seed_plugin",
          pluginId,
          targetRoot,
        });
        failedSeeds.push(plugin.definition);
        continue;
      }
      throw error;
    }
  }
  return failedSeeds;
}

async function tryWriteOfficialPluginRuntimeManifest(input: {
  sourceManifestContents: string;
  pluginName: string;
  retryBudget: OfficialPluginCacheRetryBudget;
  rootPath: string;
}): Promise<boolean> {
  try {
    await writeOfficialPluginRuntimeManifest(input);
    return true;
  } catch (error) {
    if (isTransientOfficialPluginCacheFsError(error)) throw error;
    return false;
  }
}

export async function resolveOfficialPluginRoots(input: {
  /** Old caller-compatible parameters; seed is configuration independent and suppression rules are cast by discovery on a per-projection basis. */
  env?: NodeJS.ProcessEnv;
  extraRoots?: string[];
  logger?: Logger;
  storageRoot: string;
  suppressedBuiltins?: ReadonlySet<string>;
  preparation?: OfficialPluginPreparation;
}): Promise<string[]> {
  const failedSeeds = await (input.preparation ?? createOfficialPluginPreparation()).prepare({
    logger: input.logger,
    storageRoot: input.storageRoot,
  });
  input.preparation?.signal.throwIfAborted();

  const fallbackRoots: string[] = [];
  for (const definition of failedSeeds) {
    // Android 0.1.0 can execute fake tools from the workspace; old cache cannot be reactivated when a security update fails.
    if (definition.name === "android-emulator") continue;
    // CUA's frame contract is atomically upgraded along with wrapper and producer. Load old version
    // The cache will connect the old block layout to the new consumer; it would rather not register CUA when the current cache is unavailable.
    if (`${definition.name}@${OFFICIAL_PLUGIN_MARKETPLACE}` === PIXCODE_CUA_OFFICIAL_PLUGIN_ID) {
      continue;
    }
    const fallbackRoot = await findUsableOfficialPluginFallback(input.storageRoot, definition);
    if (fallbackRoot) fallbackRoots.push(fallbackRoot);
  }
  return [...new Set([...(input.extraRoots ?? []), ...fallbackRoots])];
}

async function resolveSeedSource(
  signal: AbortSignal,
): Promise<OfficialPluginSeedSource | undefined> {
  const seaSource = resolveSeaSeedSource();
  if (seaSource) return seaSource;
  try {
    return await resolveFilesystemSeedSource(signal);
  } catch (error) {
    if (["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? ""))
      throw Object.assign(new Error("Plugin seed source disappeared", { cause: error }), {
        code: "PIXCODE_PLUGIN_SOURCES_CHANGED",
      });
    throw error;
  }
}

function resolveSeaSeedSource(): OfficialPluginSeedSource | undefined {
  const sea = getSeaModule();
  if (!sea?.isSea()) return undefined;

  const manifest = readSeaManifest(sea);
  if (!manifest) return undefined;
  const plugins = OFFICIAL_PLUGIN_DEFINITIONS.flatMap((definition) => {
    const plugin = manifest.plugins.find(
      (item) =>
        item.marketplace === OFFICIAL_PLUGIN_MARKETPLACE &&
        item.name === definition.name &&
        item.version === definition.version,
    );
    if (!plugin) return [];
    return [
      {
        definition,
        files: plugin.files,
        hash: hashSeedFiles(plugin.files),
        missingSeedPaths: findMissingOfficialPluginSeedPaths(definition, plugin.files),
      },
    ];
  });
  if (plugins.length === 0) return undefined;

  return {
    kind: "sea",
    plugins,
  };
}

async function resolveFilesystemSeedSource(
  signal: AbortSignal,
): Promise<OfficialPluginSeedSource | undefined> {
  const plugins: OfficialPluginSeedPluginSource[] = [];
  for (const definition of OFFICIAL_PLUGIN_DEFINITIONS) {
    signal.throwIfAborted();
    const rootPath = await resolveFilesystemPluginRoot(definition, signal);
    if (!rootPath) continue;
    // Every time the Desktop is restarted, the source file is read in full to calculate SHA, which will amplify slow IO; resource updates are instead handled by the release version.
    const missingSeedPaths: string[] = [];
    for (const path of definition.requiredSeedPaths ?? []) {
      signal.throwIfAborted();
      if (!(await pathExists(join(rootPath, ...path.split("/"))))) missingSeedPaths.push(path);
    }
    plugins.push({
      definition,
      files: [
        {
          path: ".pixcode-plugin/plugin.json",
          sourcePath: join(rootPath, ".pixcode-plugin", "plugin.json"),
        },
      ],
      buildIdentity: await readOfficialPluginBuildIdentity(rootPath, definition, signal),
      missingSeedPaths,
      rootPath,
    });
  }
  if (plugins.length === 0) return undefined;
  return {
    kind: "filesystem",
    plugins,
  };
}

export function findMissingOfficialPluginSeedPaths(
  definition: Pick<OfficialPluginDefinition, "requiredSeedPaths">,
  files: ReadonlyArray<{ path: string }>,
): string[] {
  const availablePaths = new Set(files.map((file) => file.path));
  return (definition.requiredSeedPaths ?? []).filter(
    (requiredPath) => !availablePaths.has(requiredPath),
  );
}

function getSeaModule(): SeaModule | undefined {
  const getBuiltinModule = process.getBuiltinModule as ((id: "node:sea") => SeaModule) | undefined;
  try {
    return getBuiltinModule?.("node:sea");
  } catch {
    return undefined;
  }
}

function readSeaManifest(sea: SeaModule): SeaOfficialPluginManifest | undefined {
  try {
    const raw = sea.getAsset(SEA_PLUGIN_MANIFEST_ASSET_KEY, "utf8");
    const manifest = JSON.parse(raw) as SeaOfficialPluginManifest;
    return manifest.version === 1 && Array.isArray(manifest.plugins) ? manifest : undefined;
  } catch {
    return undefined;
  }
}

async function resolveFilesystemPluginRoot(
  definition: OfficialPluginDefinition,
  signal: AbortSignal,
): Promise<string | undefined> {
  for (const baseDir of candidateBaseDirs()) {
    for (const relativePath of definition.rootCandidates) {
      signal.throwIfAborted();
      const rootPath = resolve(baseDir, relativePath);
      if (await pathExists(join(rootPath, ".pixcode-plugin", "plugin.json"))) return rootPath;
    }
  }
  return undefined;
}

async function readSeedFileBytes(
  source: OfficialPluginSeedSource,
  plugin: OfficialPluginSeedPluginSource,
  file: OfficialPluginSeedFile,
  signal?: AbortSignal,
): Promise<Buffer> {
  if (source.kind === "filesystem" && file.sourcePath)
    return await readFile(file.sourcePath, { signal });
  const sea = getSeaModule();
  if (!sea?.isSea()) throw new Error("SEA plugin asset is unavailable outside SEA runtime.");
  return Buffer.from(
    sea.getRawAsset(
      `${SEA_PLUGIN_ASSET_PREFIX}${OFFICIAL_PLUGIN_MARKETPLACE}/${plugin.definition.name}/${plugin.definition.version}/${file.path}`,
    ),
  );
}

async function writeOfficialMarketplace(
  storageRoot: string,
  source: OfficialPluginSeedSource,
): Promise<void> {
  await writeBundledOfficialMarketplacePartition({
    manifest: {
      name: OFFICIAL_PLUGIN_MARKETPLACE,
      plugins: await Promise.all(
        source.plugins.map(async (plugin) => {
          // Store information (listing) and description are delivered with the directory entry: the key name is consistent with the CDN directory schema.
          // It is parsed by the same parseEntryStoreListing of the adapter so that the UI can be rendered to the built-in plug-in.
          // Display name/category/author/example prompt words. The description is taken from plugin.json (single source of truth) within the plugin package.
          const description = await readSeedPluginDescription(source, plugin);
          return {
            cachePath: officialPluginCacheRoot(storageRoot, plugin.definition),
            // When not installed/uninstalled, the store reads the componentTypes of the directory entry to determine "UI plug-in"; if it is missing, it will fall into the category group.
            ...(plugin.definition.componentTypes
              ? { componentTypes: [...plugin.definition.componentTypes] }
              : {}),
            ...(description ? { description } : {}),
            name: plugin.definition.name,
            source: source.kind,
            version: plugin.definition.version,
            ...(plugin.definition.listing ?? {}),
          };
        }),
      ),
      version: 1,
    },
    storageRoot,
  });
}

/** Read the description of the plug-in plugin.json from the seed file set; if the reading/parsing fails, it will be downgraded to undefined. */
async function readSeedPluginDescription(
  source: OfficialPluginSeedSource,
  plugin: OfficialPluginSeedPluginSource,
): Promise<string | undefined> {
  const manifestFile = plugin.files.find((file) => file.path === ".pixcode-plugin/plugin.json");
  if (!manifestFile) return undefined;
  try {
    const parsed = JSON.parse(
      (await readSeedFileBytes(source, plugin, manifestFile)).toString("utf8"),
    ) as {
      description?: unknown;
    };
    return typeof parsed.description === "string" && parsed.description.trim().length > 0
      ? parsed.description
      : undefined;
  } catch {
    return undefined;
  }
}

async function isSeedCurrent(
  targetRoot: string,
  plugin: OfficialPluginSeedPluginSource,
): Promise<boolean> {
  const markerPath = join(targetRoot, SEED_MARKER_FILE);
  if (!(await pathExists(markerPath))) return false;
  try {
    const marker = JSON.parse(await readFile(markerPath, "utf8")) as ReturnType<typeof seedMarker>;
    return (
      // The filesystem is subject to the release version and is compatible with old marker hashes; SEA continues to verify embedded resource digests.
      (plugin.hash === undefined || marker.hash === plugin.hash) &&
      marker.pluginVersion === plugin.definition.version &&
      // Reason for repair: node-repl-host's server.js embeds different CUA Helper build ids for each CI pipeline.
      // The version number remains unchanged; only comparing the version will cause the desktop to continue to use the old build ID after upgrade, and the new Helper will be refused to install.
      marker.buildIdentity === plugin.buildIdentity &&
      (await isSeedUsable(targetRoot, plugin.definition))
    );
  } catch {
    return false;
  }
}

/**
 * The old version cache can continue to serve the current session as long as the plugin manifest and files required to run are intact.
 * A mismatch of marker hashes only indicates the need for an upgrade, and an available old cache cannot be regarded as a startup failure.
 */
async function isSeedUsable(
  targetRoot: string,
  definition: OfficialPluginDefinition,
): Promise<boolean> {
  try {
    const manifest = JSON.parse(
      await readFile(join(targetRoot, ".pixcode-plugin", "plugin.json"), "utf8"),
    ) as { name?: unknown };
    if (manifest.name !== definition.name) return false;
  } catch {
    return false;
  }

  for (const requiredPath of definition.requiredSeedPaths ?? []) {
    if (!(await pathExists(join(targetRoot, ...requiredPath.split("/"))))) return false;
  }
  return true;
}

async function findUsableOfficialPluginFallback(
  storageRoot: string,
  definition: OfficialPluginDefinition,
): Promise<string | undefined> {
  const targetRoot = officialPluginCacheRoot(storageRoot, definition);
  if (await isSeedUsable(targetRoot, definition)) return undefined;

  let entries;
  try {
    entries = await readdir(dirname(targetRoot), { withFileTypes: true });
  } catch (error) {
    if (isNotFoundFsError(error)) return undefined;
    throw error;
  }

  const candidates = entries
    .filter(
      (entry) =>
        entry.isDirectory() &&
        entry.name !== definition.version &&
        !entry.name.includes(".backup") &&
        // The lock directory (including .seed-lock.stale-*) is at the same level as the version directory; the lock must be present after timeout and downgrade.
        // You cannot rely on the content check of isSeedUsable and exclude it directly by name.
        !entry.name.includes(".seed-lock") &&
        !entry.name.includes(".tmp-"),
    )
    .sort((left, right) =>
      right.name.localeCompare(left.name, undefined, { numeric: true, sensitivity: "base" }),
    )
    .map((entry) => join(dirname(targetRoot), entry.name));
  for (const rootPath of candidates) {
    if (await isSeedUsable(rootPath, definition)) return rootPath;
  }
  return undefined;
}

async function replaceSeedRoot(
  temporaryRoot: string,
  targetRoot: string,
  plugin: OfficialPluginSeedPluginSource,
  retryBudget: OfficialPluginCacheRetryBudget,
): Promise<void> {
  retryBudget.signal?.throwIfAborted();
  // The replacement or rollback must be completed after the old directory has been moved; the timeout caller has been downgraded and cannot abort half of the transaction.
  retryBudget = { ...retryBudget, signal: undefined, sleep: delay };
  const backupRoot = createSeedBackupRoot(targetRoot);
  let movedTargetToBackup = false;
  await mkdir(dirname(targetRoot), { recursive: true });
  if (await pathExists(targetRoot)) {
    try {
      await renameOfficialPluginCachePath(targetRoot, backupRoot, retryBudget);
      movedTargetToBackup = true;
    } catch (error) {
      if (isCrossDeviceFsError(error)) {
        // Reason for the bug: If the container image already has a plug-in cache, the old target is located under overlayfs; it is not enabled.
        // When redirect_dir is used, the kernel refuses to rename the lower directory, and EXDEV is also returned in the same parent directory. old logic put it
        // It is thrown as a fatal error and every startup/session recovery fails. Lower-level directories can only be deleted but not renamed, so in
        // The seed lock is changed to "Delete target first and then promote temp"; there is no backup for this path to roll back.
        // When promote fails, the downgrade protocol falls back to the available older version. Delete marker first: when deleting and exiting midway,
        // The incomplete directory will not be cached as a complete cache on the next startup with the success marker.
        await removeOfficialPluginCacheDirectory(join(targetRoot, SEED_MARKER_FILE), retryBudget);
        await removeOfficialPluginCacheDirectory(targetRoot, retryBudget);
      } else if (!isNotFoundFsError(error)) {
        // The official plugin cache is shared between desktop windows, protocols, and CLI entries. After existsSync,
        // Another process may move the target first; here only the ENOENT of this TOCTOU is converged, and then continues
        // promote or identify the concurrent winner by isSeedCurrent, other missing errors still maintain the original fatal semantics.
        throw error;
      }
    }
  }

  try {
    await renameOfficialPluginCachePath(temporaryRoot, targetRoot, retryBudget);
  } catch (error) {
    if (await isSeedCurrent(targetRoot, plugin)) {
      await removeOfficialPluginCacheDirectory(temporaryRoot, retryBudget);
      if (movedTargetToBackup) {
        await removeOfficialPluginCacheDirectory(backupRoot, retryBudget);
      }
      await cleanupLegacySeedBackup(targetRoot, retryBudget);
      return;
    }
    if (movedTargetToBackup && !(await pathExists(targetRoot)) && (await pathExists(backupRoot))) {
      await renameOfficialPluginCachePath(backupRoot, targetRoot, retryBudget);
    }
    throw error;
  }

  if (movedTargetToBackup) {
    await removeOfficialPluginCacheDirectory(backupRoot, retryBudget);
  }
  await cleanupLegacySeedBackup(targetRoot, retryBudget);
}

async function cleanupLegacySeedBackup(
  targetRoot: string,
  retryBudget: OfficialPluginCacheRetryBudget,
): Promise<void> {
  const backupRoot = `${targetRoot}.backup`;
  if (!(await pathExists(backupRoot))) return;

  // The old fixed backup has no transaction ownership, and when the target is temporarily missing, it may belong to another one that still exists.
  // The promoted process cannot restore it. Clean this legacy directory only after the current seed has been confirmed to be available.
  await removeOfficialPluginCacheDirectory(backupRoot, retryBudget);
}

function createSeedBackupRoot(targetRoot: string): string {
  // Fixed backup being used as a rollback point by concurrently started processes; using a unique directory for each replacement,
  // The catch branch only restores the target that it has moved out, preventing one process from stealing the transaction status of another process.
  return `${targetRoot}.backup-${process.pid}-${Date.now()}`;
}

function isNotFoundFsError(error: unknown): error is NodeJS.ErrnoException {
  return (
    typeof error === "object" &&
    error !== null &&
    String((error as NodeJS.ErrnoException).code) === "ENOENT"
  );
}

function isCrossDeviceFsError(error: unknown): error is NodeJS.ErrnoException {
  return (
    typeof error === "object" &&
    error !== null &&
    String((error as NodeJS.ErrnoException).code) === "EXDEV"
  );
}

function warnCacheDegraded(
  logger: Logger | undefined,
  input: {
    error: NodeJS.ErrnoException;
    missingSeedPaths?: readonly string[];
    operation: "remove_suppressed_plugin" | "seed_plugin";
    pluginId: string;
    targetRoot: string;
  },
): void {
  logger?.warn("Official plugin cache operation degraded", {
    attempts: getOfficialPluginCacheRetryAttempts(input.error),
    degraded: true,
    errorCode: input.error.code,
    ...(input.missingSeedPaths ? { missingSeedPaths: input.missingSeedPaths } : {}),
    module: "bootstrap.official_plugin_cache",
    operation: input.operation,
    pluginId: input.pluginId,
    targetRoot: input.targetRoot,
  });
}

function seedMarker(source: OfficialPluginSeedSource, plugin: OfficialPluginSeedPluginSource) {
  return {
    hash: plugin.hash,
    ...(plugin.buildIdentity === undefined ? {} : { buildIdentity: plugin.buildIdentity }),
    marketplace: OFFICIAL_PLUGIN_MARKETPLACE,
    plugin: plugin.definition.name,
    pluginVersion: plugin.definition.version,
    source: source.kind,
    version: 1,
  };
}

function officialPluginCacheRoot(
  storageRoot: string,
  definition: OfficialPluginDefinition,
): string {
  return join(
    storageRoot,
    "cache",
    OFFICIAL_PLUGIN_MARKETPLACE,
    definition.name,
    definition.version,
  );
}

function modeForSeedFile(filePath: string, sourceMode?: number): number {
  if (sourceMode !== undefined && (sourceMode & 0o111) !== 0) return 0o755;

  const normalizedPath = filePath.split(sep).join("/");
  // The official plugin seed will override cache file permissions. Some plugins use the polyglot shell wrapper
  // Execute the hook script directly. If the disk is set to 0644, permission denied will occur. The source code execution bit is retained here,
  // And take a closer look at the hook script that lacks mode in SEA/old manifest.
  if (/(?:^|\/)dist\/mcp\/server\.js$/i.test(normalizedPath)) return 0o755;
  if (/^hooks\//u.test(normalizedPath) && !/\.(json|md|txt)$/iu.test(normalizedPath)) {
    return 0o755;
  }

  return 0o644;
}

function hashSeedFiles(files: OfficialPluginSeedFile[]): string {
  return hashBytes(
    JSON.stringify(
      files.map((file) => [file.path, file.sha256, modeForSeedFile(file.path, file.mode)]),
    ),
  );
}

function hashBytes(bytes: string | Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export { candidateBaseDirs, bundleBaseDirs } from "./official-plugin-runtime.js";
