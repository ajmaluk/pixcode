import { useState } from "react";
import { AppWindow } from "lucide-react";
import { cn } from "@/components/lib/utils.js";

/** The file menu shares system application icons; missing images and loading failures cannot cause blank icons to appear in different entries. */
export function FileApplicationIcon({
  applicationId,
  iconDataUrl,
  className,
}: {
  applicationId: string;
  iconDataUrl?: string;
  className?: string;
}) {
  const source = iconDataUrl?.trim();
  const iconKey = `${applicationId}\u0000${source ?? ""}`;
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const classes = cn("size-4 shrink-0", className);
  // Menu lines will be reused with file switching; failures are recorded by application and source, and the failures of the previous app cannot be brought to the new app.
  return source && failedKey !== iconKey ? (
    <img
      key={iconKey}
      alt=""
      aria-hidden="true"
      className={cn(classes, "object-contain")}
      data-slot="file-application-icon"
      onError={() => setFailedKey(iconKey)}
      src={source}
    />
  ) : (
    <AppWindow
      aria-hidden="true"
      className={cn(classes, "text-foreground-subtle")}
      data-slot="file-application-icon-fallback"
    />
  );
}
