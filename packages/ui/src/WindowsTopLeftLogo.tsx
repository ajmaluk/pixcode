import { cn } from "@/components/lib/utils.js";
import { PixCodeStartupLogoBadge } from "@/root/RootStartupLoading.js";

export function WindowsTopLeftLogo({
  className,
  imageClassName,
}: {
  className?: string;
  imageClassName?: string;
}) {
  return (
    <div
      className={cn(
        // The logo base and external space are unified to 20px, and the original center point (27px / 29px) is retained.
        "absolute left-1 top-1 mt-px ml-px z-20 flex h-12 items-center px-3 [app-region:drag]",
        className,
      )}
    >
      <span
        role="img"
        aria-label="PixCode"
        data-testid="settings-logo"
        className={cn(
          "pointer-events-none flex size-5 items-center justify-center select-none",
          imageClassName,
        )}
      >
        <PixCodeStartupLogoBadge size="titlebar" animated={false} />
      </span>
    </div>
  );
}
