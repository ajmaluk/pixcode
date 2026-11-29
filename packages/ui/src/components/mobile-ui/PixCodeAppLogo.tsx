import type { PixCodeAppLogoProps } from "@/components/mobile-ui/contract.js";
import { cn } from "@/components/lib/utils.js";
import appLogoUrl from "@/assets/provider-icons/logo-pixcode.svg";

/**
 * Desktop title-bar app logo (rounded square with P mark, own background, works in light and dark themes).
 * Decorative image: callers provide readable brand text beside it so screen readers do not repeat it.
 */
export function PixCodeAppLogo({ className }: PixCodeAppLogoProps) {
  return (
    <img
      src={appLogoUrl}
      alt=""
      aria-hidden="true"
      draggable={false}
      // Stable test/E2E hook: the bundler may inline the SVG as a data URL, so do not assert on the file name.
      data-app-logo="pixcode"
      className={cn("shrink-0 select-none object-contain", className)}
    />
  );
}
