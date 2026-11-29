import {
  pickPortablePluginOptions,
  type DataSyncImportItem,
  type DataSyncImportResult,
  type DataSyncImportResultItem,
  type DataSyncListResult,
  type PluginDataSyncPayload,
  type PluginOptionSyncValue,
  type IPlatformService,
  type RemoteTarget,
  type PixCodePluginsInstallResult,
} from "@pixcode/shared";
import {
  withPluginTelemetry,
  type IDataSyncCategoryService,
  type IPluginManagementService,
  type IServiceAccessor,
} from "@pixcode/services";
import { reportAppTelemetryEvent } from "@/lib/appTelemetry.js";
import { logger } from "@/logger.js";
import {
  buildMarketplacePluginSyncItems,
  groupMirrorMarketplacePlugins,
  marketplacePluginKey,
  resolveMarketplaceSourcePlan,
  selectUserMarketplacePlugins,
  type UserMarketplacePlugin,
} from "@/data-sync/domain/marketplacePlugins.js";

/**
 * Classification of marketplace plug-ins (docs/remote/data-sync.md "plug-ins · marketplace plug-ins").
 *
 * Plug-in installation relies on Agent's add/install RPC and does not include file services; here they are organized into
 * The shape of IDataSyncCategoryService: export is executed on the source side (read overview, export image),
 * import is executed on the target side (prepare source → install → enable status / options). Both ends are constructed from their own services,
 * The direction only depends on which end the caller uses as source and which end as target.
 */

/** The final state after the import of a plug-in on the target end is completed, used for plug-in-by-plugin sync buried points. */
export interface PluginSyncOutcome {
  pluginId: string;
  marketplace: string;
  result: DataSyncImportResultItem;
  durationMs: number;
}

/** Pop-up window injection during push: an item enters/leaves the stage that can be "stopped" (remote add/install), and the results are reported plug-in by plug-in. */
export interface DataSyncPushControl {
  setStoppable(key: string, stop: (() => void) | null): void;
  reportPluginSyncResult?(outcome: PluginSyncOutcome): void;
}

/** After stopping by line, the error mark of the item will be displayed as "Stopped" in the pop-up window. */
export const DATA_SYNC_STOPPED_ERROR = "stopped";

function toPluginSyncTelemetryResult(item: DataSyncImportResultItem): string {
  if (item.status === "created" || item.status === "updated") return "success";
  if (item.status === "skipped") return "noop";
  if (item.error === DATA_SYNC_STOPPED_ERROR) return "cancelled";
  return "failure";
}

/**
 * Plug-in-by-plugin sync final state burying point (docs/monitoring/plugin-lifecycle-telemetry.md).
 * Reason for repair: After the old plug-in synchronization pop-up window is deleted, the "synchronization final result" report of each plug-in is deleted together without replacement;
 * The trigger=sync event of the underlying install / enable cannot express final states such as post-installation version verification and options failure.
 * Only whitelist fields are reported, without original errors or paths; failure to report does not affect the synchronization results.
 */
export function createPluginSyncResultReporter(
  platform: Pick<IPlatformService, "reportTelemetryEvent">,
  remoteKind: RemoteTarget["kind"] | undefined,
): (outcome: PluginSyncOutcome) => void {
  return ({ pluginId, marketplace, result, durationMs }) => {
    void reportAppTelemetryEvent(
      platform,
      {
        elementName: "plugin_lifecycle",
        eventRegion: "app",
        eventType: "result",
        eventExtraDetail: {
          schema_version: "1",
          action: "sync",
          trigger: "sync",
          scope: USER_SCOPE,
          plugin_id: pluginId,
          marketplace,
          client_kind: "desktop",
          workspace_kind: "remote",
          ...(remoteKind ? { remote_kind: remoteKind } : {}),
          result: toPluginSyncTelemetryResult(result),
          duration_ms: String(Math.max(0, Math.round(durationMs))),
        },
      },
      "DataSync",
    );
  };
}

type MarketplaceSourcePayload =
  | { kind: "official" }
  | { kind: "network"; input: string }
  | { kind: "mirror"; archive: Uint8Array }
  /** The source side cannot be prepared (source type is not supported, image export fails); only items that require source preparation are affected. */
  | { kind: "unavailable"; error: string };

export interface MarketplacePluginSyncPayload {
  items: Array<{
    key: string;
    pluginId: string;
    pluginName: string;
    marketplace: string;
    version?: string;
    enabled: boolean;
    /** The source side filters the security options according to its own schema; the target side filters them again according to its own schema. */
    options: Record<string, PluginOptionSyncValue>;
  }>;
  sources: Record<string, MarketplaceSourcePayload>;
}

/** Combination payload of plug-in categories: inline plug-ins use pluginSyncService, marketplace plug-ins use Agent orchestration. */
export interface PluginCategorySyncPayload {
  inline?: PluginDataSyncPayload;
  marketplace?: MarketplacePluginSyncPayload;
}

class DataSyncStoppedError extends Error {}

const USER_SCOPE = "user" as const;
let operationCounter = 0;

function createOperationId(key: string): string {
  operationCounter += 1;
  return `data-sync-plugin-${operationCounter}-${key.replace(/[^a-z0-9._-]+/giu, "-")}`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function formatInstallError(result: PixCodePluginsInstallResult, pluginId: string): string | null {
  const errors = result.diagnostics.filter((diagnostic) => diagnostic.severity !== "warning");
  if (errors.length === 0) return null;
  return errors
    .map((diagnostic) => `${diagnostic.pluginId ?? pluginId}: ${diagnostic.message}`)
    .join("; ");
}

function sameOptions(
  left: Readonly<Record<string, unknown>>,
  right: Readonly<Record<string, unknown>>,
): boolean {
  const entries = Object.entries(left);
  return (
    entries.length === Object.keys(right).length &&
    entries.every(([key, value]) => right[key] === value)
  );
}

/**
 * The plug-in view of the User scope on this side. There is no item when data synchronization is opened from the settings page: both ends use the home of the host.
 * (systemService.info) as workspacePath, without workspace identity, is consistent with the caliber of the remote User scope of the settings page.
 */
async function readUserPlugins(services: IServiceAccessor) {
  const { homedir } = await services.systemService.info();
  const view = { workspacePath: homedir, configScope: USER_SCOPE };
  const [overview, list] = await Promise.all([
    services.pluginManagementService.getPluginsOverview(view),
    services.pluginManagementService.listPlugins(view),
  ]);
  return {
    homeDir: homedir,
    overview,
    plugins: selectUserMarketplacePlugins(overview, list.plugins),
  };
}

/** Mirror preflight for local directory sources: plug-ins that depend on cross-marketplaces cannot be synchronized. The list will not be blocked when preflight fails, and the report will be exported by the mirror when pushing. */
async function inspectMirrorBlocked(
  services: IServiceAccessor,
  plugins: readonly UserMarketplacePlugin[],
): Promise<Set<string>> {
  const blocked = new Set<string>();
  await Promise.all(
    [...groupMirrorMarketplacePlugins(plugins)].map(async ([marketplaceId, group]) => {
      try {
        const inspection = await services.pluginSyncService.inspectMarketplaceSourceMirror({
          marketplaceId,
          pluginNames: group.plugins.map((plugin) => plugin.installed.name),
          source: group.source,
        });
        for (const name of Object.keys(inspection.blocked)) blocked.add(`${name}@${marketplaceId}`);
      } catch (error) {
        logger.warn("[DataSync] marketplace image preflight failed", {
          marketplace: marketplaceId,
          error: errorMessage(error),
        });
      }
    }),
  );
  return blocked;
}

export function createMarketplacePluginDataSyncService(
  services: IServiceAccessor,
  control?: DataSyncPushControl,
): IDataSyncCategoryService<MarketplacePluginSyncPayload> {
  async function exportSources(
    selected: readonly UserMarketplacePlugin[],
    all: readonly UserMarketplacePlugin[],
    mirrorBlocked: ReadonlySet<string>,
  ): Promise<Record<string, MarketplaceSourcePayload>> {
    const sources: Record<string, MarketplaceSourcePayload> = {};
    const mirrorGroups = groupMirrorMarketplacePlugins(all);
    for (const plugin of selected) {
      const marketplace = plugin.marketplace;
      if (!marketplace || sources[marketplace.id]) continue;
      const plan = resolveMarketplaceSourcePlan(marketplace);
      if (plan.kind === "official" || plan.kind === "network") {
        sources[marketplace.id] = plan;
        continue;
      }
      if (plan.kind === "unsupported") {
        sources[marketplace.id] = { kind: "unavailable", error: "unsupported marketplace source" };
        continue;
      }
      // Mirror all the mirrorable plug-ins of the marketplace that have been installed on this machine: re-adding will replace the remote catalog.
      // Mirroring only the plug-in selected this time will cause plug-ins that have been previously mirrored on the remote end to disappear from the catalog.
      const pluginNames = (mirrorGroups.get(marketplace.id)?.plugins ?? [])
        .filter((candidate) => !mirrorBlocked.has(candidate.installed.id))
        .map((candidate) => candidate.installed.name);
      try {
        const exported = await services.pluginSyncService.exportMarketplaceSourceArchive({
          marketplaceId: marketplace.id,
          pluginNames,
          source: plan.source,
        });
        sources[marketplace.id] = { kind: "mirror", archive: exported.archive };
      } catch (error) {
        sources[marketplace.id] = { kind: "unavailable", error: errorMessage(error) };
      }
    }
    return sources;
  }

  return {
    async listSyncItems(): Promise<DataSyncListResult> {
      const side = await readUserPlugins(services);
      const mirrorBlocked = await inspectMirrorBlocked(services, side.plugins);
      return {
        items: buildMarketplacePluginSyncItems({
          overview: side.overview,
          plugins: side.plugins,
          mirrorBlocked,
        }),
        homeDir: side.homeDir,
      };
    },

    // Only compare by version, no hashes are calculated.
    async getSyncContentHashes() {
      return { hashes: {} };
    },

    // marketplace Mirror write ~/.pixcode/plugins, installation and configuration writing ~/.pixcode/cli,and inline The plugin's preflight directory is the same.
    checkSyncWriteAccess: () => services.pluginSyncService.checkSyncWriteAccess(),

    async exportSyncItems({ keys }) {
      const side = await readUserPlugins(services);
      const byKey = new Map(
        side.plugins.map((plugin) => [marketplacePluginKey(plugin.installed.id), plugin]),
      );
      const selected = keys.flatMap((key) => {
        const plugin = byKey.get(key);
        return plugin ? [plugin] : [];
      });
      const mirrorBlocked = await inspectMirrorBlocked(services, side.plugins);
      return {
        items: selected.map(({ installed, info }) => ({
          key: marketplacePluginKey(installed.id),
          pluginId: installed.id,
          pluginName: installed.name,
          marketplace: installed.marketplace,
          ...(installed.version ? { version: installed.version } : {}),
          enabled: installed.enabled,
          options: pickPortablePluginOptions(info?.configuredOptions ?? {}, info?.userConfig ?? {}),
        })),
        sources: await exportSources(selected, side.plugins, mirrorBlocked),
      };
    },

    async importSyncItems({ payload, items }): Promise<DataSyncImportResult> {
      const management: IPluginManagementService = withPluginTelemetry(
        services.pluginManagementService,
        { trigger: "sync", client_kind: "desktop" },
      );
      const { homedir } = await services.systemService.info();
      const workspace = { workspacePath: homedir };
      const overview = await management.getPluginsOverview({
        ...workspace,
        configScope: USER_SCOPE,
      });
      const catalog = new Set(overview.availablePlugins.map((plugin) => plugin.id));
      const installedBefore = new Map(
        overview.installedPlugins.map((plugin) => [plugin.id, plugin]),
      );
      const payloadByKey = new Map(payload.items.map((item) => [item.key, item]));
      const preparedMarketplaces = new Set<string>();

      /** This line can be "stopped" during remote add / install: cancelPluginOperation is issued and the item ends immediately. */
      async function runStoppable<T>(key: string, run: (operationId: string) => Promise<T>) {
        const operationId = createOperationId(key);
        if (!control) return await run(operationId);
        let stop: () => void = () => undefined;
        const stopped = new Promise<never>((_, reject) => {
          stop = () => reject(new DataSyncStoppedError());
        });
        control.setStoppable(key, () => {
          logger.info("[DataSync] Stop marketplace plugin push", { key, operationId });
          void management.cancelPluginOperation({ operationId }).catch((error: unknown) =>
            logger.warn("[DataSync] Cancel plug-in operation failed", {
              operationId,
              error: errorMessage(error),
            }),
          );
          stop();
        });
        try {
          return await Promise.race([run(operationId), stopped]);
        } finally {
          control.setStoppable(key, null);
        }
      }

      async function prepareSource(item: MarketplacePluginSyncPayload["items"][number]) {
        const source = payload.sources[item.marketplace];
        if (!source) throw new Error(`marketplace source is not available: ${item.marketplace}`);
        if (source.kind === "unavailable") throw new Error(source.error);
        if (source.kind === "official") return;
        let input = source.kind === "network" ? source.input : "";
        if (source.kind === "mirror") {
          input = (
            await services.pluginSyncService.importMarketplaceSourceArchive({
              archive: source.archive,
            })
          ).path;
        }
        await runStoppable(item.key, (operationId) =>
          management.addPluginMarketplace({ ...workspace, source: input, operationId }),
        );
      }

      async function syncOptions(item: MarketplacePluginSyncPayload["items"][number]) {
        if (Object.keys(item.options).length === 0) return;
        const list = await management.listPlugins({ ...workspace, configScope: USER_SCOPE });
        const plugin = list.plugins.find((candidate) => candidate.id === item.pluginId);
        if (!plugin) return;
        const portable = pickPortablePluginOptions(item.options, plugin.userConfig ?? {});
        if (Object.keys(portable).length === 0) return;
        const current = plugin.configuredOptions ?? {};
        const merged = { ...current, ...portable };
        if (sameOptions(current, merged)) return;
        await management.configurePlugin({
          ...workspace,
          pluginId: item.pluginId,
          options: merged,
          scope: USER_SCOPE,
        });
      }

      async function importItem(importItem: DataSyncImportItem): Promise<DataSyncImportResultItem> {
        const item = payloadByKey.get(importItem.key);
        if (!item)
          return { key: importItem.key, status: "failed", error: "missing export payload" };
        const update = importItem.mode === "overwrite";
        // If the target catalog does not have this plug-in, prepare the source first (the remote end does not have this marketplace, or the catalog does not yet contain it).
        if (!update && !catalog.has(item.pluginId) && !preparedMarketplaces.has(item.marketplace)) {
          await prepareSource(item);
          preparedMarketplaces.add(item.marketplace);
        }
        const result = await runStoppable(item.key, (operationId) =>
          management.installPlugin({
            ...workspace,
            marketplace: item.marketplace,
            pluginName: item.pluginName,
            operationId,
            scope: USER_SCOPE,
          }),
        );
        const installError = formatInstallError(result, item.pluginId);
        if (installError) throw new Error(installError);
        const installed = result.installedPlugins.find((plugin) => plugin.id === item.pluginId);
        if (!installed) throw new Error(`remote install did not return ${item.pluginId}`);
        if (update) {
          // The update retains the enabled status of the remote end: plug-ins that are not explicitly enabled and configured will be enabled by default after reinstallation, and are changed back to the original value here.
          // Reason for repair: Originally, check the version first and then restore. If the version does not match, an error will be thrown directly. The plug-in will not be changed back after it is enabled by default.
          // Reinstallation has occurred, regardless of whether the version matches or not, the enabled state must be restored first.
          const before = installedBefore.get(item.pluginId);
          if (before && before.enabled !== installed.enabled) {
            await management.setPluginEnabled({
              ...workspace,
              pluginId: item.pluginId,
              enabled: before.enabled,
              scope: USER_SCOPE,
            });
          }
          // The update can only install the latest version from the remote source; after the installation is completed, the version will be checked and if it is inconsistent with the local version, it will fail.
          if (installed.version !== item.version) {
            throw new Error(
              `remote version after update is ${installed.version ?? "unknown"}, expected ${item.version ?? "unknown"}`,
            );
          }
          return { key: item.key, status: "updated" };
        }
        if (installed.enabled !== item.enabled) {
          await management.setPluginEnabled({
            ...workspace,
            pluginId: item.pluginId,
            enabled: item.enabled,
            scope: USER_SCOPE,
          });
        }
        await syncOptions(item);
        return { key: item.key, status: "created" };
      }

      const results: DataSyncImportResultItem[] = [];
      // Item by item, each item succeeds or fails independently.
      for (const item of items) {
        const startedAt = Date.now();
        let result: DataSyncImportResultItem;
        try {
          result = await importItem(item);
        } catch (error) {
          result = {
            key: item.key,
            status: "failed",
            error:
              error instanceof DataSyncStoppedError ? DATA_SYNC_STOPPED_ERROR : errorMessage(error),
          };
        }
        results.push(result);
        const exported = payloadByKey.get(item.key);
        control?.reportPluginSyncResult?.({
          pluginId: exported?.pluginId ?? item.key,
          marketplace: exported?.marketplace ?? item.key.slice(item.key.lastIndexOf("@") + 1),
          result,
          durationMs: Date.now() - startedAt,
        });
      }
      return { results };
    },
  };
}

const INLINE_KEY_SUFFIX = "@inline";

function isInlineKey(key: string): boolean {
  return key.endsWith(INLINE_KEY_SUFFIX);
}

/** Plug-in classification = inline plug-in (pluginSyncService) + marketplace plug-in (Agent arrangement), assigned by key suffix. */
export function createPluginCategoryDataSyncService(
  services: IServiceAccessor,
  control?: DataSyncPushControl,
): IDataSyncCategoryService<PluginCategorySyncPayload> {
  const inline = services.pluginSyncService;
  const marketplace = createMarketplacePluginDataSyncService(services, control);
  return {
    async listSyncItems() {
      const [inlineList, marketplaceList] = await Promise.all([
        inline.listSyncItems(),
        marketplace.listSyncItems(),
      ]);
      return {
        items: [...inlineList.items, ...marketplaceList.items],
        homeDir: inlineList.homeDir,
      };
    },
    // Marketplace entries are only compared by version and will not be hashed.
    getSyncContentHashes: (params) => inline.getSyncContentHashes(params),
    checkSyncWriteAccess: () => inline.checkSyncWriteAccess(),
    async exportSyncItems({ keys }) {
      const inlineKeys = keys.filter(isInlineKey);
      const marketplaceKeys = keys.filter((key) => !isInlineKey(key));
      const [inlinePayload, marketplacePayload] = await Promise.all([
        inlineKeys.length > 0 ? inline.exportSyncItems({ keys: inlineKeys }) : undefined,
        marketplaceKeys.length > 0
          ? marketplace.exportSyncItems({ keys: marketplaceKeys })
          : undefined,
      ]);
      return {
        ...(inlinePayload ? { inline: inlinePayload } : {}),
        ...(marketplacePayload ? { marketplace: marketplacePayload } : {}),
      };
    },
    async importSyncItems({ payload, items }) {
      const results: DataSyncImportResultItem[] = [];
      const inlineItems = items.filter((item) => isInlineKey(item.key));
      const marketplaceItems = items.filter((item) => !isInlineKey(item.key));
      if (payload.inline && inlineItems.length > 0) {
        // The inline plug-in is imported in batches, and the time consumption is the time of the batch; when the entire batch fails, the failure is reported item by item and thrown as usual.
        const pluginIdByKey = new Map(
          payload.inline.items.map((item) => [item.key, item.pluginId]),
        );
        const startedAt = Date.now();
        const report = (result: DataSyncImportResultItem) =>
          control?.reportPluginSyncResult?.({
            pluginId: pluginIdByKey.get(result.key) ?? result.key,
            marketplace: "inline",
            result,
            durationMs: Date.now() - startedAt,
          });
        let inlineResults: DataSyncImportResultItem[];
        try {
          inlineResults = (
            await inline.importSyncItems({ payload: payload.inline, items: inlineItems })
          ).results;
        } catch (error) {
          for (const item of inlineItems) report({ key: item.key, status: "failed" });
          throw error;
        }
        for (const result of inlineResults) report(result);
        results.push(...inlineResults);
      }
      if (payload.marketplace && marketplaceItems.length > 0) {
        results.push(
          ...(
            await marketplace.importSyncItems({
              payload: payload.marketplace,
              items: marketplaceItems,
            })
          ).results,
        );
      }
      return { results };
    },
  };
}
