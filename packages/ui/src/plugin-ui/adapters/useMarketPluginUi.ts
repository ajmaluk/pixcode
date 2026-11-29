import { documentViewerInstance, type DraftPluginUiOpenRequest } from "@/plugin-ui/contract.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { isRemoteWorkspaceIdentity, type PixCodePluginUiSurface } from "@pixcode/shared";
import { useOptionalServices } from "@/hooks/useServices.js";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { resolvePluginUiSurfaceTitle } from "@/plugin-ui/adapters/usePluginUiSurfaces.js";
import { useOpenPluginUi } from "@/plugin-ui/adapters/PluginUiProviders.js";
import { toast } from "@/components/ui/toast.js";
import { logger } from "@/logger.js";

export interface MarketPluginUiTarget {
  workspacePath?: string | null;
  workspaceIdentity?: string;
  remoteSessionId?: string | null;
  sessionId?: string | null;
  paneId?: string;
  onOpenDraftUi?: (request: DraftPluginUiOpenRequest) => void;
  /** When the current project overlay is disabled and there is no panel, you will be prompted and enter the plug-in management (current project view); by default, only the general prompt will be displayed. */
  onManageWorkspacePlugins?: () => void;
}

/** The market only accepts existing sessions and panel contracts; it does not create sessions or save another installation state. */
export function useMarketPluginUi(target: MarketPluginUiTarget) {
  const platform = useOptionalPlatform();
  const services = useOptionalServices();
  const bridge = services?.pluginUiBridgeService;
  const openSidePane = useOpenPluginUi();
  const { intl, locale } = usePixCodeIntl();
  const key = `${target.workspaceIdentity?.trim() || target.workspacePath}\0${target.remoteSessionId ?? ""}\0${target.sessionId ?? ""}\0${target.paneId ?? ""}`;
  const currentKey = useRef<string | null>(key);
  currentKey.current = key;
  // A late enable or directory response after page exit cannot open the panel for another session.
  useEffect(() => {
    currentKey.current = key;
    return () => {
      currentKey.current = null;
    };
  }, [key]);
  const [selection, setSelection] = useState<{
    key: string;
    surfaces: PixCodePluginUiSurface[];
  } | null>(null);
  const surfaces = selection?.key === key ? selection.surfaces : [];
  const closeSelection = useCallback(() => setSelection(null), []);
  const selectSurface = useCallback(
    (surface: PixCodePluginUiSurface) => {
      if (currentKey.current !== key || !target.workspacePath) return;
      const request: DraftPluginUiOpenRequest = {
        workspacePath: target.workspacePath,
        workspaceIdentity: target.workspaceIdentity,
        remoteSessionId: target.remoteSessionId ?? null,
        pluginId: surface.pluginId,
        surfaceId: surface.id,
        serverName: surface.server,
        resourceUri: surface.resourceUri,
        ...documentViewerInstance(surface.resourceUri),
        title: resolvePluginUiSurfaceTitle(surface.title, locale),
      };
      if (target.onOpenDraftUi) target.onOpenDraftUi(request);
      else if (target.sessionId && openSidePane)
        openSidePane({ ...request, parentSessionId: target.sessionId });
      closeSelection();
    },
    [closeSelection, key, locale, openSidePane, target],
  );

  const open = useCallback(
    async (pluginId: string, enable?: () => Promise<boolean>) => {
      if (
        !platform?.pluginSandbox ||
        !bridge ||
        target.remoteSessionId ||
        isRemoteWorkspaceIdentity(target.workspaceIdentity ?? "")
      ) {
        toast(intl.formatMessage({ id: "settings.plugins.store.ui.unsupported" }));
        return;
      }
      if (
        !target.workspacePath ||
        (!target.onOpenDraftUi && (!target.sessionId || !openSidePane))
      ) {
        toast(intl.formatMessage({ id: "settings.plugins.store.ui.needsSession" }));
        return;
      }
      try {
        if (enable && !(await enable())) return;
        if (currentKey.current !== key) return;
        const available = (
          await bridge.listSurfaces({
            workspacePath: target.workspacePath,
            workspaceIdentity: target.workspaceIdentity,
          })
        ).filter((surface) => surface.pluginId === pluginId);
        if (currentKey.current !== key) return;
        if (available.length === 1) selectSurface(available[0]!);
        else if (available.length > 1) setSelection({ key, surfaces: available });
        else {
          // Market cards read the User layer, and the panel is empty when User is enabled and the current project overlay is disabled. I once checked the effective status before writing.
          // If the button is not busy during the waiting period, the late result will overwrite the user's subsequent start and stop. Now it is checked only after the opening fails. After querying, it only prompts but does not write the configuration.
          const effective = target.onManageWorkspacePlugins
            ? await services?.pluginManagementService
                .listPlugins({
                  workspacePath: target.workspacePath,
                  ...(target.workspaceIdentity
                    ? { workspaceIdentity: target.workspaceIdentity }
                    : {}),
                })
                .then((result) => result.plugins.find((plugin) => plugin.id === pluginId))
                .catch((error: unknown) => {
                  logger.warn("[plugins] Failed to query plug-in validity status", {
                    pluginId,
                    error: String(error),
                  });
                  return undefined;
                })
            : undefined;
          if (currentKey.current !== key) return;
          if (effective?.enabled === false && effective.enabledSource === "workspace") {
            // The default style toast does not render the action button, and the boot entry requires the info style.
            toast(intl.formatMessage({ id: "settings.plugins.store.ui.disabledInWorkspace" }), {
              variant: "info",
              durationMs: 8000,
              actionLabel: intl.formatMessage({ id: "settings.plugins.store.manageInstalled" }),
              onAction: target.onManageWorkspacePlugins,
            });
          } else toast(intl.formatMessage({ id: "settings.plugins.store.ui.unavailable" }));
        }
      } catch (error) {
        logger.warn("[plugins] Failed to open plug-in interface", {
          pluginId,
          error: String(error),
        });
        toast(error instanceof Error ? error.message : String(error), { variant: "warning" });
      }
    },
    [bridge, intl, key, openSidePane, platform, selectSurface, services, target],
  );
  return { open, surfaces, selectSurface, closeSelection };
}
