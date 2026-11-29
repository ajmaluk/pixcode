import { usePixCodeSessionStore } from "@/store/pixcodeSessionStore.js";
import { clearBrowserRecentVisitsForTask } from "@/store/browserRecentVisitsStore.js";

import { forgetWorkspaceConversation } from "@/v4/workspaceConnectionRegistry.js";
import type { IDisposable } from "@pixcode/rpc";
import type {
  IWindowControllerService,
  IPixCodeTaskService,
  WindowHostTasksRemovedSignal,
} from "@pixcode/services";
import { useOptionalTabStore } from "@/store/TabStoreProvider.js";
import {
  openFileManagerSidePane,
  navigateFileManagerSidePane,
  type FileManagerTarget,
} from "@/lib/workspaceSidePane.js";
/* eslint-disable max-lines */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BROWSER_VIEW_DRAFT_SESSION_ID, createUuid } from "@pixcode/shared";
import type { EmbeddedBrowserOpenUrlRequest, IPlatformService } from "@pixcode/shared";
import type { CodeViewerSource } from "@/lib/codeViewer.js";
// Keep alive: side pane terminal moved up to module level registry across workspace sessions.
// When closing the terminal tab, you must explicitly release and kill the PTY to avoid orphan processes caused by the resident registry.
import { sidePaneTerminalSessionRegistry } from "@/terminal/sidePaneTerminalSessionRegistry.js";
import {
  buildTaskSidePaneMemoryKey,
  getSidePaneCollapsedPreference,
  readTaskSidePaneMemoryState,
  saveTaskSidePaneCollapsedPreference,
  saveTaskSidePaneMemoryState,
} from "@/lib/taskSidePaneMemory.js";
import {
  ensureSidePaneTab,
  closeSidePaneTab,
  closeSidePaneTabForScope,
  closeSidePaneTabs,
  isSidePaneTabOwnedByTask,
  isSidePaneTabVisibleInScope,
  closeGitSidePane,
  closeCodeViewerSidePane,
  openWhiteboardSidePane,
  openModelTrajectorySidePane,
  openTerminalSidePane,
  openSubagentSessionSidePane,
  openSubagentDirectorySidePane,
  openSelectionSideChatPane,
  openPlanDetailSidePane,
  openWorkflowRunSidePane,
  replaceWorkflowRunSidePane,
  openWorkflowRunDirectorySidePane,
  openWorkflowActorSessionSidePane,
  openWorkflowWorkspaceSidePane,
  openWorkflowArtifactSidePane,
  activateDeveloperToolsSidePane,
  activateExtensionViewSidePane,
  moveAppScopedExtensionViewTabs,
  activateExtensionLogsSidePane,
  activatePluginMarketSidePane,
  activateNewTabSidePane,
  openBrowserSidePane,
  openBrowserPermissionsSidePane,
  openOrActivateBrowserSidePaneByUrl,
  findBrowserSidePaneTabByUrl,
  applyBrowserUseSidePaneEvent,
  applyBrowserUseSidePaneVisibilityEvent,
  applyBrowserTabResidencyEvent,
  BROWSER_USE_OPERATION_INDICATOR_DURATION_MS,
  openCodeViewerSidePane,
  openCodeViewerSidePanes,
  markCodeViewerFocusRequestApplied,
  activateGitSidePane,
  getActiveSidePaneTab,
  getVisibleSidePaneTabs,
  sidePaneOwnerKey,
  markBrowserUseSidePaneTabOperation,
  reorderSidePaneTab,
  resolveSidePaneScopeState,
  adoptDraftSidePaneTabs,
  restoreSidePaneTab,
  setActiveSidePaneTab,
  syncSubagentSessionSidePaneTabs,
  toggleBrowserSidePane,
  toggleGitSidePane,
  updateBrowserSidePaneTab,
  stampSidePaneTabsOwnership,
  type BrowserSidePaneMetadata,
  type TreemappingSidePaneTab,
  type OpenScopedSubagentSideTabRequest,
  type OpenBackgroundBashSideTabRequest,
  openBackgroundBashSidePane,
  type OpenScopedSubagentDirectorySideTabRequest,
  type OpenSelectionSideChatRequest,
  type OpenScopedPlanDetailSideTabRequest,
  type OpenScopedWorkflowRunSideTabRequest,
  type OpenScopedWorkflowRunDirectorySideTabRequest,
  type OpenScopedWorkflowActorSessionSideTabRequest,
  type OpenScopedWorkflowArtifactSideTabRequest,
  type OpenScopedWorkflowWorkspaceSideTabRequest,
  type WorkspaceSidePaneState,
  type WorkspaceSidePaneTab,
} from "@/lib/workspaceSidePane.js";
import {
  buildPluginUiSidePaneTabId,
  openPluginUiSidePane,
  usePluginUiPaneTarget,
} from "@/plugin-ui/index.js";
import type { OpenPluginUiSideTabRequest } from "@/plugin-ui/contract.js";
import type { ExtensionViewSidePaneTab } from "@/extension-slots/contract.js";
import { buildFileViewerTab, useFileViewerRouter } from "@/extension-slots/index.js";
import {
  matchOfficeViewerSurfaceRoute,
  queueOfficeViewerPendingOpen,
  resolveOfficeViewerDocumentPath,
} from "@/plugin-ui/officeViewerOpen.js";
import { isRemoteWorkspaceIdentity } from "@pixcode/shared";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import { areWorkspaceFilePathsEqual } from "@/workspace-file-tree/model.js";
import { logger } from "@/logger.js";
import { getPathLeaf, joinFilePath, toFileUrl } from "@/lib/path.js";
import { shouldOpenWorkflowArtifactInBrowser } from "@/lib/workflowArtifactOpen.js";
import { useWhiteboardStore } from "@/store/whiteboardStore.js";
import { useModelTrajectoryOpenBridge } from "@/hooks/useModelTrajectoryOpenBridge.js";
import { useServices } from "@/hooks/useServices.js";
import { useIsOfficeMode } from "@/hooks/useInterfaceMode.js";
import { clearSelectionSideChat } from "@/lib/selectionSideChatRuntime.js";
import { clearConversationSelectionReferenceScope } from "@/lib/conversationSelectionReference.js";
import {
  resolveWorkspaceServicesForTarget,
  useBaseWorkspaceServices,
} from "@/hooks/useWorkspaceServices.js";
import { useRemoteWorkspaceSessionStore } from "@/store/remoteWorkspaceSessionStore.js";

/**
 * Real-time signal after task is archived or deleted. The desktop is given accurate taskIds covering all workspaces by the Window Host Controller;
 * Web has no Controller and returns the `task_archived` / `task_deleted` event of the current workspace.
 * Permanently deleted credentials will be reissued after the listener is registered, and the order of it and the list snapshot cannot be relied upon.
 */
function subscribeTasksRemoved(
  params: {
    windowControllerService?: IWindowControllerService;
    pixcodeTaskService?: IPixCodeTaskService;
    workspacePath: string;
    workspaceIdentity?: string;
  },
  listener: (signal: WindowHostTasksRemovedSignal) => void,
): IDisposable | undefined {
  if (params.windowControllerService) {
    return params.windowControllerService.onDynamicTasksRemovedSignal()(listener);
  }
  return params.pixcodeTaskService?.onDynamicWorkspaceEvent({
    workspacePath: params.workspacePath,
    ...(params.workspaceIdentity ? { workspaceIdentity: params.workspaceIdentity } : {}),
  })((event) => {
    if (
      event.type !== "workspace_task_list_changed" ||
      (event.reason !== "task_archived" && event.reason !== "task_deleted") ||
      !event.taskId
    ) {
      return;
    }
    listener({
      workspacePath: event.workspacePath,
      ...(event.workspaceIdentity ? { workspaceIdentity: event.workspaceIdentity } : {}),
      taskIds: [event.taskId],
    });
  });
}

export interface BrowserNavigationRequest {
  id: string;
  targetTabId: string;
  url: string;
}

function isAgentOpenedBrowserPopup(payload: EmbeddedBrowserOpenUrlRequest): boolean {
  // The owner of human webview uses unclaimed-iab; legacy-iab and iab:<uuid> are both Agents
  // Control context. sourceTabId can also avoid misjudgment of ordinary external links/terminal links as model popups.
  return Boolean(payload.sourceTabId && payload.browserId && payload.browserId !== "unclaimed-iab");
}

export interface RecentClosedSidePaneTab {
  tab: WorkspaceSidePaneTab;
  closedAt: number;
}

const RECENT_CLOSED_SIDE_PANE_TAB_LIMIT = 8;

function createTerminalSidePaneTitle(
  current: WorkspaceSidePaneState | null,
  workspaceAbsPath: string,
): string {
  const baseTitle = getPathLeaf(workspaceAbsPath) || "Terminal";
  const usedTitles = new Set(
    current?.tabs
      .filter((tab) => tab.type === "terminal")
      .map((tab) => tab.title.trim())
      .filter(Boolean) ?? [],
  );

  if (!usedTitles.has(baseTitle)) {
    return baseTitle;
  }

  for (let index = 2; ; index += 1) {
    const candidate = `${baseTitle} ${index}`;
    if (!usedTitles.has(candidate)) {
      return candidate;
    }
  }
}

export function useAppPanels(options: {
  workspaceAbsPath: string;
  workspaceIdentity?: string;
  workspaceRemoteSessionId?: string | null;
  activeTaskId: string | null;
  /** The draft state and the official task share a stable ID, which serves as the isolation boundary for the sidebar dialogue. */
  sidePaneOwnerId: string | null;
  isDesktop?: boolean;
  /**
   * Presentation semantics: Whether the view is currently presented to the user (false when setting page overlay).
   * This hook deliberately does not consume it - the Browser View event is forwarded authoritatively on the main side, and the subscription cannot be affected by visibility.
   * See the timing constraint notes for subscribing to the effect below for details.
   * The only reason to retain the input parameters is to return to the guardrail: the four use cases of useAppPanelsBrowserViewLifecycle are expressed by passing false
   * "Settings page override", these use cases will fail immediately as soon as someone writes the visibility back into the subscription condition. Delete the input parameters,
   * That layer of protection disappeared.
   */
  isWorkspaceVisible?: boolean;
  supportsEmbeddedBrowser?: boolean;
  defaultWhiteboardNamePrefix: string;
  platform?: Pick<
    IPlatformService,
    | "onOpenBrowserUrl"
    | "onBrowserViewReady"
    | "onBrowserViewOperation"
    | "onBrowserViewVisibility"
    | "onBrowserViewCloseTab"
    | "onBrowserViewSuspend"
    | "onBrowserViewRestore"
    | "browserViewCloseTab"
    | "browserViewEnsureResident"
    | "browserViewPromoteDraftTabs"
  >;
}) {
  const {
    workspaceAbsPath,
    workspaceIdentity,
    workspaceRemoteSessionId,
    activeTaskId,
    sidePaneOwnerId,
    isDesktop,
    supportsEmbeddedBrowser: explicitSupportsEmbeddedBrowser,
    defaultWhiteboardNamePrefix,
    platform,
  } = options;
  const supportsEmbeddedBrowser = explicitSupportsEmbeddedBrowser ?? Boolean(isDesktop);
  const activeWorkspaceKey = workspaceIdentity?.trim() || workspaceAbsPath;
  const pluginUiTarget = usePluginUiPaneTarget({
    workspacePath: workspaceAbsPath,
    workspaceIdentity,
    remoteSessionId: workspaceRemoteSessionId ?? undefined,
    sessionId: activeTaskId,
  });
  const pluginUiWorkspaceKey =
    pluginUiTarget.workspaceIdentity?.trim() || pluginUiTarget.workspacePath;
  const pluginUiScopeRef = useRef({
    pluginUiSessionId: pluginUiTarget.sessionId,
    pluginUiWorkspaceKey,
  });
  pluginUiScopeRef.current = { pluginUiSessionId: pluginUiTarget.sessionId, pluginUiWorkspaceKey };
  const services = useServices();
  const { pixcodeAgentService, pixcodeSessionService } = services;
  // The file viewer (file.viewer) declared by the plug-in: only reads the static table when called, and does not re-render with the increment of the contribution table.
  const routeFileViewer = useFileViewerRouter({
    workspacePath: workspaceAbsPath,
    ...(workspaceIdentity ? { workspaceIdentity } : {}),
  });
  const optionalPlatform = useOptionalPlatform();
  const { windowControllerService, pixcodeTaskService } = useBaseWorkspaceServices();
  const isOfficeMode = useIsOfficeMode();
  const sidePaneMemoryKey = useMemo(
    () =>
      buildTaskSidePaneMemoryKey({
        workspacePath: workspaceAbsPath,
        workspaceIdentity,
        taskId: activeTaskId,
      }),
    [activeTaskId, workspaceAbsPath, workspaceIdentity],
  );
  const initialSidePaneMemoryState = readTaskSidePaneMemoryState(sidePaneMemoryKey);

  // Repair instructions: Previously, the terminal area was fixed at the bottom of <main>, and Terminal would be mounted directly as soon as the page was entered.
  // Not only does it occupy the height by default, it also creates a terminal session immediately. Change it here to an explicit switch, which is turned off by default.
  // The Terminal will only be rendered after the user actively clicks it, so that the problem of "terminal does not need to be opened by default" will not occur.
  const [isTerminalOpen, setIsTerminalOpen] = useState(false);
  // Fix instructions: The right sharing panel (browser/code-viewer) needs to be closed by default.
  // Otherwise, as soon as you enter the workspace, the main session space will be occupied first, which is contrary to the expectation of "expanding it only when the user actively views it".
  const [sidePaneState, setSidePaneState] = useState<WorkspaceSidePaneState | null>(
    initialSidePaneMemoryState.sidePaneState,
  );
  const [isSidePaneCollapsed, setIsSidePaneCollapsedState] = useState(
    getSidePaneCollapsedPreference(initialSidePaneMemoryState, sidePaneOwnerId) ??
      initialSidePaneMemoryState.isSidePaneCollapsed,
  );
  // Interaction description: The sidebar show and hide button is placed outside the app, not inside the Sidebar.
  // In this way, even if the sidebar is hidden, the entrance will still remain in the upper left corner, and there will be no problem of "there is no room to expand after it is collapsed";
  // At the same time, the macOS traffic light safe area is unified here to avoid overlapping of buttons and system window controls.
  const [isSidebarVisible, setIsSidebarVisible] = useState(true);
  const [browserNavigationRequest, setBrowserNavigationRequest] =
    useState<BrowserNavigationRequest | null>(null);
  const [allRecentClosedSidePaneTabs, setAllRecentClosedSidePaneTabs] = useState<
    RecentClosedSidePaneTab[]
  >([]);
  const lastActiveSubagentTabByRootRef = useRef<Map<string, string>>(new Map());
  const sidePaneOwnerIdRef = useRef(sidePaneOwnerId);
  sidePaneOwnerIdRef.current = sidePaneOwnerId;
  const activeWorkspaceKeyRef = useRef(activeWorkspaceKey);
  activeWorkspaceKeyRef.current = activeWorkspaceKey;
  const activeTabByOwnerRef = useRef<Map<string, string>>(new Map());
  const pendingDraftPromotionRef = useRef<string | null>(null);
  const draftPromotionTransportRef = useRef({ platform, workspaceRemoteSessionId });
  draftPromotionTransportRef.current = { platform, workspaceRemoteSessionId };
  const hasSyncedSidePaneScopeRef = useRef(false);
  const previousSidePaneScopeRef = useRef({
    workspaceKey: activeWorkspaceKey,
    ownerTaskId: sidePaneOwnerId,
  });
  const activeSidePaneMemoryKeyRef = useRef<string | null>(sidePaneMemoryKey);
  const latestSidePaneMemoryRef = useRef({
    sidePaneState,
    isSidePaneCollapsed,
  });
  latestSidePaneMemoryRef.current = {
    sidePaneState,
    isSidePaneCollapsed,
  };

  const mountedRef = useRef(true);
  useLayoutEffect(() => {
    mountedRef.current = true;
    // Asynchronous operations such as shutdown may occur later than the App resuspension; the old instance is revoked synchronously to prevent the old snapshot from overwriting the label and folded state of the new instance.
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // The folded state participates in subsequent decisions of the same batch of events, and synchronizes refs uniformly to prevent React from reading old values ​​before submission.
  const setIsSidePaneCollapsed = useCallback((value: boolean | ((current: boolean) => boolean)) => {
    if (!mountedRef.current) return;
    const next =
      typeof value === "function"
        ? value(latestSidePaneMemoryRef.current.isSidePaneCollapsed)
        : value;
    latestSidePaneMemoryRef.current.isSidePaneCollapsed = next;
    saveTaskSidePaneMemoryState(activeSidePaneMemoryKeyRef.current, {
      isSidePaneCollapsed: next,
    });
    setIsSidePaneCollapsedState(next);
  }, []);

  const currentSidePaneScope = useCallback(
    () => ({
      workspaceKey: activeWorkspaceKeyRef.current,
      ownerTaskId: sidePaneOwnerIdRef.current,
      ...pluginUiScopeRef.current,
    }),
    [],
  );

  const revealSidePaneForCurrentOwner = useCallback(() => {
    setIsSidePaneCollapsed(false);
    saveTaskSidePaneCollapsedPreference(
      activeSidePaneMemoryKeyRef.current,
      sidePaneOwnerIdRef.current,
      false,
    );
  }, []);

  const commitSidePaneState = useCallback(
    (updater: (current: WorkspaceSidePaneState | null) => WorkspaceSidePaneState | null) => {
      if (!mountedRef.current) return latestSidePaneMemoryRef.current.sidePaneState;
      const next = updater(latestSidePaneMemoryRef.current.sidePaneState);
      // The closing tag must be converged to the closed state; adding an additional entry here will make Cmd/Ctrl+W never close it.
      // Created only when an empty panel is explicitly expanded new-tab, the panel cannot be re-expanded even if the background is closed.
      if (getVisibleSidePaneTabs(next?.tabs ?? [], currentSidePaneScope()).length === 0) {
        setIsSidePaneCollapsed(true);
      }
      // Normal sidebar interactions and BrowserView IPC can be reached next to each other within the same React batch.
      // If only the BrowserView updates the synchronized ref, the later arrival of the specific value will overwrite any uncommitted open, activate, or sort updates.
      // All sidebar writing entries submit canonical ref first to ensure that interactions and lifecycle are merged strictly in the order of reception.
      latestSidePaneMemoryRef.current = {
        ...latestSidePaneMemoryRef.current,
        sidePaneState: next,
      };
      // When the bridge is replaced, the new component will be rendered first, and the old component will be cleaned up later. Saving after uninstallation will allow the new instance to read the old tag.
      // Leaving behind a PTY that is still alive but has lost access. When the state is committed, it is written to the existing memory synchronously, so that the same committed state can be read again.
      saveTaskSidePaneMemoryState(
        activeSidePaneMemoryKeyRef.current,
        latestSidePaneMemoryRef.current,
      );
      setSidePaneState(next);
      return next;
    },
    [currentSidePaneScope],
  );

  const commitOpenedSidePaneState = useCallback(
    (updater: (current: WorkspaceSidePaneState | null) => WorkspaceSidePaneState | null) => {
      commitSidePaneState((current) => {
        const next = stampSidePaneTabsOwnership(updater(current), {
          ownerTaskId: sidePaneOwnerIdRef.current,
          workspaceKey: activeWorkspaceKeyRef.current,
          remoteSessionId: workspaceRemoteSessionId ?? null,
        });
        const launcher = getActiveSidePaneTab(current);
        const opened = getActiveSidePaneTab(next);
        const scope = currentSidePaneScope();
        // The new tab page is replaced by the content and retains the original position; the opening event of the background or other conversations cannot consume the current entry.
        // The plug-in market retains the return entrance and is not a tool launched in a new tab page.
        if (
          !next ||
          launcher?.type !== "new-tab" ||
          !opened ||
          opened.type === "new-tab" ||
          opened.type === "plugin-market" ||
          !isSidePaneTabVisibleInScope(launcher, scope) ||
          !isSidePaneTabVisibleInScope(opened, scope)
        )
          return next;
        const alreadyOpen = current?.tabs.some((tab) => tab.id === opened.id);
        return {
          ...next,
          tabs: alreadyOpen
            ? next.tabs.filter((tab) => tab.id !== launcher.id)
            : next.tabs.flatMap((tab) =>
                tab.id === launcher.id ? [opened] : tab.id === opened.id ? [] : [tab],
              ),
        };
      });
    },
    [commitSidePaneState, currentSidePaneScope, workspaceRemoteSessionId],
  );

  useEffect(() => {
    const previousKey = activeSidePaneMemoryKeyRef.current;
    if (previousKey === sidePaneMemoryKey) {
      return;
    }

    // The tabs/folded state has been saved during submission. Switching only restores the target workspace and no longer overwrites memory with old component snapshots.
    // Switching tasks within the same workspace should not affect the side pane, so the key is no longer split according to the task dimension.
    const restored = readTaskSidePaneMemoryState(sidePaneMemoryKey);
    // The app-scoped extension view tag (docs/plugins/extension-host.md §18.1 H5) follows the current workspace:
    // When records in the old workspace are moved and transferred to the new workspace, the tag ID remains unchanged, the content is not uninstalled, and the instance is not rebuilt.
    const moved = moveAppScopedExtensionViewTabs(
      latestSidePaneMemoryRef.current.sidePaneState,
      restored.sidePaneState,
      activeWorkspaceKeyRef.current,
    );
    if (moved) {
      saveTaskSidePaneMemoryState(previousKey, { sidePaneState: moved.previous });
      logger.info(
        `[App] The right panel app view label moves with the workspace count=${(moved.next?.tabs.length ?? 0) - (restored.sidePaneState?.tabs.length ?? 0)}`,
      );
    }
    activeSidePaneMemoryKeyRef.current = sidePaneMemoryKey;
    const collapsed =
      getSidePaneCollapsedPreference(restored, sidePaneOwnerIdRef.current) ??
      restored.isSidePaneCollapsed;
    setIsSidePaneCollapsed(collapsed);
    commitSidePaneState(() => (moved ? moved.next : restored.sidePaneState));
  }, [commitSidePaneState, sidePaneMemoryKey]);

  const markSidePaneDraftPromotion = useCallback((sessionId: string) => {
    pendingDraftPromotionRef.current = sessionId;
  }, []);

  useEffect(() => {
    const previousScope = previousSidePaneScopeRef.current;
    previousSidePaneScopeRef.current = {
      workspaceKey: activeWorkspaceKey,
      ownerTaskId: sidePaneOwnerId,
    };
    // Bug root cause (MPS01): The plug-in session id of the draft runtime arrives about 1s after the draft is created.
    // When this effect is re-run due to changes in pluginUiTarget, it will be treated as "re-entering the draft" and the user will be closed according to the default rules.
    // The file tree just opened in Draft. Only the first synchronization or workspace/owner change will enter the scope;
    // When only the plug-in scope changes in the draft, only the active tab will be reselected, and the expansion/collapse will maintain the current value.
    const enteredScope =
      !hasSyncedSidePaneScopeRef.current ||
      previousScope.ownerTaskId !== sidePaneOwnerId ||
      previousScope.workspaceKey !== activeWorkspaceKey;
    hasSyncedSidePaneScopeRef.current = true;
    const promotedSessionId = pendingDraftPromotionRef.current;
    if (previousScope.ownerTaskId !== sidePaneOwnerId) {
      pendingDraftPromotionRef.current = null;
    }
    // Root cause of the bug: The ownership of tabs opened in drafts is frozen as drafts. After the first release, the owner switches to a new task, and these tabs are invisible.
    // The sidebar then retracts, and the user sees "Close the browser after sending". Only migrate the owner change marked by the first commit of the draft.
    const adoptionSessionId =
      promotedSessionId !== null &&
      sidePaneOwnerId === promotedSessionId &&
      previousScope.ownerTaskId === null &&
      previousScope.workspaceKey === activeWorkspaceKey
        ? promotedSessionId
        : null;
    let adoptedTabs: WorkspaceSidePaneTab[] = [];
    const draftCollapsed = latestSidePaneMemoryRef.current.isSidePaneCollapsed;
    commitSidePaneState((current) => {
      let next = current;
      let draftPreferredTabId: string | undefined;
      if (adoptionSessionId) {
        const adopted = adoptDraftSidePaneTabs(current, {
          workspaceKey: activeWorkspaceKey,
          ownerTaskId: adoptionSessionId,
        });
        next = adopted.sidePaneState;
        adoptedTabs = adopted.adoptedTabs;
        draftPreferredTabId = activeTabByOwnerRef.current.get(`${activeWorkspaceKey}::__draft__`);
      }
      const scopeKey = `${activeWorkspaceKey}::${sidePaneOwnerId ?? "__draft__"}`;
      const preferredTabId =
        draftPreferredTabId ??
        activeTabByOwnerRef.current.get(scopeKey) ??
        (activeTaskId ? lastActiveSubagentTabByRootRef.current.get(activeTaskId) : undefined);
      // Root cause of the bug: After the initial migration, the "expand" preference was fixed and the new task did not have its own preference. The tabs were collapsed in the draft.
      // It bounces as soon as it is sent. When first released, new tasks will inherit the folded state of the draft, and the preference will be to write new tasks only if tabs are visible.
      const collapsedPreference = adoptionSessionId
        ? draftCollapsed
        : getSidePaneCollapsedPreference(
            readTaskSidePaneMemoryState(activeSidePaneMemoryKeyRef.current),
            sidePaneOwnerId,
          );
      const resolved = resolveSidePaneScopeState(
        next,
        {
          workspaceKey: activeWorkspaceKey,
          ownerTaskId: sidePaneOwnerId,
          ...pluginUiScopeRef.current,
        },
        preferredTabId,
        collapsedPreference,
      );
      if (adoptionSessionId && resolved.sidePaneState?.activeTabId) {
        saveTaskSidePaneCollapsedPreference(
          activeSidePaneMemoryKeyRef.current,
          sidePaneOwnerId,
          draftCollapsed,
        );
      }
      // Only the item "drafts are collapsed by default" is exempted: in other cases (no visible tabs, plug-in panels, existing tasks) still press resolved.
      const activeTab = getActiveSidePaneTab(resolved.sidePaneState);
      const keepDraftCollapsed =
        !enteredScope &&
        sidePaneOwnerId === null &&
        Boolean(resolved.sidePaneState?.activeTabId) &&
        activeTab?.type !== "plugin-ui";
      const isSidePaneCollapsed = keepDraftCollapsed
        ? latestSidePaneMemoryRef.current.isSidePaneCollapsed
        : resolved.isSidePaneCollapsed;
      setIsSidePaneCollapsed(isSidePaneCollapsed);
      logger.debug("[App] Sync dialog right panel scope", {
        activeTabId: resolved.sidePaneState?.activeTabId ?? null,
        activeTaskId,
        adoptedDraftTabIds: adoptedTabs.map((tab) => tab.id),
        enteredScope,
        isSidePaneCollapsed,
        ownerTaskId: sidePaneOwnerId,
        preferredTabId: preferredTabId ?? null,
        workspaceKey: activeWorkspaceKey,
      });
      return resolved.sidePaneState;
    });
    const transport = draftPromotionTransportRef.current;
    const promoteDraftTabs = transport.platform?.browserViewPromoteDraftTabs;
    if (!adoptionSessionId || !promoteDraftTabs) return;
    // The human tab owner of main is frozen to unscoped when attaching; must be in the attach/residency of the new sessionId
    // Upgrade before issuing, otherwise session-mismatch will prevent the tab from being closed. IPCs of the same frame are processed sequentially.
    for (const tab of adoptedTabs) {
      if (tab.type !== "browser") continue;
      const remoteSessionId =
        tab.remoteSessionId ?? transport.workspaceRemoteSessionId ?? undefined;
      void promoteDraftTabs({
        tabIds: [tab.id],
        workspaceKey: tab.workspaceKey ?? activeWorkspaceKey,
        ...(remoteSessionId ? { remoteSessionId } : {}),
        sessionId: adoptionSessionId,
      }).catch((error: unknown) => {
        logger.warn("[App] Draft browser tag upgrade owner failed", {
          error: error instanceof Error ? error.message : String(error),
          from: BROWSER_VIEW_DRAFT_SESSION_ID,
          sessionId: adoptionSessionId,
          tabId: tab.id,
        });
      });
    }
  }, [
    activeTaskId,
    activeWorkspaceKey,
    commitSidePaneState,
    sidePaneOwnerId,
    pluginUiTarget.sessionId,
    pluginUiWorkspaceKey,
  ]);

  const pendingFileManagerTarget = useOptionalTabStore((state) => state.pendingFileManagerTarget);
  const requestFileManager = useOptionalTabStore((state) => state.requestFileManager);
  const consumeFileManager = useOptionalTabStore((state) => state.consumeFileManager);
  const handleOpenFileManager = useCallback(
    (target?: FileManagerTarget) => {
      if (
        target &&
        !target.temporaryExternalDirectory &&
        (target.workspaceIdentity?.trim() || target.workspacePath) !== activeWorkspaceKeyRef.current
      ) {
        requestFileManager(target);
        return;
      }
      revealSidePaneForCurrentOwner();
      commitOpenedSidePaneState((current) =>
        openFileManagerSidePane(
          current,
          target ?? {
            workspacePath: workspaceAbsPath,
            ...(workspaceIdentity ? { workspaceIdentity } : {}),
            ...(workspaceRemoteSessionId ? { workspaceRemoteSessionId } : {}),
          },
        ),
      );
    },
    [
      requestFileManager,
      commitOpenedSidePaneState,
      revealSidePaneForCurrentOwner,
      workspaceAbsPath,
      workspaceIdentity,
      workspaceRemoteSessionId,
    ],
  );

  useEffect(() => {
    if (!pendingFileManagerTarget) return;
    const targetKey =
      pendingFileManagerTarget.workspaceIdentity?.trim() || pendingFileManagerTarget.workspacePath;
    if (targetKey !== activeWorkspaceKey) return;
    // It must be consumed after this hook restores the pane memory and owner of the target workspace, and cannot be preemptively written to the old bucket by a sub-shell effect.
    if (!consumeFileManager(pendingFileManagerTarget)) return;
    logger.debug("[FileManager] Open directory in target workspace", {
      workspaceKey: targetKey,
      ownerTaskId: sidePaneOwnerIdRef.current,
    });
    handleOpenFileManager(pendingFileManagerTarget);
  }, [pendingFileManagerTarget, activeWorkspaceKey, consumeFileManager, handleOpenFileManager]);

  // Extension view tags (docs/plugins/extension-host.md §8, §16.5): startup page entries, capabilities views.open and
  // The view viewers of file.viewer share this entry.
  const handleOpenExtensionView = useCallback(
    (tab: ExtensionViewSidePaneTab) => {
      revealSidePaneForCurrentOwner();
      commitOpenedSidePaneState((current) => activateExtensionViewSidePane(current, tab));
      logger.info(`[App] Open the right panel mode=extension-view view=${tab.viewId}`);
    },
    [commitOpenedSidePaneState, revealSidePaneForCurrentOwner],
  );

  // Extension log tag (docs/plugins/extension-host.md §16.8): The "Extension log" line on the startup page is shared with the command center.
  const handleOpenExtensionLogs = useCallback(() => {
    revealSidePaneForCurrentOwner();
    commitOpenedSidePaneState(activateExtensionLogsSidePane);
    logger.info("[App] Open the right panel mode=extension-logs");
  }, [commitOpenedSidePaneState, revealSidePaneForCurrentOwner]);

  /**
   * `.xlsx` diversion: When the built-in viewing panel is available, open the spreadsheets panel tab and inject the document to be opened.
   * When the capability gate fails or subsequent failure occurs, fallback returns to the old Preview Pane link (docs/ui/office-file-preview.md entry route).
   * The plugin viewer (file.viewer, docs/plugins/extension-host.md §16.5) comes after the `.xlsx` constants and before the built-in preview:
   * view opens an extended view tag for each file; surface follows the same panel process (open_document) below.
   * Returning true means that the current opening has been accepted; the synchronization gate is accepted when it passes, and fallback occurs only when asynchronous failure occurs.
   */
  const routeOfficeViewerFile = useCallback(
    (source: CodeViewerSource, fallback: () => void): boolean => {
      if (source.type !== "file" || !source.path) return false;
      // 1. Check the built-in `.xlsx` constants first, and the behavior remains unchanged; 2. Then check the plug-in declaration.
      const officeRoute = matchOfficeViewerSurfaceRoute(source.path);
      const pluginRoute = officeRoute ? null : routeFileViewer(source.path);
      if (!officeRoute && !pluginRoute) return false;
      const sessionId = pluginUiTarget.sessionId;
      const bridge = services.pluginUiBridgeService;
      // Source’s own ownership is given priority: file links can point to other workspaces, and old links read files according to source ownership;
      // The panel, its MCP server, and pane session are all bound to the current workspace, and the source belongs to other workspaces.
      // (even locally) cannot be addressed correctly, the old link must be rolled back, and external paths cannot be mapped into the current workspace.
      // Identity inheritance semantics align legacy links (AnimatedSidePanePanel's code-viewer services parsing):
      // When source explicitly brings the workspace root, the identity will not be inherited from the current workspace - the identity is optional, and if missing, the root path will be used as the identity;
      // Otherwise, the cross-workspace source with missing identity will pass the ownership check and map the files with the same name under other roots into the current workspace.
      const sourceHasOwnWorkspace = source.workspacePath !== undefined;
      const sourceWorkspaceIdentity = sourceHasOwnWorkspace
        ? source.workspaceIdentity
        : (source.workspaceIdentity ?? workspaceIdentity);
      const sourceRemoteSessionId = source.workspaceRemoteSessionId ?? workspaceRemoteSessionId;
      const sourceWorkspaceKey =
        sourceWorkspaceIdentity?.trim() || (source.workspacePath ?? workspaceAbsPath);
      const shellWorkspaceKey = workspaceIdentity?.trim() || workspaceAbsPath;
      const sourceInLocalShellWorkspace =
        (!source.workspacePath ||
          areWorkspaceFilePathsEqual(source.workspacePath, workspaceAbsPath)) &&
        sourceWorkspaceKey === shellWorkspaceKey &&
        !sourceRemoteSessionId &&
        !workspaceRemoteSessionId &&
        !isRemoteWorkspaceIdentity(sourceWorkspaceIdentity ?? "");
      // The plug-in viewer only works on files in the local workspace (§16.5); the view viewer does not require a session.
      if (!sourceInLocalShellWorkspace || !optionalPlatform?.pluginSandbox) return false;
      // Strict relativization: paths outside the workspace/out-of-bounds paths return null and fall back, never degenerating into file names.
      //(open_document is parsed with the current workspace as the root, and the file name will silently open another file with the same name).
      const relativePath = resolveOfficeViewerDocumentPath({
        workspacePath: source.workspacePath ?? workspaceAbsPath,
        filePath: source.path,
      });
      if (!relativePath) return false;
      if (pluginRoute?.target.kind === "view") {
        if (!pluginRoute.view) return false;
        logger.lifecycle.info("[extension-slots] file viewer routed", {
          itemId: pluginRoute.itemId,
          target: "view",
          path: relativePath,
        });
        handleOpenExtensionView(
          buildFileViewerTab(pluginRoute.view, {
            path: relativePath,
            workspace: {
              workspacePath: workspaceAbsPath,
              ...(workspaceIdentity ? { workspaceIdentity } : {}),
            },
          }),
        );
        return true;
      }
      const route = officeRoute ?? {
        pluginId: pluginRoute!.pluginId,
        surfaceId: pluginRoute!.target.id,
      };
      if (!sessionId || !bridge) return false;
      if (pluginRoute) {
        logger.lifecycle.info("[extension-slots] file viewer routed", {
          itemId: pluginRoute.itemId,
          target: "surface",
          path: relativePath,
        });
      }
      void (async () => {
        try {
          const surfaces = await bridge.listSurfaces({
            workspacePath: workspaceAbsPath,
            ...(workspaceIdentity ? { workspaceIdentity } : {}),
          });
          const surface =
            surfaces.find(
              (item) => item.pluginId === route.pluginId && item.id === route.surfaceId,
            ) ?? null;
          if (!surface) throw new Error(`office viewer surface not found: ${route.surfaceId}`);
          const request: OpenPluginUiSideTabRequest = {
            parentSessionId: sessionId,
            surfaceId: surface.id,
            serverName: surface.server,
            pluginId: surface.pluginId,
            resourceUri: surface.resourceUri,
            instanceId: `file:${relativePath}`,
            title: source.title || getPathLeaf(source.path),
            workspacePath: workspaceAbsPath,
            ...(workspaceIdentity ? { workspaceIdentity } : {}),
            remoteSessionId: workspaceRemoteSessionId ?? null,
          };
          // One instance tab per file: different files coexist without overwriting each other, and the same file is defocused according to the determined tab ID.
          revealSidePaneForCurrentOwner();
          commitOpenedSidePaneState((current) =>
            openPluginUiSidePane(current, {
              ...request,
              workspaceKey: workspaceIdentity?.trim() || workspaceAbsPath,
            }),
          );
          logger.debug("[App] Open the office viewing panel and load files", {
            surfaceId: surface.id,
            path: source.path,
            workspaceKey: workspaceIdentity?.trim() || workspaceAbsPath,
          });
          queueOfficeViewerPendingOpen({
            tabId: buildPluginUiSidePaneTabId(request),
            relativePath,
            source,
            onFallback: fallback,
          });
        } catch (error) {
          logger.warn(
            "[office-viewer] Failed to offload to view panel, fall back to Preview Pane preview",
            {
              path: source.path,
              message: error instanceof Error ? error.message : String(error),
            },
          );
          fallback();
        }
      })();
      return true;
    },
    [
      commitOpenedSidePaneState,
      handleOpenExtensionView,
      optionalPlatform,
      pluginUiTarget.sessionId,
      revealSidePaneForCurrentOwner,
      routeFileViewer,
      services,
      workspaceAbsPath,
      workspaceIdentity,
      workspaceRemoteSessionId,
    ],
  );

  const handleNavigateFileManager = useCallback(
    (tabId: string, source: CodeViewerSource) => {
      // When clicking .xlsx in the file-manager tab of the file tree, the view panel tab is changed to open, and the preview area of ​​this tab does not move.
      const fallback = () =>
        commitSidePaneState((current) => navigateFileManagerSidePane(current, tabId, source));
      if (routeOfficeViewerFile(source, fallback)) return;
      fallback();
    },
    [commitSidePaneState, routeOfficeViewerFile],
  );

  // After the file link positioning is executed, it will be reported by the preview and recorded on the corresponding tab; remounting and content refresh will no longer repeat the positioning (docs/ui/preview-pane.md).
  const handleCodeViewerFocusRequestApplied = useCallback(
    (tabId: string, requestId: string) => {
      const current = latestSidePaneMemoryRef.current.sidePaneState;
      if (markCodeViewerFocusRequestApplied(current, tabId, requestId) === current) return;
      commitSidePaneState((state) => markCodeViewerFocusRequestApplied(state, tabId, requestId));
    },
    [commitSidePaneState],
  );

  const handleOpenCodeViewer = useCallback(
    (source: CodeViewerSource) => {
      const fallback = () => {
        revealSidePaneForCurrentOwner();
        commitOpenedSidePaneState((current) => {
          const next = openCodeViewerSidePane(current, source, sidePaneOwnerIdRef.current);
          const activeTab = getActiveSidePaneTab(next);
          const activePath =
            activeTab?.type === "code-viewer" ? (activeTab.source.path ?? "none") : "none";
          logger.info(
            `[App] Switch the right panel mode=code-viewer workspace=${workspaceAbsPath} title=${source.title} path=${activePath} tabs=${next.tabs.length}`,
          );
          return next;
        });
      };
      if (routeOfficeViewerFile(source, fallback)) return;
      fallback();
    },
    [
      commitOpenedSidePaneState,
      revealSidePaneForCurrentOwner,
      routeOfficeViewerFile,
      workspaceAbsPath,
    ],
  );

  const handleOpenCodeViewers = useCallback(
    (sources: readonly CodeViewerSource[]) => {
      if (sources.length === 0) return;
      revealSidePaneForCurrentOwner();
      commitOpenedSidePaneState((current) => {
        const next = openCodeViewerSidePanes(current, sources, sidePaneOwnerIdRef.current, 0);
        logger.info(
          `[App] Batch open right preview workspace=${workspaceAbsPath} sources=${sources.length} tabs=${next.tabs.length}`,
        );
        return next;
      });
    },
    [commitOpenedSidePaneState, revealSidePaneForCurrentOwner, workspaceAbsPath],
  );

  const handleOpenBrowserUrl = useCallback(
    (request: string | EmbeddedBrowserOpenUrlRequest) => {
      const payload: EmbeddedBrowserOpenUrlRequest =
        typeof request === "string" ? { url: request, disposition: "foreground-tab" } : request;
      const sourceWorkspaceKey = payload.workspaceKey ?? activeWorkspaceKeyRef.current;
      const sourceSessionId = payload.sessionId ?? sidePaneOwnerIdRef.current;
      const sourceRemoteSessionId =
        payload.remoteSessionId ?? workspaceRemoteSessionId ?? undefined;
      const isCurrentOwner =
        sourceWorkspaceKey === activeWorkspaceKeyRef.current &&
        (sourceRemoteSessionId ?? "") === (workspaceRemoteSessionId ?? "") &&
        sourceSessionId === sidePaneOwnerIdRef.current;
      if (!supportsEmbeddedBrowser) {
        // There is no built-in browser panel on the web side. Return to the new browser tab here to at least ensure that external links are accessible.
        window.open(payload.url, "_blank", "noopener,noreferrer");
        return;
      }

      // Interaction description: The message area is only responsible for throwing out the intention of "open this URL".
      // The real webview navigation, address verification and panel display are still handled uniformly on the side of the browser panel.
      const isShareUrl = /^https?:\/\/[^/]+\/(?:cn\/)?share\/[^/]+$/u.test(payload.url);
      const targetTabId = `browser:${createUuid()}`;
      // When the guest controlled by the Agent triggers a popup, the new page still belongs to the model operation link; it cannot be
      // Treat as a newly opened Browser tab by a human, inheriting the free size/zoom preference saved in setting.json.
      const agentOpened = isAgentOpenedBrowserPopup(payload);
      // The webview popup event originally only carried the URL, and the late conversation 1 event would be replaced by the current conversation 2
      // The owner takes over. Keep the source scope and only grab focus when the source is still the current owner.
      if (!isShareUrl && isCurrentOwner) {
        setBrowserNavigationRequest({
          id: createUuid(),
          targetTabId,
          url: payload.url,
        });
      }
      if (isCurrentOwner) revealSidePaneForCurrentOwner();
      logger.info(
        `[App] ${isCurrentOwner ? "switch" : "Background mount"}right panel mode=browser workspace=${sourceWorkspaceKey} sessionId=${sourceSessionId} url=${payload.url}`,
      );
      commitOpenedSidePaneState((current) =>
        isShareUrl
          ? openOrActivateBrowserSidePaneByUrl(current, {
              initialUrl: payload.url,
              ownerTaskId: sourceSessionId,
              workspaceKey: sourceWorkspaceKey,
              ...(sourceRemoteSessionId ? { remoteSessionId: sourceRemoteSessionId } : {}),
            })
          : openBrowserSidePane(current, {
              tabId: targetTabId,
              initialUrl: payload.url,
              ownerTaskId: sourceSessionId,
              workspaceKey: sourceWorkspaceKey,
              // Both paths already have owners, and the remoteSessionId is not borrowed from the current UI; it must be frozen on creation.
              ...(sourceRemoteSessionId ? { remoteSessionId: sourceRemoteSessionId } : {}),
              activate: isCurrentOwner,
              agentOpened,
            }),
      );
    },
    [
      commitOpenedSidePaneState,
      revealSidePaneForCurrentOwner,
      supportsEmbeddedBrowser,
      workspaceAbsPath,
      workspaceRemoteSessionId,
    ],
  );

  const handleToggleBrowser = useCallback(() => {
    if (!supportsEmbeddedBrowser) {
      // Capability boundary: Web/mobile currently does not support Electron webview and does not create Browser side pane.
      logger.info(
        `[App] The current shell does not support the embedded browser and ignores the switch request workspace=${workspaceAbsPath}`,
      );
      return;
    }

    commitOpenedSidePaneState((current) => {
      const activeTab = getActiveSidePaneTab(current);
      const closingActiveBrowser =
        activeTab?.type === "browser" &&
        sidePaneOwnerKey(activeTab.ownerTaskId) === sidePaneOwnerKey(sidePaneOwnerIdRef.current);
      const next = toggleBrowserSidePane(
        current,
        sidePaneOwnerIdRef.current,
        workspaceRemoteSessionId,
      );
      if (!closingActiveBrowser) {
        revealSidePaneForCurrentOwner();
      }
      const nextActiveTab = getActiveSidePaneTab(next);
      logger.info(
        `[App] Switch the right panel mode=${nextActiveTab?.type ?? "none"} workspace=${workspaceAbsPath} tabs=${next?.tabs.length ?? 0}`,
      );
      return next;
    });
  }, [
    commitOpenedSidePaneState,
    revealSidePaneForCurrentOwner,
    supportsEmbeddedBrowser,
    workspaceAbsPath,
    workspaceRemoteSessionId,
  ]);

  const handleOpenBrowserTab = useCallback(() => {
    if (!supportsEmbeddedBrowser) {
      // Capability boundary: Web/mobile currently does not support Electron webview and does not create Browser side pane.
      logger.info(
        `[App] The current shell does not support embedded browsers and ignores new requests workspace=${workspaceAbsPath}`,
      );
      return;
    }

    revealSidePaneForCurrentOwner();
    commitOpenedSidePaneState((current) => {
      const next = openBrowserSidePane(current);
      const activeTab = getActiveSidePaneTab(next);
      logger.info(
        `[App] Create a new right browser tab=${activeTab?.id ?? "none"} workspace=${workspaceAbsPath} tabs=${next.tabs.length}`,
      );
      return next;
    });
  }, [
    commitOpenedSidePaneState,
    revealSidePaneForCurrentOwner,
    supportsEmbeddedBrowser,
    workspaceAbsPath,
  ]);

  const handleOpenBrowserPermissionSettings = useCallback(
    (origin: string) => {
      if (!supportsEmbeddedBrowser) return;
      revealSidePaneForCurrentOwner();
      commitOpenedSidePaneState((current) =>
        openBrowserPermissionsSidePane(current, {
          origin,
          ownerTaskId: sidePaneOwnerIdRef.current,
          workspaceKey: activeWorkspaceKeyRef.current,
        }),
      );
    },
    [commitOpenedSidePaneState, revealSidePaneForCurrentOwner, supportsEmbeddedBrowser],
  );

  // The following set of Browser View events are authoritative forwarding on the main side.
  // Cannot use isWorkspaceVisible (= !isSettingsTabActive) as the subscription threshold. The settings page is an overlay, the app does not
  // Uninstall, but the flag will become false. After effect cleanup cancels the subscription, the event sent by main will directly go into the black hole: ready will be lost.
  // waitForGuest times out in 10 seconds and deletes tab closeTabDurably. When the user exits the settings page, he or she will see the sidebar is empty.
  // Visibility only expresses "whether to show it to users now" and cannot determine "whether to receive authoritative events"; whether to grab the focus is still determined by shouldReveal
  // The scope is determined by matching, so it no longer relies on isWorkspaceVisible.
  useEffect(() => {
    if (!supportsEmbeddedBrowser || !isDesktop || !platform?.onOpenBrowserUrl) {
      return;
    }

    return platform.onOpenBrowserUrl((request) => {
      // Target=_blank/window.open in webview turns out to be swallowed by the popup strategy.
      // Either let Electron create a BrowserWindow by default. The main process has intercepted and verified the URL,
      // The renderer only places controlled requests on the Browser tab on the right side of the currently visible workspace.
      logger.info(
        `[App] webview requests to open the browser on the right tab workspace=${workspaceAbsPath} url=${request.url} disposition=${request.disposition}`,
      );
      handleOpenBrowserUrl(request);
    });
  }, [handleOpenBrowserUrl, isDesktop, platform, supportsEmbeddedBrowser, workspaceAbsPath]);

  // The Browser Use event carries the workspace/session that was frozen when it was created. The late event is only mounted in the background and cannot grab the current conversation focus.
  const handleBrowserViewReady = useCallback(
    (
      payload: Parameters<NonNullable<IPlatformService["onBrowserViewReady"]>>[0] extends (
        value: infer Payload,
      ) => void
        ? Payload
        : never,
    ) => {
      if (!isDesktop) return;
      const activeScope = {
        workspaceKey: activeWorkspaceKeyRef.current,
        remoteSessionId: workspaceRemoteSessionId ?? undefined,
        ownerTaskId: sidePaneOwnerIdRef.current,
      };
      const result = applyBrowserUseSidePaneEvent(
        latestSidePaneMemoryRef.current.sidePaneState,
        payload,
        activeScope,
      );
      commitSidePaneState(() => result.state);
      if (result.shouldReveal) revealSidePaneForCurrentOwner();
      logger.info(
        `[App] ${result.shouldReveal ? "Expand and activate" : "Background mount"} browser-use tab workspace=${payload.workspaceKey} sessionId=${payload.sessionId} tabId=${payload.tabId}`,
      );
    },
    [commitSidePaneState, isDesktop, revealSidePaneForCurrentOwner, workspaceRemoteSessionId],
  );

  useEffect(() => {
    if (!isDesktop || !platform?.onBrowserViewReady) return;
    return platform.onBrowserViewReady(handleBrowserViewReady);
  }, [handleBrowserViewReady, isDesktop, platform]);

  useEffect(() => {
    if (!isDesktop || !platform?.onBrowserViewOperation) return;
    return platform.onBrowserViewOperation((payload) => {
      const operationUntil = Date.now() + BROWSER_USE_OPERATION_INDICATOR_DURATION_MS;
      commitSidePaneState((current) =>
        markBrowserUseSidePaneTabOperation(current, {
          ...payload,
          operationUntil,
        }),
      );
      // The browser command is of the same order of magnitude as the message flow, and the production environment must not contain info logs.
      logger.debug("[App] browser-use operation", {
        operationUntil,
        sessionId: payload.sessionId,
        tabId: payload.tabId,
        workspaceKey: payload.workspaceKey,
      });
    });
  }, [commitSidePaneState, isDesktop, platform]);

  useEffect(() => {
    if (!isDesktop || !platform?.onBrowserViewVisibility) return;
    return platform.onBrowserViewVisibility((payload) => {
      if (payload.visible && payload.tabId) {
        const result = applyBrowserUseSidePaneVisibilityEvent(
          latestSidePaneMemoryRef.current.sidePaneState,
          { ...payload, tabId: payload.tabId },
          {
            workspaceKey: activeWorkspaceKeyRef.current,
            remoteSessionId: workspaceRemoteSessionId ?? undefined,
            ownerTaskId: sidePaneOwnerIdRef.current,
          },
        );
        if (result.didMatch) {
          activeTabByOwnerRef.current.set(
            `${payload.workspaceKey}::${payload.sessionId}`,
            `browser-use:${payload.tabId}`,
          );
        } else {
          // Visibility is of the same order of magnitude as browser command. Ignore late events and only record development logs to avoid production brushing.
          logger.debug("[App] Ignore browser-use visibility for no existing shell", {
            sessionId: payload.sessionId,
            tabId: payload.tabId,
            workspaceKey: payload.workspaceKey,
          });
        }
        commitSidePaneState(() => result.state);
        if (result.shouldReveal) revealSidePaneForCurrentOwner();
        return;
      }

      const active = getActiveSidePaneTab(latestSidePaneMemoryRef.current.sidePaneState);
      if (
        active?.type === "browser-use" &&
        active.workspaceKey === payload.workspaceKey &&
        (active.remoteSessionId ?? "") === (payload.remoteSessionId ?? "") &&
        active.sessionId === payload.sessionId &&
        active.browserId === payload.browserId &&
        active.browserGeneration === payload.browserGeneration &&
        (payload.tabId === undefined || active.tabId === payload.tabId)
      ) {
        setIsSidePaneCollapsed(true);
      }
    });
  }, [
    commitSidePaneState,
    isDesktop,
    platform,
    revealSidePaneForCurrentOwner,
    workspaceRemoteSessionId,
  ]);

  useEffect(() => {
    if (!isDesktop || !platform?.onBrowserViewCloseTab) return;
    return platform.onBrowserViewCloseTab((payload) => {
      const findTargetId = (state: WorkspaceSidePaneState | null) =>
        state?.tabs.find(
          (tab) =>
            (tab.type === "browser-use" && tab.tabId === payload.tabId) ||
            (tab.type === "browser" && tab.id === payload.tabId),
        )?.id ?? null;

      // The side pane status is stored separately by workspace. If you only search for the target tab in the "currently active workspace", it will be missed.
      // When the Agent closes the tab, the user may have switched to another workspace, and the notification is silently discarded, and the persistent state of the original workspace
      // This tab is still there - after switching back, its corresponding logical tab on the main side no longer exists, and it cannot be closed by clicking ×, becoming a ghost tab.
      // After the notification is brought with the owner scope, it is routed to the memory of the corresponding workspace according to the workspaceKey and deleted directly.
      // Only use workspaceKey for routing and no longer filter by session: main has determined that the tab is closed, and the shell on the renderer side
      // No matter which task it belongs to, it should be converged; the tabId itself is globally unique and there is no chance of accidental deletion across workspaces.
      const targetWorkspaceKey = payload.workspaceKey;
      if (targetWorkspaceKey && targetWorkspaceKey !== activeSidePaneMemoryKeyRef.current) {
        const stored = readTaskSidePaneMemoryState(targetWorkspaceKey);
        const targetId = findTargetId(stored.sidePaneState);
        if (!targetId) return;
        const nextState = closeSidePaneTab(stored.sidePaneState, targetId);
        saveTaskSidePaneMemoryState(targetWorkspaceKey, {
          sidePaneState: nextState,
          isSidePaneCollapsed: stored.isSidePaneCollapsed,
        });
        return;
      }

      commitSidePaneState((current) => {
        const targetId = findTargetId(current);
        if (!targetId) return current;
        return closeSidePaneTabForScope(current, targetId, currentSidePaneScope());
      });
    });
  }, [commitSidePaneState, currentSidePaneScope, isDesktop, platform]);

  useEffect(() => {
    if (!isDesktop || !platform?.onBrowserViewSuspend) return;
    return platform.onBrowserViewSuspend((payload) => {
      commitSidePaneState((current) => {
        const target = current?.tabs.find(
          (tab) =>
            ((tab.type === "browser-use" && tab.tabId === payload.tabId) ||
              (tab.type === "browser" && tab.id === payload.tabId)) &&
            tab.workspaceKey === payload.workspaceKey &&
            (tab.remoteSessionId ?? "") === (payload.remoteSessionId ?? "") &&
            (tab.type === "browser-use"
              ? tab.sessionId === payload.sessionId
              : (tab.ownerTaskId ?? "unscoped") === payload.sessionId),
        );
        if (!target) return current;
        return applyBrowserTabResidencyEvent(current, payload);
      });
    });
  }, [commitSidePaneState, isDesktop, platform]);

  useEffect(() => {
    if (!isDesktop || !platform?.onBrowserViewRestore) return;
    return platform.onBrowserViewRestore((payload) => {
      commitSidePaneState((current) => applyBrowserTabResidencyEvent(current, payload));
    });
  }, [commitSidePaneState, isDesktop, platform]);

  const handleToggleGit = useCallback(() => {
    commitOpenedSidePaneState((current) => {
      if (isOfficeMode && !current?.tabs.some((tab) => tab.type === "git")) return current;
      const closingActiveGit = getActiveSidePaneTab(current)?.type === "git";
      const next = toggleGitSidePane(current);
      if (!closingActiveGit) {
        revealSidePaneForCurrentOwner();
      }
      const activeTab = getActiveSidePaneTab(next);
      logger.info(
        `[App] Switch the right panel mode=${activeTab?.type ?? "none"} workspace=${workspaceAbsPath} tabs=${next?.tabs.length ?? 0}`,
      );
      return next;
    });
  }, [isOfficeMode, commitOpenedSidePaneState, revealSidePaneForCurrentOwner, workspaceAbsPath]);

  const handleOpenGit = useCallback(() => {
    commitOpenedSidePaneState((current) => {
      if (isOfficeMode && !current?.tabs.some((tab) => tab.type === "git")) return current;
      const next = activateGitSidePane(current);
      // File change search only requires "make sure the Git panel is open" and cannot reuse the toggle.
      // If you are already on the Git tab, toggle will turn it off, causing you to switch to the file change range and not see the content.
      revealSidePaneForCurrentOwner();
      logger.info(
        `[App] Open the right panel mode=git workspace=${workspaceAbsPath} tabs=${next.tabs.length}`,
      );
      return next;
    });
  }, [isOfficeMode, commitOpenedSidePaneState, revealSidePaneForCurrentOwner, workspaceAbsPath]);

  const handleOpenTreemapping = useCallback(
    (source?: TreemappingSidePaneTab["source"]) => {
      // Treemapping functionality currently needs to be hidden from the sidebar. Preserve callback shape for message link compatibility,
      // But side pane tabs are no longer created to avoid header or old entries bypassing menu hiding.
      logger.debug(
        `[App] Hidden treemapping sidebar entry workspace=${workspaceAbsPath} source=${source?.kind ?? "current"}`,
      );
    },
    [workspaceAbsPath],
  );

  const handleOpenWhiteboard = useCallback(() => {
    const board = useWhiteboardStore.getState().createBoard({
      defaultNamePrefix: defaultWhiteboardNamePrefix,
      workspaceIdentity,
      workspacePath: workspaceAbsPath,
    });
    revealSidePaneForCurrentOwner();
    commitOpenedSidePaneState((current) => {
      const next = openWhiteboardSidePane(current, {
        boardId: board.id,
        title: board.name,
      });
      logger.info(
        `[App] Open the right panel mode=whiteboard workspace=${workspaceAbsPath} board=${board.id} tabs=${next.tabs.length}`,
      );
      return next;
    });
  }, [
    commitOpenedSidePaneState,
    defaultWhiteboardNamePrefix,
    revealSidePaneForCurrentOwner,
    workspaceAbsPath,
    workspaceIdentity,
  ]);

  const handleOpenNewSidePaneTab = useCallback(() => {
    revealSidePaneForCurrentOwner();
    commitOpenedSidePaneState(activateNewTabSidePane);
  }, [commitOpenedSidePaneState, revealSidePaneForCurrentOwner]);

  const handleOpenPluginMarket = useCallback(() => {
    revealSidePaneForCurrentOwner();
    commitOpenedSidePaneState(activatePluginMarketSidePane);
  }, [commitOpenedSidePaneState, revealSidePaneForCurrentOwner]);

  const handleOpenDeveloperTools = useCallback(() => {
    revealSidePaneForCurrentOwner();
    commitOpenedSidePaneState((current) => {
      const next = activateDeveloperToolsSidePane(current);
      logger.info(
        `[App] Open the right panel mode=developer-tools workspace=${workspaceAbsPath} tabs=${next.tabs.length}`,
      );
      return next;
    });
  }, [commitOpenedSidePaneState, revealSidePaneForCurrentOwner, workspaceAbsPath]);

  const handleOpenTerminalTab = useCallback(() => {
    if (isOfficeMode) return;
    revealSidePaneForCurrentOwner();
    commitOpenedSidePaneState((current) => {
      const title = createTerminalSidePaneTitle(current, workspaceAbsPath);
      const next = openTerminalSidePane(current, {
        title,
        cwd: workspaceAbsPath,
        remoteSessionId: workspaceRemoteSessionId,
      });
      logger.info(
        `[App] Create a new right terminal tab=${title} workspace=${workspaceAbsPath} tabs=${next.tabs.length}`,
      );
      return next;
    });
  }, [
    isOfficeMode,
    commitOpenedSidePaneState,
    revealSidePaneForCurrentOwner,
    workspaceAbsPath,
    workspaceRemoteSessionId,
  ]);

  const handleOpenModelTrajectory = useCallback(
    (params: { taskId: string; title?: string | null }) => {
      if (!params.taskId) {
        return;
      }
      revealSidePaneForCurrentOwner();
      commitOpenedSidePaneState((current) => {
        const next = openModelTrajectorySidePane(current, params);
        logger.info(
          `[App] Open the right panel mode=model-trajectory workspace=${workspaceAbsPath} taskId=${params.taskId} tabs=${next.tabs.length}`,
        );
        return next;
      });
    },
    [commitOpenedSidePaneState, revealSidePaneForCurrentOwner, workspaceAbsPath],
  );

  const handleOpenBackgroundBash = useCallback(
    (request: OpenBackgroundBashSideTabRequest) => {
      revealSidePaneForCurrentOwner();
      commitOpenedSidePaneState((current) => openBackgroundBashSidePane(current, request));
    },
    [commitOpenedSidePaneState, revealSidePaneForCurrentOwner],
  );

  const handleOpenSubagentSession = useCallback(
    (request: OpenScopedSubagentSideTabRequest) => {
      const workspaceKey = request.workspaceIdentity?.trim() || request.workspacePath;
      const rootSessionId = request.rootSessionId ?? request.parentSessionId;
      revealSidePaneForCurrentOwner();
      commitOpenedSidePaneState((current) => {
        const next = openSubagentSessionSidePane(current, {
          workspaceKey,
          workspacePath: request.workspacePath,
          ...(request.workspaceIdentity ? { workspaceIdentity: request.workspaceIdentity } : {}),
          ...(request.remoteSessionId ? { remoteSessionId: request.remoteSessionId } : {}),
          rootSessionId,
          parentSessionId: request.parentSessionId,
          childSessionId: request.childSessionId,
          subagentType: request.subagentType,
          title: request.title,
        });
        lastActiveSubagentTabByRootRef.current.set(rootSessionId, next.activeTabId);
        logger.debug(
          `[App] Open the tab on the right side of the child agent parent=${request.parentSessionId} child=${request.childSessionId} workspace=${workspaceKey}`,
        );
        return next;
      });
    },
    [commitOpenedSidePaneState, revealSidePaneForCurrentOwner],
  );

  const handleOpenSubagentDirectory = useCallback(
    (request: OpenScopedSubagentDirectorySideTabRequest) => {
      const workspaceKey = request.workspaceIdentity?.trim() || request.workspacePath;
      const rootSessionId = request.rootSessionId ?? request.parentSessionId;
      revealSidePaneForCurrentOwner();
      commitOpenedSidePaneState((current) => {
        const next = openSubagentDirectorySidePane(current, {
          workspaceKey,
          workspacePath: request.workspacePath,
          ...(request.workspaceIdentity ? { workspaceIdentity: request.workspaceIdentity } : {}),
          ...(request.remoteSessionId ? { remoteSessionId: request.remoteSessionId } : {}),
          rootSessionId,
          parentSessionId: request.parentSessionId,
        });
        lastActiveSubagentTabByRootRef.current.set(rootSessionId, next.activeTabId);
        return next;
      });
    },
    [commitOpenedSidePaneState, revealSidePaneForCurrentOwner],
  );

  const handleSyncSubagentSessionTabs = useCallback(
    (request: import("@/lib/workspaceSidePane.js").SyncSubagentSessionTabsRequest) => {
      // The invalid tab of the branch edit/retry belongs to the projection cleanup and does not enter the "recently closed".
      commitSidePaneState((current) => syncSubagentSessionSidePaneTabs(current, request));
    },
    [commitSidePaneState],
  );

  const handleOpenSelectionSideChat = useCallback(
    (request: OpenSelectionSideChatRequest) => {
      const workspaceKey = request.workspaceIdentity?.trim() || request.workspacePath;
      revealSidePaneForCurrentOwner();
      commitOpenedSidePaneState((current) => {
        const staleTab = request.replacesChildSessionId
          ? current?.tabs.find(
              (tab) =>
                tab.type === "selection-side-chat" &&
                tab.workspaceKey === workspaceKey &&
                tab.parentSessionId === request.parentSessionId &&
                tab.childSessionId === request.replacesChildSessionId,
            )
          : undefined;
        const withoutStale = staleTab ? closeSidePaneTab(current, staleTab.id) : current;
        return openSelectionSideChatPane(withoutStale, {
          ...request,
          workspaceKey,
        });
      });
      logger.debug("[App] Open frame selection secondary screen session", {
        childSessionId: request.childSessionId,
        parentSessionId: request.parentSessionId,
        workspaceKey,
      });
    },
    [commitOpenedSidePaneState, revealSidePaneForCurrentOwner],
  );

  const handleOpenPlanDetail = useCallback(
    (request: OpenScopedPlanDetailSideTabRequest) => {
      const workspaceKey = request.workspaceIdentity?.trim() || request.workspacePath;
      revealSidePaneForCurrentOwner();
      commitOpenedSidePaneState((current) =>
        openPlanDetailSidePane(current, {
          ...request,
          workspaceKey,
        }),
      );
      logger.debug("[App] Open the tab on the right of the plan details", {
        parentSessionId: request.parentSessionId,
        toolCallId: request.toolCallId,
        workspaceKey,
      });
    },
    [commitOpenedSidePaneState, revealSidePaneForCurrentOwner],
  );

  const handleOpenPluginUi = useCallback(
    (request: OpenPluginUiSideTabRequest) => {
      const workspaceKey = request.workspaceIdentity?.trim() || request.workspacePath;
      revealSidePaneForCurrentOwner();
      commitOpenedSidePaneState((current) =>
        openPluginUiSidePane(current, { ...request, workspaceKey }),
      );
      logger.debug("[App] Open the right tab of the plug-in UI", {
        parentSessionId: request.parentSessionId,
        toolCallId: request.toolCallId,
        pluginId: request.pluginId,
        workspaceKey,
      });
    },
    [commitOpenedSidePaneState, revealSidePaneForCurrentOwner],
  );

  const handleOpenWorkflowRun = useCallback(
    (request: OpenScopedWorkflowRunSideTabRequest) => {
      const workspaceKey = request.workspaceIdentity?.trim() || request.workspacePath;
      // The in-place replacement after "Configuration" is not a one-time opening: the collapsed sidebar remains collapsed.
      const replaceRunId = request.replaceRunId;
      if (replaceRunId === undefined) setIsSidePaneCollapsed(false);
      commitOpenedSidePaneState((current) =>
        replaceRunId === undefined
          ? openWorkflowRunSidePane(current, { ...request, workspaceKey })
          : replaceWorkflowRunSidePane(current, { ...request, workspaceKey, replaceRunId }),
      );
      logger.debug("[App] Open the tab on the right of the workflow execution details", {
        parentSessionId: request.parentSessionId,
        runId: request.runId,
        toolCallId: request.toolCallId,
        workspaceKey,
      });
    },
    [commitOpenedSidePaneState],
  );

  const handleOpenWorkflowRunDirectory = useCallback(
    (request: OpenScopedWorkflowRunDirectorySideTabRequest) => {
      const workspaceKey = request.workspaceIdentity?.trim() || request.workspacePath;
      setIsSidePaneCollapsed(false);
      commitOpenedSidePaneState((current) =>
        openWorkflowRunDirectorySidePane(current, {
          ...request,
          workspaceKey,
        }),
      );
      logger.debug("[App] Open the tab on the right side of the workflow running directory", {
        parentSessionId: request.parentSessionId,
        workspaceKey,
      });
    },
    [commitOpenedSidePaneState],
  );

  const handleOpenWorkflowActorSession = useCallback(
    (request: OpenScopedWorkflowActorSessionSideTabRequest) => {
      const workspaceKey = request.workspaceIdentity?.trim() || request.workspacePath;
      setIsSidePaneCollapsed(false);
      commitOpenedSidePaneState((current) =>
        openWorkflowActorSessionSidePane(current, {
          ...request,
          workspaceKey,
        }),
      );
      logger.debug("[App] Open the right tab of the workflow actor session", {
        actorSessionId: request.actorSessionId,
        parentSessionId: request.parentSessionId,
        runId: request.runId,
        workspaceKey,
      });
    },
    [commitOpenedSidePaneState],
  );

  const handleOpenWorkflowWorkspace = useCallback(
    (request: OpenScopedWorkflowWorkspaceSideTabRequest) => {
      const workspaceKey = request.workspaceIdentity?.trim() || request.workspacePath;
      setIsSidePaneCollapsed(false);
      commitOpenedSidePaneState((current) =>
        openWorkflowWorkspaceSidePane(current, {
          ...request,
          workspaceKey,
        }),
      );
      logger.debug("[App] Open the tab on the right side of the workflow workspace", {
        parentSessionId: request.parentSessionId,
        phaseId: request.phaseId,
        runId: request.runId,
        workspaceKey,
      });
    },
    [commitOpenedSidePaneState],
  );

  /**
   * Browser tab reused by URL (the starting point of HTML product development).
   *
   * There are three differences from `handleOpenBrowserUrl`:
   * ① Click the URL to claim instead of opening a new one every time; ② When hitting an existing tab, a navigation request is still sent - webview
   * Stop at the old byte, `initialUrl` has not changed, and the navigation will not run again when mounting.
   * (UnifiedBrowserView's `lastAppliedInitialUrlRef` is deduplicated by URL), v2 will never be displayed;
   * ③ Attribution is given by the caller, and **constantly activated** - this path is only triggered by the user clicking on the product, no
   * `isCurrentOwner` kind of background mounting situation (see the note at ownerTaskId below for details).
   */
  const openFileUrlInBrowserSidePane = useCallback(
    (params: { url: string; ownerTaskId: string; workspaceKey: string }) => {
      const state = latestSidePaneMemoryRef.current.sidePaneState;
      const existing = findBrowserSidePaneTabByUrl(state, {
        initialUrl: params.url,
        ownerTaskId: params.ownerTaskId,
        workspaceKey: params.workspaceKey,
      });
      const targetTabId = existing?.id ?? `browser:${createUuid()}`;
      setBrowserNavigationRequest({ id: createUuid(), targetTabId, url: params.url });
      // Like the product tab, it only sets the current folded state and does not drop the disk preference: the attribute is written as params.ownerTaskId.
      // And revealSidePaneForCurrentOwner will record false under the name of the **current** owner - the central one
      // The two are not the same person on the path.
      setIsSidePaneCollapsed(false);
      commitOpenedSidePaneState((current) =>
        openOrActivateBrowserSidePaneByUrl(current, {
          initialUrl: params.url,
          tabId: targetTabId,
          // Ownership is explicitly frozen and does not rely on stampSidePaneTabsOwnership to cover the current owner: the central product chip
          // First handleSelectTaskInChat and then handleOpenWorkflowArtifact, in the same synchronization block
          // sidePaneOwnerIdRef still stops at the previous session. browser tab visibility narrowed by ownerTaskId
          // (The default branch of isSidePaneTabVisibleInScope), if you cover the wrong tab, it will no longer be visible after the tab switch is settled.
          // The product tab is not afraid of this move because it is narrowed by parentSessionId.
          ownerTaskId: params.ownerTaskId,
          workspaceKey: params.workspaceKey,
        }),
      );
      return targetTabId;
    },
    [commitOpenedSidePaneState],
  );

  /**
   * The **only** landing point for product clicks is: html. If you can open the built-in browser, open the page directly. Otherwise, open the product tab.
   *
   * The missing section is `sourcePath`: the run side panel has it (it has been closed through the journal), and the pill summary is deliberately not included.
   * (Status frame volume, see `workflowRunArtifactSummarySchema`). Check the journal here if you are absent.
   * If the query fails, the old CLI does not have this query, and the product has no source at all, all will be returned to the product tab - the click will never fail.
   */
  const handleOpenWorkflowArtifact = useCallback(
    (request: OpenScopedWorkflowArtifactSideTabRequest) => {
      const workspaceKey = request.workspaceIdentity?.trim() || request.workspacePath;
      const openArtifactTab = () => {
        setIsSidePaneCollapsed(false);
        commitOpenedSidePaneState((current) =>
          openWorkflowArtifactSidePane(current, {
            ...request,
            workspaceKey,
          }),
        );
        logger.debug("[App] Open the tab on the right side of the workflow product", {
          artifactId: request.artifactId,
          parentSessionId: request.parentSessionId,
          runId: request.runId,
          workspaceKey,
        });
      };

      if (
        !shouldOpenWorkflowArtifactInBrowser({
          contentType: request.contentType,
          supportsEmbeddedBrowser,
          workspaceIdentity: request.workspaceIdentity,
          remoteSessionId: request.remoteSessionId,
        })
      ) {
        openArtifactTab();
        return;
      }

      const openInBrowser = (sourcePath: string) => {
        // The sourcePath relative to the workspace is spelled with workspacePath to get the real location of the machine; it is the same as the one on the product card.
        // "Open in browser" takes the same path (localSourcePath of WorkflowArtifactSidePane).
        const url = toFileUrl(joinFilePath(request.workspacePath, sourcePath));
        const tabId = openFileUrlInBrowserSidePane({
          url,
          ownerTaskId: request.parentSessionId,
          workspaceKey,
        });
        logger.debug("[App] html product directly opens the browser tab", {
          artifactId: request.artifactId,
          parentSessionId: request.parentSessionId,
          runId: request.runId,
          tabId,
          workspaceKey,
        });
      };

      const knownSourcePath = request.sourcePath?.trim();
      if (knownSourcePath) {
        openInBrowser(knownSourcePath);
        return;
      }

      void (async () => {
        try {
          // The criterion has been guaranteed to be a local workspace (without workspaceIdentity / remoteSessionId),
          // Only workspacePath is taken here.
          const result = await pixcodeAgentService.conversationWorkflowRunArtifactsV4({
            workspacePath: request.workspacePath,
            sessionId: request.parentSessionId,
            runId: request.runId,
          });
          const sourcePath = result.artifacts
            .find((artifact) => artifact.id === request.artifactId)
            ?.sourcePath?.trim();
          if (!sourcePath) {
            logger.debug("[App] html product has no workspace source, return to product tab", {
              artifactId: request.artifactId,
              runId: request.runId,
            });
            openArtifactTab();
            return;
          }
          openInBrowser(sourcePath);
        } catch (error) {
          logger.warn("[App] Failed to check product origin, return product tab", {
            artifactId: request.artifactId,
            error: error instanceof Error ? error.message : String(error),
            runId: request.runId,
          });
          openArtifactTab();
        }
      })();
    },
    [
      commitOpenedSidePaneState,
      openFileUrlInBrowserSidePane,
      supportsEmbeddedBrowser,
      pixcodeAgentService,
    ],
  );

  const closeSelectionSideChatRuntime = useCallback(
    (
      tab: Extract<WorkspaceSidePaneTab, { type: "selection-side-chat" }>,
      sessionService = pixcodeSessionService,
    ) => {
      clearSelectionSideChat(tab.childSessionId);
      clearConversationSelectionReferenceScope(tab.childSessionId, tab.workspaceKey);
      void sessionService
        .closeSession({
          workspacePath: tab.workspacePath,
          ...(tab.workspaceIdentity ? { workspaceIdentity: tab.workspaceIdentity } : {}),
          sessionId: tab.childSessionId,
        })
        .catch((error) => {
          if (String(error).includes("sessionNotFound")) return;
          logger.warn("[App] Failed to close box selection secondary screen runtime", {
            childSessionId: tab.childSessionId,
            error: error instanceof Error ? error.message : String(error),
          });
        });
    },
    [pixcodeSessionService],
  );

  useEffect(() => {
    const subscription = subscribeTasksRemoved(
      {
        windowControllerService,
        pixcodeTaskService,
        workspacePath: workspaceAbsPath,
        workspaceIdentity,
      },
      (signal) => {
        if (signal.permanentlyDeleted) {
          logger.debug("[archive-management] Synchronous permanent deletion cleanup", {
            count: signal.taskIds.length,
            workspaceIdentity: signal.workspaceIdentity,
          });
          for (const taskId of signal.taskIds) {
            if (signal.permanentlyDeleted) {
              clearBrowserRecentVisitsForTask(
                signal.workspaceIdentity?.trim() || signal.workspacePath,
                taskId,
              );
            }
            usePixCodeSessionStore
              .getState()
              .removeTaskState(signal.workspacePath, taskId, signal.workspaceIdentity);
            forgetWorkspaceConversation(signal, taskId);
          }
        }
        // After the task is archived/deleted, it leaves the list. The tab under its name no longer has a scope to display, and it cannot be closed from the UI after it remains.
        // Browser / browser-use closes the guest through main and removes the shell through BrowserViewCloseTab. Only other tabs are closed here.
        const workspaceKey = signal.workspaceIdentity?.trim() || signal.workspacePath;
        const isClosing = (tab: WorkspaceSidePaneTab) =>
          tab.type !== "browser" &&
          tab.type !== "browser-use" &&
          signal.taskIds.some((taskId) => isSidePaneTabOwnedByTask(tab, workspaceKey, taskId));
        // Bug root cause: The signal covers all workspaces in the window, and the session service of the current Provider belongs to the displayed workspace;
        // Using it to close the side chat sub-session of other workspaces (possibly on the remote host) will send the wrong host and runtime leaks. Resolved by signal's workspace.
        const { baseServices, sessionsById } = useRemoteWorkspaceSessionStore.getState();
        const signalSessionService = resolveWorkspaceServicesForTarget({
          currentContextServices: services,
          resolvedRemoteSessionId: signal.remoteSessionId ?? null,
          baseServices,
          sessionsById,
          isRemoteTarget: Boolean(signal.remoteSessionId),
        }).pixcodeSessionService;
        const releaseRuntimes = (tabs: WorkspaceSidePaneTab[]) => {
          for (const tab of tabs) {
            if (tab.type === "selection-side-chat") {
              closeSelectionSideChatRuntime(tab, signalSessionService);
            }
            if (tab.type === "terminal") sidePaneTerminalSessionRegistry.release(tab.id);
          }
        };
        for (const taskId of signal.taskIds) {
          clearConversationSelectionReferenceScope(taskId, workspaceKey);
        }

        if (workspaceKey !== activeSidePaneMemoryKeyRef.current) {
          const stored = readTaskSidePaneMemoryState(workspaceKey);
          const closingTabs = stored.sidePaneState?.tabs.filter(isClosing) ?? [];
          if (closingTabs.length === 0) return;
          releaseRuntimes(closingTabs);
          saveTaskSidePaneMemoryState(workspaceKey, {
            sidePaneState: closingTabs.reduce<WorkspaceSidePaneState | null>(
              (state, tab) => closeSidePaneTab(state, tab.id),
              stored.sidePaneState,
            ),
            isSidePaneCollapsed: stored.isSidePaneCollapsed,
          });
        } else {
          const closingTabs =
            latestSidePaneMemoryRef.current.sidePaneState?.tabs.filter(isClosing) ?? [];
          if (closingTabs.length === 0) return;
          releaseRuntimes(closingTabs);
          const closingIds = closingTabs.map((tab) => tab.id);
          commitSidePaneState((current) =>
            closeSidePaneTabs(current, closingIds, currentSidePaneScope()),
          );
        }
        logger.info("[App] Archive or delete a task, close its right panel label", {
          taskIds: signal.taskIds,
          workspaceKey,
        });
      },
    );
    return () => subscription?.dispose();
  }, [
    closeSelectionSideChatRuntime,
    commitSidePaneState,
    currentSidePaneScope,
    services,
    windowControllerService,
    workspaceAbsPath,
    workspaceIdentity,
    pixcodeTaskService,
  ]);

  // Subscribe to the "Open model call trace" request: initiated through the singleton store deep in the menu, here press the workspaceKey to match and then consume.
  useModelTrajectoryOpenBridge(
    workspaceIdentity?.trim() || workspaceAbsPath,
    handleOpenModelTrajectory,
  );

  const handleToggleTerminal = useCallback(() => {
    setIsTerminalOpen((open) => {
      if (isOfficeMode && !open) return open;
      const nextOpen = !open;
      logger.info("[App] Switch bottom terminal panel", {
        open: nextOpen,
        workspace: workspaceAbsPath,
      });
      return nextOpen;
    });
  }, [isOfficeMode, workspaceAbsPath]);

  const handleToggleSidebar = useCallback(() => {
    setIsSidebarVisible((visible) => !visible);
  }, []);

  const handleToggleSidePaneCollapse = useCallback(() => {
    const nextCollapsed = !latestSidePaneMemoryRef.current.isSidePaneCollapsed;
    setIsSidePaneCollapsed(nextCollapsed);
    saveTaskSidePaneCollapsedPreference(
      activeSidePaneMemoryKeyRef.current,
      sidePaneOwnerIdRef.current,
      nextCollapsed,
    );
    // Submit within the same interaction as display and hide to avoid displaying the special empty state first and then having the effect add the label.
    if (!nextCollapsed)
      commitSidePaneState((current) => ensureSidePaneTab(current, currentSidePaneScope()));
    logger.info(
      `[App] ${nextCollapsed ? "close" : "Expand"}right panel workspace=${workspaceAbsPath} tabs=${latestSidePaneMemoryRef.current.sidePaneState?.tabs.length ?? 0}`,
    );
  }, [commitSidePaneState, currentSidePaneScope, setIsSidePaneCollapsed, workspaceAbsPath]);

  const handleCloseCodeViewer = useCallback(() => {
    logger.info(`[App] Close the right panel mode=code-viewer workspace=${workspaceAbsPath}`);
    commitSidePaneState((current) => {
      const next = closeCodeViewerSidePane(current);
      return next;
    });
  }, [commitSidePaneState, currentSidePaneScope, setIsSidePaneCollapsed, workspaceAbsPath]);

  const handleCloseGit = useCallback(() => {
    logger.info(`[App] Close the right panel mode=git workspace=${workspaceAbsPath}`);
    commitSidePaneState((current) => {
      const next = closeGitSidePane(current);
      return next;
    });
  }, [commitSidePaneState, currentSidePaneScope, setIsSidePaneCollapsed, workspaceAbsPath]);

  const handleActivateSidePaneTab = useCallback(
    (tabId: string) => {
      const tab = latestSidePaneMemoryRef.current.sidePaneState?.tabs.find(
        (candidate) => candidate.id === tabId,
      );
      if (
        (tab?.type === "browser" || tab?.type === "browser-use") &&
        tab.residency === "suspended"
      ) {
        const logicalTabId = tab.type === "browser-use" ? tab.tabId : tab.id;
        // The attach side of human tab uses `tab.remoteSessionId ?? workspaceRemoteSessionId` to completely freeze the owner.
        // The same source must be used here, otherwise the existing tabs that did not freeze the field when they were created will have scope mismatches and will never be restored when clicked.
        // The attach side of browser-use does not have this layer of protection, and adding it will cause reverse mismatch, so it is distinguished by type.
        const scopedRemoteSessionId =
          tab.type === "browser-use"
            ? tab.remoteSessionId
            : (tab.remoteSessionId ?? workspaceRemoteSessionId);
        void platform
          ?.browserViewEnsureResident?.({
            tabId: logicalTabId,
            workspaceKey: tab.workspaceKey ?? activeWorkspaceKeyRef.current,
            ...(scopedRemoteSessionId ? { remoteSessionId: scopedRemoteSessionId } : {}),
            sessionId: tab.type === "browser-use" ? tab.sessionId : (tab.ownerTaskId ?? "unscoped"),
          })
          .catch((error) => {
            logger.warn("[App] Failed to activate suspended Browser tab", {
              error: error instanceof Error ? error.message : String(error),
              tabId: logicalTabId,
            });
          });
      }
      commitSidePaneState((current) => {
        const target = current?.tabs.find((candidate) => candidate.id === tabId);
        if (target?.type === "subagent-session" || target?.type === "subagent-directory") {
          lastActiveSubagentTabByRootRef.current.set(target.rootSessionId, target.id);
        }
        return setActiveSidePaneTab(current, tabId);
      });
    },
    [commitSidePaneState, platform, workspaceRemoteSessionId],
  );

  const handleReorderSidePaneTab = useCallback(
    (activeTabId: string, overTabId: string) => {
      commitSidePaneState((current) => reorderSidePaneTab(current, activeTabId, overTabId));
    },
    [commitSidePaneState],
  );

  const rememberClosedSidePaneTabs = useCallback((tabs: WorkspaceSidePaneTab[]) => {
    const restorableTabs = tabs.filter(
      (tab) =>
        tab.type !== "selection-side-chat" && tab.type !== "browser-use" && tab.type !== "new-tab",
    );
    if (restorableTabs.length === 0) {
      return;
    }

    const closedAt = Date.now();
    setAllRecentClosedSidePaneTabs((current) => {
      const closingIds = new Set(restorableTabs.map((tab) => tab.id));
      return [
        ...restorableTabs.map((tab) => ({ tab, closedAt })),
        ...current.filter((item) => !closingIds.has(item.tab.id)),
      ].slice(0, RECENT_CLOSED_SIDE_PANE_TAB_LIMIT);
    });
  }, []);

  const closeBrowserTabsWithAuthority = useCallback(
    async (tabs: readonly WorkspaceSidePaneTab[]): Promise<boolean> => {
      const browserTabs = tabs.filter(
        (tab) => tab.type === "browser" || tab.type === "browser-use",
      );
      if (browserTabs.length === 0) return true;
      if (!platform?.browserViewCloseTab) {
        // Desktop must be deleted by main first; logical tab/recovery snapshot cannot be deleted only when bridge is missing.
        // Otherwise, the closed tab will be resurrected after restarting. The web side does not have guest authority and maintains the original local shutdown semantics.
        if (isDesktop) {
          logger.warn("[App] Main authority missing when closing Browser tab");
          return false;
        }
        return true;
      }
      try {
        await Promise.all(
          browserTabs.map((tab) => {
            // Same source as attach side: human tab goes to workspaceRemoteSessionId, browser-use does not go all the way.
            // If the source is different, the scope will be mismatched → main will deny authorization → the UI shell will never be removed → the tab will not be closed.
            const scopedRemoteSessionId =
              tab.type === "browser-use"
                ? tab.remoteSessionId
                : (tab.remoteSessionId ?? workspaceRemoteSessionId);
            return platform.browserViewCloseTab!({
              tabId: tab.type === "browser-use" ? tab.tabId : tab.id,
              workspaceKey: tab.workspaceKey ?? activeWorkspaceKeyRef.current,
              ...(scopedRemoteSessionId ? { remoteSessionId: scopedRemoteSessionId } : {}),
              sessionId:
                tab.type === "browser-use" ? tab.sessionId : (tab.ownerTaskId ?? "unscoped"),
            });
          }),
        );
        return true;
      } catch (error) {
        logger.warn("[App] Failed to close main authority of Browser tab", {
          error: error instanceof Error ? error.message : String(error),
          tabIds: browserTabs.map((tab) => (tab.type === "browser-use" ? tab.tabId : tab.id)),
        });
        return false;
      }
    },
    [isDesktop, platform, workspaceRemoteSessionId],
  );

  const closeSelectedSidePaneTabs = useCallback(
    async (closingTabs: WorkspaceSidePaneTab[], preferredTabId?: string) => {
      if (closingTabs.length === 0) return;
      const scope = currentSidePaneScope();
      if (!(await closeBrowserTabsWithAuthority(closingTabs))) return;
      for (const tab of closingTabs) {
        if (tab.type === "selection-side-chat") closeSelectionSideChatRuntime(tab);
        if (tab.type === "terminal") sidePaneTerminalSessionRegistry.release(tab.id);
      }
      rememberClosedSidePaneTabs(closingTabs);
      const closingIds = closingTabs.map((tab) => tab.id);
      // Reason for the bug: It is possible to switch conversations/workspaces or create new tabs during main confirmation closing. Vesting vs. closing targets on click
      // Freeze and write back to the original registry after completion; the current visible scope and active tags are parsed according to the scope at completion.
      // After the original instance is uninstalled, ref no longer represents the current tag; the shutdown is still completed, but only the original selected tag is deleted in the latest memory.
      if (!mountedRef.current || scope.workspaceKey !== activeWorkspaceKeyRef.current) {
        const stored = readTaskSidePaneMemoryState(scope.workspaceKey);
        const next = closeSidePaneTabs(stored.sidePaneState, closingIds, scope, preferredTabId);
        saveTaskSidePaneMemoryState(scope.workspaceKey, {
          sidePaneState: next,
          isSidePaneCollapsed: stored.isSidePaneCollapsed,
        });
      } else {
        const liveScope = currentSidePaneScope();
        commitSidePaneState((current) =>
          closeSidePaneTabs(
            current,
            closingIds,
            liveScope,
            liveScope.ownerTaskId === scope.ownerTaskId
              ? (preferredTabId ??
                  (liveScope.ownerTaskId
                    ? lastActiveSubagentTabByRootRef.current.get(liveScope.ownerTaskId)
                    : null))
              : undefined,
          ),
        );
      }
      logger.info("[App] Close right panel tab", { tabIds: closingIds, ...scope });
    },
    [
      closeBrowserTabsWithAuthority,
      closeSelectionSideChatRuntime,
      commitSidePaneState,
      currentSidePaneScope,
      rememberClosedSidePaneTabs,
    ],
  );

  const visibleSidePaneTabs = useCallback(
    () =>
      getVisibleSidePaneTabs(
        latestSidePaneMemoryRef.current.sidePaneState?.tabs ?? [],
        currentSidePaneScope(),
      ),
    [currentSidePaneScope],
  );

  const handleCloseSidePaneTab = useCallback(
    (tabId: string) => {
      void closeSelectedSidePaneTabs(visibleSidePaneTabs().filter((tab) => tab.id === tabId));
    },
    [closeSelectedSidePaneTabs, visibleSidePaneTabs],
  );

  const handleCloseOtherSidePaneTabs = useCallback(
    (tabId: string) => {
      const tabs = visibleSidePaneTabs();
      if (!tabs.some((tab) => tab.id === tabId)) return;
      void closeSelectedSidePaneTabs(
        tabs.filter((tab) => tab.id !== tabId),
        tabId,
      );
    },
    [closeSelectedSidePaneTabs, visibleSidePaneTabs],
  );

  const handleCloseAllSidePaneTabs = useCallback(() => {
    void closeSelectedSidePaneTabs(visibleSidePaneTabs());
  }, [closeSelectedSidePaneTabs, visibleSidePaneTabs]);

  const handleReopenClosedSidePaneTab = useCallback(
    (tabId: string) => {
      const item = allRecentClosedSidePaneTabs.find((entry) => entry.tab.id === tabId);
      if (
        !item ||
        !isSidePaneTabVisibleInScope(item.tab, currentSidePaneScope()) ||
        (isOfficeMode && (item.tab.type === "terminal" || item.tab.type === "git"))
      )
        return;

      // Interaction description: When a tab in the recently closed list is clicked back to open, the right panel needs to be expanded simultaneously.
      // Otherwise, the tab state has been restored, but the user still sees the collapsed state, and will mistakenly think that the click does not take effect.
      revealSidePaneForCurrentOwner();
      commitSidePaneState((sidePaneCurrent) => {
        let restoredTab = item.tab;
        if (item.tab.type === "browser") {
          const {
            residency: _residency,
            residencyGeneration: _residencyGeneration,
            ...browserTab
          } = item.tab;
          restoredTab = { ...browserTab, id: `browser:${createUuid()}` };
        }
        const next = restoreSidePaneTab(sidePaneCurrent, restoredTab);
        if (restoredTab.type === "subagent-session" || restoredTab.type === "subagent-directory") {
          lastActiveSubagentTabByRootRef.current.set(restoredTab.rootSessionId, restoredTab.id);
        }
        return next;
      });
      setAllRecentClosedSidePaneTabs((current) =>
        current.filter((entry) => entry.tab.id !== tabId),
      );
      logger.info(
        `[App] Reopen the recently closed right panel tab=${tabId} workspace=${workspaceAbsPath}`,
      );
    },
    [
      isOfficeMode,
      allRecentClosedSidePaneTabs,
      currentSidePaneScope,
      commitSidePaneState,
      revealSidePaneForCurrentOwner,
      workspaceAbsPath,
    ],
  );

  const handleBrowserNavigationRequestHandled = useCallback((requestId: string) => {
    setBrowserNavigationRequest((current) => (current?.id === requestId ? null : current));
  }, []);

  const handleBrowserPageMetadataChange = useCallback(
    (tabId: string, metadata: BrowserSidePaneMetadata) => {
      // Interaction description: Browser's title/favicon comes from webview events and must be written back by tab id.
      // When multiple Browser tabs coexist, if only one copy of global metadata is stored, the page loaded later will overwrite other tab titles.
      commitSidePaneState((current) => updateBrowserSidePaneTab(current, tabId, metadata));
    },
    [commitSidePaneState],
  );

  const recentClosedSidePaneTabs = useMemo(
    () =>
      allRecentClosedSidePaneTabs.filter(
        (item) =>
          isSidePaneTabVisibleInScope(item.tab, {
            workspaceKey: activeWorkspaceKey,
            ownerTaskId: sidePaneOwnerId,
          }) &&
          (!isOfficeMode || (item.tab.type !== "terminal" && item.tab.type !== "git")),
      ),
    [activeWorkspaceKey, sidePaneOwnerId, allRecentClosedSidePaneTabs, isOfficeMode],
  );

  return {
    // Office mode only hides new entries; the filter panel state will make open terminals and reviews disappear when switching.
    isTerminalOpen,
    markSidePaneDraftPromotion,
    setIsTerminalOpen,
    sidePaneState,
    recentClosedSidePaneTabs,
    isSidePaneCollapsed,
    setIsSidePaneCollapsed,
    isSidebarVisible,
    browserNavigationRequest,
    setBrowserNavigationRequest,
    handleOpenFileManager,
    handleNavigateFileManager,
    handleCodeViewerFocusRequestApplied,
    // callback
    handleOpenCodeViewer,
    handleOpenCodeViewers,
    handleOpenBrowserUrl,
    handleToggleBrowser,
    handleOpenBrowserTab,
    handleOpenBrowserPermissionSettings,
    handleToggleGit,
    handleOpenGit,
    handleOpenTreemapping,
    handleOpenWhiteboard,
    handleOpenDeveloperTools,
    handleOpenExtensionView,
    handleOpenExtensionLogs,
    handleOpenPluginMarket,
    handleOpenNewSidePaneTab,
    handleOpenTerminalTab,
    handleOpenModelTrajectory,
    handleOpenSubagentSession,
    handleOpenBackgroundBash,
    handleOpenSubagentDirectory,
    handleSyncSubagentSessionTabs,
    handleOpenSelectionSideChat,
    handleOpenPlanDetail,
    handleOpenPluginUi,
    handleOpenWorkflowRun,
    handleOpenWorkflowRunDirectory,
    handleOpenWorkflowActorSession,
    handleOpenWorkflowWorkspace,
    handleOpenWorkflowArtifact,
    handleToggleTerminal,
    handleToggleSidebar,
    handleToggleSidePaneCollapse,
    handleCloseCodeViewer,
    handleCloseGit,
    handleActivateSidePaneTab,
    handleReorderSidePaneTab,
    handleCloseSidePaneTab,
    handleCloseOtherSidePaneTabs,
    handleCloseAllSidePaneTabs,
    handleReopenClosedSidePaneTab,
    handleBrowserNavigationRequestHandled,
    handleBrowserPageMetadataChange,
  };
}
