import { useEffect, useRef, useState } from "react";
import type {
  BrowserViewScreenshotSurfacePreparePayload,
  BrowserViewScreenshotSurfaceReleasePayload,
} from "@pixcode/shared";
import { usePlatform } from "@/hooks/usePlatform.js";
import type { BrowserUseSidePaneTab, WorkspaceSidePaneTab } from "@/lib/workspaceSidePane.js";
import { logger } from "@/logger.js";

function matchesTab(
  tab: BrowserUseSidePaneTab,
  payload: BrowserViewScreenshotSurfacePreparePayload,
): boolean {
  return (
    tab.workspaceKey === payload.workspaceKey &&
    tab.sessionId === payload.sessionId &&
    tab.browserId === payload.browserId &&
    tab.browserGeneration === payload.browserGeneration &&
    tab.tabId === payload.tabId
  );
}

/**
 * The browser tab (browser: prefix) restored across processes is browserId / in the renderer registry
 * browserGeneration is the value of the old process in the persistent shell; after the tab is taken over by the new scope, the main side
 * owner has been updated, but renderer has no reliable synchronization channel (residency transition only occurs in state
 * Carry new value when changed). prepare/release If you insist on strict matching of seven-tuples, restore the screenshot of the tab
 * Surface always fails to match: prepare is silently ignored → the screenshot must time out in 3s; release never hits
 * → The pane is stuck on the nearly transparent fixed layer (the user perceives it as a transparent mask suspended animation). Therefore downgraded to
 * workspaceKey + sessionId + tabId match - tabId is a globally unique uuid, the first two prevent
 * Cross-workspace/session crosstalk; stale protection is borne by the main-side coordinator using the in-request generation.
 */
function matchesTabLoose(
  tab: BrowserUseSidePaneTab,
  payload: BrowserViewScreenshotSurfacePreparePayload,
): boolean {
  return (
    tab.workspaceKey === payload.workspaceKey &&
    tab.sessionId === payload.sessionId &&
    tab.tabId === payload.tabId
  );
}

function matchesRequest(
  request: BrowserViewScreenshotSurfacePreparePayload,
  payload: BrowserViewScreenshotSurfaceReleasePayload,
): boolean {
  return (
    request.requestId === payload.requestId &&
    request.workspaceKey === payload.workspaceKey &&
    request.sessionId === payload.sessionId &&
    request.tabId === payload.tabId &&
    request.webContentsId === payload.webContentsId
  );
}

export function findScreenshotSurfaceTab(
  tabs: readonly WorkspaceSidePaneTab[],
  payload: BrowserViewScreenshotSurfacePreparePayload,
): BrowserUseSidePaneTab | undefined {
  return tabs.find(
    (tab): tab is BrowserUseSidePaneTab => tab.type === "browser-use" && matchesTab(tab, payload),
  );
}

/**
 * After prepare has been received by the current renderer, browserGeneration may continue to be updated with attach/restore.
 * At this time, the same instant request still needs to be sent to the original tab; main will use the generation in the request for final stale protection.
 */
export function findScreenshotSurfaceTabForRender(
  tabs: readonly WorkspaceSidePaneTab[],
  payload: BrowserViewScreenshotSurfacePreparePayload,
): BrowserUseSidePaneTab | undefined {
  return (
    findScreenshotSurfaceTab(tabs, payload) ??
    tabs.find(
      (tab): tab is BrowserUseSidePaneTab =>
        tab.type === "browser-use" && matchesTabLoose(tab, payload),
    )
  );
}

/**
 * prepare receives matching: strict scope hits first; cross-process restored tabs and their registry scope metadata
 * Staying at the old process value (see matchesTabLoose annotation), matches must be downgraded to receive prepare.
 */
export function findScreenshotSurfaceTabForPrepare(
  tabs: readonly WorkspaceSidePaneTab[],
  payload: BrowserViewScreenshotSurfacePreparePayload,
): BrowserUseSidePaneTab | undefined {
  return findScreenshotSurfaceTabForRender(tabs, payload);
}

/**
 * Only save transient preparation requests that match the current renderer tab registry. Request not to enter the workspace store,
 * This will not spread desktop composition synchronization to the remote/replayable task state.
 */
export function useBrowserScreenshotSurfaceRequest(
  tabs: readonly WorkspaceSidePaneTab[],
): BrowserViewScreenshotSurfacePreparePayload | null {
  const platform = usePlatform();
  const [request, setRequest] = useState<BrowserViewScreenshotSurfacePreparePayload | null>(null);
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;

  useEffect(() => {
    const disposePrepare = platform.onBrowserViewScreenshotSurfacePrepare?.((payload) => {
      // The browser-use operation will update the tab registry; the old effect depends on tabs.
      // When command and React effect cleanup occur at the same time, the IPC listener will be temporarily removed, and the prepare message will therefore
      // Lose permanently and wait 30 seconds for background screenshot. The listener is only registered with the platform life cycle and reads the latest tabs when matched.
      if (!findScreenshotSurfaceTabForPrepare(tabsRef.current, payload)) {
        logger.debug(
          "[browser-use] Ignore screenshots of non-current renderer tab surface prepare",
          {
            requestId: payload.requestId,
            tabId: payload.tabId,
          },
        );
        return;
      }
      logger.debug("[browser-use] receive screenshot surface prepare", {
        requestId: payload.requestId,
        tabId: payload.tabId,
        webContentsId: payload.webContentsId,
      });
      setRequest((current) => {
        if (current && current.requestId !== payload.requestId) {
          logger.debug("[browser-use] Keep screenshot surface requests still in preparation", {
            requestId: current.requestId,
            tabId: current.tabId,
          });
          return current;
        }
        return payload;
      });
    });
    const disposeRelease = platform.onBrowserViewScreenshotSurfaceRelease?.((payload) => {
      setRequest((current) => {
        if (!current || !matchesRequest(current, payload)) {
          return current;
        }
        return null;
      });
    });
    return () => {
      disposePrepare?.();
      disposeRelease?.();
    };
  }, [platform]);

  return request;
}
