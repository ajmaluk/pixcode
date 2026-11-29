import { useState } from "react";
import { Settings, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button.js";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";

/**
 * Site settings entry on the left side of the address bar (spec: docs/browser-use/2026-10-08-embedded-browser-permission-governance-spec.md
 * "Site Permissions Settings Tab"). It is always the slider icon and does not change with permission requests; click to pop up the site information bubble.
 * The only operation is "Permission Settings" to enter the independent settings tab. When the URL is focused and edited, this entry is hidden from the address bar.
 * No pending permission requests will be settled.
 */
export function BrowserSiteSettingsEntry({
  origin,
  onOpenSettings,
}: {
  origin: string;
  onOpenSettings?: (origin: string) => void;
}) {
  const { intl } = usePixCodeIntl();
  const t = (id: string) => intl.formatMessage({ id: `browser.permission.${id}` });
  // Reason for the bug: The pop-up window content is rendered in the body portal, and the trigger is in the TabsContent of the browser tab.
  // Click "Permission Settings" and set the label activation and browser tab quilt display:none(forceMount not uninstalled),
  // If the pop-up window content is still there (including the 100ms exit animation window period), the floating anchor point will be hidden along with the trigger size.
  // Return to zero, and the afterimage collapses to the upper left corner of the window. Therefore, the open is controlled here, and the content is directly unloaded when closed (exit without playing
  // animation) to ensure that the pop-up window disappears and the label switching is completed in the same frame.
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-md"
          className="rounded-full"
          aria-label={t("siteInfo")}
          title={t("siteInfo")}
          data-testid="browser-permission-trigger"
        >
          <SlidersHorizontal />
        </Button>
      </PopoverTrigger>
      {open ? (
        <PopoverContent
          align="start"
          collisionPadding={12}
          className="w-80 max-w-[calc(100vw-24px)] gap-4 p-4"
          data-testid="browser-permission-popover"
        >
          <div
            className="min-w-0 flex-1 text-ui-lg font-medium break-words"
            data-testid="browser-permission-origin"
          >
            {origin}
          </div>
          <Button
            type="button"
            variant="ghost"
            className="justify-start"
            disabled={!onOpenSettings}
            data-testid="browser-permission-open-settings"
            onClick={() => {
              setOpen(false);
              onOpenSettings?.(origin);
            }}
          >
            <Settings className="size-4" />
            {t("settings")}
          </Button>
        </PopoverContent>
      ) : null}
    </Popover>
  );
}
