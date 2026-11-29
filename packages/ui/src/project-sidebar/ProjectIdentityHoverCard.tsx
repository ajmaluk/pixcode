import { useEffect, useRef, useState, type ReactElement, type PointerEvent } from "react";
import { HoverCard as HoverCardPrimitive } from "radix-ui";
import { ChevronRight, Settings } from "lucide-react";
import { Anchor, createPopperScope } from "@radix-ui/react-popper";
import { sourceServerConnectionStateSchema } from "@pixcode/shared";
import type { RemoteProjectHost } from "@/project-sidebar/contract.js";
import { remoteHostLabel } from "@/project-sidebar/RemoteHostSection.js";
import { RemoteConnectionProgressSection } from "@/project-sidebar/RemoteConnectionProgressSection.js";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card.js";
import { cn } from "@/components/lib/utils.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import {
  formatRemoteProjectConnectionAddress,
  resolveRemoteConnectionPresentation,
} from "@/lib/remoteConnectionPresentation.js";

const useHoverCardScope = HoverCardPrimitive.createHoverCardScope();
const usePopperScope = createPopperScope();

/**
 * Project model migration has missed details; the project entrance can only read the project and its optional host. It will be closed after hovering and the click lock status will not be saved.
 * The device to be processed only provides access to positioning settings, and the actual processing is still completed by the device card on the settings page.
 */
export function ProjectIdentityHoverCard({
  host,
  title,
  deviceName,
  paths,
  connectionError,
  anchorToMenu = false,
  contentClassName,
  onOpenDeviceSettings,
  children,
}: {
  host?: RemoteProjectHost;
  title: string;
  deviceName?: string;
  paths: readonly string[];
  /** Project lines have been merged with connection errors for old workspace errors; default read Host projection. */
  connectionError?: string;
  anchorToMenu?: boolean;
  contentClassName?: string;
  onOpenDeviceSettings?: () => void;
  children: ReactElement;
}) {
  const { intl } = usePixCodeIntl();
  const scope = useHoverCardScope(undefined);
  const popperScope = usePopperScope(scope.__scopeHoverCard);
  const trigger = useRef<HTMLAnchorElement>(null);
  // Fixed offset will also include non-existent scroll bars; let the locator directly read the outer edge of the menu, and still determine the vertical position based on the row height.
  const menuAnchor = useRef({
    get contextElement() {
      return trigger.current ?? undefined;
    },
    getBoundingClientRect() {
      const row = trigger.current;
      if (!row) return new DOMRect();
      const bounds = row.getBoundingClientRect();
      const menu = row.closest('[role="menu"]')?.getBoundingClientRect();
      return menu ? new DOMRect(menu.left, bounds.top, menu.width, bounds.height) : bounds;
    },
  });
  const [open, setOpen] = useState(false);
  const details = useRef<HTMLDivElement>(null);
  const openTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const overDetails = useRef(false);
  const changeOpen = (next: boolean) => {
    clearTimeout(openTimer.current);
    setOpen(next);
  };
  const scheduleOpen = () => {
    // When the pointer enters the menu, focus will be triggered at the same time; only one open task is retained to prevent the old task from opening the floating layer again after leaving.
    clearTimeout(openTimer.current);
    openTimer.current = setTimeout(() => setOpen(true), 300);
  };
  const leave = (event: PointerEvent<HTMLElement>) => {
    event.preventDefault();
    const next = event.relatedTarget;
    if (
      next instanceof Node &&
      (trigger.current?.contains(next) || details.current?.contains(next))
    )
      return;
    changeOpen(false);
  };
  useEffect(() => {
    // When the Host disappears or is replaced, the old floating layer is cancelled, and the old display state cannot be restored after the device reappears.
    clearTimeout(openTimer.current);
    setOpen(false);
    overDetails.current = false;
    return () => clearTimeout(openTimer.current);
  }, [host?.id]);
  const msg = (id: string) => intl.formatMessage({ id });
  // The old details are based on the existence of Host, and ordinary projects cannot view the directory; Host only determines remote additional information.
  const error = connectionError ?? host?.lastConnectionError;
  const presentation = host
    ? resolveRemoteConnectionPresentation({
        state:
          sourceServerConnectionStateSchema.safeParse(host.lastConnectionStatus).data ??
          host.connectionStatus,
        // Reason for repair: When upgradeTarget is missing, the operation name is fixed to "Update Remote", which is inconsistent with the device card on the settings page.
        upgradeTarget: host.upgradeTarget,
        projectError: error,
      })
    : undefined;
  return (
    <HoverCard {...scope} open={open} onOpenChange={changeOpen}>
      <HoverCardTrigger
        {...scope}
        ref={trigger}
        asChild
        onPointerEnter={(event) => {
          event.preventDefault();
          if (event.pointerType !== "touch") scheduleOpen();
        }}
        onPointerLeave={leave}
        onFocus={(event) => {
          event.preventDefault();
          // Touch screen clicks will also focus; only keyboard focus will open details to avoid leaving a hover floating layer after clicking.
          if (event.target.matches(":focus-visible")) scheduleOpen();
        }}
        onBlur={(event) => {
          event.preventDefault();
          // When the menu moves out of the item, the focus will be returned to the container. This is not leaving the details; the closing is left to the pointer removal process.
          // At the same time, Radix is ​​prevented from being closed out of focus by default, otherwise the mouse will still be closed by the focus recovery of the menu after entering the details.
          const menu = event.currentTarget.closest('[role="menu"]');
          if (menu && event.relatedTarget === menu) return;
          // Clicking on the detail text defocuses the button but does not give it new focus; retains selection and copying while still within the detail.
          if (event.relatedTarget || !overDetails.current) changeOpen(false);
        }}
      >
        {children}
      </HoverCardTrigger>
      {anchorToMenu && open ? <Anchor {...popperScope} virtualRef={menuAnchor} /> : null}
      <HoverCardContent
        {...scope}
        ref={details}
        data-testid={host ? "remote-identity-details" : "project-identity-details"}
        role="tooltip"
        side="right"
        align="start"
        onPointerEnter={(event) => {
          event.preventDefault();
          overDetails.current = true;
          clearTimeout(openTimer.current);
        }}
        onPointerLeave={(event) => {
          overDetails.current = false;
          leave(event);
        }}
        // When there is insufficient space on the left and right sides of a narrow screen, the fixed width will overflow; line wrapping and scrolling are based on the actual available space of the locator.
        className={cn(
          "w-80 max-w-(--radix-hover-card-content-available-width) rounded-xl p-0 text-ui-sm data-closed:hidden data-closed:animate-none before:absolute before:inset-y-0 before:w-1 data-[side=right]:before:-left-1 data-[side=left]:before:-right-1",
          contentClassName,
        )}
      >
        {/* The 4px gap is connected by a transparent hit area, the scroll is placed on the inner layer, and the move-in copy no longer relies on the closing delay. */}
        <div className="@container/project-details max-h-(--radix-hover-card-content-available-height) overflow-y-auto p-3">
          <div className="flex min-w-0 items-center gap-3 border-b border-border pb-3">
            <strong className="min-w-0 flex-1 break-words font-medium">{title}</strong>
            {/* Reason for repair: The general copy of pending was once displayed as "needs to be processed", and it was not clear whether to update, install or confirm the identity; use a short status consistent with the project line instead. */}
            {presentation ? (
              <span className={presentation.foreground}>
                {intl.formatMessage(
                  { id: presentation.shortMessageId },
                  presentation.recovery?.values,
                )}
              </span>
            ) : null}
          </div>
          {host && presentation ? (
            <RemoteConnectionProgressSection
              host={host}
              status={presentation.status}
              error={error}
            />
          ) : null}
          {/* When the available space next to the menu is very narrow, horizontal labels will squeeze the paths into one line; instead, they will be arranged up and down. */}
          <dl className="mt-3 grid grid-cols-1 gap-x-3 gap-y-2 @min-[16rem]/project-details:grid-cols-[auto_minmax(0,1fr)]">
            {/* The title already displays the project name, and only the directory and remote connection information are retained in the text to avoid duplication. */}
            {host ? (
              <>
                <dt className="text-remote-foreground-muted">
                  {msg("workspaceSidebar.projectDevice")}
                </dt>
                <dd className="break-words">{deviceName || remoteHostLabel(host)}</dd>
                <dt className="text-remote-foreground-muted">
                  {msg("workspaceSidebar.projectLine")}
                </dt>
                <dd>{msg(`remote.kind.${host.kind}`)}</dd>
                <dt className="text-remote-foreground-muted">
                  {msg("settings.source.connectionAddress")}
                </dt>
                <dd className="break-all font-mono">
                  {host.target ? formatRemoteProjectConnectionAddress(host.target) : "—"}
                </dd>
              </>
            ) : null}
            <dt className="text-remote-foreground-muted">{msg("workspaceSidebar.projectPath")}</dt>
            <dd className="min-w-0 break-all font-mono">
              {paths.length ? paths.map((path) => <div key={path}>{path}</div>) : "—"}
            </dd>
          </dl>
          {presentation?.status === "pending" && onOpenDeviceSettings ? (
            <button
              type="button"
              data-testid="remote-identity-device-settings"
              className={cn(
                "mt-3 flex w-full items-center gap-1.5 border-t border-border pt-3 text-left hover:underline",
                presentation.foreground,
              )}
              onClick={() => {
                setOpen(false);
                onOpenDeviceSettings();
              }}
            >
              <Settings aria-hidden="true" className="size-3.5" />
              <span className="min-w-0 flex-1 break-words">
                {msg(presentation.actionMessageId)}
              </span>
              <ChevronRight aria-hidden="true" className="size-3.5" />
            </button>
          ) : null}
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}
