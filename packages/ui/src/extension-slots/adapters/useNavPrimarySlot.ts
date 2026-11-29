import { useCallback, useMemo } from "react";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import { useOpenExtensionView } from "@/extension-slots/adapters/extensionViewsContext.js";
import {
  useExtensionSlotsState,
  useExtensionsService,
  useReloadExtensions,
} from "@/extension-slots/adapters/useExtensionSlots.js";
import { useOpenSlotSurface } from "@/extension-slots/adapters/useOpenSlotSurface.js";
import {
  selectNavPrimaryItems,
  sortNavPrimaryItems,
} from "@/extension-slots/domain/slotSelectors.js";
import type {
  NavPrimaryItem,
  NavPrimarySlotModel,
  NavPrimarySlotProps,
} from "@/extension-slots/contract.js";

/**
 * Rendering model of nav.primary (docs/plugins/extension-host.md §16.4): null when there is no extension facade (Web, mobile phone remote control).
 * Click to open both on the right panel: view opens the extended view tab (the same entry as the startup page entry), and surface opens the MCP App page.
 * The right panel is only displayed in the conversation main view, so go back to the conversation first; this is not the new main view, and the items are not selected.
 * When the extension process has been stopped, the view item will be reloaded when clicked; the surface item will be opened as usual without going through the extension process.
 */
export function useNavPrimarySlot(props: NavPrimarySlotProps): NavPrimarySlotModel | null {
  const service = useExtensionsService();
  const { locale } = usePixCodeIntl();
  const { table, snapshot, status } = useExtensionSlotsState(service, (state) => ({
    table: state.table,
    snapshot: state.snapshot,
    status: state.status,
  }));
  const openView = useOpenExtensionView();
  const reload = useReloadExtensions();
  const openSurface = useOpenSlotSurface(props);
  const { onShowChat } = props;
  const items = useMemo(
    () => sortNavPrimaryItems(selectNavPrimaryItems({ table, snapshot, status }), locale),
    [locale, snapshot, status, table],
  );
  const open = useCallback(
    (item: NavPrimaryItem) => {
      // Clicking is a user operation and the frequency is low.
      logger.lifecycle.info("[extension-slots] nav.primary open", {
        itemId: item.itemId,
        target: item.target.kind,
        hostStopped: item.hostStopped,
      });
      if (item.hostStopped) {
        reload?.();
        return;
      }
      onShowChat?.();
      if (item.target.kind === "view") {
        if (!openView?.(item.target.id)) {
          logger.lifecycle.warn("[extension-slots] nav.primary view unavailable", {
            itemId: item.itemId,
            viewId: item.target.id,
          });
        }
        return;
      }
      openSurface({ itemId: item.itemId, pluginId: item.pluginId, surfaceId: item.target.id });
    },
    [onShowChat, openSurface, openView, reload],
  );
  return useMemo(() => (service ? { items, open } : null), [items, open, service]);
}
