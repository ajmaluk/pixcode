/* oxlint-disable eslint(max-lines) -- UnifiedBrowserView centrally maintains and stabilizes the navigation, events and guest life cycle of webview; the horizontal scroll chain has been sunk into independent hooks. */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type {
  BrowserViewScreenshotSurfacePreparePayload,
  EmbeddedBrowserViewportPreference,
} from "@pixcode/shared";
import { browserPreviewSourceUrl, EmbeddedBrowserWebviewChannels } from "@pixcode/shared";
import { cn } from "@/components/lib/utils.js";
import { usePlatform } from "@/hooks/usePlatform.js";
import { useWebElementPicker } from "@/hooks/useWebElementPicker.js";
import type { WebElementRect } from "@/lib/webElementContext.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import { BrowserSiteSettingsEntry } from "@/browser-use/BrowserSiteSettingsEntry.js";
import { BrowserToolbar } from "@/EmbeddedBrowserPaneParts.js";
import { useBrowserPageExport } from "@/browser-use/useBrowserPageExport.js";
import { captureBrowserElementScreenshot } from "@/browser-use/browserElementScreenshot.js";
import { BrowserDesignInspector } from "@/browser-use/BrowserDesignInspector.js";
import { BrowserDesignToolbar } from "@/browser-use/BrowserDesignToolbar.js";
import { useBrowserDesignMode } from "@/browser-use/useBrowserDesignMode.js";
import { useBrowserFileLiveReload } from "@/browser-use/useBrowserFileLiveReload.js";
import { useBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { EmbeddedBrowserPermissionPrompts } from "@/browser-use/EmbeddedBrowserPermissionPrompts.js";
import { BrowserViewportSurface } from "@/browser-use/BrowserViewportSurface.js";
import { BrowserViewportToolbar } from "@/browser-use/BrowserViewportToolbar.js";
import { useBrowserResizeOperationWarning } from "@/browser-use/useBrowserResizeOperationWarning.js";
import { useBrowserScreenshotSurfaceReady } from "@/browser-use/useBrowserScreenshotSurfaceReady.js";
import { useEmbeddedBrowserWheelChain } from "@/browser-use/useEmbeddedBrowserWheelChain.js";
import { useDesktopZoomFactor } from "@/browser-use/useDesktopZoomFactor.js";
import { useResponsiveBrowserViewportControl } from "@/browser-use/useResponsiveBrowserViewportControl.js";
import type { HumanBrowserViewportPreferenceChangeSource } from "@/browser-use/useResponsiveBrowserViewportControl.js";
import {
  getBrowserVisitScopeKey,
  isTrackableBrowserVisitUrl,
  recordBrowserVisit,
  removeBrowserRecentVisit,
  updateBrowserVisitMetadata,
  useBrowserRecentVisits,
} from "@/store/browserRecentVisitsStore.js";
import {
  DEFAULT_BROWSER_URL,
  INITIAL_BROWSER_STATE,
  displayBrowserUrl,
  isDefaultBrowserOpenableUrl,
  isRecoverableBrowserGuestExitReason,
  normalizeBrowserUrl,
  safeWebviewCall,
  type BrowserState,
} from "@/embeddedBrowserHelpers.js";

type PendingGuestNavigationCompletion = {
  resolve: () => void;
  url: string;
};

/**
 * UnifiedBrowserView - Unified browser view (`<webview>` + CDP-on-guest architecture).
 *
 * Web page pixels are directly rendered by the `<webview>` guest in the renderer (composited in the DOM and can be covered by the DOM floating layer.
 * Completely solve the problem of the native layer of WebContentsView blocking the menu). human navigates through main's local file access,
 * Forward and back/refresh/element picking directly call the webview method; the chrome state is driven by webview events.
 *
 * At the same time, the guest's webContentsId is reported to main (browserViewAttachGuest) during did-attach.
 * Let main install CDP (webContents.debugger) for the guest so that the agent can control the tab through the protocol.
 *
 * Chrome reuses the BrowserToolbar of EmbeddedBrowserPaneParts;
 * URL normalization/unmounted reuse of embeddedBrowserHelpers.
 */
export function UnifiedBrowserView({
  browserKey,
  onOpenPermissionSettings,
  isResidencyRestore = false,
  isVisible,
  isSelected = isVisible,
  isCurrentTask = isSelected,
  initialUrl,
  faviconUrl,
  navigationRequest,
  automaticRestoreUrl,
  onUrlChange,
  onPageMetadataChange,
  onNavigationRequestHandled,
  workspacePath,
  workspaceIdentity,
  workspaceKey,
  remoteSessionId,
  sessionId,
  residencyGeneration,
  browserUseOperationUntil,
  browserResizeBaselineVersion,
  screenshotSurfaceRequest,
  deferEmptyGuest = false,
  initialHumanViewportPreference,
  onHumanViewportPreferenceChange,
}: {
  /** Controlled view key (= tab.id / sessionId, used by the agent to locate the tab). */
  browserKey: string;
  /** Address bar site settings entrance: Open the permission settings tab of the site. */
  onOpenPermissionSettings?: (origin: string) => void;
  /** When the budget is restored, the bootstrap src is revoked immediately after the guest is created, and the first effective navigation is exclusive to main. */
  isResidencyRestore?: boolean;
  /** Whether pane is visible (activate + expand). When hidden, it will only be removed from the layout without uninstalling the webview, keeping the webpage and history. */
  isVisible: boolean;
  /** The tab strip selected state is orthogonal to the panel display state; it remains selected when folded. */
  isSelected?: boolean;
  /** The tab of the current task is used for the eviction tier of main. */
  isCurrentTask?: boolean;
  /** The initial/recovery URL to navigate to when mounting (human tab recovery state). */
  initialUrl?: string | null;
  /** tab shell current favicon; persisted with residency report. */
  faviconUrl?: string | null;
  /** External request to navigate the tab to a certain URL ({id, url}); post-consumption receipt onNavigationRequestHandled. */
  navigationRequest?: { id: string; url: string } | null;
  /** Auto-recovery URL for the main driver; skips access sorting only when matching its submission. */
  automaticRestoreUrl?: string | null;
  /** Postback of current URL changes (human tab URL persistence). */
  onUrlChange?: (url: string) => void;
  /** Page title/favicon change postback (driven tab label). */
  onPageMetadataChange?: (metadata: { title?: string; faviconUrl?: string | null }) => void;
  /** navigationRequest consumption receipt. */
  onNavigationRequestHandled?: (requestId: string) => void;
  /** The workspace path required for the element to choose to join the chat (pass in the human branch; do not pass in the agent branch). */
  workspacePath?: string;
  /** The workspace ID of the element selection context (passed in from the human branch). */
  workspaceIdentity?: string;
  /** Identity scope frozen when browser-use tab is created; takes precedence over current workspace ambient props when it exists. */
  workspaceKey?: string;
  remoteSessionId?: string;
  /** The conversation ownership that is frozen when the tab is created; must not be backfilled with the active task when dom-ready arrives. */
  sessionId?: string;
  residencyGeneration?: number;
  /** Operation deadline shared with tab mouse icon; only browser-use tab is passed in. */
  browserUseOperationUntil?: number;
  browserResizeBaselineVersion?: number;
  /** Temporarily maintain the real layout of the background guest before taking a screenshot; no active/focus semantics are changed. */
  screenshotSurfaceRequest?: BrowserViewScreenshotSurfacePreparePayload | null;
  /** human blank tab delays creation of guest; agent/browser-use must maintain creation period attach. */
  deferEmptyGuest?: boolean;
  /** Only the human Browser surface is passed in; Agent Browser Use must remain undefined. */
  initialHumanViewportPreference?: EmbeddedBrowserViewportPreference;
  /** Only accept active changes from human UI; Agent viewport event must not be called. */
  onHumanViewportPreferenceChange?: (
    preference: EmbeddedBrowserViewportPreference,
    source: HumanBrowserViewportPreferenceChangeSource,
  ) => void;
}): React.JSX.Element {
  const platform = usePlatform();
  const { intl } = usePixCodeIntl();
  const desktopZoomFactor = useDesktopZoomFactor();
  const effectiveWorkspaceKey = workspaceKey ?? (workspaceIdentity?.trim() || workspacePath);
  const recentVisitsScopeKey = getBrowserVisitScopeKey({
    workspaceKey: effectiveWorkspaceKey ?? "",
    ...(remoteSessionId ? { remoteSessionId } : {}),
    sessionId: sessionId ?? "",
  });
  const recentVisits = useBrowserRecentVisits(recentVisitsScopeKey);

  const [addressValue, setAddressValue] = useState("");
  const [browserState, setBrowserState] = useState<BrowserState>(INITIAL_BROWSER_STATE);
  const hasInitialNavigation = Boolean(initialUrl && initialUrl !== DEFAULT_BROWSER_URL);
  const [hasNavigated, setHasNavigated] = useState(hasInitialNavigation);
  const [webviewGeneration, setWebviewGeneration] = useState(0);
  const [webview, setWebview] = useState<ElectronWebviewTag | null>(null);
  // Permission bubble tab ownership filtering: read guest webContents id after attach/dom-ready;
  // If it cannot be read, it remains undefined (the component is processed according to "If the request lacks the attributed id, it will be rendered completely").
  const [permissionGuestWebContentsId, setPermissionGuestWebContentsId] = useState<
    number | undefined
  >(undefined);
  useEffect(() => {
    if (!webview || typeof webview.getWebContentsId !== "function") return;
    const id = safeWebviewCall(() => webview.getWebContentsId(), 0);
    setPermissionGuestWebContentsId(id > 0 ? id : undefined);
  }, [webview, browserState.isReady]);
  const [guestAttachRetryNonce, setGuestAttachRetryNonce] = useState(0);
  // Failure to restore cannot leave the "skip next submission" status, otherwise the user's first real visit will be missed.
  // Crash recovery only suppresses the automatic reloading of submitted pages and does not change the consumption timing of residency restore.
  const restoreVisitUrlRef = useRef<string | null>(
    isResidencyRestore && automaticRestoreUrl && isTrackableBrowserVisitUrl(automaticRestoreUrl)
      ? automaticRestoreUrl
      : null,
  );
  useEffect(() => {
    if (!isResidencyRestore) restoreVisitUrlRef.current = null;
  }, [isResidencyRestore]);
  useBrowserScreenshotSurfaceReady({
    request: screenshotSurfaceRequest ?? null,
    webview,
  });
  const shouldComposeSurface = Boolean(screenshotSurfaceRequest);
  const setGuestZoomFactor = useCallback((target: ElectronWebviewTag, targetZoomFactor: number) => {
    if (typeof target.setZoomFactor !== "function") return;
    safeWebviewCall(
      () => target.setZoomFactor(targetZoomFactor),
      undefined,
      (error) => {
        logger.debug("[browser-use] Skip zoom sync for unready webviews", {
          error: error instanceof Error ? error.message : String(error),
          targetZoomFactor,
        });
      },
    );
  }, []);
  const normalizeResponsiveGuestZoom = useCallback(() => {
    if (webview) setGuestZoomFactor(webview, 1);
  }, [setGuestZoomFactor, webview]);
  const {
    browserRegionRef,
    notifyBrowserViewportResize,
    prepareForAgentViewportChange,
    showResizeWarning,
  } = useBrowserResizeOperationWarning({
    browserKey,
    isVisible,
    operationUntil: browserUseOperationUntil,
    resizeBaselineVersion: browserResizeBaselineVersion,
  });
  const {
    isResponsiveMode,
    responsiveViewportSize,
    responsiveViewportZoom,
    setResponsiveViewportZoom,
    synchronizeInitialHumanViewport,
    toggleResponsiveMode,
    updateResponsiveViewportSize,
  } = useResponsiveBrowserViewportControl({
    browserKey,
    desktopZoomFactor,
    onAgentViewportChange: prepareForAgentViewportChange,
    onViewportSynchronized: normalizeResponsiveGuestZoom,
    onViewportResize: notifyBrowserViewportResize,
    initialHumanViewportPreference,
    onHumanViewportPreferenceChange,
    sessionId,
  });
  // What MediaRecorder records is the WebView surface actually synthesized in the renderer. If the user's Fit/50% is used
  // Preview, subsequent canvas can only enlarge the low-resolution source to the target size. Recording a lease thus derives a 100% surface,
  // Does not modify the user's free size, zoom selection, or persistent state; React will naturally restore the original preview after the request is released.
  const forceUnscaledSurface = screenshotSurfaceRequest?.surfaceScaleMode === "unscaled";
  // The fallback viewport of a normal background tab may be larger than the window; passing only Fit will not enable the layout.
  // The webview will never be ready after shrinking with the ready layer. The responsive layout of the requested size is uniformly derived during screenshots,
  // After release, the user mode and size are restored, preferences are not written, and guest is not rebuilt.
  const effectiveIsResponsiveMode = isResponsiveMode || Boolean(screenshotSurfaceRequest);
  const effectiveViewportSize = screenshotSurfaceRequest?.viewport ?? responsiveViewportSize;
  // Ordinary screenshots only temporarily change the layout; guest zoom of fallback metrics is managed by main.
  // If the temporary Fit is used as a user mode switch, the release will restore desktop zoom by mistake, destroying subsequent CDP coordinates.
  const shouldNormalizeGuestZoom = isResponsiveMode || forceUnscaledSurface;
  // Fixed 100%/200% preview not shrinking with screenshot canvas, Windows high DPI guest raster
  // May still be clipped by host visibility range. Ordinary screenshots are temporarily fit and the user scale is restored after release; recording remains unscaled.
  const effectiveViewportZoom = forceUnscaledSurface
    ? "100"
    : screenshotSurfaceRequest
      ? "fit"
      : responsiveViewportZoom;
  useEmbeddedBrowserWheelChain({
    browserRegionRef,
    isResponsiveMode: effectiveIsResponsiveMode,
    webview,
  });

  // The navigation URL queued before dom-ready; the loadURL is unified after the webview is ready (the src of <webview> only takes effect in the first load).
  const pendingUrlRef = useRef<string | null>(null);
  const lastRequestedUrlRef = useRef<string | null>(null);
  // Consumed initialUrl/navigationRequest to avoid repeated navigation.
  const lastAppliedInitialUrlRef = useRef<string | null>(null);
  const lastHandledNavigationRequestIdRef = useRef<string | null>(null);
  // Only URLs submitted by the main frame are logged. Attachment URL will start downloading but not submitting the page, was written to restore state before navigation,
  // Each rebind / remount will download it again.
  const lastRestorableUrlRef = useRef<string | null>(null);
  const guestRecoveryInProgressRef = useRef(false);
  // When a failed guest receives external navigation, the acknowledgment must wait until the replacement guest actually takes over the loadURL.
  const pendingGuestNavigationCompletionRef = useRef<PendingGuestNavigationCompletion | null>(null);
  // GuestId reporting and deduplication: did-attach and dom-ready will be triggered continuously; only guest or active status changes will be re-reported.
  const lastReportedGuestRef = useRef<{
    active: boolean;
    webContentsId: number;
    scopeFingerprint: string;
  } | null>(null);
  const wasResponsiveModeRef = useRef(false);
  // Guest destruction attribution management: online main process UAF (EXC_BAD_ACCESS at
  // 0x10, DevToolsSession is notified in transit that the access has been destructed (client) before it occurs, the main log can only be seen
  // "cdp still attached on destroyed guest", it is impossible to distinguish who uninstalled the webview node:
  // residency suspends shell change/parent tree uninstallation/shouldMountWebview conditional flip/generation replacement.
  // ref(null) is the first site for React to uninstall the <webview> node; it cooperates with the component uninstallation management and suspends the shell ack log.
  // Can crucify the destroyer and timing. It will only be called after the webview actually exists, and the magnitude is consistent with the tab life cycle.
  const webviewTeardownProbeRef = useRef({
    browserKey: "",
    generation: 0,
    hasNavigated: hasInitialNavigation,
    hadWebview: false,
  });
  webviewTeardownProbeRef.current.browserKey = browserKey;
  webviewTeardownProbeRef.current.generation = webviewGeneration;
  webviewTeardownProbeRef.current.hasNavigated = hasNavigated;
  const logWebviewTeardown = useCallback((trigger: string) => {
    const probe = webviewTeardownProbeRef.current;
    logger.info("[browser-use] webview node leaves DOM (guest will be destroyed)", {
      browserKey: probe.browserKey,
      generation: probe.generation,
      guestReported: lastReportedGuestRef.current,
      hasNavigated: probe.hasNavigated,
      trigger,
    });
  }, []);
  const onPageMetadataChangeRef = useRef(onPageMetadataChange);
  onPageMetadataChangeRef.current = onPageMetadataChange;
  const activeCommittedUrlRef = useRef(DEFAULT_BROWSER_URL);
  const onUrlChangeRef = useRef(onUrlChange);
  onUrlChangeRef.current = onUrlChange;

  const completePendingGuestNavigation = useCallback(
    (completion?: PendingGuestNavigationCompletion | null) => {
      const pendingCompletion =
        completion === undefined ? pendingGuestNavigationCompletionRef.current : completion;
      if (!pendingCompletion || pendingGuestNavigationCompletionRef.current !== pendingCompletion) {
        return;
      }
      pendingGuestNavigationCompletionRef.current = null;
      pendingCompletion.resolve();
    },
    [],
  );

  const waitForGuestNavigationTakeover = useCallback((url: string) => {
    // The same view only retains one external navigation intent at the same time; if future entries allow concurrency, the new request will explicitly replace the old request.
    // End the old receipt first to prevent the overwritten Promise from hanging permanently.
    const replacedCompletion = pendingGuestNavigationCompletionRef.current;
    pendingGuestNavigationCompletionRef.current = null;
    replacedCompletion?.resolve();
    return new Promise<void>((resolve) => {
      pendingGuestNavigationCompletionRef.current = { resolve, url };
    });
  }, []);

  useEffect(
    () => () => {
      // When the view is closed, it is explicitly canceled and the upper navigationRequest cannot be left to wait forever.
      completePendingGuestNavigation();
    },
    [completePendingGuestNavigation],
  );

  useEffect(
    () => () => {
      // Uninstalling the component means that <webview> must leave the DOM: Residency suspends shell change / parent panel closes /
      // Session switch whole tree rehang. The time difference with ref-null can be used to distinguish "replacement and reconstruction" from "true uninstallation".
      if (webviewTeardownProbeRef.current.hadWebview || lastReportedGuestRef.current) {
        webviewTeardownProbeRef.current.hadWebview = false;
        logWebviewTeardown("component-unmount");
      }
    },
    [logWebviewTeardown],
  );

  const reportBrowserGuest = useCallback(
    (active: boolean) => {
      if (!webview) return;
      if (typeof webview.getWebContentsId !== "function") return;
      const webContentsId = safeWebviewCall(() => webview.getWebContentsId(), 0);
      if (webContentsId <= 0) return;
      const effectiveWorkspaceKey = workspaceKey ?? (workspaceIdentity?.trim() || workspacePath);
      const scopeFingerprint = JSON.stringify({
        active,
        webContentsId,
        workspaceKey: effectiveWorkspaceKey ?? "",
        remoteSessionId: remoteSessionId ?? "",
        sessionId: sessionId ?? "",
        residencyGeneration: residencyGeneration ?? null,
      });
      const lastReported = lastReportedGuestRef.current;
      if (lastReported?.scopeFingerprint === scopeFingerprint) {
        return;
      }
      lastReportedGuestRef.current = { active, webContentsId, scopeFingerprint };
      const attachRequest = platform.browserViewAttachGuest?.({
        key: browserKey,
        webContentsId,
        active,
        ...(effectiveWorkspaceKey ? { workspaceKey: effectiveWorkspaceKey } : {}),
        ...(remoteSessionId ? { remoteSessionId } : {}),
        ...(sessionId ? { sessionId } : {}),
        ...(residencyGeneration === undefined ? {} : { residencyGeneration }),
      });
      if (!attachRequest) return;
      void attachRequest
        .then((result) => {
          // The old preload may still just return undefined; the compatible semantics of a successful attach remain unchanged.
          if (!result || result.ok) {
            synchronizeInitialHumanViewport();
            return;
          }
          logger.warn(
            "[browser-use] main rejects guest attach and waits for rebinding by owner scope",
            {
              browserKey,
              reason: result.reason,
              recoveryRequested: result.recoveryRequested,
            },
          );
          // main will replay BrowserViewReady; clear the deduplication mark to ensure that the same webContentsId can be re-reported.
          if (result.recoveryRequested) {
            lastReportedGuestRef.current = null;
            setGuestAttachRetryNonce((current) => current + 1);
          }
        })
        .catch((error) => {
          logger.debug("[browser-use] Failed to report guest webContentsId", {
            error: error instanceof Error ? error.message : String(error),
          });
        });
    },
    [
      browserKey,
      platform,
      remoteSessionId,
      residencyGeneration,
      sessionId,
      synchronizeInitialHumanViewport,
      webview,
      workspaceKey,
      workspaceIdentity,
      workspacePath,
    ],
  );

  const detachBrowserGuestBeforeReplacement = useCallback(async (): Promise<boolean> => {
    const lastReported = lastReportedGuestRef.current;
    // When the guest has not been reported to main, there is no native CDP session, and the web side will not expose the desktop capabilities.
    if (!lastReported || !platform.browserViewDetachGuest) return true;
    try {
      const detached = await platform.browserViewDetachGuest({
        key: browserKey,
        webContentsId: lastReported.webContentsId,
      });
      if (!detached) {
        logger.warn(
          "[browser-use] main did not confirm that the old guest CDP was disconnected and canceled the webview rebuild",
          {
            browserKey,
            webContentsId: lastReported.webContentsId,
          },
        );
      }
      return detached;
    } catch (error) {
      logger.warn(
        "[browser-use] Requesting main to disconnect the old guest CDP failed and canceled the webview reconstruction",
        {
          browserKey,
          error: error instanceof Error ? error.message : String(error),
          webContentsId: lastReported.webContentsId,
        },
      );
      return false;
    }
  }, [browserKey, platform]);

  // According to the element rect, take the frame from main and crop it, and use it as a token for the element selected into the input box (the screenshot is sent with the message and does not occupy the attachment line). The host does not support fetching frames (web side) with only text.
  const captureGuestPage = platform.captureBrowserGuestPage;
  const captureElement = useMemo(
    () =>
      captureGuestPage
        ? (rect: WebElementRect) =>
            webview
              ? captureBrowserElementScreenshot({ captureGuestPage, rect, webview })
              : Promise.resolve(null)
        : undefined,
    [captureGuestPage, webview],
  );
  const {
    cancelPicking: cancelWebElementPicking,
    isPicking: isWebElementPicking,
    togglePicking: toggleWebElementPicking,
  } = useWebElementPicker({
    // Transport-independent exit: go when webview is ready <webview>.executeJavaScript(script, true);
    // If it is still null, return canceled (a legal selection result) and keep no-op.
    executeJs: (script) =>
      webview ? webview.executeJavaScript(script, true) : Promise.resolve({ status: "cancelled" }),
    workspacePath: workspacePath ?? "",
    workspaceIdentity: workspaceKey ?? workspaceIdentity,
  });
  // The "select element" of the human tab is the click of the design mode; the agent tab still uses the element chip selector, and the two do not intercept page clicks at the same time.
  const cancelPickingForDesign = useCallback(() => {
    void cancelWebElementPicking();
  }, [cancelWebElementPicking]);
  const isHumanBrowser = onHumanViewportPreferenceChange !== undefined;
  // file:// points to the local disk. Automatic refresh and design tool writeback will all go to the local base host, regardless of whether the current workspace is remote.
  const { fileService: localFileService, fileWatcherService: localFileWatcherService } =
    useBaseWorkspaceServices();
  const designChipTarget = useMemo(
    () =>
      isHumanBrowser && workspacePath
        ? {
            workspacePath,
            ...((workspaceKey ?? workspaceIdentity)
              ? { workspaceIdentity: workspaceKey ?? workspaceIdentity }
              : {}),
          }
        : null,
    [isHumanBrowser, workspaceIdentity, workspaceKey, workspacePath],
  );
  const design = useBrowserDesignMode({
    captureElement,
    chipTarget: designChipTarget,
    currentUrl: browserState.currentUrl,
    fileService: localFileService,
    onSelectModeStart: cancelPickingForDesign,
    isVisible,
    probeEnabled: isHumanBrowser,
    remoteSessionId,
    workspaceIdentity,
    webview,
    webviewGeneration,
  });

  // ---- Synchronize chrome status from webview (url/forward/back/title)----
  const syncBrowserState = useCallback(
    (target: ElectronWebviewTag) => {
      // If the guest is not attached before dom-ready / navigation churn / reattach process, the synchronization method will throw
      // "must be attached to the DOM", use safeWebviewCall to avoid bubbling up to window.onerror.
      const onDetached = (error: unknown) => {
        logger.debug("[browser-use] Skip state synchronization of not ready webview", {
          error: error instanceof Error ? error.message : String(error),
        });
      };
      const currentUrl =
        safeWebviewCall(() => target.getURL(), "", onDetached) || DEFAULT_BROWSER_URL;
      const canGoBack = safeWebviewCall(() => target.canGoBack(), false, onDetached);
      const canGoForward = safeWebviewCall(() => target.canGoForward(), false, onDetached);
      const title = safeWebviewCall(() => target.getTitle(), "", onDetached);
      if (currentUrl !== DEFAULT_BROWSER_URL) {
        lastRestorableUrlRef.current = currentUrl;
      }
      setBrowserState((prev) => ({
        ...prev,
        canGoBack,
        canGoForward,
        currentUrl,
        isReady: true,
        title,
      }));
      onPageMetadataChangeRef.current?.({ title: title || undefined });
      updateBrowserVisitMetadata(recentVisitsScopeKey, currentUrl, {
        title,
        faviconUrl: null,
      });
      // The page URL is not trustworthy: it is only used for display and tab persistence, and does not participate in any execution path.
      if (currentUrl !== DEFAULT_BROWSER_URL) {
        onUrlChangeRef.current?.(currentUrl);
      }
    },
    [recentVisitsScopeKey],
  );

  const downloadNavigationRef = useRef({ urls: new Set<string>(), failedUrl: "" });

  // After a navigation is completed, the URL is restored to follow the submitted URL: download response, ERR_ABORTED, and ERR_FAILED do not submit the page.
  // After fallback, the initialUrl / recovery URL no longer points to the attachment and will not be downloaded again when remounting.
  const settleRestorableUrl = useCallback((target: ElectronWebviewTag) => {
    const committedUrl = safeWebviewCall(() => target.getURL(), "") || DEFAULT_BROWSER_URL;
    lastRestorableUrlRef.current = committedUrl === DEFAULT_BROWSER_URL ? null : committedUrl;
    onUrlChangeRef.current?.(committedUrl);
    const { urls, failedUrl } = downloadNavigationRef.current;
    if (urls.has(failedUrl)) {
      // The download will not submit the page; after removing the normal state backfill, the address must be explicitly restored when confirming the download.
      // Notifications may arrive later than the rejection and only replace the original download address and cannot overwrite subsequent drafts or new navigation.
      setAddressValue((value) =>
        value === displayBrowserUrl(failedUrl) ? displayBrowserUrl(committedUrl) : value,
      );
    }
  }, []);

  const isDownloadNavigationFailure = useCallback((url: string, message: string) => {
    if (!message.includes("ERR_FAILED")) return false;
    downloadNavigationRef.current.failedUrl = url;
    return downloadNavigationRef.current.urls.has(url);
  }, []);

  const loadBrowserUrl = useCallback(
    async (target: ElectronWebviewTag, url: string) => {
      // The additional read permissions for file must converge at the main/session boundary and cannot just check the src of the first attach.
      if (!platform.browserViewLoadUrl) throw new Error("Browser navigation is unavailable");
      await platform.browserViewLoadUrl({ webContentsId: target.getWebContentsId(), url });
    },
    [platform],
  );

  // ---- webview event wiring + did-attach reporting guestId ----
  useEffect(() => {
    if (!webview) return;

    const stopDownloadSubscription = platform.onBrowserViewDownloadStarted?.((payload) => {
      if (safeWebviewCall(() => webview.getWebContentsId(), -1) !== payload.webContentsId) return;
      const navigation = downloadNavigationRef.current;
      payload.urls.forEach((url) => navigation.urls.add(url));
      // will-download and a loadURL rejection can arrive in either order; a late arrival converges the download error and address for the same URL.
      if (navigation.urls.has(navigation.failedUrl)) {
        settleRestorableUrl(webview);
        setBrowserState((prev) => ({
          ...prev,
          errorMessage: null,
          loadErrorCode: null,
          isLoading: false,
        }));
      }
    });
    const handleDidAttach = () => {
      // navigationHistory.restore can only be used with new guests that have never loaded a page. If you wait
      // dom-ready is reported. By default, about:blank has been submitted and can only be degraded to URL reloading; it is reported immediately after attaching.
      // Give main a chance to restore the full Chromium pageState before the first navigation commit.
      if (isResidencyRestore) {
        // `<webview>` must have src before the guest will be created, but the retained attributes will be submitted again after attaching
        // about:blank and interrupt main's history restore. Delete the bootstrap src immediately after the guest already exists.
        webview.removeAttribute("src");
      }
      reportBrowserGuest(isSelected);
    };

    const handleDomReady = () => {
      // Electron/Chromium will continue to propagate the main window page zoom to the guest; only the outer layer will be compensated
      // When transforming, guest innerWidth/DPR will still change. Free size must have guest zoom fixed to 1,
      // The normal mode still leaves it to Electron to propagate naturally to avoid actively rewriting the web page zoom.
      if (isResponsiveMode) setGuestZoomFactor(webview, 1);
      // did-attach is the earliest opportunity for complete history recovery; dom-ready is reserved for Electron version compatibility.
      reportBrowserGuest(isSelected);

      // The src attribute of <webview> only takes effect in the first navigation. Subsequent navigation uses the imperative loadURL: consumption queue URL.
      const pending = pendingUrlRef.current;
      if (pending) {
        const pendingCompletion = pendingGuestNavigationCompletionRef.current;
        pendingUrlRef.current = null;
        setBrowserState((prev) => ({ ...prev, isReady: true }));
        void (async () => {
          try {
            await loadBrowserUrl(webview, pending);
          } catch (loadError: unknown) {
            const message = loadError instanceof Error ? loadError.message : String(loadError);
            if (
              !message.includes("ERR_ABORTED") &&
              !isDownloadNavigationFailure(pending, message)
            ) {
              setBrowserState((prev) => ({
                ...prev,
                errorMessage: intl.formatMessage({ id: "browser.loadFailed" }, { message }),
                isLoading: false,
              }));
            }
          } finally {
            settleRestorableUrl(webview);
            // Simply writing the external request to pendingUrl and then acknowledging it is not enough: the failed guest will never consume it.
            // Only when the guest reaches dom-ready and completes a loadURL attempt can the navigation intention be truly taken over.
            completePendingGuestNavigation(pendingCompletion);
          }
        })();
        return;
      }
      guestRecoveryInProgressRef.current = false;
      syncBrowserState(webview);
    };

    const handleDidStartLoading = () => {
      downloadNavigationRef.current = { urls: new Set(), failedUrl: "" };
      void cancelWebElementPicking();
      setBrowserState((prev) => ({
        ...prev,
        errorMessage: null,
        loadErrorCode: null,
        isLoading: true,
      }));
    };

    const handleDidStopLoading = () => {
      guestRecoveryInProgressRef.current = false;
      setBrowserState((prev) => ({ ...prev, isLoading: false }));
      syncBrowserState(webview);
    };

    const handleNavigation = (event: ElectronWebviewNavigationEvent) => {
      const isMainFrame = event.type === "did-navigate" || event.isMainFrame === true;
      if (isMainFrame) {
        // The first guest's about:blank submission is earlier than the queued URL, and the old address will also be read at the end of normal loading.
        // The address bar only submits updates along with the main frame navigation and skips the initial blank page of URLs that still need to be navigated.
        if (event.url !== DEFAULT_BROWSER_URL || !pendingUrlRef.current) {
          setAddressValue(displayBrowserUrl(event.url));
        }
        activeCommittedUrlRef.current = event.url;
        if (isTrackableBrowserVisitUrl(event.url)) {
          // Recovery suppression only covers the first recordable main frame submission; redirected submissions will also end this recovery life cycle.
          // Avoid old recovery URLs cannibalizing real visits in subsequent page links, history, or Agent navigation.
          const isAutomaticRestoreCommit = restoreVisitUrlRef.current === event.url;
          restoreVisitUrlRef.current = null;
          if (!isAutomaticRestoreCommit) {
            recordBrowserVisit(recentVisitsScopeKey, {
              url: event.url,
              title: "",
              faviconUrl: null,
              lastVisitedAt: Date.now(),
            });
          }
        }
      }
      syncBrowserState(webview);
    };

    const handleTitleUpdated = (event: ElectronWebviewTitleEvent) => {
      setBrowserState((prev) => ({ ...prev, title: event.title }));
      onPageMetadataChangeRef.current?.({ title: event.title || undefined });
      updateBrowserVisitMetadata(recentVisitsScopeKey, activeCommittedUrlRef.current, {
        title: event.title,
        faviconUrl: null,
      });
    };

    const handleDidFailLoad = (event: ElectronWebviewDidFailLoadEvent) => {
      // Ignore subframes, -3 (ERR_ABORTED, interrupted by subsequent navigation) and download failures.
      if (!event.isMainFrame) return;
      if (restoreVisitUrlRef.current === event.validatedURL) restoreVisitUrlRef.current = null;
      if (event.errorCode === -3) return;
      if (event.errorCode === -2 && isDownloadNavigationFailure(event.validatedURL, "ERR_FAILED"))
        return;
      logger.warn("[browser-use] Page loading failed", {
        errorCode: event.errorCode,
        errorDescription: event.errorDescription,
        url: event.validatedURL,
      });
      // The failed main frame navigation has not been submitted and cannot be used as the current page URL: it will be reported as a recovery address by residency.
      // The attachment URL is therefore downloaded again for each round of recovery. The address bar and error state still use validatedURL.
      setBrowserState((prev) => ({
        ...prev,
        errorMessage: intl.formatMessage(
          { id: "browser.loadFailed" },
          { message: event.errorDescription },
        ),
        loadErrorCode: event.errorCode,
        isLoading: false,
      }));
      setAddressValue(
        displayBrowserUrl(
          event.validatedURL || safeWebviewCall(() => webview.getURL(), "") || DEFAULT_BROWSER_URL,
        ),
      );
      guestRecoveryInProgressRef.current = false;
    };

    const handleRenderProcessGone = (event: ElectronWebviewRenderProcessGoneEvent) => {
      const { exitCode, reason } = event.details;
      if (!isRecoverableBrowserGuestExitReason(reason)) {
        logger.warn(
          "[browser-use] guest renderer exits abnormally and cannot automatically recover",
          {
            browserKey,
            exitCode,
            reason,
          },
        );
        setBrowserState((prev) => ({
          ...prev,
          errorMessage: intl.formatMessage(
            { id: "browser.loadFailed" },
            { message: `renderer ${reason} (${exitCode})` },
          ),
          // After the renderer exits, the entire guest needs to be rebuilt and cannot be restored by simply re-navigating.
          // guestFailure allows the interface to prioritize the reconstruction entry instead of the retry entry for ordinary page loading errors.
          guestFailure: { exitCode, reason },
          isLoading: false,
          isReady: false,
        }));
        // If the replacement guest fails to start again, a clear failure result has been formed; the wait is ended, so that the upper layer no longer permanently suspends the request.
        completePendingGuestNavigation();
        return;
      }
      if (guestRecoveryInProgressRef.current) return;

      guestRecoveryInProgressRef.current = true;
      const recoveryUrl = lastRestorableUrlRef.current;
      restoreVisitUrlRef.current =
        recoveryUrl && isTrackableBrowserVisitUrl(recoveryUrl) ? recoveryUrl : null;
      void cancelWebElementPicking();

      logger.warn(
        "[browser-use] guest renderer exits abnormally, rebuilds in place and restores the latest URL",
        {
          browserKey,
          exitCode,
          reason,
          recoveryUrl,
        },
      );
      void (async () => {
        const detached = await detachBrowserGuestBeforeReplacement();
        if (!detached) {
          guestRecoveryInProgressRef.current = false;
          restoreVisitUrlRef.current = null;
          setBrowserState((prev) => ({
            ...prev,
            errorMessage: null,
            loadErrorCode: null,
            guestFailure: { exitCode, reason },
            isLoading: false,
            isReady: false,
          }));
          completePendingGuestNavigation();
          return;
        }

        pendingUrlRef.current = recoveryUrl;
        lastRequestedUrlRef.current = null;
        lastAppliedInitialUrlRef.current = null;
        lastReportedGuestRef.current = null;
        setAddressValue(displayBrowserUrl(recoveryUrl ?? DEFAULT_BROWSER_URL));
        setHasNavigated(Boolean(recoveryUrl));
        setBrowserState((prev) => ({
          ...prev,
          canGoBack: false,
          canGoForward: false,
          currentUrl: recoveryUrl ?? DEFAULT_BROWSER_URL,
          errorMessage: null,
          loadErrorCode: null,
          guestFailure: null,
          isLoading: Boolean(recoveryUrl),
          isReady: false,
        }));
        // renderer observed the guest exit, but main's render-process-gone listener was not
        // Arrive first every time. You must wait for the above CDP detach ACK before incrementing the key; otherwise React will uninstall the old
        // `<webview>` will cause the Electron DevToolsSession to access the destructed client in an in-flight notification.
        setWebviewGeneration((current) => current + 1);
      })();
    };

    webview.addEventListener("did-attach", handleDidAttach);
    webview.addEventListener("dom-ready", handleDomReady);
    webview.addEventListener("did-start-loading", handleDidStartLoading);
    webview.addEventListener("did-stop-loading", handleDidStopLoading);
    webview.addEventListener("did-navigate", handleNavigation);
    webview.addEventListener("did-navigate-in-page", handleNavigation);
    webview.addEventListener("page-title-updated", handleTitleUpdated);
    webview.addEventListener("did-fail-load", handleDidFailLoad);
    webview.addEventListener("render-process-gone", handleRenderProcessGone);

    return () => {
      stopDownloadSubscription?.();
      webview.removeEventListener("did-attach", handleDidAttach);
      webview.removeEventListener("dom-ready", handleDomReady);
      webview.removeEventListener("did-start-loading", handleDidStartLoading);
      webview.removeEventListener("did-stop-loading", handleDidStopLoading);
      webview.removeEventListener("did-navigate", handleNavigation);
      webview.removeEventListener("did-navigate-in-page", handleNavigation);
      webview.removeEventListener("page-title-updated", handleTitleUpdated);
      webview.removeEventListener("did-fail-load", handleDidFailLoad);
      webview.removeEventListener("render-process-gone", handleRenderProcessGone);
    };
  }, [
    browserKey,
    cancelWebElementPicking,
    completePendingGuestNavigation,
    detachBrowserGuestBeforeReplacement,
    intl,
    isResidencyRestore,
    isDownloadNavigationFailure,
    isSelected,
    platform,
    recentVisitsScopeKey,
    reportBrowserGuest,
    setGuestZoomFactor,
    settleRestorableUrl,
    syncBrowserState,
    loadBrowserUrl,
    webview,
  ]);

  useEffect(() => {
    if (!webview) return;
    const wasResponsiveMode = wasResponsiveModeRef.current;
    wasResponsiveModeRef.current = shouldNormalizeGuestZoom;

    if (shouldNormalizeGuestZoom) {
      setGuestZoomFactor(webview, 1);
    } else if (wasResponsiveMode) {
      // Only restore the current application zoom when exiting free size; continue to use Electron's native propagation during normal browsing.
      setGuestZoomFactor(webview, desktopZoomFactor);
    }
  }, [desktopZoomFactor, shouldNormalizeGuestZoom, setGuestZoomFactor, webview]);

  useEffect(() => {
    reportBrowserGuest(isSelected);
  }, [guestAttachRetryNonce, isSelected, reportBrowserGuest]);

  useEffect(() => {
    const effectiveWorkspaceKey = workspaceKey ?? (workspaceIdentity?.trim() || workspacePath);
    if (!effectiveWorkspaceKey || !sessionId) return;
    // The recovery URL has only one data source: lastRestorableUrlRef (only written after the main frame is submitted),
    // No more fallback to currentUrl: the latter may be overwritten by uncommitted navigation or failed state.
    const restoreUrl = lastRestorableUrlRef.current;
    void platform
      .browserViewReportResidency?.({
        tabId: browserKey,
        workspaceKey: effectiveWorkspaceKey,
        ...(remoteSessionId ? { remoteSessionId } : {}),
        sessionId,
        selected: isSelected,
        visible: isVisible,
        currentTask: isCurrentTask,
        loading: browserState.isLoading,
        restoreUrl,
        title: browserState.title || null,
        // The favicon cannot just stay in the renderer tab state: after the residency is reported missing,
        // The shell obtained from suspend and cold boot recovery will inevitably return the earth icon.
        ...(faviconUrl === undefined ? {} : { faviconUrl }),
      })
      .catch((error) => {
        logger.debug("[browser-use] Failed to report tab residency", {
          error: error instanceof Error ? error.message : String(error),
          tabId: browserKey,
        });
      });
  }, [
    browserKey,
    browserState.currentUrl,
    browserState.isLoading,
    browserState.title,
    faviconUrl,
    isCurrentTask,
    isSelected,
    isVisible,
    platform,
    remoteSessionId,
    sessionId,
    workspaceKey,
    workspaceIdentity,
    workspacePath,
  ]);

  const rebuildBrowserGuest = useCallback(
    async (
      recoveryUrl: string | null,
      trigger: "address-navigation" | "external-navigation" | "manual-retry",
    ): Promise<boolean> => {
      guestRecoveryInProgressRef.current = true;
      void cancelWebElementPicking();

      const detached = await detachBrowserGuestBeforeReplacement();
      if (!detached) {
        guestRecoveryInProgressRef.current = false;
        return false;
      }

      pendingUrlRef.current = recoveryUrl;
      lastRequestedUrlRef.current = null;
      lastAppliedInitialUrlRef.current = null;
      lastReportedGuestRef.current = null;

      logger.warn("[browser-use] Explicit navigation triggers failed guest renderer rebuild", {
        browserKey,
        recoveryUrl,
        trigger,
      });
      setAddressValue(displayBrowserUrl(recoveryUrl ?? DEFAULT_BROWSER_URL));
      setHasNavigated(Boolean(recoveryUrl));
      setBrowserState((prev) => ({
        ...prev,
        canGoBack: false,
        canGoForward: false,
        currentUrl: recoveryUrl ?? DEFAULT_BROWSER_URL,
        errorMessage: null,
        loadErrorCode: null,
        guestFailure: null,
        isLoading: Boolean(recoveryUrl),
        isReady: false,
      }));
      setWebviewGeneration((current) => current + 1);
      return true;
    },
    [browserKey, cancelWebElementPicking, detachBrowserGuestBeforeReplacement],
  );

  // ----Navigation (human is admitted through main; if not ready, it will be queued to dom-ready for consumption)----
  const openUrl = useCallback(
    async (input: string, source: "toolbar" | "restore" | "request" = "toolbar") => {
      const nextUrl = normalizeBrowserUrl(input);
      if (!nextUrl) {
        setBrowserState((prev) => ({
          ...prev,
          errorMessage: intl.formatMessage({ id: "browser.invalidUrl" }),
          // The illegal address has nothing to do with the last network failure; not clearing it will cause the error state to continue to hang the old certificate guidance.
          loadErrorCode: null,
        }));
        return;
      }

      // Active navigation replaces old recovery intents, including retries with the same goal; initialUrl synchronization does not represent user action.
      if (source !== "restore") restoreVisitUrlRef.current = null;
      // If external requests can only be queued to guests who are not yet ready, they must wait until dom-ready actually takes over the loadURL before receiving a receipt;
      // The address bar/resume navigation does not have upstream consumption confirmation and does not need to wait for this life cycle signal.
      const navigationTakenOver =
        source === "request" && (!webview || !browserState.isReady)
          ? waitForGuestNavigationTakeover(nextUrl)
          : null;

      // After launch-failed isReady=false, just writing the address bar URL into pendingUrl is not enough:
      // The failed guest will never trigger dom-ready again, and the failed state and queued navigation will be permanently stuck.
      if (browserState.guestFailure && (source === "toolbar" || source === "request")) {
        const rebuilt = await rebuildBrowserGuest(
          nextUrl,
          source === "request" ? "external-navigation" : "address-navigation",
        );
        if (!rebuilt) completePendingGuestNavigation();
        if (navigationTakenOver) await navigationTakenOver;
        return;
      }

      // Deduplication: External request and restore may give the same URL at the same time, and consecutive loadURLs will trigger ERR_ABORTED(-3).
      if (
        nextUrl === lastRequestedUrlRef.current &&
        (pendingUrlRef.current === nextUrl || browserState.isLoading)
      ) {
        setAddressValue(displayBrowserUrl(nextUrl));
        setHasNavigated(true);
        if (navigationTakenOver) await navigationTakenOver;
        return;
      }

      setAddressValue(displayBrowserUrl(nextUrl));
      setHasNavigated(true);
      setBrowserState((prev) => ({ ...prev, errorMessage: null, loadErrorCode: null }));
      lastRequestedUrlRef.current = nextUrl;

      if (!webview || !browserState.isReady) {
        pendingUrlRef.current = nextUrl;
        if (navigationTakenOver) await navigationTakenOver;
        return;
      }

      try {
        await loadBrowserUrl(webview, nextUrl);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (message.includes("ERR_ABORTED") || isDownloadNavigationFailure(nextUrl, message))
          return;
        setBrowserState((prev) => ({
          ...prev,
          errorMessage: intl.formatMessage({ id: "browser.loadFailed" }, { message }),
          isLoading: false,
        }));
      } finally {
        settleRestorableUrl(webview);
      }
    },
    [
      browserState.guestFailure,
      browserState.isLoading,
      browserState.isReady,
      completePendingGuestNavigation,
      intl,
      isDownloadNavigationFailure,
      rebuildBrowserGuest,
      loadBrowserUrl,
      settleRestorableUrl,
      waitForGuestNavigationTakeover,
      webview,
    ],
  );

  // ---- Navigate to initial/recovery URL when mounting (human tab recovery state)----
  useEffect(() => {
    if (!initialUrl || initialUrl === DEFAULT_BROWSER_URL) return;
    if (lastAppliedInitialUrlRef.current === initialUrl) return;
    if (browserState.currentUrl === initialUrl) {
      lastAppliedInitialUrlRef.current = initialUrl;
      setHasNavigated(true);
      setAddressValue(displayBrowserUrl(initialUrl));
      return;
    }
    lastAppliedInitialUrlRef.current = initialUrl;
    void openUrl(initialUrl, "restore");
  }, [browserState.currentUrl, initialUrl, openUrl]);

  // ---- External navigation request ({id,url}): Navigation and receipt ----
  useEffect(() => {
    if (!navigationRequest) return;
    if (lastHandledNavigationRequestIdRef.current === navigationRequest.id) return;
    lastHandledNavigationRequestIdRef.current = navigationRequest.id;
    void openUrl(navigationRequest.url, "request").finally(() => {
      onNavigationRequestHandled?.(navigationRequest.id);
    });
  }, [navigationRequest, onNavigationRequestHandled, openUrl]);

  // ----Tools/Navigation Buttons (isReady gate control + safeWebviewCall click to instantly detach the race)----
  const runWebviewAction = useCallback((action: () => void) => {
    safeWebviewCall(
      () => {
        action();
        return undefined;
      },
      undefined,
      (error) => {
        logger.debug("[browser-use] Skip operations on unready webviews", {
          error: error instanceof Error ? error.message : String(error),
        });
      },
    );
  }, []);

  const handleSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      void openUrl(addressValue);
    },
    [addressValue, openUrl],
  );

  const handleGoBack = useCallback(() => {
    if (!webview || !browserState.canGoBack) return;
    runWebviewAction(() => webview.goBack());
  }, [browserState.canGoBack, runWebviewAction, webview]);

  const handleGoForward = useCallback(() => {
    if (!webview || !browserState.canGoForward) return;
    runWebviewAction(() => webview.goForward());
  }, [browserState.canGoForward, runWebviewAction, webview]);

  const handleReload = useCallback(() => {
    if (!webview || !browserState.isReady) return;
    runWebviewAction(() => webview.reload());
  }, [browserState.isReady, runWebviewAction, webview]);

  const handleOpenDevTools = useCallback(() => {
    if (!webview || !browserState.isReady) return;
    runWebviewAction(() => webview.openDevTools());
  }, [browserState.isReady, runWebviewAction, webview]);

  // Only open tabs for human users: onHumanViewportPreferenceChange is only entered on tabs actively opened by humans.
  useBrowserFileLiveReload({
    currentUrl: browserState.currentUrl,
    enabled: onHumanViewportPreferenceChange !== undefined,
    fileService: localFileService,
    fileWatcherService: localFileWatcherService,
    isOwnWrite: design.isOwnSourceWrite,
    isVisible,
    webview,
  });

  const pageExport = useBrowserPageExport({
    currentUrl: browserState.currentUrl,
    isReady: browserState.isReady,
    webview,
  });

  const handleOpenExternal = useCallback(() => {
    if (!webview || !browserState.isReady) return;
    runWebviewAction(() => {
      const currentUrl = browserPreviewSourceUrl(webview.getURL());
      // Security boundary: The system's default browser entry only allows Web URLs and file URLs, and inline protocols such as about/data are still prohibited.
      if (!isDefaultBrowserOpenableUrl(currentUrl)) return;
      platform.openExternal(currentUrl);
    });
  }, [browserState.isReady, platform, runWebviewAction, webview]);

  const { stopSelecting: stopDesignSelecting, requestSelectMode: requestDesignSelectMode } = design;

  // Press Cmd/Ctrl + Z on the page: guest preload is only sent when the key is pressed and the key target is not the page input box (the page script cannot send this).
  // Undo/redo writeback on click only (!3450 CR-01); any native HTML may write back on click, not just designs
  const { undo: undoDesignWrite, redo: redoDesignWrite } = design;
  const designUndoActive = design.mode === "select";
  useEffect(() => {
    if (!webview || !designUndoActive) return;
    const handleIpcMessage = (event: ElectronWebviewIpcMessageEvent) => {
      if (event.channel !== EmbeddedBrowserWebviewChannels.DesignUndoShortcut) return;
      const payload: unknown = event.args[0];
      const redo =
        typeof payload === "object" &&
        payload !== null &&
        "redo" in payload &&
        payload.redo === true;
      void (redo ? redoDesignWrite() : undoDesignWrite());
    };
    webview.addEventListener("ipc-message", handleIpcMessage);
    return () => webview.removeEventListener("ipc-message", handleIpcMessage);
  }, [designUndoActive, redoDesignWrite, undoDesignWrite, webview]);
  const isDesignToolsVisible = design.toolsVisible;
  // Adjustment panel: Design draft page, or any page where clicks are being made (the "select elements" of the human tab are unified into this set of clicks, 11-06)
  const isDesignPanelAvailable = isDesignToolsVisible || design.mode !== "off";
  // Human tab: The "Select Element" in the address bar has the same set of clicks on any page (click again or exit with Esc in the page), replacing the original element selector (11-06);
  // Whether it can be changed is determined by the page: the native HTML can be changed directly in the adjustment panel, and other page panels can only be read and handed over to the Agent. Agent tab is still the element chip selector.
  const handleTogglePicker = useCallback(() => {
    if (!webview || !browserState.isReady) return;
    if (isHumanBrowser) {
      void requestDesignSelectMode();
      return;
    }
    stopDesignSelecting();
    void toggleWebElementPicking().catch((error: unknown) => {
      setBrowserState((prev) => ({
        ...prev,
        errorMessage: intl.formatMessage(
          { id: "browser.elementPickerFailed" },
          { message: error instanceof Error ? error.message : String(error) },
        ),
      }));
    });
  }, [
    browserState.isReady,
    intl,
    isHumanBrowser,
    requestDesignSelectMode,
    stopDesignSelecting,
    toggleWebElementPicking,
    webview,
  ]);

  const handleToggleResponsiveMode = useCallback(() => {
    toggleResponsiveMode();
  }, [toggleResponsiveMode]);

  const handleResponsiveViewportSizeChange = updateResponsiveViewportSize;

  const handleResponsiveViewportInput = useCallback(
    (viewportSize: typeof responsiveViewportSize) => {
      notifyBrowserViewportResize();
      updateResponsiveViewportSize(viewportSize);
    },
    [notifyBrowserViewportResize, updateResponsiveViewportSize],
  );

  const faviconListenerRef = useRef<{
    node: ElectronWebviewTag;
    listener: (event: ElectronWebviewFaviconEvent) => void;
  } | null>(null);
  const handleWebviewRef = useCallback(
    (node: ElectronWebviewTag | null) => {
      const current = faviconListenerRef.current;
      if (current?.node === node) return;
      if (current) {
        current.node.removeEventListener("page-favicon-updated", current.listener);
        faviconListenerRef.current = null;
      }
      if (node) {
        const listener = (event: ElectronWebviewFaviconEvent) => {
          onPageMetadataChangeRef.current?.({
            faviconUrl: event.favicons[0] ?? null,
          });
          updateBrowserVisitMetadata(recentVisitsScopeKey, activeCommittedUrlRef.current, {
            title: "",
            faviconUrl: event.favicons[0] ?? null,
          });
        };

        // favicon is a guest event that may only be triggered once; when useEffect is wired,
        // It may have been emitted between the webview ref submission and the effect execution. Synchronous listening in the ref stage can seal the window.
        node.addEventListener("page-favicon-updated", listener);
        faviconListenerRef.current = { node, listener };
      } else if (webviewTeardownProbeRef.current.hadWebview) {
        // Generation replacement (controlled reconstruction) and parent uninstallation will go here first; if there is a new node ref immediately after
        // The callback is generation replacement, otherwise it is whole tree/conditional unloading. See the webviewTeardownProbeRef annotation for destruction of attribution management.
        webviewTeardownProbeRef.current.hadWebview = false;
        logWebviewTeardown("ref-null");
      }
      if (node) webviewTeardownProbeRef.current.hadWebview = true;
      setWebview(node);
    },
    [logWebviewTeardown],
  );

  const handleRetryGuest = useCallback(() => {
    void rebuildBrowserGuest(
      lastRestorableUrlRef.current ?? lastRequestedUrlRef.current,
      "manual-retry",
    );
  }, [rebuildBrowserGuest]);

  // The loading failure is just that the navigation is rejected this time, and the guest itself is still alive: just re-enter the openUrl without rebuilding the guest.
  const handleRetryLoad = useCallback(() => {
    const retryUrl =
      lastRequestedUrlRef.current ?? lastRestorableUrlRef.current ?? browserState.currentUrl;
    if (!retryUrl) return;
    void openUrl(retryUrl, "toolbar");
  }, [browserState.currentUrl, openUrl]);

  // After the addressValue draft is included in the vacant state judgment, as long as the user starts typing and has not yet entered,
  // The vacant state will be hidden in advance and the webview will be exposed. Empty states are determined only by confirmed navigation and loading/error states.
  const isEmptyBrowserState =
    !hasNavigated && !browserState.isLoading && !browserState.errorMessage;
  const shouldMountWebview =
    !deferEmptyGuest || isResidencyRestore || hasNavigated || hasInitialNavigation;
  const prevShouldMountWebviewRef = useRef(shouldMountWebview);
  useEffect(() => {
    const previous = prevShouldMountWebviewRef.current;
    prevShouldMountWebviewRef.current = shouldMountWebview;
    if (previous && !shouldMountWebview && webviewTeardownProbeRef.current.hadWebview) {
      logWebviewTeardown("should-mount-flip");
    }
  }, [logWebviewTeardown, shouldMountWebview]);

  let permissionOrigin: string | null = null;
  try {
    const url = new URL(browserState.currentUrl);
    if (["http:", "https:"].includes(url.protocol)) permissionOrigin = url.origin;
  } catch {
    /* Blank pages have no site permissions. */
  }

  // The display:none of inactive will cause Electron to retain the old compositor surface, and the background screenshot will be tiled according to the old surface.
  // flex during prepare is only used for compositing; outer inert, pointer-events-none, and aria-hidden isolate interactions with a11y.
  return (
    <div
      aria-hidden={!isVisible}
      data-browser-screenshot-webview-state={
        screenshotSurfaceRequest ? (webview ? "ready" : "missing") : undefined
      }
      className={cn(
        isVisible || shouldComposeSurface ? "flex" : "hidden",
        "relative h-full min-h-0 w-full min-w-0 flex-col overflow-hidden bg-background",
      )}
    >
      <BrowserToolbar
        addressValue={addressValue}
        browserState={browserState}
        permissionControl={
          permissionOrigin ? (
            <BrowserSiteSettingsEntry
              origin={permissionOrigin}
              onOpenSettings={onOpenPermissionSettings}
            />
          ) : null
        }
        onOpenSiteSettings={
          permissionOrigin && onOpenPermissionSettings
            ? () => onOpenPermissionSettings(permissionOrigin)
            : undefined
        }
        formatMessage={intl.formatMessage}
        onAddressChange={setAddressValue}
        onGoBack={handleGoBack}
        onGoForward={handleGoForward}
        onOpenExternal={handleOpenExternal}
        onOpenDevTools={handleOpenDevTools}
        canExport={pageExport.canExport}
        isExporting={pageExport.isExporting}
        onExportPdf={pageExport.exportPdf}
        onExportPng={pageExport.exportPng}
        onPickElement={handleTogglePicker}
        onReload={handleReload}
        onToggleResponsiveMode={handleToggleResponsiveMode}
        onSubmit={handleSubmit}
        isElementPickerActive={isHumanBrowser ? design.mode === "select" : isWebElementPicking}
        isResponsiveMode={isResponsiveMode}
      />
      {/* Permission pop-up layer: only mounted on visible tabs (multiple tabs share the store to avoid repeated rendering and
          The background request is displayed incorrectly); the permission request is filtered to the initiating tab according to the guest ownership. */}
      {isVisible ? (
        <EmbeddedBrowserPermissionPrompts guestWebContentsId={permissionGuestWebContentsId} />
      ) : null}
      {isResponsiveMode && !isDesignToolsVisible ? (
        <BrowserViewportToolbar
          isVisible={isVisible}
          onViewportSizeChange={handleResponsiveViewportInput}
          onZoomChange={setResponsiveViewportZoom}
          viewportSize={responsiveViewportSize}
          zoom={responsiveViewportZoom}
        />
      ) : null}
      {isDesignToolsVisible ? (
        <BrowserDesignToolbar
          design={design}
          viewportControls={
            isResponsiveMode ? (
              <BrowserViewportToolbar
                embedded
                isVisible={isVisible}
                onViewportSizeChange={handleResponsiveViewportInput}
                onZoomChange={setResponsiveViewportZoom}
                viewportSize={responsiveViewportSize}
                zoom={responsiveViewportZoom}
              />
            ) : null
          }
        />
      ) : null}
      <div className="@container/browser-canvas relative flex min-h-0 flex-1">
        <BrowserViewportSurface
          browserRegionRef={browserRegionRef}
          browserState={browserState}
          desktopZoomFactor={desktopZoomFactor}
          isResidencyRestore={isResidencyRestore}
          formatMessage={intl.formatMessage}
          isEmptyBrowserState={isEmptyBrowserState}
          recentVisits={recentVisits}
          onOpenRecentVisit={(url) => void openUrl(url)}
          onRemoveRecentVisit={(url) => removeBrowserRecentVisit(recentVisitsScopeKey, url)}
          designCanvas={isDesignToolsVisible}
          designStage={isDesignToolsVisible && design.pageInfo?.stageBackdrop === true}
          isComposed={isVisible || shouldComposeSurface}
          isResponsiveMode={effectiveIsResponsiveMode}
          isViewportEmulated={
            effectiveIsResponsiveMode && screenshotSurfaceRequest?.viewportMode !== "natural"
          }
          onRetryGuest={handleRetryGuest}
          onRetryLoad={handleRetryLoad}
          onViewportResize={notifyBrowserViewportResize}
          onViewportSizeChange={handleResponsiveViewportSizeChange}
          onWebviewRef={handleWebviewRef}
          shouldMountWebview={shouldMountWebview}
          showResizeWarning={showResizeWarning}
          webviewGeneration={webviewGeneration}
          viewportSize={effectiveViewportSize}
          viewportZoom={effectiveViewportZoom}
        />
        {/* The adjustment panel is suspended in the upper right corner of the canvas and does not fill a column (Feedback 11-05) */}
        {isDesignPanelAvailable && design.panelOpen ? (
          <BrowserDesignInspector design={design} />
        ) : null}
      </div>
    </div>
  );
}
