import { useEffect, useMemo } from "react";
import { create } from "zustand";
import type {
  PixCodeAvailablePluginSummary,
  PixCodeInstalledPluginSummary,
  PixCodePluginDiagnostic,
  PixCodePluginInfo,
  PixCodePluginMarketplaceSummary,
  PixCodePluginScope,
  PixCodePluginsDescribeResult,
} from "@pixcode/shared";
import { CLAUDE_OFFICIAL_PLUGIN_MARKETPLACE_ID } from "@pixcode/shared";
import type { IPluginManagementService } from "@pixcode/services";
import { logger } from "@/logger.js";
import {
  beginPluginOperation,
  loadInto,
  runWorkspaceOperation,
  subscribePluginManagementChanges,
  isPluginManagementChangeRelevant,
  notifyPluginManagementChange,
} from "@/store/pluginManagementStoreLoading.js";
import { setPluginEnabledOptimistically } from "@/store/pluginManagementStoreEnabled.js";

// The component list cache of market details pulled on demand: record loading/data/error according to pluginId to avoid repeated requests and switching flickers.
export interface PluginDescribeEntry {
  status: "loading" | "loaded" | "error";
  data?: PixCodePluginsDescribeResult;
  error?: string;
}

// Data source of "Plug-in Management" in the settings page: provided by pixcode-cli via IPluginManagementService (list + enable/disable).
// The UI no longer directly touches IPixCodeAgentService, and the consumption of old protocol words in plugins/* is gathered into the service implementation.
// It has nothing to do with the retired marketplace pluginStore, so a separate simplified store is built.
export interface PluginManagementState {
  workspacePath: string | null;
  workspaceIdentity: string | null;
  /** Source cache authority: Projections of different Sources under the same home path cannot be reused with each other. */
  authorityKey: string | null;
  configScope: PixCodePluginScope | null;
  plugins: PixCodePluginInfo[];
  marketplaces: PixCodePluginMarketplaceSummary[];
  /** Whether the latest overview was successful; false indicates that the existence of the source is unknown and the isolated state cannot be deduced. */
  marketplaceAvailabilityKnown: boolean;
  availablePlugins: PixCodeAvailablePluginSummary[];
  installedPlugins: PixCodeInstalledPluginSummary[];
  restorableBuiltins: PixCodeAvailablePluginSummary[];
  diagnostics: PixCodePluginDiagnostic[];
  loading: boolean;
  error: string | null;
  /**
   * The plug-in that belongs to the latest failed operation: if the operation with pluginId (such as setEnabled) fails, write this
   * id; write null for operations without plug-in targets (marketplace add/update/validate, list loading, refresh).
   * Consumers (CUA input box buttons, etc.) should only treat errors that "the target is themselves" as their own errors and avoid sharing
   * The error field mismaps unrelated failures into its own error state.
   */
  lastFailedPluginId: string | null;
  togglingPluginId: string | null;
  activeOperations: ReadonlyArray<{ id: string }>;
  operationVersion: number;
  describeCache: Record<string, PluginDescribeEntry>;
  initialize: (params: {
    workspacePath: string;
    workspaceIdentity?: string;
    authorityKey?: string;
    configScope?: PixCodePluginScope;
    pluginService: IPluginManagementService;
  }) => Promise<void>;
  refresh: (
    pluginService?: IPluginManagementService,
    options?: { background?: boolean },
  ) => Promise<void>;
  addMarketplace: (source: string, pluginService: IPluginManagementService) => Promise<boolean>;
  updateMarketplace: (
    marketplace: string | null,
    pluginService: IPluginManagementService,
  ) => Promise<boolean>;
  removeMarketplace: (
    marketplace: string,
    pluginService: IPluginManagementService,
  ) => Promise<void>;
  installPlugin: (
    pluginName: string,
    marketplace: string,
    pluginService: IPluginManagementService,
    scope?: PixCodePluginScope,
  ) => Promise<boolean>;
  uninstallPlugin: (
    pluginId: string,
    pluginService: IPluginManagementService,
    removeCache?: boolean,
  ) => Promise<void>;
  updatePlugin: (pluginId: string, pluginService: IPluginManagementService) => Promise<boolean>;
  restoreBuiltin: (pluginId: string, pluginService: IPluginManagementService) => Promise<boolean>;
  configurePlugin: (
    pluginId: string,
    options: Record<string, string | number | boolean>,
    pluginService: IPluginManagementService,
    scope?: PixCodePluginScope,
    clearOptionKeys?: string[],
  ) => Promise<boolean>;
  resetPluginConfig: (
    pluginId: string,
    pluginService: IPluginManagementService,
    scope?: PixCodePluginScope,
  ) => Promise<boolean>;
  validateSource: (source: string, pluginService: IPluginManagementService) => Promise<void>;
  setEnabled: (
    pluginId: string,
    enabled: boolean,
    pluginService: IPluginManagementService,
    scope?: PixCodePluginScope,
  ) => Promise<boolean>;
  /**
   * Directory plugins declared by the trust project `plugins.dirs` (docs/plugins/workspace-plugin-dir-trust.md).
   * Re-pull the list after writing the user domain record of the target Host; return declaration_changed if the declaration has changed after review.
   */
  trustWorkspacePlugin: (
    pluginId: string,
    pluginService: IPluginManagementService,
  ) => Promise<"accepted" | "declaration_changed" | "failed">;
  // Pull the plug-in component list (name + description) on demand; force skips caching and retries.
  describePlugin: (
    pluginId: string,
    pluginName: string,
    marketplace: string,
    pluginService: IPluginManagementService,
    force?: boolean,
  ) => Promise<void>;
}

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function throwForErrorDiagnostic(diagnostics: PixCodePluginDiagnostic[]): void {
  const blockingDiagnostic = diagnostics.find((diagnostic) => diagnostic.severity === "error");
  if (blockingDiagnostic) {
    throw new Error(blockingDiagnostic.message);
  }
}

export const createPluginManagementStore = (initialService?: IPluginManagementService) => {
  let lastService = initialService;
  return create<PluginManagementState>((set, get) => ({
    workspacePath: null,
    workspaceIdentity: null,
    authorityKey: null,
    configScope: null,
    plugins: [],
    marketplaces: [],
    marketplaceAvailabilityKnown: false,
    availablePlugins: [],
    installedPlugins: [],
    restorableBuiltins: [],
    diagnostics: [],
    loading: false,
    error: null,
    lastFailedPluginId: null,
    togglingPluginId: null,
    activeOperations: [],
    operationVersion: 0,
    describeCache: {},

    async initialize({
      workspacePath,
      workspaceIdentity,
      authorityKey,
      configScope,
      pluginService,
    }) {
      lastService = pluginService;
      const normalizedIdentity = workspaceIdentity?.trim() || null;
      const normalizedAuthorityKey = authorityKey?.trim() || null;
      const normalizedConfigScope = configScope ?? null;
      const current = get();
      const contextChanged =
        current.workspacePath !== workspacePath ||
        current.workspaceIdentity !== normalizedIdentity ||
        current.authorityKey !== normalizedAuthorityKey ||
        current.configScope !== normalizedConfigScope;
      const hasCache =
        current.plugins.length > 0 &&
        current.workspacePath === workspacePath &&
        current.workspaceIdentity === normalizedIdentity &&
        current.authorityKey === normalizedAuthorityKey &&
        current.configScope === normalizedConfigScope;
      set({
        workspacePath,
        workspaceIdentity: normalizedIdentity,
        authorityKey: normalizedAuthorityKey,
        configScope: normalizedConfigScope,
        // When there is cache, refresh and retain the list in the background to avoid flickering when switching workspaces; only when there is no cache, the blocked loading will be displayed.
        loading: !hasCache,
        marketplaceAvailabilityKnown: hasCache ? current.marketplaceAvailabilityKnown : false,
        error: null,
        lastFailedPluginId: null,
        // The overview refresh after the configuration is saved may not have finished yet, and the user has switched to another level of configuration view;
        // The activeOperations of the old layer cannot continue to gray out the input controls of the new layer. Prevented by standalone entry when old operation ends
        // It mistakenly cleans the new layer by later launching an operation of the same name.
        // Clear the projection of the old target first to avoid being able to operate the old project card or reuse the describe cache during the loading of the new project.
        ...(contextChanged
          ? {
              activeOperations: [],
              operationVersion: current.operationVersion + 1,
              togglingPluginId: null,
              plugins: [],
              marketplaces: [],
              availablePlugins: [],
              installedPlugins: [],
              restorableBuiltins: [],
              diagnostics: [],
              describeCache: {},
            }
          : {}),
      });
      await loadInto(set, get, {
        workspacePath,
        workspaceIdentity: normalizedIdentity,
        authorityKey: normalizedAuthorityKey,
        configScope: normalizedConfigScope,
        pluginService,
      });
    },

    async refresh(pluginService = lastService, options = {}) {
      const { workspacePath, workspaceIdentity, authorityKey, configScope } = get();
      if (!workspacePath || !pluginService) return;
      lastService = pluginService;
      if (!options.background) set({ error: null, lastFailedPluginId: null });
      await loadInto(set, get, {
        workspacePath,
        workspaceIdentity,
        authorityKey,
        configScope,
        pluginService,
        fresh: !options.background,
        background: options.background,
      });
      if (!options.background)
        notifyPluginManagementChange({
          owner: get,
          workspacePath,
          workspaceIdentity,
          authorityKey,
          scope: "user",
        });
    },

    async addMarketplace(source, pluginService) {
      return runWorkspaceOperation(
        set,
        get,
        pluginService,
        `marketplace:add:${source}`,
        async (workspace) => {
          await pluginService.addPluginMarketplace({
            ...workspace,
            source,
          });
        },
      );
    },

    async updateMarketplace(marketplace, pluginService) {
      let refreshError: string | null = null;
      const succeeded = await runWorkspaceOperation(
        set,
        get,
        pluginService,
        `marketplace:update:${marketplace ?? "__all__"}`,
        async (workspace) => {
          const result = await pluginService.updatePluginMarketplace({
            ...workspace,
            ...(marketplace ? { marketplace } : {}),
          });
          // Refresh allows partial success, so reload overview still retains the success source; but only warns
          // and returns true, the desktop and mobile web will falsely report the old snapshot as a refresh success. Remember the error first, reload and then write
          // Share the visible error state of the store and return false at the same time, allowing all entries to obtain consistent partial failure semantics.
          const blockingDiagnostic = result.diagnostics?.find(
            (diagnostic) =>
              diagnostic.severity === "error" &&
              diagnostic.pluginId !== CLAUDE_OFFICIAL_PLUGIN_MARKETPLACE_ID,
          );
          if (blockingDiagnostic) {
            refreshError = blockingDiagnostic.message;
            logger.warn("[plugins] marketplace refresh partially failed", {
              diagnostics: result.diagnostics,
            });
          }
        },
      );
      if (succeeded && refreshError) {
        // The list refresh failed and there is no plug-in target, and the ownership is cleared (does not point to any plug-in).
        set({ error: refreshError, lastFailedPluginId: null });
        return false;
      }
      return succeeded;
    },

    async removeMarketplace(marketplace, pluginService) {
      await runWorkspaceOperation(
        set,
        get,
        pluginService,
        `marketplace:remove:${marketplace}`,
        async (workspace) => {
          await pluginService.removePluginMarketplace({
            ...workspace,
            marketplace,
          });
        },
      );
    },

    async installPlugin(pluginName, marketplace, pluginService, scope = "user") {
      return runWorkspaceOperation(
        set,
        get,
        pluginService,
        `plugin:install:${pluginName}@${marketplace}`,
        async (workspace) => {
          const result = await pluginService.installPlugin({
            ...workspace,
            pluginName,
            marketplace,
            scope,
          });
          // CLI To preserve structured diagnostics, a successful RPC envelope will be returned on failed installations.
          // and put the actual errors into diagnostics. The old UI ignores the return value and continues to refresh, making it look like the button is unresponsive.
          // There are no error and retry entries; here the error diagnostic converges to the existing operation error state.
          throwForErrorDiagnostic(result.diagnostics);
        },
      );
    },

    async uninstallPlugin(pluginId, pluginService, removeCache = true) {
      await runWorkspaceOperation(
        set,
        get,
        pluginService,
        `plugin:uninstall:${pluginId}`,
        async (workspace) => {
          await pluginService.uninstallPlugin({
            ...workspace,
            pluginId,
            removeCache,
          });
        },
      );
    },

    async updatePlugin(pluginId, pluginService) {
      return runWorkspaceOperation(
        set,
        get,
        pluginService,
        `plugin:update:${pluginId}`,
        async (workspace) => {
          const result = await pluginService.updatePlugin({ ...workspace, pluginId });
          // update shares the same diagnostic failure contract as install. After throwing into runWorkspaceOperation it will not
          // Overwrites the current overview, so the old version and update badge are retained until the user retries successfully.
          throwForErrorDiagnostic(result.diagnostics);
        },
      );
    },

    async restoreBuiltin(pluginId, pluginService) {
      return runWorkspaceOperation(
        set,
        get,
        pluginService,
        `plugin:restore:${pluginId}`,
        async (workspace) => {
          const result = await pluginService.restoreBuiltinPlugin({ ...workspace, pluginId });
          throwForErrorDiagnostic(result.diagnostics);
        },
      );
    },

    async configurePlugin(pluginId, options, pluginService, scope = "user", clearOptionKeys = []) {
      return await runWorkspaceOperation(
        set,
        get,
        pluginService,
        `plugin:configure:${pluginId}`,
        async (workspace) => {
          await pluginService.configurePlugin({
            ...workspace,
            pluginId,
            options,
            scope,
            ...(clearOptionKeys.length > 0 ? { clearOptionKeys } : {}),
          });
        },
        scope,
      );
    },

    async resetPluginConfig(pluginId, pluginService, scope = "workspace") {
      return await runWorkspaceOperation(
        set,
        get,
        pluginService,
        `plugin:reset-config:${pluginId}`,
        async (workspace) => {
          await pluginService.resetPluginConfig({
            ...workspace,
            pluginId,
            scope,
          });
        },
        scope,
      );
    },

    async validateSource(source, pluginService) {
      const { workspacePath, workspaceIdentity } = get();
      if (!workspacePath) return;
      const finish = beginPluginOperation(set, get, `marketplace:validate:${source}`);
      const version = get().operationVersion;
      try {
        const result = await pluginService.validatePlugin({
          workspacePath,
          ...(workspaceIdentity ? { workspaceIdentity } : {}),
          source,
        });
        if (get().operationVersion === version) set({ diagnostics: result.diagnostics });
      } catch (error) {
        logger.error("[plugins] validate source failed", { source, error: toMessage(error) });
        if (get().operationVersion === version) {
          set({ error: toMessage(error), lastFailedPluginId: null });
        }
      } finally {
        finish();
      }
    },

    async setEnabled(pluginId, enabled, pluginService, scope = "user") {
      return setPluginEnabledOptimistically(set, get, pluginId, enabled, pluginService, scope);
    },

    async trustWorkspacePlugin(pluginId, pluginService) {
      const { workspacePath, workspaceIdentity, authorityKey, configScope } = get();
      const trust = get().plugins.find((plugin) => plugin.id === pluginId)?.workspaceTrust;
      if (!workspacePath || !trust) return "failed";
      set({ togglingPluginId: pluginId, error: null, lastFailedPluginId: null });
      try {
        const result = await pluginService.setWorkspacePluginTrust({
          workspacePath,
          ...(workspaceIdentity ? { workspaceIdentity } : {}),
          pluginRoot: trust.pluginRoot,
          declarationDigest: trust.declarationDigest,
          trusted: true,
        });
        logger.info("[plugins] workspace plugin trust", {
          pluginId,
          accepted: result.accepted,
          reasonCode: result.reasonCode,
        });
        // Retrieve regardless of success or failure: when the statement changes, a new to-be-trusted summary is displayed, and when successful, the trusted status is displayed.
        await loadInto(set, get, {
          workspacePath,
          workspaceIdentity,
          authorityKey,
          configScope,
          pluginService,
          fresh: true,
        });
        if (!result.accepted) {
          return result.reasonCode === "workspace_plugin_declaration_changed"
            ? "declaration_changed"
            : "failed";
        }
        notifyPluginManagementChange({
          owner: get,
          workspacePath,
          workspaceIdentity,
          authorityKey,
          scope: "workspace",
        });
        return "accepted";
      } catch (error) {
        logger.error("[plugins] workspace plugin trust failed", {
          pluginId,
          error: error instanceof Error ? error.message : String(error),
        });
        set({ lastFailedPluginId: pluginId });
        return "failed";
      } finally {
        if (get().togglingPluginId === pluginId) set({ togglingPluginId: null });
      }
    },

    async describePlugin(pluginId, pluginName, marketplace, pluginService, force = false) {
      const { workspacePath, workspaceIdentity, describeCache } = get();
      if (!workspacePath) return;
      const cached = describeCache[pluginId];
      // The cache is hit when loaded or loading, and the request is not repeated; forced retry when force is used.
      if (!force && cached && cached.status !== "error") return;
      const request: PluginDescribeEntry = { status: "loading" };
      set({ describeCache: { ...get().describeCache, [pluginId]: request } });
      try {
        const data = await pluginService.describePlugin({
          workspacePath,
          ...(workspaceIdentity ? { workspaceIdentity } : {}),
          marketplace,
          pluginName,
        });
        // Old items or describe responses that have been replaced by retries cannot backfill the current details cache.
        if (get().describeCache[pluginId] !== request) return;
        const blockingDiagnostic = data.diagnostics?.find(
          (diagnostic) => diagnostic.severity === "error",
        );
        if (data.components.length === 0 && blockingDiagnostic) {
          // The CLI's describe uses diagnostics return packets instead of RPC reject for unresolvable sources.
          // The old UI caches the return packet as loaded, and the details are only blank and there is never a retry entry; there will be no component here
          // Error diagnostic is mapped to a recoverable error state while retaining normal partial successful return packets.
          set({
            describeCache: {
              ...get().describeCache,
              [pluginId]: { status: "error", error: blockingDiagnostic.message },
            },
          });
          return;
        }
        set({
          describeCache: {
            ...get().describeCache,
            [pluginId]: { status: "loaded", data },
          },
        });
      } catch (error) {
        if (get().describeCache[pluginId] !== request) return;
        logger.error("[plugins] describe failed", {
          pluginId,
          marketplace,
          error: toMessage(error),
        });
        set({
          describeCache: {
            ...get().describeCache,
            [pluginId]: { status: "error", error: toMessage(error) },
          },
        });
      }
    },
  }));
};

export const usePluginManagementStore = createPluginManagementStore();

// Globally set the consumer and market projections to use the same invalidation channel to avoid updating only one type of view.
function subscribeStore(store: ReturnType<typeof createPluginManagementStore>) {
  return subscribePluginManagementChanges((change) => {
    if (
      change.owner !== store.getState &&
      isPluginManagementChangeRelevant(store.getState(), change)
    ) {
      return store.getState().refresh(undefined, { background: true });
    }
  });
}
subscribeStore(usePluginManagementStore);

/** Each market/admin view holds an independent query projection and writes are still handled by the same CLI plugin service. */
export function useScopedPluginManagementStore(pluginService: IPluginManagementService) {
  // After service switching, the directory and write-in-progress status of the old host cannot be reused.
  const store = useMemo(() => createPluginManagementStore(pluginService), [pluginService]);
  useEffect(() => subscribeStore(store), [store]);
  return store;
}
