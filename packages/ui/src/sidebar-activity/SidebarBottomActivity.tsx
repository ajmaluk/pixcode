import { MarketingBanner } from "@/components/marketing-touch/MarketingTouchProvider.js";
import { useMarketingBannerVisible } from "@/components/marketing-touch/useMarketingBannerVisible.js";
import { GlobalNoticeSurface } from "@/global-notice/GlobalNoticeSurface.js";
import type { GlobalNoticeStore } from "@/global-notice/globalNoticeStore.js";

/**
 * The arbitration layer of the activity sharing slot in the lower left corner: the only place in the entire UI that relies on both marketing reach and global notification systems.
 * In this way, this coupling is converged to a single point, and the two feature modules are kept from importing each other (without creating circular dependencies).
 *
 * Pure read-only projection, does not hold any state: when the token banner is visible, it occupies the slot exclusively and covers it; after the banner disappears/is closed
 * Only the highspeed sharing card is displayed in the same slot. Priority: Get token banner > highspeed global notification.
 * When neither is visible, GlobalNoticeSurface returns null and the slot does not generate redundant DOM.
 */
export function SidebarBottomActivity({
  noticeStore,
}: {
  noticeStore?: GlobalNoticeStore | null;
} = {}) {
  const bannerVisible = useMarketingBannerVisible();
  if (bannerVisible) return <MarketingBanner />;
  // When not injected, the default browserGlobalNoticeStore of GlobalNoticeSurface is used.
  return <GlobalNoticeSurface store={noticeStore ?? undefined} />;
}
