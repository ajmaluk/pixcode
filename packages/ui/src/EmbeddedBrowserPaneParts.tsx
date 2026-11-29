import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from "react";
import {
  Bug,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  ExternalLink,
  FileDown,
  ImageDown,
  Globe,
  LoaderCircle,
  MonitorSmartphone,
  MousePointerClick,
  RefreshCw,
  SlidersHorizontal,
  TriangleAlertIcon,
  X,
} from "lucide-react";
import {
  TID_BROWSER_ADDRESS_INPUT,
  TID_BROWSER_BACK_BUTTON,
  TID_BROWSER_DEVTOOLS_BUTTON,
  TID_BROWSER_ELEMENT_PICKER_BUTTON,
  TID_BROWSER_EXPORT_PDF_ITEM,
  TID_BROWSER_EXPORT_PNG_ITEM,
  TID_BROWSER_SITE_SETTINGS_ITEM,
  TID_BROWSER_FORWARD_BUTTON,
  TID_BROWSER_LOAD_ERROR,
  TID_BROWSER_LOAD_ERROR_CERT_HINT,
  TID_BROWSER_MORE_BUTTON,
  TID_BROWSER_OPEN_EXTERNAL_ITEM,
  TID_BROWSER_REFRESH_BUTTON,
  TID_BROWSER_RESPONSIVE_BUTTON,
  TID_BROWSER_RECENT_VISITS,
} from "@pixcode/shared/test-ids";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import type { BrowserVisitRecord } from "@/store/browserRecentVisitsStore.js";
import { ControlHintTooltip } from "@/ControlHintTooltip.js";
import { Button } from "@/components/ui/button.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.js";
import { Input } from "@/components/ui/input.js";
import {
  isDefaultBrowserOpenableUrl,
  type BrowserGuestFailure,
  type BrowserState,
} from "@/embeddedBrowserHelpers.js";
import { runUserAction } from "@/lib/userActionTelemetry.js";

export function BrowserToolbar({
  addressValue,
  browserState,
  permissionControl,
  formatMessage,
  onAddressChange,
  onGoBack,
  onGoForward,
  onOpenExternal,
  onOpenDevTools,
  onPickElement,
  onReload,
  onToggleResponsiveMode,
  onSubmit,
  isElementPickerActive,
  isResponsiveMode,
  canExport = false,
  isExporting = false,
  onExportPdf,
  onExportPng,
  onOpenSiteSettings,
}: {
  addressValue: string;
  browserState: BrowserState;
  /** The site settings entrance on the left side of the address bar; it is hidden but not uninstalled when focusing on editing the URL. */
  permissionControl?: ReactNode;
  formatMessage: (descriptor: { id: string }) => string;
  onAddressChange: (value: string) => void;
  onGoBack: () => void;
  onGoForward: () => void;
  onOpenExternal: () => void;
  onOpenDevTools: () => void;
  onPickElement: () => void;
  onReload: () => void;
  onToggleResponsiveMode: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  isElementPickerActive: boolean;
  isResponsiveMode: boolean;
  /** Available conditions for exporting PNG/PDF; these two items will not appear in the menu when no export callback is provided. */
  canExport?: boolean;
  isExporting?: boolean;
  onExportPdf?: () => void;
  onExportPng?: () => void;
  /**
   * Site settings (same callback as permissionControl). The address bar in the narrow panel hides permissionControl.
   * At this time, the same entrance is provided by the "More" menu; there is a wide panel address bar, and the menu is not repeated. This item is not available when not passing.
   */
  onOpenSiteSettings?: () => void;
}) {
  const addressBarRef = useRef<HTMLDivElement>(null);
  const isAddressCompact = useIsAddressBarCompact(addressBarRef);
  return (
    <form
      onSubmit={(event) =>
        runUserAction({
          input: { featureId: "workbench.browser", action: "navigate", trigger: "keyboard" },
          operation: () => onSubmit(event),
          completed: { resultSource: "optimistic_projection" },
          failureStage: "browser_navigate",
        })
      }
      className="flex items-center h-12 px-3 gap-2"
    >
      <BrowserIconButton
        icon={<ChevronLeft className="h-4 w-4" />}
        title={formatMessage({ id: "browser.back" })}
        disabled={!browserState.canGoBack}
        dataTestId={TID_BROWSER_BACK_BUTTON}
        onClick={onGoBack}
      />
      <BrowserIconButton
        icon={<ChevronRight className="h-4 w-4" />}
        title={formatMessage({ id: "browser.forward" })}
        disabled={!browserState.canGoForward}
        dataTestId={TID_BROWSER_FORWARD_BUTTON}
        onClick={onGoForward}
      />
      <BrowserIconButton
        icon={<RefreshCw className={`h-4 w-4 ${browserState.isLoading ? "animate-spin" : ""}`} />}
        title={formatMessage({ id: "browser.reload" })}
        disabled={!browserState.isReady}
        dataTestId={TID_BROWSER_REFRESH_BUTTON}
        onClick={onReload}
      />
      {/*
        Bugfix (existing problem, BU-E2E-023 narrow panel assertion): Fixed input box px-14 (total 112px left and right) display URL in the center when out of focus,
        The width of the border-box input box cannot be smaller than the inner margin; when the right panel is very narrow (such as Windows 1280 screen 150% scaling, the panel is about 260px)
        The outer layer is pressed to about 20px, and the input box is still ~114px. It overflows and covers the three buttons of Free Size/Select Element/More and cannot be clicked.
        Determine the padding according to the width of the address bar itself (container query): use px-14 to center when it is wide enough, use small padding when it is narrow and hide the site settings entrance.
        The input box no longer overflows the outer layer; the hidden site settings entry is provided by the "More" menu instead (useIsAddressBarCompact).
      */}
      <div
        ref={addressBarRef}
        className="group/browser-address @container/browser-address relative min-w-0 flex-1"
        data-testid="browser-address-bar"
      >
        <Input
          type="text"
          value={addressValue}
          data-testid={TID_BROWSER_ADDRESS_INPUT}
          size="sm"
          className="h-8 min-w-0 rounded-full px-2 text-left @min-[9rem]/browser-address:px-3 @min-[9rem]/browser-address:not-focus:px-14 @min-[9rem]/browser-address:not-focus:text-center"
          onChange={(event) => onAddressChange(event.target.value)}
          placeholder={formatMessage({ id: "browser.addressPlaceholder" })}
          spellCheck={false}
        />
        {/* Hide the entry but do not uninstall it when editing the URL to avoid mistaking the hidden icon for closing the permission application. */}
        <div className="absolute top-1/2 left-0.5 -translate-y-1/2 group-has-[input:focus]/browser-address:hidden @max-[9rem]/browser-address:hidden">
          {permissionControl}
        </div>
      </div>
      <BrowserIconButton
        icon={<MonitorSmartphone className="h-4 w-4" />}
        title={formatMessage({
          id: isResponsiveMode ? "browser.responsive.exit" : "browser.responsive.enter",
        })}
        disabled={false}
        dataTestId={TID_BROWSER_RESPONSIVE_BUTTON}
        onClick={onToggleResponsiveMode}
        active={isResponsiveMode}
        pressed={isResponsiveMode}
      />
      <BrowserIconButton
        icon={<MousePointerClick className="h-4 w-4" />}
        title={formatMessage({
          id: isElementPickerActive
            ? "browser.elementPicker.cancel"
            : "browser.elementPicker.start",
        })}
        disabled={!browserState.isReady}
        dataTestId={TID_BROWSER_ELEMENT_PICKER_BUTTON}
        onClick={onPickElement}
        active={isElementPickerActive}
        pressed={isElementPickerActive}
      />
      <BrowserToolbarMoreMenu
        canOpenExternal={
          browserState.isReady && isDefaultBrowserOpenableUrl(browserState.currentUrl)
        }
        canOpenDevTools={browserState.isReady}
        formatMessage={formatMessage}
        onOpenExternal={onOpenExternal}
        onOpenDevTools={onOpenDevTools}
        canExport={canExport && !isExporting}
        onExportPdf={onExportPdf}
        onExportPng={onExportPng}
        onOpenSiteSettings={isAddressCompact ? onOpenSiteSettings : undefined}
      />
    </form>
  );
}

/**
 * True when the address bar is narrow enough to hide the site settings entry. The threshold is the same value as the container query `@min-[9rem]/browser-address` on the address bar:
 * The menu content is rendered in the portal and is out of reach of the container query, so the width of the address bar is used to determine the menu items.
 */
const ADDRESS_BAR_COMPACT_REM = 9;

function useIsAddressBarCompact(ref: RefObject<HTMLDivElement | null>): boolean {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const rootFontSize = () =>
      Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const update = () =>
      setCompact(element.getBoundingClientRect().width < ADDRESS_BAR_COMPACT_REM * rootFontSize());
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return compact;
}

function BrowserToolbarMoreMenu({
  canExport,
  canOpenDevTools,
  canOpenExternal,
  formatMessage,
  onExportPdf,
  onExportPng,
  onOpenDevTools,
  onOpenExternal,
  onOpenSiteSettings,
}: {
  onOpenSiteSettings?: () => void;
  canExport: boolean;
  canOpenDevTools: boolean;
  canOpenExternal: boolean;
  formatMessage: (descriptor: { id: string }) => string;
  onExportPdf?: () => void;
  onExportPng?: () => void;
  onOpenDevTools: () => void;
  onOpenExternal: () => void;
}) {
  const moreLabel = formatMessage({ id: "browser.more" });
  return (
    <DropdownMenu>
      <ControlHintTooltip title={moreLabel}>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            size="icon-md"
            variant="ghost"
            aria-label={moreLabel}
            data-testid={TID_BROWSER_MORE_BUTTON}
          >
            <Ellipsis className="size-4" />
          </Button>
        </DropdownMenuTrigger>
      </ControlHintTooltip>
      {/*
        Bugfix: Clicking "More" immediately after selecting a menu item cannot open it (Windows 1x BU-E2E-023 menu item cannot be found when exporting PDF).
        When closing, the content must play the exit animation for 100ms before unloading. During this period, the DismissableLayer of the old menu is still monitoring "click outside";
        The point trigger first opens the new menu, and then is closed on the spot by the old layer as a point outside. If you do not play the exit animation when closing and uninstall immediately, there will be no window.
        The data-closed:animate-out in the kit and the class cn here will not be duplicated and are ranked at the back, so you need to add ! to suppress them.
      */}
      <DropdownMenuContent align="end" className="w-52 data-closed:animate-none!">
        <DropdownMenuItem
          data-testid={TID_BROWSER_OPEN_EXTERNAL_ITEM}
          disabled={!canOpenExternal}
          onSelect={onOpenExternal}
        >
          <ExternalLink className="size-4" />
          <span>{formatMessage({ id: "browser.openExternal" })}</span>
        </DropdownMenuItem>
        {onExportPng ? (
          <DropdownMenuItem
            data-testid={TID_BROWSER_EXPORT_PNG_ITEM}
            disabled={!canExport}
            onSelect={onExportPng}
          >
            <ImageDown className="size-4" />
            <span>{formatMessage({ id: "browser.export.png" })}</span>
          </DropdownMenuItem>
        ) : null}
        {onExportPdf ? (
          <DropdownMenuItem
            data-testid={TID_BROWSER_EXPORT_PDF_ITEM}
            disabled={!canExport}
            onSelect={onExportPdf}
          >
            <FileDown className="size-4" />
            <span>{formatMessage({ id: "browser.export.pdf" })}</span>
          </DropdownMenuItem>
        ) : null}
        {onOpenSiteSettings ? (
          <DropdownMenuItem
            data-testid={TID_BROWSER_SITE_SETTINGS_ITEM}
            onSelect={onOpenSiteSettings}
          >
            <SlidersHorizontal className="size-4" />
            <span>{formatMessage({ id: "browser.permission.settings" })}</span>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          data-testid={TID_BROWSER_DEVTOOLS_BUTTON}
          disabled={!canOpenDevTools}
          onSelect={onOpenDevTools}
        >
          <Bug className="size-4" />
          <span>{formatMessage({ id: "browser.devtools" })}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function BrowserEmptyState({
  browserState,
  formatMessage,
  isGuestStarting = !browserState.isReady,
  visits = [],
  onOpenRecentVisit,
  onRemoveRecentVisit,
}: {
  browserState: BrowserState;
  formatMessage: (descriptor: { id: string }) => string;
  isGuestStarting?: boolean;
  visits?: BrowserVisitRecord[];
  onOpenRecentVisit?: (url: string) => void;
  onRemoveRecentVisit?: (url: string) => void;
}) {
  if (visits.length > 0 && onOpenRecentVisit && !isGuestStarting) {
    return (
      <BrowserRecentVisits
        formatMessage={formatMessage}
        onOpen={onOpenRecentVisit}
        onRemove={onRemoveRecentVisit}
        visits={visits}
      />
    );
  }

  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center bg-background px-6">
      <div className="flex max-w-sm flex-col pb-10 items-center text-center">
        {isGuestStarting ? (
          <LoaderCircle className="mb-6 size-16 animate-spin text-foreground opacity-30" />
        ) : (
          <Globe className="mb-6 size-16 text-foreground opacity-30" />
        )}
        <h3 className="text-ui-base font-medium text-foreground">
          {formatMessage({ id: "browser.title" })}
        </h3>
        <p className="mt-2 text-ui-base text-foreground-subtle">
          {formatMessage({ id: "browser.empty" })}
        </p>
      </div>
    </div>
  );
}

function BrowserRecentVisits({
  formatMessage,
  onOpen,
  onRemove,
  visits,
}: {
  formatMessage: (descriptor: { id: string }) => string;
  onOpen: (url: string) => void;
  onRemove?: (url: string) => void;
  visits: BrowserVisitRecord[];
}) {
  const { locale } = usePixCodeIntl();
  const timeFormatter = useMemo(
    () => new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" }),
    [locale],
  );
  return (
    <section
      aria-label={formatMessage({ id: "browser.recentVisits.title" })}
      data-testid={TID_BROWSER_RECENT_VISITS}
      className="absolute inset-0 z-10 overflow-y-auto bg-background px-4 py-5 sm:px-6"
    >
      <div
        data-testid="browser-recent-visits-content"
        className="absolute top-[40%] left-1/2 max-h-[calc(80%_-_40px)] w-[calc(100%_-_32px)] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto sm:w-[calc(100%_-_48px)]"
      >
        <h2 className="mb-3 text-center text-ui-base font-medium text-foreground">
          {formatMessage({ id: "browser.recentVisits.title" })}
        </h2>
        <ul className="divide-y divide-border">
          {visits.map((visit) => (
            <li key={visit.url} className="flex min-w-0 items-center gap-1">
              <button
                type="button"
                data-browser-recent-url={visit.url}
                title={visit.url}
                onClick={() => onOpen(visit.url)}
                className="flex min-w-0 flex-1 items-center gap-3 px-2 py-3 text-left hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand"
              >
                {visit.faviconUrl ? (
                  <img
                    alt=""
                    src={visit.faviconUrl}
                    className="size-5 shrink-0 rounded-sm object-contain"
                    onError={(event) => {
                      event.currentTarget.hidden = true;
                    }}
                  />
                ) : (
                  <Globe aria-hidden="true" className="size-5 shrink-0 text-foreground-subtle" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center justify-between gap-3">
                    <span className="truncate text-ui-base font-medium text-foreground">
                      {visit.title || visit.url}
                    </span>
                    <time
                      dateTime={new Date(visit.lastVisitedAt).toISOString()}
                      className="shrink-0 text-ui-xs text-foreground-subtle"
                    >
                      {timeFormatter.format(visit.lastVisitedAt)}
                    </time>
                  </span>
                  <span className="block truncate text-ui-sm text-foreground-subtle">
                    {visit.url}
                  </span>
                </span>
              </button>
              {onRemove ? (
                <ControlHintTooltip title={formatMessage({ id: "browser.recentVisits.remove" })}>
                  <Button
                    type="button"
                    size="icon-md"
                    variant="ghost"
                    aria-label={formatMessage({ id: "browser.recentVisits.remove" })}
                    data-browser-recent-remove-url={visit.url}
                    className="mr-1 text-foreground-subtle"
                    onClick={() => onRemove(visit.url)}
                  >
                    <X aria-hidden="true" className="size-4" />
                  </Button>
                </ControlHintTooltip>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/**
 * A readable error state when the page fails to load.
 *
 * Electron's `<webview>` does not have Chrome's safe interstitial, and the rejected navigation only falls to an empty page
 * chrome-error page; in the past, errorMessage was only written to the state without rendering the consumer, and the empty state was turned off at the same time.
 * Users end up seeing only solid black. If the certificate type fails, additional release guidance will be given to avoid users being confused.
 */
export function BrowserLoadErrorState({
  errorMessage,
  formatMessage,
  isCertificateError,
  onRetry,
}: {
  errorMessage: string;
  formatMessage: (descriptor: { id: string }, values?: Record<string, number | string>) => string;
  isCertificateError: boolean;
  onRetry: () => void;
}) {
  return (
    <div
      data-testid={TID_BROWSER_LOAD_ERROR}
      className="absolute inset-0 z-10 flex items-center justify-center bg-background px-6"
    >
      <div className="flex max-w-sm flex-col items-center pb-10 text-center">
        <TriangleAlertIcon className="mb-6 size-16 text-warning opacity-60" />
        <h3 className="text-ui-base font-medium text-foreground">
          {formatMessage({
            id: isCertificateError ? "browser.loadError.certTitle" : "browser.loadError.title",
          })}
        </h3>
        <p className="mt-2 font-mono text-ui-sm break-all text-foreground-subtlest">
          {errorMessage}
        </p>
        {isCertificateError ? (
          <p
            data-testid={TID_BROWSER_LOAD_ERROR_CERT_HINT}
            className="mt-3 text-ui-base text-foreground-subtle"
          >
            {formatMessage({ id: "browser.loadError.certHint" })}
          </p>
        ) : null}
        <Button type="button" variant="outline" className="mt-6" onClick={onRetry}>
          <RefreshCw className="size-4" />
          {formatMessage({ id: "browser.loadError.retry" })}
        </Button>
      </div>
    </div>
  );
}

/** When the guest fails to start, the host takes over the screen; automatic rebuilding will form a failure loop, so only explicit retries are provided. */
export function BrowserGuestFailureState({
  formatMessage,
  guestFailure,
  onRetry,
}: {
  formatMessage: (descriptor: { id: string }, values?: Record<string, number | string>) => string;
  guestFailure: BrowserGuestFailure;
  onRetry: () => void;
}) {
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center bg-background px-6">
      <div className="flex max-w-sm flex-col items-center pb-10 text-center">
        <TriangleAlertIcon className="mb-6 size-16 text-warning opacity-60" />
        <h3 className="text-ui-base font-medium text-foreground">
          {formatMessage({ id: "browser.guestFailed.title" })}
        </h3>
        <p className="mt-2 text-ui-base text-foreground-subtle">
          {formatMessage({ id: "browser.guestFailed.description" })}
        </p>
        <p className="mt-2 font-mono text-ui-sm text-foreground-subtlest">
          {formatMessage(
            { id: "browser.guestFailed.detail" },
            { exitCode: guestFailure.exitCode, reason: guestFailure.reason },
          )}
        </p>
        <Button type="button" variant="outline" className="mt-6" onClick={onRetry}>
          <RefreshCw className="size-4" />
          {formatMessage({ id: "browser.guestFailed.retry" })}
        </Button>
      </div>
    </div>
  );
}

function BrowserIconButton({
  dataTestId,
  disabled,
  icon,
  onClick,
  title,
  active = false,
  pressed,
}: {
  dataTestId: string;
  disabled: boolean;
  icon: ReactNode;
  onClick: () => void;
  title: string;
  active?: boolean;
  pressed?: boolean;
}) {
  return (
    <ControlHintTooltip title={title}>
      <Button
        type="button"
        size="icon-md"
        variant="ghost"
        // The gray selected state is difficult to distinguish from normal hovering; the two mode switches use the same theme blue and are retained during hovering.
        className={
          active ? "bg-accent text-icon-blue hover:bg-accent hover:text-icon-blue" : undefined
        }
        aria-label={title}
        aria-pressed={pressed}
        data-testid={dataTestId}
        disabled={disabled}
        onClick={onClick}
      >
        {icon}
      </Button>
    </ControlHintTooltip>
  );
}
