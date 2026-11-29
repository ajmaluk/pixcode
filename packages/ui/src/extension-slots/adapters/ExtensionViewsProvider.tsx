import { useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import { usePixCodeStore } from "@/store/StoreProvider.js";
import {
  OpenExtensionLogsContext,
  OpenExtensionViewContext,
} from "@/extension-slots/adapters/extensionViewsContext.js";
import {
  useExtensionSlotsState,
  useExtensionViewsService,
  useExtensionsService,
} from "@/extension-slots/adapters/useExtensionSlots.js";
import { useExtensionGrantRequests } from "@/extension-slots/adapters/useExtensionGrants.js";
import { selectStaticViews } from "@/extension-slots/domain/slotSelectors.js";
import type { NotificationsShowResult } from "@pixcode/shared/extension-host";
import type {
  ExtensionViewSidePaneTab,
  OpenExtensionLogs,
  OpenExtensionView,
  StartExtensionDraft,
} from "@/extension-slots/contract.js";

/**
 * Open the entrance to the extension view (docs/plugins/extension-host.md §8). The owner of the sidebar label is the panel state of the App layer.
 * Here we only translate "open a view" into an extension-view tag and give it to it:
 * - The view entry of the "Extension" section of the startup page is called by useOpenExtensionView().
 * - Ability views.open: Window Host asks Renderer to open it via the event of IExtensionViewsService, and a receipt will be received after opening.
 * The product has only one sidebar, and the labels are all opened in the sidebar of the current workspace; the scope of the view instance follows the current target of the sidebar.
 * View declarations come from the Window Host's static tables (§16.1).
 * Also reports App Environment (Interface Language, §16.11): Language is only read in Renderer, extended via capabilities env.*.
 * It also provides an entrance to open the extension log tag (§16.8): the "Extension Log" line of the startup page is called by useOpenExtensionLogs().
 * The ability workbench.startDraft (§18.1 H2) also comes here through the event of IExtensionViewsService and is handed over to the App layer
 * onStartDraft (Root's new task), receipt after taking over.
 * The ability grants.request (§18.1 H12) goes here through the event of IExtensionGrantsService, and the authorization dialog box pops up and the receipt is received.
 * The ability notifications.show (§18.1 H8) goes here via the event of IExtensionViewsService: check the system notification switch on the settings page,
 * Prefix the title with the plug-in name and pass it to Main via preload; when the notification is clicked, the view declared by the plug-in is opened.
 */
export function ExtensionViewsProvider({
  onOpenTab,
  onOpenLogs,
  onStartDraft,
  children,
}: {
  onOpenTab: (tab: ExtensionViewSidePaneTab) => void;
  onOpenLogs: OpenExtensionLogs;
  onStartDraft: StartExtensionDraft;
  children: ReactNode;
}) {
  const service = useExtensionsService();
  const viewsService = useExtensionViewsService();
  const { intl, locale } = usePixCodeIntl();
  const platform = useOptionalPlatform();
  const notificationEnabled = usePixCodeStore((state) => state.notificationEnabled);
  const notificationEnabledRef = useRef(notificationEnabled);
  notificationEnabledRef.current = notificationEnabled;
  const intlRef = useRef(intl);
  intlRef.current = intl;
  const table = useExtensionSlotsState(service, (state) => state.table);
  const views = useMemo(() => selectStaticViews(table), [table]);
  const viewsRef = useRef(views);
  viewsRef.current = views;
  const onOpenTabRef = useRef(onOpenTab);
  onOpenTabRef.current = onOpenTab;
  // The subscription is only re-established with the service; the callback reads the latest one (the callback of the App layer changes with the read-only status, etc.).
  const onStartDraftRef = useRef(onStartDraft);
  onStartDraftRef.current = onStartDraft;
  useExtensionGrantRequests();

  // Stable entry: read the latest snapshot and callback, and do not rebuild subscriptions due to snapshot changes.
  const openView = useCallback<OpenExtensionView>((viewId) => {
    const view = viewsRef.current.find((candidate) => candidate.id === viewId);
    if (!view) return false;
    onOpenTabRef.current({
      id: `extension-view:${view.id}`,
      type: "extension-view",
      viewId: view.id,
      title: view.title,
      ...(view.icon ? { icon: view.icon } : {}),
      ...(view.scope === "app" ? { appScoped: true as const } : {}),
    });
    return true;
  }, []);

  // Reported when the language changes; also reported again when the service is changed (Window Host reconnected).
  useEffect(() => {
    if (!service) return;
    logger.lifecycle.info("[extension-slots] env report", { locale });
    void service.reportEnv({ locale }).catch((error: unknown) => {
      logger.lifecycle.warn("[extension-slots] env report failed", {
        message: error instanceof Error ? error.message : String(error),
      });
    });
  }, [locale, service]);

  useEffect(() => {
    if (!viewsService) return;
    const subscription = viewsService.onDynamicViewOpenRequests(undefined)((request) => {
      const ok = openView(request.viewId);
      logger.lifecycle.info("[extension-slots] views.open", {
        viewId: request.viewId,
        scope: request.scope.kind,
        ok,
      });
      void viewsService
        .ackViewOpen({
          requestId: request.requestId,
          ok,
          ...(ok ? {} : { error: `view is not available: ${request.viewId}` }),
        })
        .catch((error: unknown) => {
          logger.lifecycle.warn("[extension-slots] views.open ack failed", {
            message: error instanceof Error ? error.message : String(error),
          });
        });
    });
    return () => subscription.dispose();
  }, [openView, viewsService]);

  useEffect(() => {
    if (!viewsService) return;
    const subscription = viewsService.onDynamicDraftRequests(undefined)((request) => {
      let ok = false;
      try {
        ok = onStartDraftRef.current({
          text: request.text,
          ...(request.workspace ? { workspace: request.workspace } : {}),
        });
      } catch (error) {
        logger.lifecycle.warn("[extension-slots] workbench.startDraft failed", {
          pluginId: request.pluginId,
          message: error instanceof Error ? error.message : String(error),
        });
      }
      // Don't remember the words themselves, just the length.
      logger.lifecycle.info("[extension-slots] workbench.startDraft", {
        pluginId: request.pluginId,
        chars: request.text.length,
        workspace: request.workspace ? "explicit" : "current",
        ok,
      });
      void viewsService
        .ackDraftRequest({
          requestId: request.requestId,
          ok,
          ...(ok ? {} : { error: "this window cannot start a draft now" }),
        })
        .catch((error: unknown) => {
          logger.lifecycle.warn("[extension-slots] workbench.startDraft ack failed", {
            message: error instanceof Error ? error.message : String(error),
          });
        });
    });
    return () => subscription.dispose();
  }, [viewsService]);

  // notifications.show (§18.1 H8): Window Host has checked the gear level, details page switch and limit; check the setting page switch here, and then hand it to Main.
  useEffect(() => {
    if (!viewsService) return;
    const subscription = viewsService.onDynamicNotificationRequests(undefined)((request) => {
      const ack = (result: NotificationsShowResult) => {
        // Ignore the title and text.
        logger.lifecycle.info("[extension-slots] notifications.show", {
          pluginId: request.pluginId,
          shown: result.shown,
          reason: result.reason ?? null,
        });
        void viewsService
          .ackNotificationRequest({ requestId: request.requestId, result })
          .catch((error: unknown) => {
            logger.lifecycle.warn("[extension-slots] notifications.show ack failed", {
              message: error instanceof Error ? error.message : String(error),
            });
          });
      };
      if (!notificationEnabledRef.current) {
        ack({ shown: false, reason: "disabled" });
        return;
      }
      const show = platform?.showExtensionNotification;
      if (!show) {
        ack({ shown: false, reason: "unsupported" });
        return;
      }
      const title = intlRef.current.formatMessage(
        { id: "extensions.notifications.title" },
        { plugin: request.pluginName, title: request.title },
      );
      void show({
        pluginId: request.pluginId,
        title,
        body: request.body,
        ...(request.viewId ? { viewId: request.viewId } : {}),
      }).then(ack, (error: unknown) => {
        logger.lifecycle.warn("[extension-slots] notifications.show failed", {
          pluginId: request.pluginId,
          name: error instanceof Error ? error.name : typeof error,
        });
        ack({ shown: false, reason: "unsupported" });
      });
    });
    return () => subscription.dispose();
  }, [platform, viewsService]);

  // Clicked on the extension notification: Only the views belonging to this plug-in in the static table will be opened (the Main window is focused).
  useEffect(() => {
    if (!platform?.onExtensionNotificationClick) return;
    return platform.onExtensionNotificationClick((click) => {
      const view = click.viewId
        ? viewsRef.current.find((candidate) => candidate.id === click.viewId)
        : undefined;
      const opened = Boolean(view && view.pluginId === click.pluginId && openView(view.id));
      logger.lifecycle.info("[extension-slots] notification click", {
        pluginId: click.pluginId,
        view: Boolean(click.viewId),
        opened,
      });
    });
  }, [openView, platform]);

  return (
    <OpenExtensionViewContext.Provider value={service ? openView : null}>
      <OpenExtensionLogsContext.Provider value={service ? onOpenLogs : null}>
        {children}
      </OpenExtensionLogsContext.Provider>
    </OpenExtensionViewContext.Provider>
  );
}
