import {
  Crown,
  Download,
  LoaderCircle,
  MoreHorizontal,
  Power,
  ShieldAlert,
  ShieldCheck,
  TriangleAlert,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button.js";
import { Switch } from "@/components/ui/switch.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.js";
import { ControlHintTooltip } from "@/ControlHintTooltip.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { PluginStoreAvatar } from "@/settings/PluginStoreAvatar.js";
import {
  canUpdatePluginItem,
  isItemBusy,
  isStoreItemInstallBlocked,
  isUiPluginItem,
  resolveItemDescription,
  resolveItemDisplayName,
  type StorePluginItem,
} from "@/settings/pluginStoreListing.js";
import { runUserAction } from "@/lib/userActionTelemetry.js";

/** Common action set for store items: list cards and detail pages share the same set of callbacks and ongoing status determination. */
export interface PluginStoreActions {
  onOpenDetail: (pluginId: string) => void;
  onOpenUi?: (item: StorePluginItem) => void;
  /** Install or restore (for restorable built-in plug-ins, go to restoreBuiltin, for the rest, go to install). */
  onInstall: (item: StorePluginItem) => void;
  onUninstall: (pluginId: string) => void;
  onSetEnabled?: (pluginId: string, enabled: boolean) => void;
  /** Remove the explicit configuration of the current Workspace scope and make it fall back to User. */
  onResetConfig?: (pluginId: string) => void;
  onUpdate: (pluginId: string) => void;
  /** Directory plugins declared by trust project `plugins.dirs`; only available in the "Project" view of the settings page. */
  onTrustWorkspacePlugin?: (pluginId: string) => void;
  activeOperations: ReadonlyArray<{ id: string }>;
  togglingPluginId: string | null;
}

/**
 * The project directory plugin is not trusted by the local user (docs/plugins/workspace-plugin-dir-trust.md).
 * This type of plug-in is forcibly deactivated by the Agent: the switch is locked to off, the enable menu and the UI are not provided, and can only be "trusted" first.
 */
export function isWorkspaceTrustPending(item: Pick<StorePluginItem, "info"> | null | undefined) {
  return item?.info?.workspaceTrust?.state === "pending";
}

export function PluginStoreTrustPendingBadge({ item }: { item: StorePluginItem }) {
  const { intl } = usePixCodeIntl();
  if (!isWorkspaceTrustPending(item)) return null;
  const label = intl.formatMessage({ id: "settings.plugins.workspaceTrust.pending" });
  return (
    <ControlHintTooltip
      title={intl.formatMessage({ id: "settings.plugins.workspaceTrust.pendingHint" })}
    >
      <span
        data-testid="plugin-settings-trust-pending"
        data-plugin-id={item.id}
        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-warning-surface px-1.5 py-0.5 text-ui-sm leading-none whitespace-nowrap text-warning-surface-foreground"
        aria-label={label}
      >
        <ShieldAlert className="size-3" aria-hidden="true" />
        {label}
      </span>
    </ControlHintTooltip>
  );
}

export function PluginStoreTrustButton({
  item,
  actions,
  size = "sm",
}: {
  item: StorePluginItem;
  actions: PluginStoreActions;
  size?: "sm" | "default" | "lg";
}) {
  const { intl } = usePixCodeIntl();
  if (!isWorkspaceTrustPending(item) || !actions.onTrustWorkspacePlugin) return null;
  const trusting = actions.togglingPluginId === item.id;
  return (
    <Button
      type="button"
      data-testid="plugin-settings-trust"
      data-plugin-id={item.id}
      variant="secondary"
      size={size}
      className="rounded-full"
      disabled={isItemBusy(item, actions)}
      aria-busy={trusting}
      onClick={(event) => {
        event.stopPropagation();
        actions.onTrustWorkspacePlugin?.(item.id);
      }}
    >
      {trusting ? (
        <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
      ) : (
        <ShieldCheck className="size-3.5" aria-hidden="true" />
      )}
      {intl.formatMessage({ id: "settings.plugins.workspaceTrust.trust" })}
    </Button>
  );
}

/**
 * Paid plan tip: When a catalog entry declares `listing.requiresPaidPlan`, display the gradient logo to the right of the title.
 * What is expressed is the usage condition of "it requires a paid package to be useful", not "the plug-in is a paid product" - no access control is installed.
 * The store card shares the same gradient logo as the detail page title.
 * The logo uses short copy, and the complete conditions are expressed by Tooltip and aria-label; when fields are missing, the entire label is not rendered.
 * The hover prompt goes to ControlHintTooltip (Root Provider's delayDuration=0, pops up immediately),
 * Do not use native title - the latter has about 1s system delay.
 */
export function PluginStorePaidPlanBadge({
  item,
}: {
  item: Pick<StorePluginItem, "id" | "listing">;
}) {
  const { intl } = usePixCodeIntl();
  if (!item.listing?.requiresPaidPlan) return null;
  const label = intl.formatMessage({ id: "settings.plugins.store.requiresPaidPlan" });
  const badgeLabel = intl.formatMessage({ id: "settings.plugins.store.paidPlanBadge" });
  return (
    <ControlHintTooltip title={label}>
      <span
        data-testid="plugin-store-paid-plan-badge"
        data-plugin-id={item.id}
        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--color-plugin-paid-plan-badge)] px-1.5 py-0.5 text-ui-sm leading-none whitespace-nowrap text-[var(--color-plugin-paid-plan-badge-foreground)]"
        aria-label={label}
      >
        <Crown className="size-3" aria-hidden="true" />
        {badgeLabel}
      </span>
    </ControlHintTooltip>
  );
}

/** "..." menu of installed items: enable/disable, update (when there is an update), uninstall. Cards are shared with detail pages. */
export function PluginStoreItemMenu({
  item,
  actions,
  triggerClassName,
  triggerVariant = "ghost",
  triggerSize = "icon-md",
  showEnabledAction = true,
}: {
  item: StorePluginItem;
  actions: PluginStoreActions;
  triggerClassName?: string;
  triggerVariant?: "ghost" | "outline";
  triggerSize?: "icon-md" | "icon-lg";
  showEnabledAction?: boolean;
}) {
  const { intl } = usePixCodeIntl();
  const enabled = item.info?.enabled ?? false;
  const busy = isItemBusy(item, actions);
  const canToggleEnabled =
    showEnabledAction &&
    Boolean(item.info && actions.onSetEnabled) &&
    !isWorkspaceTrustPending(item);
  // The dividing line should not follow the unconditional rendering of item.installed; when start/stop/update/restore configuration does not appear,
  // The only item left on the menu is "Uninstall", but there is an isolated horizontal line above it. The separator line only makes sense if there are other operations before uninstalling.
  const hasActionsBeforeUninstall = canToggleEnabled;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {/**
         * The original implementation repeatedly declared data-testid, causing TSX compilation error TS17001.
         * Just keep one test id.
         */}
        <Button
          type="button"
          data-testid="plugin-store-item-menu"
          data-plugin-id={item.id}
          variant={triggerVariant}
          size={triggerSize}
          className={triggerClassName}
          aria-label={intl.formatMessage({ id: "settings.plugins.store.menu.label" })}
          onClick={(event) => event.stopPropagation()}
        >
          {busy ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <MoreHorizontal className="size-4" aria-hidden="true" />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
        {canToggleEnabled ? (
          <DropdownMenuItem
            data-testid="plugin-store-menu-enabled"
            data-plugin-id={item.id}
            disabled={busy}
            onSelect={() => actions.onSetEnabled?.(item.id, !enabled)}
          >
            <Power className="size-4" aria-hidden="true" />
            {enabled
              ? intl.formatMessage({ id: "settings.plugins.store.menu.disable" })
              : intl.formatMessage({ id: "settings.plugins.store.menu.enable" })}
          </DropdownMenuItem>
        ) : null}
        {item.installed ? (
          <>
            {hasActionsBeforeUninstall ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem
              data-testid="plugin-store-menu-uninstall"
              data-plugin-id={item.id}
              variant="destructive"
              disabled={busy}
              onSelect={() => actions.onUninstall(item.id)}
            >
              <Trash2 className="size-4" aria-hidden="true" />
              {intl.formatMessage({ id: "settings.plugins.detail.uninstall" })}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Install/restore capsule button (cards with uninstalled entries are shared with the main button of the details page). */
export function PluginStoreInstallButton({
  item,
  actions,
  size = "sm",
}: {
  item: StorePluginItem;
  actions: PluginStoreActions;
  size?: "sm" | "default" | "lg";
}) {
  const { intl } = usePixCodeIntl();
  // The latest version of the directory requires a higher plug-in API version (plugin-publishing.md §4.3): the same position is replaced by a prompt button that cannot be clicked.
  if (isStoreItemInstallBlocked(item)) {
    return (
      <Button
        type="button"
        data-testid="plugin-store-install"
        data-plugin-id={item.id}
        data-install-blocked="requires-update"
        variant="secondary"
        size={size}
        className="rounded-full"
        disabled
      >
        {intl.formatMessage({ id: "settings.plugins.store.extension.requiresUpdate" })}
      </Button>
    );
  }
  const installing =
    actions.activeOperations.some(
      (operation) => operation.id === `plugin:install:${item.name}@${item.marketplace}`,
    ) || actions.activeOperations.some((operation) => operation.id === `plugin:restore:${item.id}`);
  return (
    <Button
      type="button"
      data-testid="plugin-store-install"
      data-plugin-id={item.id}
      variant="secondary"
      size={size}
      className="rounded-full"
      disabled={installing}
      onClick={(event) => {
        event.stopPropagation();
        runUserAction({
          input: { featureId: "extension.plugin", action: "install", trigger: "button" },
          operation: () => actions.onInstall(item),
          completed: { resultSource: "optimistic_projection" },
          failureStage: "plugin_install",
        });
      }}
    >
      {installing ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> : null}
      {installing
        ? intl.formatMessage({ id: "settings.plugins.marketplace.installing" })
        : intl.formatMessage({ id: "settings.plugins.store.install" })}
    </Button>
  );
}

/** The "updatable" corner mark of installed items: the list/card title line directly marks which plug-in has been updated, and the judgment is shared with the details page entrance. */
export function PluginStoreUpdateBadge({
  item,
}: {
  item: Pick<StorePluginItem, "id" | "installedMeta" | "orphaned"> | null | undefined;
}) {
  const { intl } = usePixCodeIntl();
  if (!canUpdatePluginItem(item)) return null;
  const label = intl.formatMessage({ id: "settings.plugins.list.updateAvailable" });
  return (
    <span
      data-testid="plugin-store-update-badge"
      data-plugin-id={item?.id}
      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success-surface px-1.5 py-0.5 text-ui-sm leading-none whitespace-nowrap text-success-surface-foreground"
      aria-label={label}
    >
      <Download className="size-3" aria-hidden="true" />
      {label}
    </span>
  );
}

/** In-line "update" capsule: Installed and updateable entries trigger updates in place without entering the details page. */
export function PluginStoreUpdateButton({
  item,
  actions,
  size = "sm",
}: {
  item: StorePluginItem | null | undefined;
  actions: PluginStoreActions;
  size?: "sm" | "default" | "lg";
}) {
  const { intl } = usePixCodeIntl();
  if (!item || !canUpdatePluginItem(item)) return null;
  const updating = actions.activeOperations.some(
    (operation) => operation.id === `plugin:update:${item.id}`,
  );
  return (
    <Button
      type="button"
      data-testid="plugin-store-card-update"
      data-plugin-id={item.id}
      variant="secondary"
      size={size}
      className="rounded-full"
      // Judgment by plug-in is consistent with the installation button: when A is being installed, B can still submit updates, and the backend executes them serially in the order of submission.
      disabled={isItemBusy(item, actions)}
      onClick={(event) => {
        event.stopPropagation();
        actions.onUpdate(item.id);
      }}
    >
      {updating ? (
        <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
      ) : (
        <Download className="size-3.5" aria-hidden="true" />
      )}
      {intl.formatMessage({ id: "settings.plugins.detail.update" })}
    </Button>
  );
}

/** "Update All (N)" in the installed group header: Appears only when there are updateable plug-ins. The caliber is the same as the in-line update button. */
export function PluginUpdateAllButton({
  items,
  actions,
  pending,
  onUpdateAll,
}: {
  items: readonly StorePluginItem[];
  actions: PluginStoreActions;
  pending: boolean;
  onUpdateAll: (pluginIds: string[]) => void;
}) {
  const { intl } = usePixCodeIntl();
  const pluginIds = items.filter(canUpdatePluginItem).map((item) => item.id);
  if (pluginIds.length === 0) return null;
  const updating =
    pending ||
    actions.activeOperations.some((operation) => operation.id.startsWith("plugin:update:"));
  return (
    <Button
      type="button"
      data-testid="plugin-settings-update-all"
      variant="outline"
      disabled={updating}
      onClick={() => onUpdateAll(pluginIds)}
    >
      {updating ? (
        <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
      ) : (
        <Download className="size-3.5" aria-hidden="true" />
      )}
      {intl.formatMessage(
        { id: "settings.plugins.updateAll" },
        { count: String(pluginIds.length) },
      )}
    </Button>
  );
}

/**
 * Store card (double column grid cell): 40px avatar + title/tag + single line truncated description;
 * Tail action: Installed → Resident switch and hover uninstall menu, Not installed → Install. Click on the subject to enter the details page.
 */
export function PluginStoreCard({
  item,
  actions,
  locale,
  management = false,
}: {
  item: StorePluginItem;
  actions: PluginStoreActions;
  locale: string;
  management?: boolean;
}) {
  const { intl } = usePixCodeIntl();
  const displayName = resolveItemDisplayName(item, locale);
  const description = resolveItemDescription(item, locale);
  // Enter the details uniformly for the entire row of the card; to open the UI, just click the "Open" button provided in the market on the right side of the session.
  const open = () => actions.onOpenDetail(item.id);
  return (
    <div
      role="button"
      tabIndex={0}
      data-testid="plugin-store-card"
      data-plugin-id={item.id}
      className="group/card flex min-w-0 cursor-pointer items-center gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-input-border-focused"
      onClick={open}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          open();
        }
      }}
    >
      <PluginStoreAvatar item={item} className="size-10" />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="min-w-0 truncate text-ui-base font-medium leading-5 text-foreground">
            {displayName}
          </span>
          <PluginStorePaidPlanBadge item={item} />
          <PluginStoreUpdateBadge item={item} />
          <PluginStoreTrustPendingBadge item={item} />
        </div>
        {item.orphaned ? (
          <div
            data-testid="plugin-store-source-degraded"
            data-plugin-id={item.id}
            className="mt-0.5 flex items-center gap-1 truncate text-ui-sm text-warning"
          >
            <TriangleAlert className="size-3 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {intl.formatMessage({ id: "settings.plugins.store.sourceMissing" })}
            </span>
          </div>
        ) : null}
        <div className="mt-0.5 min-h-5 truncate text-ui-caption leading-5 text-foreground-subtle">
          {description}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {item.installed ? (
          <>
            <PluginStoreTrustButton item={item} actions={actions} size="default" />
            <PluginStoreOpenUiButton item={item} actions={actions} size="default" />
            <PluginStoreUpdateButton item={item} actions={actions} size="default" />
            {item.info?.packageStatus !== "missing" ? (
              <PluginStoreItemMenu
                item={item}
                actions={actions}
                showEnabledAction={false}
                triggerClassName="text-foreground-subtle opacity-0 group-hover/card:opacity-100 group-focus-within/card:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100"
              />
            ) : null}
            {/* The loading prompt during start and stop is only handled by the "..." menu button (isItemBusy contains togglingPluginId).
                There was another independent LoaderCircle here. When the switch was clicked, the card was hover/focus-within and the menu button was visible.
                Two spinners appear side by side in the same state. The switch itself remains disabled + aria-busy. */}
            {item.info && actions.onSetEnabled ? (
              <Switch
                className="after:-inset-x-2"
                data-testid={
                  management ? "plugin-settings-enabled-switch" : "plugin-store-enabled-switch"
                }
                data-plugin-id={item.id}
                checked={item.info.enabled}
                // When the agent is to be trusted, the agent has been forcibly deactivated, and the switch only says "will not run" and cannot be operated.
                disabled={isItemBusy(item, actions) || isWorkspaceTrustPending(item)}
                aria-busy={actions.togglingPluginId === item.id}
                aria-label={intl.formatMessage(
                  {
                    id: item.info.enabled
                      ? "settings.plugins.toggle.disable"
                      : "settings.plugins.toggle.enable",
                  },
                  { plugin: displayName },
                )}
                onClick={(event) => event.stopPropagation()}
                onCheckedChange={(enabled) => actions.onSetEnabled?.(item.id, enabled)}
              />
            ) : null}
          </>
        ) : (
          <PluginStoreInstallButton item={item} actions={actions} size="default" />
        )}
      </div>
    </div>
  );
}

export function PluginStoreOpenUiButton({
  item,
  actions,
  size = "sm",
}: {
  item: StorePluginItem;
  actions: PluginStoreActions;
  size?: "sm" | "default" | "lg";
}) {
  const { intl } = usePixCodeIntl();
  if (
    !item.installed ||
    !isUiPluginItem(item) ||
    !actions.onOpenUi ||
    isWorkspaceTrustPending(item)
  )
    return null;
  return (
    <Button
      type="button"
      size={size}
      variant="secondary"
      data-testid="plugin-store-open-ui"
      data-plugin-id={item.id}
      disabled={isItemBusy(item, actions)}
      onClick={(event) => {
        event.stopPropagation();
        actions.onOpenUi?.(item);
      }}
    >
      {intl.formatMessage({
        id:
          (item.info?.enabled ?? item.installedMeta?.enabled)
            ? "settings.plugins.store.ui.open"
            : "settings.plugins.store.menu.enable",
      })}
    </Button>
  );
}
