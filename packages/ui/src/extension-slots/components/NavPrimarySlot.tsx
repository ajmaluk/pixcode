import { memo } from "react";
import { TID_NAV_PRIMARY_ITEM } from "@pixcode/shared/test-ids";
import { Button } from "@/components/ui/button.js";
import { ControlHintTooltip } from "@/ControlHintTooltip.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { useNavPrimarySlot } from "@/extension-slots/adapters/useNavPrimarySlot.js";
import { resolveExtensionIcon } from "@/extension-slots/components/extensionIcons.js";
import type { NavPrimarySlotProps } from "@/extension-slots/contract.js";

/** "99+" is displayed when no reading exceeds it. */
const NAV_BADGE_DISPLAY_MAX = 99;

/**
 * nav.primary slot: After the "Plug-in Market" in the main navigation on the left, one plug-in is listed (docs/plugins/extension-host.md §16.4).
 * The style is the same as the built-in navigation row (ghost, lg, full row width), but it is not selected: click to open it in the right panel, and the main view is still a conversation.
 * When the extension process has been stopped, the view entry has "Stopped" and "Reload" (the hover description is "Extension has stopped"), click to reload;
 * MCP App entries are not affected.
 * There is content only when the desktop native Host provides the extended facade; Web and mobile remote control do not render.
 */
export const NavPrimarySlot = memo(function NavPrimarySlot(props: NavPrimarySlotProps) {
  const { intl } = usePixCodeIntl();
  const model = useNavPrimarySlot(props);
  if (!model || model.items.length === 0) return null;
  // The navigation line is very narrow: only the short labels "Stopped" and "Reloading" are placed in the line to fit the title; the complete "Expansion has been stopped" is in the hover description.
  const stoppedTag = intl.formatMessage({ id: "extensions.nav.stopped" });
  const stoppedLabel = intl.formatMessage({ id: "extensions.launcher.stopped" });
  const reloadLabel = intl.formatMessage({ id: "extensions.launcher.reload" });
  return (
    <>
      {model.items.map((item) => {
        const Icon = resolveExtensionIcon(item.icon);
        const hint = item.hostStopped ? `${stoppedLabel} · ${reloadLabel}` : item.tooltip;
        // Unread mark (§18.1 H11): The number uses the same small label as "stopped", and "dot" uses the unread point of the task list.
        const badge = item.hostStopped ? undefined : item.badge;
        const badgeLabel =
          badge === undefined
            ? null
            : badge === "dot"
              ? intl.formatMessage({ id: "extensions.nav.badge.dot" })
              : intl.formatMessage({ id: "extensions.nav.badge.count" }, { count: badge });
        const accessibleName = item.hostStopped
          ? `${item.label} · ${hint}`
          : badgeLabel
            ? `${item.label} · ${badgeLabel}`
            : item.label;
        const button = (
          <Button
            key={item.itemId}
            type="button"
            variant="ghost"
            size="lg"
            className="w-full justify-start gap-2"
            data-testid={TID_NAV_PRIMARY_ITEM}
            data-extension-item={item.itemId}
            data-extension-target={item.target.kind}
            data-extension-host-stopped={item.hostStopped ? "true" : "false"}
            data-extension-badge={badge === undefined ? "" : String(badge)}
            aria-label={accessibleName}
            onClick={() => model.open(item)}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1 truncate text-left">{item.label}</span>
            {badge === "dot" ? (
              <span aria-hidden className="size-[7px] shrink-0 rounded-full bg-icon-blue" />
            ) : badge !== undefined ? (
              <span
                aria-hidden
                className="inline-flex h-4 shrink-0 items-center rounded-sm bg-tag px-1 text-ui-xs font-medium tabular-nums"
              >
                {badge > NAV_BADGE_DISPLAY_MAX ? `${NAV_BADGE_DISPLAY_MAX}+` : badge}
              </span>
            ) : null}
            {item.hostStopped ? (
              <>
                <span className="inline-flex h-4 shrink-0 items-center rounded-sm bg-tag px-1 text-ui-xs font-medium">
                  {stoppedTag}
                </span>
                <span className="shrink-0 text-ui-sm text-foreground-subtle">{reloadLabel}</span>
              </>
            ) : null}
          </Button>
        );
        return hint ? (
          <ControlHintTooltip key={item.itemId} title={hint} side="right">
            {button}
          </ControlHintTooltip>
        ) : (
          button
        );
      })}
    </>
  );
});
