import { useContext, useSyncExternalStore } from "react";
import { isMarketingBannerRenderable } from "@/components/marketing-touch/marketingTouchController.js";
import { MarketingTouchContext } from "@/components/marketing-touch/MarketingTouchProvider.js";

// When the controller is absent, noop subscription is used, and the snapshot is always false, which is consistent with the null-safe writing method of GlobalNoticeSurface.
const subscribeNoop = () => () => {};

/**
 * The arbitration layer (SidebarBottomActivity) uses it to read-only subscribe to whether the token banner in the lower left corner is visible;
 * The judgment source is still controller.store, and this hook does not hold any state.
 */
export function useMarketingBannerVisible(): boolean {
  const controller = useContext(MarketingTouchContext);
  return useSyncExternalStore(
    controller ? controller.store.subscribe : subscribeNoop,
    () => (controller ? isMarketingBannerRenderable(controller.store.getState().banner) : false),
    () => false,
  );
}
