import { useCallback, useMemo, useState } from "react";
import type { PixCodeInstalledPluginSummary, PixCodePluginInfo } from "@pixcode/shared";
import type { IPluginManagementService } from "@pixcode/services";
import { usePluginManagementStore } from "@/store/pluginManagementStore.js";

interface UsePluginUninstallInput {
  store?: typeof usePluginManagementStore;
  pluginService: IPluginManagementService;
  installedPlugins: PixCodeInstalledPluginSummary[];
  plugins: PixCodePluginInfo[];
  activeOperations: ReadonlyArray<{ id: string }>;
  // Uninstalling will invalidate the skills/commands provided by the plug-in, and the caller passes in the unified "refresh after ability change" closing logic.
  onAfterUninstall: () => Promise<void>;
}

export interface PluginUninstallController {
  pendingPlugin: PixCodePluginInfo | PixCodeInstalledPluginSummary | null;
  uninstalling: boolean;
  requestUninstall: (pluginId: string) => void;
  cancelUninstall: () => void;
  confirmUninstall: () => Promise<void>;
}

/**
 * Centrally manages the confirmation process for plug-in uninstallation: each UI entrance (installed details, market panel) initiates uninstallation through it.
 * Share the same pending status, confirmation pop-up window target parsing and uninstall closing logic.
 */
export function usePluginUninstall({
  store = usePluginManagementStore,
  pluginService,
  installedPlugins,
  plugins,
  activeOperations,
  onAfterUninstall,
}: UsePluginUninstallInput): PluginUninstallController {
  const uninstallPlugin = store((state) => state.uninstallPlugin);
  const [pendingId, setPendingId] = useState<string | null>(null);

  const pendingPlugin = useMemo(() => {
    if (!pendingId) return null;
    return (
      installedPlugins.find((item) => item.id === pendingId) ??
      plugins.find((item) => item.id === pendingId) ??
      null
    );
  }, [installedPlugins, pendingId, plugins]);

  const uninstalling =
    pendingId !== null &&
    activeOperations.some((operation) => operation.id === `plugin:uninstall:${pendingId}`);

  const requestUninstall = useCallback((pluginId: string) => {
    setPendingId(pluginId);
  }, []);

  const cancelUninstall = useCallback(() => {
    setPendingId(null);
  }, []);

  const confirmUninstall = useCallback(async () => {
    if (!pendingId) return;
    await uninstallPlugin(pendingId, pluginService);
    if (store.getState().error) return;
    await onAfterUninstall();
    setPendingId(null);
  }, [pluginService, onAfterUninstall, pendingId, store, uninstallPlugin]);

  return { pendingPlugin, uninstalling, requestUninstall, cancelUninstall, confirmUninstall };
}
