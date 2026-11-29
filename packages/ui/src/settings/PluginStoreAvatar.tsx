import type { ReactNode } from "react";
import { PluginIcon } from "@/components/PluginIcon.js";
import type { StorePluginItem } from "@/settings/pluginStoreListing.js";

/**
 * Store entry avatar: listing.icon (https only) takes precedence, downgraded to when loading fails or is missing
 * `bg-surface` is a neutral Blocks icon in a rounded square container to avoid excessive decorative colors produced by imageless plug-ins.
 * And it is consistent with the outer shape of the real icon to prevent the circular/square visual jump when the image fails to load.
 * The icon resource of the design draft is only the graphic itself, and the outer semantic container is responsible for the theme background; for the entire picture
 * dark:invert will invert brand colors such as Android green, so the original color of the resource is retained here.
 */
export function PluginStoreAvatar({
  item,
  className,
  iconClassName,
  fallbackIcon,
}: {
  item: Pick<StorePluginItem, "name" | "listing"> & Partial<Pick<StorePluginItem, "id">>;
  className?: string;
  iconClassName?: string;
  fallbackIcon?: ReactNode;
}) {
  return (
    <PluginIcon
      src={item.listing?.icon}
      pluginId={item.id}
      className={className}
      iconClassName={iconClassName}
      fallbackIcon={fallbackIcon}
    />
  );
}
