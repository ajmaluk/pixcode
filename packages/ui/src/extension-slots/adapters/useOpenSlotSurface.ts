import { useCallback, useRef } from "react";
import { isRemoteWorkspaceIdentity } from "@pixcode/shared";
import { toast } from "@/components/ui/toast.js";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import { useOptionalServices } from "@/hooks/useServices.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import {
  documentViewerInstance,
  resolvePluginUiSurfaceTitle,
  useOpenPluginUi,
  usePluginUiPaneTarget,
  type DraftPluginUiOpenRequest,
} from "@/plugin-ui/index.js";
import type { NavPrimarySlotProps, SlotSurfaceTarget } from "@/extension-slots/contract.js";

/**
 * The slot's surface target: Opens the plug-in's MCP App page (docs/plugins/extension-host.md §16.3).
 * The page should be hung on the session. If there is a session in the focus pane (the draft is a warm-up session), it will be opened in it; if there is no session, it will be left to the Shell.
 * handleOpenDraftPluginUi: Advanced root draft, the draft's SessionPane is opened after the warm-up session is ready.
 * The same set of primitives (listSurfaces, documentViewerInstance, title parsing, prompt copywriting) used in the plug-in market opening interface are used.
 * There is only one more branch here, "use it directly if there is a session in the focus pane".
 */
export function useOpenSlotSurface(
  shell: NavPrimarySlotProps,
): (target: SlotSurfaceTarget) => void {
  const platform = useOptionalPlatform();
  const bridge = useOptionalServices()?.pluginUiBridgeService;
  const openPluginUi = useOpenPluginUi();
  const { intl, locale } = usePixCodeIntl();
  const paneTarget = usePluginUiPaneTarget({
    workspacePath: shell.workspacePath,
    workspaceIdentity: shell.workspaceIdentity,
    remoteSessionId: shell.workspaceRemoteSessionId,
    sessionId: shell.sessionId,
  });
  // Read the latest value when clicked: The open entry remains stable and is not rebuilt as the pane or session changes.
  const latestRef = useRef({ shell, platform, bridge, openPluginUi, intl, locale, paneTarget });
  latestRef.current = { shell, platform, bridge, openPluginUi, intl, locale, paneTarget };

  return useCallback((target: SlotSurfaceTarget) => {
    const current = latestRef.current;
    // The moment you click determines the path: the focus pane of the session, or the root draft. The pane is not mounted until you return to the main conversation view.
    // The warm-up session is registered accordingly. You cannot wait for listSurfaces to return before making a judgment, otherwise the same click will change the path.
    const sessionId = current.openPluginUi ? current.paneTarget.sessionId : null;
    const scope = sessionId
      ? current.paneTarget
      : {
          workspacePath: current.shell.workspacePath,
          workspaceIdentity: current.shell.workspaceIdentity,
          remoteSessionId: current.shell.workspaceRemoteSessionId,
        };
    const remote =
      Boolean(scope.remoteSessionId) || isRemoteWorkspaceIdentity(scope.workspaceIdentity ?? "");
    const message = (id: string) => current.intl.formatMessage({ id });
    if (!current.platform?.pluginSandbox || !current.bridge || remote) {
      logger.lifecycle.info("[extension-slots] open surface unsupported", {
        itemId: target.itemId,
        remote,
      });
      toast(message("settings.plugins.store.ui.unsupported"));
      return;
    }
    const onOpenDraftUi = current.shell.onOpenDraftUi;
    if (!sessionId && !onOpenDraftUi) {
      toast(message("settings.plugins.store.ui.needsSession"));
      return;
    }
    const bridge = current.bridge;
    const openPluginUi = current.openPluginUi;
    void (async () => {
      try {
        const surfaces = await bridge.listSurfaces({
          workspacePath: scope.workspacePath,
          ...(scope.workspaceIdentity ? { workspaceIdentity: scope.workspaceIdentity } : {}),
        });
        const surface = surfaces.find(
          (item) => item.pluginId === target.pluginId && item.id === target.surfaceId,
        );
        if (!surface) {
          logger.lifecycle.warn("[extension-slots] open surface unavailable", {
            itemId: target.itemId,
            surfaceId: target.surfaceId,
          });
          toast(message("settings.plugins.store.ui.unavailable"));
          return;
        }
        const request: DraftPluginUiOpenRequest = {
          workspacePath: scope.workspacePath,
          ...(scope.workspaceIdentity ? { workspaceIdentity: scope.workspaceIdentity } : {}),
          remoteSessionId: null,
          pluginId: surface.pluginId,
          surfaceId: surface.id,
          serverName: surface.server,
          resourceUri: surface.resourceUri,
          ...documentViewerInstance(surface.resourceUri),
          title: resolvePluginUiSurfaceTitle(surface.title, latestRef.current.locale),
        };
        logger.lifecycle.info("[extension-slots] open surface", {
          itemId: target.itemId,
          surfaceId: surface.id,
          path: sessionId ? "session" : "draft",
          sessionId,
        });
        if (sessionId && openPluginUi) openPluginUi({ ...request, parentSessionId: sessionId });
        else onOpenDraftUi?.(request);
      } catch (error) {
        logger.lifecycle.warn("[extension-slots] open surface failed", {
          itemId: target.itemId,
          message: error instanceof Error ? error.message : String(error),
        });
        toast(error instanceof Error ? error.message : String(error), { variant: "warning" });
      }
    })();
  }, []);
}
