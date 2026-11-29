import type { DraftPluginUiOpenRequest } from "@/plugin-ui/contract.js";
import { usePaneLayoutStore } from "@/v4/paneLayoutStore.js";
import { useWorkbenchGroupStore } from "@/v4/workbenchGroupStore.js";
/* eslint-disable max-lines -- The workspace shell currently arranges the layout linkage of sidebar, chat, terminal and browser pane in a centralized manner. It first keeps the single file closed to avoid breaking up the key layout status to meet the limit of the number of lines.*/
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type {
  CSSProperties,
  ReactNode,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import type { PanelImperativeHandle } from "react-resizable-panels";
import { GripHorizontal, LoaderCircle } from "lucide-react";
import { TID_APP_HEADER } from "@pixcode/shared/test-ids";
// Keep alive: When the workspace tab is actually closed, press the workspaceKey to recycle the side pane terminal's resident PTY/xterm.
// OpenWorkspaceKeys recycling of Terminal.tsx on the lower side of symmetry.
import { sidePaneTerminalSessionRegistry } from "@/terminal/sidePaneTerminalSessionRegistry.js";
import { V4ChatPane } from "@/v4/V4ChatPane.js";
import { V4WorkspaceChatArea } from "@/v4/V4WorkspaceChatArea.js";
import { V4SplitPaneEntryProvider } from "@/v4/splitPaneEntryContext.js";
import {
  readFloatingAnchorPreference,
  SidePaneFullViewConversationHost,
  writeFloatingAnchorPreference,
  type FloatingAnchor,
  type SidePaneFullViewFloating,
  type SidePaneFullViewHostMode,
} from "@/side-pane-full-view/index.js";
import {
  SavedWorkflowHubProvider,
  type SavedWorkflowHubTarget,
} from "@/v4/savedWorkflowHubContext.js";
import {
  WorkflowRunOpenProvider,
  type WorkflowRunOpenTarget,
} from "@/v4/workflowRunOpenContext.js";
import { useConversationDropTarget } from "@/v4/composer/conversationDropTarget.js";
import type { WorkbenchSessionBinding } from "@/v4/workbenchGroupStore.js";
import {
  selectWorkbenchSession,
  type WorkbenchSessionTarget,
} from "@/v4/workbenchSessionPlacement.js";
import {
  usePaneSessionPersistence,
  useRemotePaneSessionLookup,
} from "@/v4/usePaneSessionPersistence.js";
import { requestV4ComposerDraftWorkspaceTransfer } from "@/v4/composer/composerDraftWorkspaceTransfer.js";
import { ProjectComposerMenu, ProjectDirectoryProvider } from "@/project-sidebar/index.js";
import { DesktopTopOverlay } from "@/DesktopTopOverlay.js";
import { DesktopWindowFrame } from "@/DesktopWindowFrame.js";
import { WorkspacePluginPreview } from "@/workspace-plugin-preview/index.js";
import { useIsOfficeMode } from "@/hooks/useInterfaceMode.js";
import { GitBranchSwitcher } from "@/GitBranchSwitcher.js";
import {
  ManagedWorktreeCreationView,
  WorktreeBranchPicker,
  WorktreeToggle,
  useManagedWorktreeCreations,
  useManagedWorktreeSettlements,
  useWorktreeSupport,
} from "@/managed-worktrees/index.js";
import type { ManagedWorktreeCreationSettlement } from "@pixcode/shared";
import { ScopedErrorBoundary } from "@/ErrorBoundary.js";

import { AUTOMATIONS_TOAST_ANCHOR_ID, AutomationsSection } from "@/settings/AutomationsSection.js";
import type {
  SavedWorkflowLaunchTarget,
  SavedWorkflowsOpenArtifactParams,
  SavedWorkflowsOpenRunParams,
} from "@/settings/saved-workflows/SavedWorkflowsSection.js";
import { AutomationsMainBreadcrumbFrame } from "@/settings/AutomationsMainBreadcrumbFrame.js";
import { PluginStorePage } from "@/settings/PluginStorePage.js";
import { TaskFindDialog } from "@/quickpick/TaskFindDialog.js";
import { WebRemoteControlMobileShell } from "@/WebRemoteControlMobileShell.js";
import { resolveTopOverlayLeadingPaddingClass, WorkspaceHeader } from "@/WorkspaceHeader.js";
import { WorkspaceSidebar, type SidebarFileTreeOpenRequest } from "@/WorkspaceSidebar.js";
import { AnimatedSidePanePanel } from "@/app-shell/AnimatedSidePanePanel.js";
import {
  findScreenshotSurfaceTabForRender,
  useBrowserScreenshotSurfaceRequest,
} from "@/browser-use/useBrowserScreenshotSurfaceRequest.js";
import { AnimatedTerminalPanel } from "@/app-shell/AnimatedTerminalPanel.js";
import { SIDE_PANE_DEFAULT_EXPANDED_SIZE } from "@/app-shell/sidePaneLayout.js";
import { useAnimatedResizablePanel } from "@/app-shell/useAnimatedResizablePanel.js";
import { ensureTaskNavigationWorkspace } from "@/app-shell/taskNavigationWorkspace.js";

import {
  resolveWorkspaceShellPanelRadiusPx,
  resolveWorkspaceShellResizeHandleInsetPx,
  resolveWorkspaceShellWindowChromeClass,
} from "@/app-shell/workspaceShellWindowChrome.js";
import {
  getDefaultWebRemoteNavigationHeightPx,
  resolveWebRemoteNavigationDragState,
  resolveWebRemoteNavigationToggleState,
  shouldRenderWebRemoteNavigationPanel,
} from "@/app-shell/webRemoteNavigationLayout.js";
import type { WebRemoteNavigationState } from "@/app-shell/webRemoteNavigationLayout.js";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import { ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable.js";
import { toast } from "@/components/ui/toast.js";
import {
  getGitDirtyFileCount,
  resolveGitBranchTriggerLabel,
} from "@/git-branch-switcher/display.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { useBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { getPathLeaf, toFileUrl } from "@/lib/path.js";
import { buildFileLinkLineFocus } from "@/lib/codeViewer.js";
import { shouldOpenAssistantHtmlInBrowser } from "@/lib/assistantPreviewCards.js";
import { setWorkspaceSidebarResizeActive } from "@/lib/workspaceSidebarResizeState.js";
import { buildTaskWorkspaceKey } from "@/lib/taskQueryCache.js";
import {
  addWorkspacePathOpenRequestListener,
  selectWorkspacePathFileService,
  shouldFallbackWorkspacePathToCodeViewer,
  type WorkspacePathOpenRequest,
} from "@/lib/workspacePathNavigation.js";
import {
  buildSelectionSideChatKey,
  requestSelectionSideChatOpen,
} from "@/lib/selectionSideChatRuntime.js";
import { getActiveSelectionSideChatTab } from "@/lib/workspaceSidePane.js";
import { logger } from "@/logger.js";
import {
  areWorkspaceFilePathsEqual,
  isWorkspaceFilePathInside,
} from "@/workspace-file-tree/model.js";
import type { WorkspaceShellLayoutProps } from "@/app-shell/types.js";
import { isWorkspaceTab } from "@/store/tabStore.js";
import { isSameWorkspaceTab } from "@/store/tabWorkspaceIdentity.js";
import { useTabStore, useTabStoreApi } from "@/store/TabStoreProvider.js";
import { usePixCodeSessionStore } from "@/store/pixcodeSessionStore.js";
import type {
  ComposerMentionPrefill,
  PixCodeSessionStoreState,
} from "@/store/pixcodeSessionStoreTypes.js";

const WEB_REMOTE_CONTROL_MOBILE_QUERY = "(max-width: 767px)";
const WEB_REMOTE_CONTROL_COLLAPSE_ONCE_SESSION_KEY =
  "pixcode:web-remote-control:collapse-navigation-once";
const WEB_REMOTE_CONTROL_VIEWPORT_HEIGHT_FALLBACK_PX = 800;
const WEB_REMOTE_CONTROL_DRAG_CLICK_THRESHOLD_PX = 4;
const WORKSPACE_SIDEBAR_DEFAULT_WIDTH_PX = 264;
const WORKSPACE_SIDEBAR_MIN_WIDTH_PX = 264;
const WORKSPACE_SIDEBAR_MAX_WIDTH_RATIO = 0.5;
const WORKSPACE_SIDEBAR_WIDTH_STORAGE_KEY = "pixcode:workspace-shell:sidebar-width-px";
const LEGACY_WORKSPACE_SHELL_LAYOUT_STORAGE_KEY =
  "react-resizable-panels:workspace-shell-layout:sidebar:content";
const WORKSPACE_SIDEBAR_RESIZE_KEYBOARD_STEP_PX = 16;
const WORKSPACE_SIDEBAR_PANEL_WIDTH_CSS_VAR = "--workspace-sidebar-panel-width";
const WORKSPACE_SIDEBAR_WIDTH_CSS_VAR = "--workspace-sidebar-width";
const CONVERSATION_AUTO_COLLAPSE_SIDE_PANE_WIDTH_PX = 480;
// Reason for fix: WorkspaceShellLayout is a memo component, and the default []/{} will create a new reference each time it is called by default;
// By default, the remote control/local portal reuses constants in these sets to avoid misjudgment of props changes through shallow comparison.
const EMPTY_REMOTE_WORKSPACE_RECOVERY_BY_WORKSPACE_KEY: NonNullable<
  WorkspaceShellLayoutProps["remoteWorkspaceRecoveryByWorkspaceKey"]
> = {};
const CONVERSATION_AUTO_COLLAPSE_SIDEBAR_WIDTH_PX = 360;
const CONVERSATION_AUTO_COLLAPSE_RESIZE_IDLE_MS = 300;
// Performance fix: ResizablePanelGroup receives new panelIds array of deep equals,
// The layout context will be recalculated following the chat streaming render; the semantics of the fixed array will not change with the message.
const WORKSPACE_BODY_PANEL_IDS = ["conversation-column", "browser"];
const WORKSPACE_CONVERSATION_PANEL_IDS = ["conversation", "terminal"];

type WebRemoteNavigationDragSession = {
  pointerId: number;
  startHeightPx: number;
  startY: number;
  didDrag: boolean;
};

type WorkspaceSidebarResizeSession = {
  containerWidthPx: number;
  pointerId: number;
  startWidthPx: number;
  startX: number;
};

// Reason for the bug: The inline callbacks of the header JSX share the Shell render environment, and the old header will string together previous file link callbacks.
// Creating an operation in an independent scope only retains the original store action and workspace identity, and does not change the work tree selection semantics.
function createDraftWorktreeCallbacks(
  setDraftWorktree: PixCodeSessionStoreState["setDraftWorktree"],
  workspacePath: string,
  workspaceIdentity: string | undefined,
) {
  return {
    onSelect: (ref: string | null) => setDraftWorktree(workspacePath, { ref }, workspaceIdentity),
    onCheckedChange: (checked: boolean) =>
      setDraftWorktree(workspacePath, checked ? { ref: null } : null, workspaceIdentity),
  };
}

function clampWorkspaceSidebarWidth(widthPx: number, containerWidthPx?: number) {
  const maxWidthPx =
    containerWidthPx && containerWidthPx > 0
      ? Math.max(
          WORKSPACE_SIDEBAR_MIN_WIDTH_PX,
          containerWidthPx * WORKSPACE_SIDEBAR_MAX_WIDTH_RATIO,
        )
      : Number.POSITIVE_INFINITY;

  return Math.round(Math.max(WORKSPACE_SIDEBAR_MIN_WIDTH_PX, Math.min(widthPx, maxWidthPx)));
}

function readStoredWorkspaceSidebarWidthPx(): number | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(WORKSPACE_SIDEBAR_WIDTH_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? clampWorkspaceSidebarWidth(parsed) : null;
  } catch {
    return null;
  }
}

function readLegacyWorkspaceSidebarWidthRatio(): number | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(LEGACY_WORKSPACE_SHELL_LAYOUT_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as { sidebar?: unknown };
    const ratio = Number(parsed.sidebar);
    return Number.isFinite(ratio) && ratio > 0 ? ratio / 100 : null;
  } catch {
    return null;
  }
}

function persistWorkspaceSidebarWidthPx(widthPx: number) {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(WORKSPACE_SIDEBAR_WIDTH_STORAGE_KEY, String(Math.round(widthPx)));
  } catch {
    // ignore
  }
}

function getWebRemoteControlViewportHeight() {
  if (typeof window === "undefined") {
    return WEB_REMOTE_CONTROL_VIEWPORT_HEIGHT_FALLBACK_PX;
  }

  return window.innerHeight || WEB_REMOTE_CONTROL_VIEWPORT_HEIGHT_FALLBACK_PX;
}

function getIsWebRemoteControlMobileViewport() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia(WEB_REMOTE_CONTROL_MOBILE_QUERY).matches
  );
}

function consumeWebRemoteControlCollapseIntent(): boolean {
  if (typeof window === "undefined") {
    return false;
  }

  try {
    if (window.sessionStorage.getItem(WEB_REMOTE_CONTROL_COLLAPSE_ONCE_SESSION_KEY) === "1") {
      window.sessionStorage.removeItem(WEB_REMOTE_CONTROL_COLLAPSE_ONCE_SESSION_KEY);
      return true;
    }
  } catch {
    // ignore
  }

  return false;
}

function markWebRemoteControlCollapseIntent() {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.sessionStorage.setItem(WEB_REMOTE_CONTROL_COLLAPSE_ONCE_SESSION_KEY, "1");
  } catch {
    // ignore
  }
}

export const WorkspaceShellLayout = memo(function WorkspaceShellLayout(
  props: WorkspaceShellLayoutProps,
) {
  return (
    <ProjectDirectoryProvider isDesktop={props.isDesktop}>
      <WorkspaceShellLayoutContent {...props} />
    </ProjectDirectoryProvider>
  );
});

const WorkspaceShellLayoutContent = memo(function WorkspaceShellLayoutComponent({
  services,
  workspaceReadOnlyReason,
  workspaceMainView,
  pluginStoreOpenVersion,
  openAutomationId,
  openAutomationTab,
  openWorkflow,
  onOpenWorkflowConsumed,
  onOpenSavedWorkflowInHub,
  onWorkspaceMainViewChange,
  onOpenAutomationConsumed,
  handleOpenAutomations,
  handleOpenPluginStore,
  onConnectRemote,
  onSelectRemoteProject,
  onCancelRemoteProject,
  onReconnectRemoteWorkspace,
  onLogout,
  onLogin,
  user,
  reconnectingRemoteWorkspaceKeys,
  remoteWorkspaceRecoveryByWorkspaceKey = EMPTY_REMOTE_WORKSPACE_RECOVERY_BY_WORKSPACE_KEY,
  remoteWorkspaceErrorByWorkspaceKey,

  onCreateTask,
  onCreateConversationTask,
  onCreateConversationTaskOnSource,
  onResolveConversationWorkspace,
  onOpenWorkspace,
  onOpenFolderFromWorkspaceMenu,
  onOpenRemoteWorkspace,
  allowOpenWorkspace = true,
  webRemoteControlWorkspaceSwitcher,
  initialSidebarFileTreeOpen,
  initialWebRemoteControlMobileNavigationIntent,
  webRemoteControlTerminalTransportState,
  allowRemoteWorkspace = true,
  workspaceAbsPath,
  workspaceRemoteSessionId,
  workspaceIdentity,
  isWorkspaceVisible = true,
  isDesktop,
  isMacDesktop,
  isWindowsDesktop,
  workspaceShellPixCodeState,
  theme,
  isMacFullscreen,
  desktopWindowChromeState,
  macWindowControlsLeftPaddingPx,
  windowsWindowControlsRightPaddingPx = 136,
  updateReadyVersion,
  updateState,
  sidebarContainerRef,
  toggleSidebarShortcutLabel,
  newTaskShortcutLabel,
  goBackShortcutLabel,
  goForwardShortcutLabel,
  toggleSidePaneShortcutLabel,
  toggleSidePaneFullViewShortcutLabel,
  canGoBack,
  canGoForward,
  canTaskNavBack,
  canTaskNavForward,
  isTerminalOpen,
  isSidebarVisible,
  isSidePaneOpen,
  sidePaneFullView,
  isBrowserOpen,
  supportsEmbeddedBrowser,
  sidePaneState,
  recentClosedSidePaneTabs,
  projectName,
  workspaceTabs,
  activeTaskId,
  sidePaneOwnerId,
  handleSidePaneDraftPromotion,
  activeTraceId,
  activeSessionId,
  activeTaskProvider,
  resolvedActiveTaskMeta,
  activeTaskTitle,
  activeTaskChangeSummary,
  gitWorktreeReviewSourceId,
  gitWorktreeChangeSummary,
  activeGitSourceId,
  gitState,
  browserNavigationRequest,
  browserRestoreUrls,
  providerConfigFile,
  taskNativeSessionLogFile,
  taskSessionFile,
  conversationFindActiveIndex,
  conversationFindNavigationRequestId,
  conversationFindQuery,
  onConversationFindMatchStateChange,
  searchResultHighlightRequest,
  onSearchResultHighlightDone,
  fileChangeFindActiveIndex,
  fileChangeFindNavigationRequestId,
  fileChangeFindQuery,
  onFileChangeFindMatchCountChange,
  appLogoUrl,
  platform,
  reloadSessionDisabled,
  reloadSessionPending,
  handleReloadSession,
  handleSelectTask,
  handleTaskNavBack,
  handleTaskNavForward,
  handleStartDraftInWorkspace,
  handleOpenCommandCenter,
  handleRefreshGit,
  handleBrowserUrlChange,
  handleBrowserPageMetadataChange,
  handleToggleSidebar,
  handleToggleTerminal,
  handleToggleBrowser,
  handleOpenBrowserTab,
  handleOpenBrowserPermissionSettings,
  handleOpenWhiteboard,
  handleOpenDeveloperTools,
  handleOpenFileManager,
  handleNavigateFileManager,
  handleCodeViewerFocusRequestApplied,
  handleOpenPluginMarket,
  handleOpenTerminalTab,
  handleToggleGit,
  handleOpenGitReview,
  handleToggleSidePane,
  handleOpenBrowserUrl,
  handleOpenCodeViewer,
  handleAutoOpenAssistantPptx,
  handleOpenSubagentSession,
  handleOpenBackgroundBash,
  handleOpenSubagentDirectory,
  handleSyncSubagentSessionTabs,
  handleOpenSelectionSideChat,
  handleOpenPlanDetail,
  handleOpenWorkflowRun,
  handleOpenWorkflowRunDirectory,
  handleOpenWorkflowActorSession,
  handleOpenWorkflowWorkspace,
  handleOpenWorkflowArtifact,
  handleCloseCodeViewer,
  handleCloseGit,
  handleActivateSidePaneTab,
  handleOpenNewSidePaneTab,
  handleReorderSidePaneTab,
  handleCloseSidePaneTab,
  handleCloseOtherSidePaneTabs,
  handleCloseAllSidePaneTabs,
  handleReopenClosedSidePaneTab,
  handleBrowserNavigationRequestHandled,
  setIsTerminalOpen,
  setGitSelectedSourceId,
  taskFindDialogProps,
}: WorkspaceShellLayoutProps) {
  const { intl } = usePixCodeIntl();
  const isOfficeMode = useIsOfficeMode();
  const baseServices = useBaseWorkspaceServices();
  const tabStoreApi = useTabStoreApi();
  useLayoutEffect(
    () =>
      tabStoreApi.subscribe((next, previous) => {
        if (
          next.activeTabId === previous.activeTabId &&
          next.activeWorkspacePath === previous.activeWorkspacePath &&
          next.activeWorkspaceIdentity === previous.activeWorkspaceIdentity
        )
          return;
        // Switching workspaces will not trigger startDraft of the original workspace; cancel the request when the navigation is submitted to avoid accidentally opening a new draft after returning.
        if (!previous.activeWorkspacePath) return;
        const store = usePixCodeSessionStore.getState();
        const identity = previous.activeWorkspaceIdentity ?? undefined;
        const request = store.getWorkspaceState(
          previous.activeWorkspacePath,
          identity,
        ).pluginUiOpenRequest;
        if (request)
          store.clearPluginUiOpenRequest(previous.activeWorkspacePath, request.requestId, identity);
      }),
    [tabStoreApi],
  );
  const isLinuxDesktop = Boolean(isDesktop && !isMacDesktop && !isWindowsDesktop);
  const isWebRemoteControlShell = Boolean(webRemoteControlWorkspaceSwitcher);
  // Windows/Linux originally omitted the outer white space, causing the independent panel to stick to the edge of the window; the desktop uniformly used 4px spacing.
  const hasDesktopPanelInset = isMacDesktop || isWindowsDesktop || isLinuxDesktop;
  const usesInlineWindowControls = Boolean(isWindowsDesktop || isLinuxDesktop);
  const workspaceShellRadiusOptions = {
    isMacDesktop,
    isWindowsDesktop,
    isLinuxDesktop,
    macOSMajorVersion: desktopWindowChromeState?.macOSMajorVersion,
  };
  const workspacePanelRadiusPx = resolveWorkspaceShellPanelRadiusPx(workspaceShellRadiusOptions);
  const workspaceResizeHandleInsetPx = resolveWorkspaceShellResizeHandleInsetPx(
    workspaceShellRadiusOptions,
  );
  const collapsedSidebarWidthPx = hasDesktopPanelInset ? (isWindowsDesktop ? 6 : 4) : 0;
  const [isWebRemoteControlNavigationCollapsed, setIsWebRemoteControlNavigationCollapsed] =
    useState(() => (isWebRemoteControlShell ? consumeWebRemoteControlCollapseIntent() : false));
  const [webRemoteControlNavigationHeightPx, setWebRemoteControlNavigationHeightPx] = useState(
    () => {
      const viewportHeight = getWebRemoteControlViewportHeight();
      return resolveWebRemoteNavigationDragState({
        heightPx: getDefaultWebRemoteNavigationHeightPx(viewportHeight),
        viewportHeight,
      }).heightPx;
    },
  );
  const [isWebRemoteControlTaskSwitching, setIsWebRemoteControlTaskSwitching] = useState(false);
  const [draftHeaderDropTargetController, registerDraftHeaderDropTarget] =
    useConversationDropTarget();
  const workspaceKey = workspaceIdentity?.trim() || workspaceAbsPath;
  const fileTreeOpenRequestIdRef = useRef(0);
  const [fileTreeOpenRequest, setFileTreeOpenRequest] = useState<SidebarFileTreeOpenRequest | null>(
    () =>
      initialSidebarFileTreeOpen
        ? {
            id: 0,
            target: {
              workspacePath: workspaceAbsPath,
              workspaceName: getPathLeaf(workspaceAbsPath),
              workspaceIdentity,
              workspaceRemoteSessionId,
            },
          }
        : null,
  );
  const handleOpenSidebarFiles = useCallback(
    (target: SidebarFileTreeOpenRequest["target"]) => {
      // The file entry is taken by the right tab page, and the request is cleared after consumption to avoid repeated opening when the sidebar is remounted.
      setFileTreeOpenRequest(null);
      handleOpenFileManager(target);
    },
    [handleOpenFileManager],
  );
  const [isWebRemoteControlMobileViewport, setIsWebRemoteControlMobileViewport] = useState(
    getIsWebRemoteControlMobileViewport,
  );
  const [isWebRemoteControlNavigationDragging, setIsWebRemoteControlNavigationDragging] =
    useState(false);
  const webRemoteControlNavigationHeightRef = useRef(webRemoteControlNavigationHeightPx);
  const webRemoteControlNavigationCollapsedRef = useRef(isWebRemoteControlNavigationCollapsed);
  const webRemoteControlNavigationDragRef = useRef<WebRemoteNavigationDragSession | null>(null);
  const suppressWebRemoteControlNavigationClickRef = useRef(false);
  const screenshotSurfaceRequest = useBrowserScreenshotSurfaceRequest(sidePaneState?.tabs ?? []);
  const screenshotSurfaceTab = screenshotSurfaceRequest
    ? findScreenshotSurfaceTabForRender(sidePaneState?.tabs ?? [], screenshotSurfaceRequest)
    : undefined;
  const restorePaneSession = useTabStore((state) =>
    state.tabs.some(
      (tab) =>
        isWorkspaceTab(tab) &&
        tab.restorePaneSession &&
        (tab.workspaceIdentity?.trim() || tab.workspacePath) === workspaceKey,
    ),
  );
  const lookupPaneSession = useRemotePaneSessionLookup(
    workspaceAbsPath,
    workspaceIdentity,
    workspaceRemoteSessionId,
  );
  // The tab determines the startup position, and pane reuses the existing selection for persistence; the remote end is not queried before services are ready.
  usePaneSessionPersistence({
    workspaceKey,
    activeSessionId: activeTaskId,
    draftFocusVersion: workspaceShellPixCodeState.draftFocusVersion,
    enabled: !isWebRemoteControlShell,
    restoreOnStartup: Boolean(isDesktop && restorePaneSession),
    selectSession: (sessionId) => handleSelectTask(workspaceAbsPath, sessionId, workspaceIdentity),
    lookupSession: isDesktop ? lookupPaneSession : undefined,
    onSessionMissing: () => handleStartDraftInWorkspace(workspaceAbsPath, workspaceIdentity),
  });
  const workspaceShellRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const shell = workspaceShellRef.current;
    if (!shell) return;
    const scope =
      "[data-project-sidebar-panel], [data-workspace-conversation-frame], [data-workspace-side-frame]";
    const timers = new Map<HTMLElement, number>();
    let hovered: HTMLElement | null = null;
    let dragging = false;
    const animations = new Map<HTMLElement, Animation>();
    const setVisible = (element: HTMLElement, visible: boolean) => {
      if (element.hasAttribute("data-scrollbar-active") === visible) return;
      const current = getComputedStyle(element).getPropertyValue("--pixcode-scrollbar-thumb");
      animations.get(element)?.cancel();
      element.toggleAttribute("data-scrollbar-active", visible);
      const target = visible
        ? getComputedStyle(element).getPropertyValue("--color-border")
        : "transparent";
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const animation = element.animate(
          [{ "--pixcode-scrollbar-thumb": current }, { "--pixcode-scrollbar-thumb": target }],
          { duration: 200, easing: "ease" },
        );
        animations.set(element, animation);
        animation.onfinish = () => {
          animations.delete(element);
        };
      }
    };
    const hideLater = (element: HTMLElement) => {
      window.clearTimeout(timers.get(element));
      timers.set(
        element,
        window.setTimeout(() => {
          timers.delete(element);
          if (element === hovered || dragging) return;
          setVisible(element, false);
        }, 1000),
      );
    };
    const reveal = (element: HTMLElement) => {
      setVisible(element, true);
      hideLater(element);
    };
    const onScroll = (event: Event) => {
      const element = event.target;
      if (element instanceof HTMLElement && element.closest(scope)) {
        element.setAttribute("data-scrollbar-container", "");
        reveal(element);
      }
    };
    let thumbHovered: HTMLElement | null = null;
    const setThumbHovered = (element: HTMLElement | null) => {
      if (thumbHovered === element) return;
      thumbHovered?.removeAttribute("data-scrollbar-hover");
      thumbHovered = element;
      element?.setAttribute("data-scrollbar-hover", "");
    };
    let pointerFrame = 0;
    let pendingPointer: MouseEvent | null = null;
    const updatePointer = (event: MouseEvent) => {
      let element = event.target instanceof HTMLElement ? event.target : null;
      let next: HTMLElement | null = null;
      if (!element || !element.closest(scope)) {
        setThumbHovered(null);
        if (hovered) hideLater(hovered);
        hovered = null;
        return;
      }
      while (element && shell.contains(element)) {
        if (
          element.scrollHeight <= element.clientHeight &&
          element.scrollWidth <= element.clientWidth
        ) {
          element = element.parentElement;
          continue;
        }
        const rect = element.getBoundingClientRect();
        const vertical =
          element.scrollHeight > element.clientHeight &&
          element.offsetWidth > element.clientWidth &&
          event.clientX >= rect.right - 10 &&
          event.clientX <= rect.right;
        const horizontal =
          element.scrollWidth > element.clientWidth &&
          element.offsetHeight > element.clientHeight &&
          event.clientY >= rect.bottom - 10 &&
          event.clientY <= rect.bottom;
        if (vertical || horizontal) {
          next = element;
          break;
        }
        element = element.parentElement;
      }
      if (!next) {
        // Query mounted nodes instead of retaining removed session/panel DOM in a Set.
        for (const candidate of shell.querySelectorAll<HTMLElement>("[data-scrollbar-container]")) {
          const rect = candidate.getBoundingClientRect();
          if (
            event.clientX >= rect.right - 14 &&
            event.clientX <= rect.right &&
            event.clientY >= rect.top &&
            event.clientY <= rect.bottom &&
            candidate.scrollHeight > candidate.clientHeight
          ) {
            next = candidate;
            break;
          }
        }
      }
      const previous = hovered;
      hovered = next;
      if (previous && previous !== next) hideLater(previous);
      let hitThumb = false;
      if (next) {
        reveal(next);
        const rect = next.getBoundingClientRect();
        const vertical = event.clientX >= rect.right - 14 && next.scrollHeight > next.clientHeight;
        const track = vertical ? next.clientHeight : next.clientWidth;
        const extent = vertical ? next.scrollHeight : next.scrollWidth;
        const offset = vertical ? next.scrollTop : next.scrollLeft;
        const length = Math.min(track, Math.max(32, (track * track) / extent));
        const start = extent > track ? (offset / (extent - track)) * (track - length) : 0;
        const position = vertical
          ? event.clientY - rect.top - next.clientTop
          : event.clientX - rect.left - next.clientLeft;
        hitThumb = position >= start && position <= start + length;
      }
      setThumbHovered(hitThumb ? next : null);
    };
    const onPointerMove = (event: MouseEvent) => {
      pendingPointer = event;
      if (pointerFrame) return;
      pointerFrame = requestAnimationFrame(() => {
        pointerFrame = 0;
        if (pendingPointer) updatePointer(pendingPointer);
        pendingPointer = null;
      });
    };
    const onPointerDown = () => {
      dragging = thumbHovered !== null;
      if (dragging) thumbHovered?.setAttribute("data-scrollbar-dragging", "");
    };
    const onPointerUp = () => {
      dragging = false;
      shell
        .querySelectorAll("[data-scrollbar-dragging]")
        .forEach((element) => element.removeAttribute("data-scrollbar-dragging"));
      shell.querySelectorAll<HTMLElement>("[data-scrollbar-active]").forEach(hideLater);
    };
    const onPointerLeave = () => {
      cancelAnimationFrame(pointerFrame);
      pointerFrame = 0;
      pendingPointer = null;
      setThumbHovered(null);
      const previous = hovered;
      hovered = null;
      if (previous) hideLater(previous);
    };
    const onBlur = () => {
      setThumbHovered(null);
      hovered = null;
      onPointerUp();
    };
    // Capture real scrolling without switching overflow/width; each scrolling container is timed independently to avoid content jitter.
    shell.addEventListener("scroll", onScroll, true);
    shell.addEventListener("mousemove", onPointerMove, true);
    shell.addEventListener("mousedown", onPointerDown, true);
    shell.addEventListener("pointerleave", onPointerLeave);
    window.addEventListener("mouseup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    window.addEventListener("blur", onBlur);
    return () => {
      shell.removeEventListener("scroll", onScroll, true);
      shell.removeEventListener("mousemove", onPointerMove, true);
      shell.removeEventListener("mousedown", onPointerDown, true);
      shell.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("mouseup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("blur", onBlur);
      setThumbHovered(null);
      shell
        .querySelectorAll("[data-scrollbar-dragging]")
        .forEach((element) => element.removeAttribute("data-scrollbar-dragging"));
      cancelAnimationFrame(pointerFrame);
      timers.forEach(window.clearTimeout);
      timers.clear();
      shell
        .querySelectorAll("[data-scrollbar-container]")
        .forEach((element) => element.removeAttribute("data-scrollbar-container"));
      animations.forEach((animation) => animation.cancel());
      animations.clear();
      shell
        .querySelectorAll("[data-scrollbar-active]")
        .forEach((element) => element.removeAttribute("data-scrollbar-active"));
    };
  }, []);

  const workspaceSidebarPanelElementRef = useRef<HTMLDivElement | null>(null);
  const conversationPanelElementRef = useRef<HTMLDivElement | null>(null);
  const conversationAutoCollapseStateRef = useRef({
    handleToggleSidebar,
    handleToggleSidePane,
    isSidebarVisible,
    isSidePaneOpen,
    workspaceKey,
  });
  const conversationAutoCollapseResizeTimerRef = useRef<number | null>(null);
  const workspaceSidebarResizeSessionRef = useRef<WorkspaceSidebarResizeSession | null>(null);
  const [workspaceSidebarPanelWidthPx, setWorkspaceSidebarPanelWidthPx] = useState(
    () => readStoredWorkspaceSidebarWidthPx() ?? WORKSPACE_SIDEBAR_DEFAULT_WIDTH_PX,
  );
  const workspaceSidebarPanelWidthPxRef = useRef(workspaceSidebarPanelWidthPx);
  const openWorkspaceKeys = useMemo(
    () => workspaceTabs.map((tab) => tab.workspaceIdentity?.trim() || tab.workspacePath),
    [workspaceTabs],
  );
  // Keep-alive recycling: When the workspace tab is actually closed (removed from openWorkspaceKeys), the workspace belonging to the workspace will be recycled.
  // Side pane terminal resident session (kill PTY + kill xterm) to avoid orphan process leakage.
  // Cutting the workspace will not let the workspaceKey leave this collection, so the keep-alive session will not be affected.
  // The openWorkspaceKeys recycling logic of Terminal.tsx:145-177 on the lower side of the symmetry.
  useEffect(() => {
    const retained = new Set(openWorkspaceKeys);
    sidePaneTerminalSessionRegistry.releaseByPredicate(
      (entry) => Boolean(entry.workspaceKey) && !retained.has(entry.workspaceKey),
    );
  }, [openWorkspaceKeys]);
  // Full view (docs/ui/side-pane-full-view.md) is a read-only derivation: the original status of the sidebar, panel width, etc. is not changed and will be restored naturally after exiting.
  const fullViewController = isWebRemoteControlShell ? undefined : sidePaneFullView;
  const activeFullView =
    workspaceMainView === "chat" ? (fullViewController?.fullView ?? null) : null;
  const isFullView = activeFullView !== null;
  const fullViewMode: SidePaneFullViewHostMode = !activeFullView
    ? "normal"
    : activeFullView.surface === "conversation"
      ? "conversation"
      : "floating";
  const isFloatingFullView = fullViewMode === "floating";
  const isFullViewRef = useRef(isFullView);
  isFullViewRef.current = isFullView;
  const [fullViewSlotElement, setFullViewSlotElement] = useState<HTMLDivElement | null>(null);
  const [floatingAnchor, setFloatingAnchor] = useState<FloatingAnchor>(
    readFloatingAnchorPreference,
  );
  const handleFloatingAnchorChange = useCallback((anchor: FloatingAnchor) => {
    setFloatingAnchor(anchor);
    writeFloatingAnchorPreference(anchor);
  }, []);
  const handleFullViewFloatingChange = useCallback(
    (floating: SidePaneFullViewFloating) => fullViewController?.setFloating(floating),
    [fullViewController],
  );
  const handleOpenFullViewConversation = useCallback(
    () => fullViewController?.setSurface("conversation"),
    [fullViewController],
  );
  const fullViewConversationTitle =
    activeTaskTitle?.trim() || intl.formatMessage({ id: "taskList.untitled" });
  // The full view retains the task list on the left and the button group in the upper left corner, and the sidebar is only displayed or hidden by the user's switch.
  const isSidebarPanelVisible = isSidebarVisible;
  const {
    panelRef: terminalPanelRef,
    panelElementRef: terminalPanelElementRef,
    isVisible: isTerminalVisible,
  } = useAnimatedResizablePanel({
    // The floating window only hosts the conversation itself; the terminal is only displayed in the conversation tabs of normal view and full view, and the opening and closing status remains unchanged.
    open: isTerminalOpen && !isFloatingFullView,
    expandedSize: "30%",
    rememberExpandedSize: true,
  });
  const {
    panelRef: sidePanePanelRef,
    panelElementRef: sidePanePanelElementRef,
    isVisible: isSidePaneVisible,
  } = useAnimatedResizablePanel({
    // The size of the screenshot surface is provided by the browser-use tab's own fixed hosting layer, and the entire right side can no longer be
    // ResizablePanel is opened; otherwise, the automation page will pop up with a blank tab bar, and the guest surface will appear during the panel transition.
    // May still be deemed unsynthesizable by Chromium.
    open: workspaceMainView === "chat" && isSidePaneOpen,
    expandedSize: SIDE_PANE_DEFAULT_EXPANDED_SIZE,
    rememberExpandedSize: true,
    resizeOnInitialVisibleMount: false,
    animateWidth: true,
  });
  const mobileSidePanePanelRef = useRef<PanelImperativeHandle | null>(null);
  const mobileSidePanePanelElementRef = useRef<HTMLDivElement | null>(null);
  const workspaceSessionActionDisabled =
    Boolean(workspaceReadOnlyReason) || reloadSessionDisabled || reloadSessionPending;
  const simplifyHeaderForNarrowRemote = isWebRemoteControlShell && isWebRemoteControlMobileViewport;
  const showTopOverlayNewTaskButton = !isSidebarVisible;
  const workspaceSidebarResizeLabel = intl.formatMessage({
    id: "workspaceSidebar.resizeSidebar",
  });

  useEffect(() => {
    conversationAutoCollapseStateRef.current = {
      handleToggleSidebar,
      handleToggleSidePane,
      isSidebarVisible,
      isSidePaneOpen,
      workspaceKey,
    };
  }, [handleToggleSidebar, handleToggleSidePane, isSidebarVisible, isSidePaneOpen, workspaceKey]);

  useEffect(() => {
    if (workspaceMainView !== "chat") {
      return;
    }

    if (typeof window === "undefined") {
      return;
    }

    const readConversationWidthPx = () =>
      conversationPanelElementRef.current?.getBoundingClientRect().width ?? null;

    const collapseSidebarIfStillNarrow = () => {
      const widthPx = readConversationWidthPx();
      if (widthPx === null) {
        return;
      }

      const {
        handleToggleSidebar: collapseSidebar,
        isSidebarVisible: latestIsSidebarVisible,
        workspaceKey: latestWorkspaceKey,
      } = conversationAutoCollapseStateRef.current;

      if (latestIsSidebarVisible && widthPx < CONVERSATION_AUTO_COLLAPSE_SIDEBAR_WIDTH_PX) {
        logger.info(
          "[WorkspaceShellLayout] conversation is too narrow, automatically close the left column",
          {
            widthPx: Math.round(widthPx),
            thresholdPx: CONVERSATION_AUTO_COLLAPSE_SIDEBAR_WIDTH_PX,
            workspaceKey: latestWorkspaceKey,
          },
        );
        collapseSidebar();
      }
    };

    const runAutoCollapseForWindowResize = () => {
      const widthPx = readConversationWidthPx();
      if (widthPx === null) {
        return;
      }

      const {
        handleToggleSidePane: collapseSidePane,
        isSidePaneOpen: latestIsSidePaneOpen,
        workspaceKey: latestWorkspaceKey,
      } = conversationAutoCollapseStateRef.current;
      // The conversation in the full view is fixed by the host. The width of the conversation column does not represent the visible conversation area, and the panel or sidebar cannot be collapsed accordingly.
      if (isFullViewRef.current) {
        return;
      }

      // Function description: Automatic collapse only responds to the actual width of the conversation after the user changes the window size.
      // Do not monitor the conversation itself ResizeObserver to avoid being shut down by the policy when the user manually opens the panel.
      if (latestIsSidePaneOpen && widthPx < CONVERSATION_AUTO_COLLAPSE_SIDE_PANE_WIDTH_PX) {
        logger.info(
          "[WorkspaceShellLayout] conversation is too narrow, the right panel will be automatically collapsed",
          {
            widthPx: Math.round(widthPx),
            thresholdPx: CONVERSATION_AUTO_COLLAPSE_SIDE_PANE_WIDTH_PX,
            workspaceKey: latestWorkspaceKey,
          },
        );
        collapseSidePane();
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(collapseSidebarIfStillNarrow);
        });
        return;
      }

      collapseSidebarIfStillNarrow();
    };

    const handleWindowResize = () => {
      if (conversationAutoCollapseResizeTimerRef.current !== null) {
        window.clearTimeout(conversationAutoCollapseResizeTimerRef.current);
      }

      // Bugfix: Large session resize trace shows that automatically collapsing the sidebar will trigger the WorkspaceSidebar
      // And a large number of tooltip/menu subtrees are re-rendered; when dragging the window, wait for resize idle first, and then retain the original collapse semantics.
      conversationAutoCollapseResizeTimerRef.current = window.setTimeout(() => {
        conversationAutoCollapseResizeTimerRef.current = null;
        runAutoCollapseForWindowResize();
      }, CONVERSATION_AUTO_COLLAPSE_RESIZE_IDLE_MS);
    };

    window.addEventListener("resize", handleWindowResize);

    return () => {
      if (conversationAutoCollapseResizeTimerRef.current !== null) {
        window.clearTimeout(conversationAutoCollapseResizeTimerRef.current);
        conversationAutoCollapseResizeTimerRef.current = null;
      }
      window.removeEventListener("resize", handleWindowResize);
    };
  }, [workspaceMainView]);

  useEffect(() => {
    workspaceSidebarPanelWidthPxRef.current = workspaceSidebarPanelWidthPx;
  }, [workspaceSidebarPanelWidthPx]);

  const applyWorkspaceSidebarWidthDuringDrag = useCallback(
    (nextWidthPx: number) => {
      workspaceSidebarPanelWidthPxRef.current = nextWidthPx;
      const shellElement = workspaceShellRef.current;
      if (!shellElement) {
        return;
      }

      // Bugfix: Large session trace shows that each pointermove has setState when dragging the sidebar.
      // Will cause the WorkspaceShellLayout, WorkspaceSidebar and ChatView trees to render repeatedly.
      // The width during dragging is only a temporary layout value, written directly into CSS variables; the React state is submitted when released.
      shellElement.style.setProperty(
        WORKSPACE_SIDEBAR_PANEL_WIDTH_CSS_VAR,
        `${isSidebarPanelVisible ? nextWidthPx : collapsedSidebarWidthPx}px`,
      );
      shellElement.style.setProperty(WORKSPACE_SIDEBAR_WIDTH_CSS_VAR, `${nextWidthPx}px`);
    },
    [collapsedSidebarWidthPx, isSidebarPanelVisible],
  );

  useEffect(() => {
    if (readStoredWorkspaceSidebarWidthPx() !== null) {
      return;
    }

    const legacyRatio = readLegacyWorkspaceSidebarWidthRatio();
    const shellElement = workspaceShellRef.current;
    if (legacyRatio === null || !shellElement) {
      return;
    }

    const containerWidthPx = shellElement.getBoundingClientRect().width;
    if (!Number.isFinite(containerWidthPx) || containerWidthPx <= 0) {
      return;
    }

    // Reason for fix: outer workspace shell no longer uses react-resizable-panels,
    // But the old version has persisted the sidebar/content percentage. After migrating to pixel width,
    // Normal window resize will no longer trigger the RRP layout store, while still retaining the width of the sidebar dragged out by the user.
    const migratedWidthPx = clampWorkspaceSidebarWidth(
      containerWidthPx * legacyRatio,
      containerWidthPx,
    );
    workspaceSidebarPanelWidthPxRef.current = migratedWidthPx;
    setWorkspaceSidebarPanelWidthPx(migratedWidthPx);
    persistWorkspaceSidebarWidthPx(migratedWidthPx);
  }, []);

  const applyWorkspaceSidebarWidth = useCallback(
    (nextWidthPx: number, options: { persist: boolean }) => {
      const containerWidthPx = workspaceShellRef.current?.getBoundingClientRect().width;
      const resolvedWidthPx = clampWorkspaceSidebarWidth(nextWidthPx, containerWidthPx);
      workspaceSidebarPanelWidthPxRef.current = resolvedWidthPx;
      setWorkspaceSidebarPanelWidthPx((currentWidthPx) =>
        currentWidthPx === resolvedWidthPx ? currentWidthPx : resolvedWidthPx,
      );
      if (options.persist) {
        persistWorkspaceSidebarWidthPx(resolvedWidthPx);
      }
      return resolvedWidthPx;
    },
    [],
  );

  const handleWorkspaceSidebarResizeStart = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!isSidebarPanelVisible || (event.pointerType === "mouse" && event.button !== 0)) {
        return;
      }

      const shellElement = workspaceShellRef.current;
      if (!shellElement) {
        return;
      }

      const containerWidthPx = shellElement.getBoundingClientRect().width;
      workspaceSidebarResizeSessionRef.current = {
        containerWidthPx,
        pointerId: event.pointerId,
        startWidthPx: workspaceSidebarPanelWidthPxRef.current,
        startX: event.clientX,
      };
      setWorkspaceSidebarResizeActive({
        active: true,
        panelElement: workspaceSidebarPanelElementRef.current,
        shellElement,
      });
      event.currentTarget.setPointerCapture(event.pointerId);
      event.preventDefault();
    },
    [isSidebarPanelVisible],
  );

  const handleWorkspaceSidebarResizeMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const resizeSession = workspaceSidebarResizeSessionRef.current;
      if (!resizeSession || resizeSession.pointerId !== event.pointerId) {
        return;
      }

      event.preventDefault();
      const nextWidthPx = clampWorkspaceSidebarWidth(
        resizeSession.startWidthPx + event.clientX - resizeSession.startX,
        resizeSession.containerWidthPx,
      );
      applyWorkspaceSidebarWidthDuringDrag(nextWidthPx);
      event.currentTarget.setAttribute("aria-valuenow", String(Math.round(nextWidthPx)));
    },
    [applyWorkspaceSidebarWidthDuringDrag],
  );

  const finishWorkspaceSidebarResize = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>, cancelled = false) => {
      const resizeSession = workspaceSidebarResizeSessionRef.current;
      if (!resizeSession || resizeSession.pointerId !== event.pointerId) {
        return;
      }

      workspaceSidebarResizeSessionRef.current = null;
      setWorkspaceSidebarResizeActive({
        active: false,
        panelElement: workspaceSidebarPanelElementRef.current,
        shellElement: workspaceShellRef.current,
      });
      setWorkspaceSidebarPanelWidthPx((currentWidthPx) => {
        const finalWidthPx = workspaceSidebarPanelWidthPxRef.current;
        return currentWidthPx === finalWidthPx ? currentWidthPx : finalWidthPx;
      });
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      if (!cancelled) {
        persistWorkspaceSidebarWidthPx(workspaceSidebarPanelWidthPxRef.current);
      }
    },
    [],
  );

  const handleWorkspaceSidebarResizeKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (!isSidebarPanelVisible) {
        return;
      }

      const containerWidthPx = workspaceShellRef.current?.getBoundingClientRect().width;
      const maxWidthPx =
        containerWidthPx && containerWidthPx > 0
          ? containerWidthPx * WORKSPACE_SIDEBAR_MAX_WIDTH_RATIO
          : workspaceSidebarPanelWidthPxRef.current;
      let nextWidthPx: number | null = null;

      if (event.key === "ArrowLeft") {
        nextWidthPx =
          workspaceSidebarPanelWidthPxRef.current - WORKSPACE_SIDEBAR_RESIZE_KEYBOARD_STEP_PX;
      } else if (event.key === "ArrowRight") {
        nextWidthPx =
          workspaceSidebarPanelWidthPxRef.current + WORKSPACE_SIDEBAR_RESIZE_KEYBOARD_STEP_PX;
      } else if (event.key === "Home") {
        nextWidthPx = WORKSPACE_SIDEBAR_MIN_WIDTH_PX;
      } else if (event.key === "End") {
        nextWidthPx = maxWidthPx;
      }

      if (nextWidthPx === null) {
        return;
      }

      event.preventDefault();
      applyWorkspaceSidebarWidth(nextWidthPx, { persist: true });
    },
    [applyWorkspaceSidebarWidth, isSidebarPanelVisible],
  );

  useEffect(() => {
    return () => {
      setWorkspaceSidebarResizeActive({
        active: false,
        panelElement: workspaceSidebarPanelElementRef.current,
        shellElement: workspaceShellRef.current,
      });
    };
  }, []);

  useEffect(() => {
    webRemoteControlNavigationHeightRef.current = webRemoteControlNavigationHeightPx;
    webRemoteControlNavigationCollapsedRef.current = isWebRemoteControlNavigationCollapsed;
  }, [isWebRemoteControlNavigationCollapsed, webRemoteControlNavigationHeightPx]);
  useEffect(() => {
    if (
      !isWebRemoteControlShell ||
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }

    const mediaQueryList = window.matchMedia(WEB_REMOTE_CONTROL_MOBILE_QUERY);
    const syncMobileViewport = () => {
      setIsWebRemoteControlMobileViewport(mediaQueryList.matches);
    };

    syncMobileViewport();
    if (typeof mediaQueryList.addEventListener === "function") {
      mediaQueryList.addEventListener("change", syncMobileViewport);
      return () => {
        mediaQueryList.removeEventListener("change", syncMobileViewport);
      };
    }

    mediaQueryList.addListener(syncMobileViewport);
    return () => {
      mediaQueryList.removeListener(syncMobileViewport);
    };
  }, [isWebRemoteControlShell]);

  useEffect(() => {
    if (!isWebRemoteControlShell || typeof window === "undefined") {
      return;
    }

    const clampNavigationHeightToViewport = () => {
      if (webRemoteControlNavigationCollapsedRef.current) {
        return;
      }

      const viewportHeight = getWebRemoteControlViewportHeight();
      setWebRemoteControlNavigationHeightPx(
        (currentHeightPx) =>
          resolveWebRemoteNavigationDragState({
            heightPx: currentHeightPx,
            viewportHeight,
          }).heightPx,
      );
    };

    window.addEventListener("resize", clampNavigationHeightToViewport);
    return () => {
      window.removeEventListener("resize", clampNavigationHeightToViewport);
    };
  }, [isWebRemoteControlShell]);
  const applyWebRemoteNavigationState = useCallback((nextState: WebRemoteNavigationState) => {
    setWebRemoteControlNavigationHeightPx(nextState.heightPx);
    setIsWebRemoteControlNavigationCollapsed(nextState.isCollapsed);
  }, []);
  const toggleWebRemoteNavigation = useCallback(() => {
    const nextState = resolveWebRemoteNavigationToggleState({
      currentHeightPx: webRemoteControlNavigationHeightRef.current,
      isCollapsed: webRemoteControlNavigationCollapsedRef.current,
      viewportHeight: getWebRemoteControlViewportHeight(),
    });

    logger.debug("[WorkspaceShellLayout] Web remote control navigation quick switching", nextState);
    applyWebRemoteNavigationState(nextState);
  }, [applyWebRemoteNavigationState]);
  const handleWebRemoteNavigationResizeStart = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (!isWebRemoteControlShell || !isWebRemoteControlMobileViewport) {
        return;
      }
      if (event.pointerType === "mouse" && event.button !== 0) {
        return;
      }

      const startHeightPx = webRemoteControlNavigationCollapsedRef.current
        ? 0
        : webRemoteControlNavigationHeightRef.current;
      webRemoteControlNavigationDragRef.current = {
        pointerId: event.pointerId,
        startHeightPx,
        startY: event.clientY,
        didDrag: false,
      };
      suppressWebRemoteControlNavigationClickRef.current = true;
      setIsWebRemoteControlNavigationDragging(true);
      event.currentTarget.setPointerCapture(event.pointerId);
      logger.debug("[WorkspaceShellLayout] Web remote control navigation drag and drop starts", {
        startHeightPx,
      });
    },
    [isWebRemoteControlMobileViewport, isWebRemoteControlShell],
  );
  const handleWebRemoteNavigationResizeMove = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      const dragSession = webRemoteControlNavigationDragRef.current;
      if (!dragSession || dragSession.pointerId !== event.pointerId) {
        return;
      }

      const deltaY = event.clientY - dragSession.startY;
      if (!dragSession.didDrag && Math.abs(deltaY) < WEB_REMOTE_CONTROL_DRAG_CLICK_THRESHOLD_PX) {
        return;
      }

      event.preventDefault();
      dragSession.didDrag = true;
      applyWebRemoteNavigationState(
        resolveWebRemoteNavigationDragState({
          heightPx: dragSession.startHeightPx + deltaY,
          viewportHeight: getWebRemoteControlViewportHeight(),
        }),
      );
    },
    [applyWebRemoteNavigationState],
  );
  const finishWebRemoteNavigationResize = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>, cancelled = false) => {
      const dragSession = webRemoteControlNavigationDragRef.current;
      if (!dragSession || dragSession.pointerId !== event.pointerId) {
        return;
      }

      webRemoteControlNavigationDragRef.current = null;
      setIsWebRemoteControlNavigationDragging(false);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }

      if (cancelled) {
        suppressWebRemoteControlNavigationClickRef.current = false;
        return;
      }

      if (!dragSession.didDrag) {
        toggleWebRemoteNavigation();
        return;
      }

      const nextState = resolveWebRemoteNavigationDragState({
        heightPx: dragSession.startHeightPx + event.clientY - dragSession.startY,
        viewportHeight: getWebRemoteControlViewportHeight(),
      });
      logger.debug(
        "[WorkspaceShellLayout] Web remote control navigation drag and drop ends",
        nextState,
      );
      applyWebRemoteNavigationState(nextState);
    },
    [applyWebRemoteNavigationState, toggleWebRemoteNavigation],
  );
  const handleWebRemoteNavigationHandleClick = useCallback(() => {
    if (suppressWebRemoteControlNavigationClickRef.current) {
      suppressWebRemoteControlNavigationClickRef.current = false;
      return;
    }

    toggleWebRemoteNavigation();
  }, [toggleWebRemoteNavigation]);
  const handleWebRemoteTaskOpen = useCallback(
    ({ crossWorkspace }: { crossWorkspace: boolean }) => {
      if (!isWebRemoteControlShell || !isWebRemoteControlMobileViewport) {
        return;
      }

      // Bugfix: The remote control mobile terminal still keeps the top navigation expanded after "selecting a task", which will squeeze the conversation area and requires manual folding again when reading and writing messages.
      // Here, the task is automatically folded after clicking on it; when jumping across workspaces, write the session intent again to ensure that the first frame of the new page also remains folded.
      setIsWebRemoteControlNavigationCollapsed(true);
      if (crossWorkspace) {
        markWebRemoteControlCollapseIntent();
      }
    },
    [isWebRemoteControlMobileViewport, isWebRemoteControlShell],
  );
  const handleWebRemoteTaskSwitchingChange = useCallback((switching: boolean) => {
    setIsWebRemoteControlTaskSwitching(switching);
  }, []);
  const renderWebRemoteNavigationPanel = shouldRenderWebRemoteNavigationPanel({
    isCollapsed: isWebRemoteControlNavigationCollapsed,
    isMobileViewport: isWebRemoteControlMobileViewport,
    isWebRemoteControlShell,
  });
  const activeSearchResultHighlightRequest = useMemo(() => {
    if (!searchResultHighlightRequest || searchResultHighlightRequest.taskId !== activeTaskId) {
      return null;
    }

    const activeWorkspaceKey = buildTaskWorkspaceKey(workspaceAbsPath, workspaceIdentity);
    const requestWorkspaceKey = buildTaskWorkspaceKey(
      searchResultHighlightRequest.workspacePath,
      searchResultHighlightRequest.workspaceIdentity,
    );
    return activeWorkspaceKey === requestWorkspaceKey ? searchResultHighlightRequest : null;
  }, [activeTaskId, searchResultHighlightRequest, workspaceAbsPath, workspaceIdentity]);
  const renderChatFindDialog = () => <TaskFindDialog {...taskFindDialogProps} placement="chat" />;
  const gitDirtyFileCount = useMemo(() => {
    // Key business logic: The same file may appear in staged / unstaged at the same time.
    // Here, press path to remove duplicates and then count, to avoid double counting of the "number of uncommitted changed files" in the entrance.
    return getGitDirtyFileCount(gitState.datasets);
  }, [gitState.datasets.staged, gitState.datasets.unstaged]);
  // Reason for the bug: Previously, when the local workspace did not have an identity, only the first tab was taken according to the path; when the remote tab of the same path was first,
  // The header of the local task will display the remote device and connection status. The matching rules are shared with TabStore. If identity is not passed, only the local tab will be hit.
  const currentWorkspaceTab = useMemo(
    () =>
      workspaceTabs.find((tab) => isSameWorkspaceTab(tab, workspaceAbsPath, { workspaceIdentity })),
    [workspaceAbsPath, workspaceIdentity, workspaceTabs],
  );
  const workspaceRemoteTarget = currentWorkspaceTab?.remoteTarget;
  const workspaceLocalPathForRemoteMcpSync = currentWorkspaceTab?.localWorkspacePath;
  const webRemoteNavigationPanelStyle = useMemo<CSSProperties | undefined>(
    () =>
      isWebRemoteControlShell
        ? ({
            "--web-remote-navigation-height": `${webRemoteControlNavigationHeightPx}px`,
          } as CSSProperties)
        : undefined,
    [isWebRemoteControlShell, webRemoteControlNavigationHeightPx],
  );
  const workspaceShellSplitStyle = useMemo(
    () =>
      ({
        ...webRemoteNavigationPanelStyle,
        "--workspace-sidebar-panel-width": `${
          isSidebarPanelVisible ? workspaceSidebarPanelWidthPx : collapsedSidebarWidthPx
        }px`,
        "--workspace-sidebar-width": `${workspaceSidebarPanelWidthPx}px`,
        "--workspace-panel-radius": `${workspacePanelRadiusPx}px`,
        "--workspace-resize-handle-inset": `${workspaceResizeHandleInsetPx}px`,
      }) as CSSProperties,
    [
      collapsedSidebarWidthPx,
      isSidebarPanelVisible,
      workspacePanelRadiusPx,
      workspaceResizeHandleInsetPx,
      workspaceSidebarPanelWidthPx,
      webRemoteNavigationPanelStyle,
    ],
  );
  const findFileLinkOwnerWorkspace = useCallback(
    (
      targetPath: string,
      targetWorkspaceIdentity?: string,
      targetWorkspaceRemoteSessionId?: string,
    ) => {
      const matches = workspaceTabs.filter(
        (tab) =>
          isWorkspaceFilePathInside(tab.workspacePath, targetPath) &&
          (!targetWorkspaceIdentity || tab.workspaceIdentity === targetWorkspaceIdentity) &&
          (!targetWorkspaceRemoteSessionId ||
            tab.remoteSessionId === targetWorkspaceRemoteSessionId),
      );
      if (matches.length === 0) {
        return null;
      }
      return (
        matches.sort((left, right) => {
          const leftActive = left.workspaceIdentity === workspaceIdentity ? 1 : 0;
          const rightActive = right.workspaceIdentity === workspaceIdentity ? 1 : 0;
          if (leftActive !== rightActive) {
            return rightActive - leftActive;
          }
          return right.workspacePath.length - left.workspacePath.length;
        })[0] ?? null
      );
    },
    [workspaceIdentity, workspaceTabs],
  );
  const openFileTreeRequest = useCallback((request: Omit<SidebarFileTreeOpenRequest, "id">) => {
    fileTreeOpenRequestIdRef.current += 1;
    setFileTreeOpenRequest({
      id: fileTreeOpenRequestIdRef.current,
      ...request,
    });
  }, []);
  const showChatMainView = useCallback(() => {
    onWorkspaceMainViewChange("chat");
  }, [onWorkspaceMainViewChange]);
  const handleOpenDraftPluginUi = useCallback(
    (request: DraftPluginUiOpenRequest) => {
      if (!isDesktop || workspaceReadOnlyReason || workspaceRemoteSessionId) return;
      const store = usePixCodeSessionStore.getState();
      const draft = store.getWorkspaceState(workspaceAbsPath, workspaceIdentity);
      useWorkbenchGroupStore.getState().deactivateActiveGroup();
      usePaneLayoutStore.getState().resetToPrimaryPane();
      // Returns the existing root draft, preserving projects and input; the current official session cannot be used as a plug-in target.
      if (draft.activeTaskId !== null)
        store.startDraft(workspaceAbsPath, undefined, workspaceIdentity, {
          projectId: draft.draftProjectId,
          taskGroupId: draft.draftTaskGroupId,
        });
      store.requestPluginUiOpen(request);
      showChatMainView();
    },
    [
      isDesktop,
      workspaceReadOnlyReason,
      workspaceRemoteSessionId,
      workspaceAbsPath,
      workspaceIdentity,
      showChatMainView,
    ],
  );
  // Shell entry for nav.primary slot (docs/plugins/extension-host.md §16.4): root draft and return dialog belong to Shell.
  // Use useMemo to keep references stable and avoid penetrating the memo in the sidebar.
  const navPrimarySlot = useMemo(
    () => ({
      sessionId: activeTaskId,
      onOpenDraftUi: handleOpenDraftPluginUi,
      onShowChat: showChatMainView,
    }),
    [activeTaskId, handleOpenDraftPluginUi, showChatMainView],
  );
  const primaryNavigationBack =
    workspaceMainView === "plugin-store" ? showChatMainView : handleTaskNavBack;
  const canPrimaryNavigationBack = workspaceMainView === "plugin-store" || canTaskNavBack;
  useEffect(() => {
    if (
      isWebRemoteControlShell &&
      (workspaceMainView === "automations" || workspaceMainView === "plugin-store")
    ) {
      // Reason for repair: When the mobile phone remote control reuses the desktop shell, the last main view state may be retained;
      // The remote control does not host Automations and must immediately fall back to the chat page outside the continuous/replayable boundary.
      onWorkspaceMainViewChange("chat");
    }
  }, [isWebRemoteControlShell, onWorkspaceMainViewChange, workspaceMainView]);
  const handleCreateTaskInChat = useCallback(
    (request?: Parameters<typeof onCreateTask>[0]) => {
      // workspaceReadOnlyReason determines the active workspace; when the request explicitly contains targetWorkspace
      // The target belongs to another project (launching a saved workflow across projects, docs/dynamic-workflow/launch.md "The detail page"),
      // The read-only nature of the active workspace does not apply, the real guard is the root action's isWorkspaceReadOnly on the target.
      const hasTargetWorkspace =
        typeof request === "object" && request !== null && Boolean(request.targetWorkspace);
      if (!hasTargetWorkspace && workspaceReadOnlyReason) {
        return;
      }
      showChatMainView();
      onCreateTask(request);
    },
    [onCreateTask, showChatMainView, workspaceReadOnlyReason],
  );
  const shellWorkbenchBinding = useMemo<WorkbenchSessionBinding | null>(
    () =>
      activeTaskId
        ? {
            workspaceScope: {
              workspacePath: workspaceAbsPath,
              ...(workspaceIdentity?.trim() ? { workspaceIdentity } : {}),
              ...(workspaceRemoteSessionId ? { remoteSessionId: workspaceRemoteSessionId } : {}),
            },
            sessionId: activeTaskId,
          }
        : null,
    [activeTaskId, workspaceAbsPath, workspaceIdentity, workspaceRemoteSessionId],
  );
  // The sidebar task selection callback has been changed when switching to draft, allowing all projects to be re-rendered; the most recently submitted binding is used when clicking, retaining split-screen navigation semantics.
  const shellWorkbenchBindingRef = useRef(shellWorkbenchBinding);
  useLayoutEffect(() => {
    shellWorkbenchBindingRef.current = shellWorkbenchBinding;
  }, [shellWorkbenchBinding]);
  const handleCreateAutomationInChat = useCallback(
    (prompt: string, targetWorkspace?: { workspacePath: string; workspaceIdentity?: string }) => {
      // Skip the active workspace read-only check with target and hand it over to the handleCreateTaskInChat / root action.
      // Verification on target (docs/dynamic-workflow/launch.md "The detail page"); the shape remains unchanged without target.
      if (!targetWorkspace && workspaceReadOnlyReason) return;
      handleCreateTaskInChat({
        initialPrompt: prompt,
        ...(targetWorkspace ? { targetWorkspace } : {}),
      });
    },
    [handleCreateTaskInChat, workspaceReadOnlyReason],
  );
  // Workflow "run" is now launched directly from the hub (docs/dynamic-workflow/launch.md): GUI Create Empty Session +
  // Issue the startSavedWorkflow command and the dialogue copy will no longer be synthesized. This layer only switches the session to the foreground after accepted.
  const handleSelectTaskInChat = useCallback(
    (
      targetWorkspacePath: string,
      taskId: string,
      targetWorkspaceIdentity?: string,
      targetRemoteSessionId?: string,
      expectedUnreadAt?: number,
    ) => {
      if (!isWebRemoteControlShell) {
        const workspaceResult = ensureTaskNavigationWorkspace({
          workspacePath: targetWorkspacePath,
          workspaceIdentity: targetWorkspaceIdentity,
          activateTabByPath: tabStoreApi.getState().activateTabByPath,
          addLocalWorkspaceTab: (workspacePath) => {
            tabStoreApi.getState().addTab(workspacePath);
          },
        });
        if (!workspaceResult.accepted) {
          logger.warn(
            "[automations] The remote workspace of the running history target is not connected and the current page is retained.",
            {
              sessionId: taskId,
              workspaceIdentity: targetWorkspaceIdentity,
              workspacePath: targetWorkspacePath,
            },
          );
          toast(intl.formatMessage({ id: "automations.runs.openSessionFailed" }));
          return;
        }
        if (workspaceResult.openedLocalTab) {
          logger.info("[automations] Add local workspace tab for running history session", {
            sessionId: taskId,
            workspacePath: targetWorkspacePath,
          });
        }
        const resolvedRemoteSessionId =
          targetRemoteSessionId ??
          // Changes in tab classification do not affect click callbacks; the target connection is read from the window store and keeps the latest remote identity.
          tabStoreApi
            .getState()
            .tabs.filter(isWorkspaceTab)
            .find(
              (tab) =>
                (tab.workspaceIdentity?.trim() || tab.workspacePath) ===
                (targetWorkspaceIdentity?.trim() || targetWorkspacePath),
            )?.remoteSessionId;
        const target: WorkbenchSessionTarget = {
          workspacePath: targetWorkspacePath,
          ...(targetWorkspaceIdentity?.trim()
            ? { workspaceIdentity: targetWorkspaceIdentity }
            : {}),
          ...(resolvedRemoteSessionId ? { remoteSessionId: resolvedRemoteSessionId } : {}),
          sessionId: taskId,
        };
        selectWorkbenchSession(shellWorkbenchBindingRef.current, target);
      }
      // Close Automations only after the target workspace has been activated or has been re-opened successfully to avoid the failure from appearing like a successful jump.
      showChatMainView();
      if (typeof expectedUnreadAt === "number") {
        handleSelectTask(targetWorkspacePath, taskId, targetWorkspaceIdentity, expectedUnreadAt);
      } else {
        handleSelectTask(targetWorkspacePath, taskId, targetWorkspaceIdentity);
      }
    },
    [handleSelectTask, intl, isWebRemoteControlShell, showChatMainView, tabStoreApi],
  );
  // The hub directly starts accepted and then switches to a new session (the run card is already at the top): reuse the navigation of the running history,
  // The target is the coordinate of the project to which the workflow belongs (invariant 7), and the remoteSessionId determines the connection endpoint.
  // The placement point of the "Saved" chip: Leave it to the App to cut the main view and set up a deep link (the same navigation history as the "Automation" entrance).
  const handleOpenSavedWorkflowInHub = useCallback(
    (target: SavedWorkflowHubTarget) => {
      onOpenSavedWorkflowInHub(target);
    },
    [onOpenSavedWorkflowInHub],
  );
  const handleNavigateToLaunchedRun = useCallback(
    (target: SavedWorkflowLaunchTarget, sessionId: string) => {
      handleSelectTaskInChat(
        target.workspacePath,
        sessionId,
        target.workspaceIdentity,
        target.remoteSessionId,
      );
    },
    [handleSelectTaskInChat],
  );
  // Workflow running history "View instance": First go back to the session where it was initiated (the sidebar page is only visible in the chat view), and then open the instance details page.
  const handleOpenSavedWorkflowRun = useCallback(
    (params: SavedWorkflowsOpenRunParams) => {
      // The hub is a cross-project view: the instance must be opened in the project that initiated it, not the active project (Invariant 8).
      // params always takes workspacePath/identity; it only falls back to the active workspace when an exception occurs.
      const targetWorkspacePath = params.workspacePath || workspaceAbsPath;
      const targetWorkspaceIdentity =
        params.workspaceIdentity ?? (workspaceIdentity?.trim() ? workspaceIdentity : undefined);
      // remoteSessionId is not in the contract: check back from the open tab according to the target workspace; hit the active item to get the active value.
      const targetRemoteSessionId = workspaceTabs.find(
        (tab) =>
          tab.workspacePath === targetWorkspacePath &&
          (!targetWorkspaceIdentity || tab.workspaceIdentity === targetWorkspaceIdentity),
      )?.remoteSessionId;
      handleSelectTaskInChat(
        targetWorkspacePath,
        params.sessionId,
        targetWorkspaceIdentity,
        targetRemoteSessionId,
      );
      handleOpenWorkflowRun({
        workspacePath: targetWorkspacePath,
        ...(targetWorkspaceIdentity ? { workspaceIdentity: targetWorkspaceIdentity } : {}),
        ...(targetRemoteSessionId ? { remoteSessionId: targetRemoteSessionId } : {}),
        parentSessionId: params.sessionId,
        toolCallId: params.toolCallId,
        runId: params.runId,
        workflowName: params.workflowName,
      });
    },
    [
      handleOpenWorkflowRun,
      handleSelectTaskInChat,
      workspaceAbsPath,
      workspaceIdentity,
      workspaceTabs,
    ],
  );
  // The sidebar run line (docs/dynamic-workflow/presentation.md "The sidebar run line"): with the composer logo
  // Same jump - first select the session, then open the run pane. Run without toolCallId (which shouldn't be there) only selects the session.
  const handleOpenSidebarWorkflowRun = useCallback(
    (target: WorkflowRunOpenTarget) => {
      if (target.run.toolCallId === undefined) {
        const targetRemoteSessionId = workspaceTabs.find(
          (tab) =>
            tab.workspacePath === target.workspacePath &&
            (!target.workspaceIdentity || tab.workspaceIdentity === target.workspaceIdentity),
        )?.remoteSessionId;
        handleSelectTaskInChat(
          target.workspacePath,
          target.sessionId,
          target.workspaceIdentity,
          targetRemoteSessionId,
        );
        return;
      }
      handleOpenSavedWorkflowRun({
        sessionId: target.sessionId,
        runId: target.run.runId,
        toolCallId: target.run.toolCallId,
        workflowName: target.run.name ?? "",
        workspacePath: target.workspacePath,
        ...(target.workspaceIdentity ? { workspaceIdentity: target.workspaceIdentity } : {}),
      });
    },
    [handleOpenSavedWorkflowRun, handleSelectTaskInChat, workspaceTabs],
  );
  // The product of the hub, chip: is literally isomorphic to "view instance" (the same path of "first go back to the session that initiated it"),
  // Just the end point is the `workflow-artifact` tab instead of the run details page.
  const handleOpenSavedWorkflowArtifact = useCallback(
    (params: SavedWorkflowsOpenArtifactParams) => {
      const targetWorkspacePath = params.workspacePath || workspaceAbsPath;
      const targetWorkspaceIdentity =
        params.workspaceIdentity ?? (workspaceIdentity?.trim() ? workspaceIdentity : undefined);
      const targetRemoteSessionId = workspaceTabs.find(
        (tab) =>
          tab.workspacePath === targetWorkspacePath &&
          (!targetWorkspaceIdentity || tab.workspaceIdentity === targetWorkspaceIdentity),
      )?.remoteSessionId;
      handleSelectTaskInChat(
        targetWorkspacePath,
        params.sessionId,
        targetWorkspaceIdentity,
        targetRemoteSessionId,
      );
      handleOpenWorkflowArtifact({
        workspacePath: targetWorkspacePath,
        ...(targetWorkspaceIdentity ? { workspaceIdentity: targetWorkspaceIdentity } : {}),
        ...(targetRemoteSessionId ? { remoteSessionId: targetRemoteSessionId } : {}),
        parentSessionId: params.sessionId,
        runId: params.runId,
        artifactId: params.artifactId,
        ...(params.title === undefined ? {} : { title: params.title }),
        // The core chip payload brings the contentType (the html product directly opens the browser tab according to it); `sourcePath`
        // There is no such payload, so `handleOpenWorkflowArtifact` can check the journal and make up for it.
        ...(params.contentType === undefined ? {} : { contentType: params.contentType }),
      });
    },
    [
      handleOpenWorkflowArtifact,
      handleSelectTaskInChat,
      workspaceAbsPath,
      workspaceIdentity,
      workspaceTabs,
    ],
  );
  const handlePaneActiveSessionChange = useCallback(
    (
      scope: {
        workspacePath: string;
        workspaceIdentity?: string;
        remoteSessionId?: string;
      },
      sessionId: string,
      origin?: "draft-promotion",
    ) => {
      if (origin === "draft-promotion") handleSidePaneDraftPromotion(sessionId);
      handleSelectTaskInChat(
        scope.workspacePath,
        sessionId,
        scope.workspaceIdentity,
        scope.remoteSessionId,
      );
    },
    [handleSelectTaskInChat, handleSidePaneDraftPromotion],
  );

  const handleStartDraftInWorkspaceInChat = useCallback(
    (
      targetWorkspacePath: string,
      targetWorkspaceIdentity?: string,
      targetWorkspacePurpose?: import("@pixcode/shared").WorkspacePurpose,
      createSource?: import("@pixcode/shared").SessionCreateSource,
    ) => {
      showChatMainView();
      handleStartDraftInWorkspace(
        targetWorkspacePath,
        targetWorkspaceIdentity,
        targetWorkspacePurpose,
        createSource,
      );
    },
    [handleStartDraftInWorkspace, showChatMainView],
  );
  const handleCreateProjectDraft = useCallback(
    (path: string, identity?: string) =>
      handleStartDraftInWorkspaceInChat(path, identity, undefined, "project"),
    [handleStartDraftInWorkspaceInChat],
  );
  const activeWorkspacePurpose = currentWorkspaceTab?.workspacePurpose ?? "project";
  const handleSelectConversationWorkspace = useCallback(async () => {
    if (!onResolveConversationWorkspace) {
      return;
    }
    let target: Awaited<ReturnType<typeof onResolveConversationWorkspace>>;
    try {
      target = await onResolveConversationWorkspace();
    } catch (error) {
      logger.error("[WorkspaceShellLayout] Failed to switch conversation workspace", {
        error,
      });
      return;
    }
    // Reason for the bug: targetWorkspacePath was used here to check the identity of the conversation tab in workspaceTabs.
    // The conversation backing paths of multiple devices are fixed directories under their respective homes. If the homes are the same, other devices will be hit.
    // Now the identity is parsed by the Root according to the Source ownership and then returned together. The Shell consumes it directly without waiting based on the path.
    const targetWorkspaceKey = target.workspaceIdentity?.trim() || target.workspacePath;
    if ((workspaceIdentity?.trim() || workspaceAbsPath) !== targetWorkspaceKey) {
      requestV4ComposerDraftWorkspaceTransfer({
        sourceWorkspacePath: workspaceAbsPath,
        sourceWorkspaceIdentity: workspaceIdentity,
        targetWorkspacePath: target.workspacePath,
        targetWorkspaceIdentity: target.workspaceIdentity,
      });
    }
    handleStartDraftInWorkspaceInChat(
      target.workspacePath,
      target.workspaceIdentity,
      "conversation",
    );
  }, [
    handleStartDraftInWorkspaceInChat,
    onResolveConversationWorkspace,
    workspaceAbsPath,
    workspaceIdentity,
  ]);
  const handleSelectComposerPlugin = useCallback(
    (mention: ComposerMentionPrefill) => {
      usePixCodeSessionStore
        .getState()
        .requestComposerTextInsert(
          workspaceAbsPath,
          mention.markdown,
          workspaceIdentity,
          mention,
          "prepend-if-missing",
        );
    },
    [workspaceAbsPath, workspaceIdentity],
  );
  // v4 pane life cycle callback (stable reference for consumption by memo-friendly pane hosts):
  // Access the existing selection path after createSession/fork; return to draft after deleting the session.
  const handleV4SessionCreated = useCallback(
    (sessionId: string, origin?: "draft-promotion") => {
      if (origin === "draft-promotion") handleSidePaneDraftPromotion(sessionId);
      handleSelectTask(workspaceAbsPath, sessionId, workspaceIdentity);
    },
    [handleSelectTask, handleSidePaneDraftPromotion, workspaceAbsPath, workspaceIdentity],
  );
  // The draft header retains the project menu and Git branches; the project directory is provided by the shared provider.
  // The shell only connects to existing navigation callbacks, pane does not hold another item list or cwd ownership inference.
  const draftProjectId = usePixCodeSessionStore(
    (state) => state.getWorkspaceState(workspaceAbsPath, workspaceIdentity).draftProjectId ?? null,
  );
  // The worktree checkbox is only available for Git project drafts on the local desktop (docs/git/worktree.md §3.1).
  const worktreeEligible =
    activeWorkspacePurpose === "project" &&
    !isOfficeMode &&
    !isWebRemoteControlShell &&
    !workspaceIdentity &&
    !workspaceRemoteSessionId &&
    gitState.summary.isRepository &&
    Boolean(draftProjectId);
  const worktreeSupport = useWorktreeSupport(workspaceAbsPath, workspaceIdentity, worktreeEligible);
  const draftWorktree = usePixCodeSessionStore(
    (state) => state.getWorkspaceState(workspaceAbsPath, workspaceIdentity).draftWorktree ?? null,
  );
  const setDraftWorktree = usePixCodeSessionStore((state) => state.setDraftWorktree);
  const draftWorktreeCallbacks = useMemo(
    () => createDraftWorktreeCallbacks(setDraftWorktree, workspaceAbsPath, workspaceIdentity),
    [setDraftWorktree, workspaceAbsPath, workspaceIdentity],
  );
  const viewWorktreeCreation = usePixCodeSessionStore((state) => state.viewWorktreeCreation);
  const viewedCreationId = usePixCodeSessionStore(
    (state) =>
      state.getWorkspaceState(workspaceAbsPath, workspaceIdentity).draftWorktreeCreationId ?? null,
  );
  const worktreeCreations = useManagedWorktreeCreations();
  // The end event arrives before the record list push (§3.3), and the record is still in the list at this time; use ref to read the latest list in the callback.
  const worktreeCreationsRef = useRef(worktreeCreations);
  worktreeCreationsRef.current = worktreeCreations;
  const beginWorktreeHandoff = usePixCodeSessionStore((state) => state.beginWorktreeHandoff);
  const worktreeHandoff = usePixCodeSessionStore(
    (state) => state.getWorkspaceState(workspaceAbsPath, workspaceIdentity).worktreeHandoff ?? null,
  );
  const viewedCreation =
    activeTaskId === null && viewedCreationId
      ? (worktreeCreations.find((creation) => creation.id === viewedCreationId) ?? null)
      : null;
  // Create a view overlaid on the mounted session before the first snapshot of the session arrives (§3.3).
  const handoffCreation =
    worktreeHandoff && worktreeHandoff.sessionId === activeTaskId ? worktreeHandoff.creation : null;
  // Creation ends: open the session if it has been started; abandon and put the first message back into the new draft (§3.5). Only the currently displayed record is processed.
  const handleWorktreeSettlement = useCallback(
    (settlement: ManagedWorktreeCreationSettlement) => {
      const state = usePixCodeSessionStore
        .getState()
        .getWorkspaceState(settlement.workspacePath, workspaceIdentity);
      if (state.draftWorktreeCreationId !== settlement.creationId) return;
      const creation = worktreeCreationsRef.current.find(
        (entry) => entry.id === settlement.creationId,
      );
      // Reason for the bug: I once directly unloaded the created view and opened the session when ending the event. The first snapshot of the session took several hundred milliseconds to arrive.
      // The main middle area is blank. Now keep the last record, overlaid on the session, until content appears in the timeline (§3.3).
      if (settlement.outcome === "session-started" && creation)
        beginWorktreeHandoff(
          settlement.workspacePath,
          { sessionId: settlement.sessionId, creation },
          workspaceIdentity,
        );
      viewWorktreeCreation(settlement.workspacePath, null, workspaceIdentity);
      if (settlement.outcome === "session-started") {
        handleSelectTaskInChat(settlement.workspacePath, settlement.sessionId);
        return;
      }
      handleCreateTaskInChat({
        ...(state.draftProjectId !== undefined ? { projectId: state.draftProjectId } : {}),
        ...(settlement.promptText ? { initialPrompt: settlement.promptText } : {}),
      });
    },
    [
      beginWorktreeHandoff,
      handleCreateTaskInChat,
      handleSelectTaskInChat,
      viewWorktreeCreation,
      workspaceIdentity,
    ],
  );
  useManagedWorktreeSettlements(handleWorktreeSettlement);
  const draftComposerHeader = useMemo(
    () => (
      <>
        <ProjectComposerMenu
          showEditProject
          workspacePath={workspaceAbsPath}
          workspaceIdentity={workspaceIdentity}
          compactForRemoteControl={isWebRemoteControlShell}
          onCreateTask={handleCreateTaskInChat}
          onSelectConversationWorkspace={handleSelectConversationWorkspace}
          allowRemoteWorkspace={allowRemoteWorkspace}
          onOpenRemoteWorkspace={onOpenRemoteWorkspace}
          onConnectRemote={onConnectRemote}
          onCancelRemote={onCancelRemoteProject}
        >
          {isOfficeMode && !isWebRemoteControlShell ? (
            <WorkspacePluginPreview
              onOpen={handleOpenPluginStore}
              onSelectPlugin={handleSelectComposerPlugin}
              workspacePath={workspaceAbsPath}
              workspaceIdentity={workspaceIdentity}
              remoteSessionId={workspaceRemoteSessionId ?? undefined}
            />
          ) : !isOfficeMode &&
            activeWorkspacePurpose === "project" &&
            draftWorktree &&
            draftProjectId ? (
            // worktree mode: The branch only determines the starting point of the new worktree and does not switch the main directory (§3.2).
            <WorktreeBranchPicker
              projectId={draftProjectId}
              selectedRef={draftWorktree.ref}
              // Bug reason: branchName ?? "HEAD" was used here, and GitBranchSwitcher used resolveGitBranchTriggerLabel;
              // When HEAD is free, one displays "HEAD" and the other displays "Free HEAD". When worktree is checked, the capsule text and width jump (WT-34).
              currentBranchLabel={resolveGitBranchTriggerLabel({
                headRefType: gitState.summary.headRefType,
                currentBranchName: gitState.summary.branchName ?? null,
                detachedLabel: intl.formatMessage({ id: "git.head.detached" }),
                fallbackLabel: intl.formatMessage({ id: "git.branchSwitcher.label" }),
              })}
              onSelect={draftWorktreeCallbacks.onSelect}
              // Bug reason: The outer spacing of the two branch capsules is different (px-1 pt-2 and px-0 pt-0), when worktree is checked
              // The composer header becomes 4px taller and the checkbox moves 8px to the right, making it look jittery. Both use the same outer spacing.
              className="px-0 pt-0"
            />
          ) : !isOfficeMode && activeWorkspacePurpose === "project" ? (
            <GitBranchSwitcher
              workspacePath={workspaceAbsPath}
              gitSummary={gitState.summary}
              dirtyFileCount={gitDirtyFileCount}
              onRefreshGit={handleRefreshGit}
              compactForRemoteControl={isWebRemoteControlShell}
              className="px-0 pt-0"
              popoverClassName="w-72"
              branchListClassName="max-h-48"
              // Bugfix (old comment fidelity): The input box area is at the bottom, and Radix collision avoidance will flip the branch menu to the bottom.
              // The upper pop-up is locked here to prevent the menu from blocking the input area and to keep the operating direction stable.
              avoidPopoverCollisions={false}
            />
          ) : null}
        </ProjectComposerMenu>
        {/* The worktree checkbox is fixed to the right end of the header (docs/git/worktree.md §3.2): rendered after the project menu,
            ml-auto eats the remaining space in the middle. The height follows the h-7 of other capsules to avoid inconsistent heights among the three hover containers. */}
        {worktreeEligible && worktreeSupport.visible ? (
          <WorktreeToggle
            className="ml-auto"
            checked={Boolean(draftWorktree)}
            disabled={!worktreeSupport.available}
            onCheckedChange={draftWorktreeCallbacks.onCheckedChange}
          />
        ) : null}
      </>
    ),
    [
      isOfficeMode,
      workspaceRemoteSessionId,
      handleOpenPluginStore,
      handleSelectComposerPlugin,
      allowRemoteWorkspace,
      activeWorkspacePurpose,
      gitDirtyFileCount,
      gitState.summary,
      handleRefreshGit,
      handleSelectConversationWorkspace,
      handleCreateTaskInChat,
      isWebRemoteControlShell,
      onOpenRemoteWorkspace,
      onConnectRemote,
      onCancelRemoteProject,
      workspaceAbsPath,
      workspaceIdentity,
      worktreeEligible,
      worktreeSupport.available,
      worktreeSupport.visible,
      draftWorktree,
      draftProjectId,
      draftWorktreeCallbacks,
    ],
  );
  const handleV4SessionDeleted = useCallback(() => {
    if (activeTaskId) {
      for (const tab of sidePaneState?.tabs ?? []) {
        if (tab.type === "selection-side-chat" && tab.parentSessionId === activeTaskId) {
          handleCloseSidePaneTab(tab.id);
        }
      }
    }
    handleStartDraftInWorkspaceInChat(workspaceAbsPath, workspaceIdentity);
  }, [
    activeTaskId,
    handleCloseSidePaneTab,
    handleStartDraftInWorkspaceInChat,
    sidePaneState?.tabs,
    workspaceAbsPath,
    workspaceIdentity,
  ]);
  const handleOpenMarkdownFileLink = useCallback(
    async (target: WorkspacePathOpenRequest) => {
      if (workspaceReadOnlyReason && target.serviceScope !== "base-local") {
        return;
      }
      try {
        const fileService = selectWorkspacePathFileService(
          target,
          services.fileService,
          baseServices.fileService,
        );
        const fileStat = await fileService.stat({
          path: target.path,
        });
        if (fileStat.type === "file") {
          if (
            shouldOpenAssistantHtmlInBrowser({
              path: target.path,
              workspaceIdentity: target.workspaceIdentity,
              workspaceRemoteSessionId: target.workspaceRemoteSessionId,
              compactForRemoteControl: isWebRemoteControlShell,
            })
          ) {
            handleOpenBrowserUrl(toFileUrl(target.path));
            return;
          }
          handleOpenCodeViewer({
            type: "file",
            title: getPathLeaf(target.path),
            path: target.path,
            // Bugfix: Only path was passed here, the line number in the link was discarded, and the preview always stopped at line 1.
            // Each click brings a new focusRequestId, and it can also be repositioned when reusing the same file tab that has been opened.
            ...buildFileLinkLineFocus(target.lineRanges),
            workspacePath: target.workspacePath,
            workspaceIdentity: target.workspaceIdentity,
            workspaceRemoteSessionId: target.workspaceRemoteSessionId,
          });
          return;
        }

        if (target.serviceScope === "base-local") {
          openFileTreeRequest({
            target: {
              workspacePath: target.path,
              workspaceName: target.label || getPathLeaf(target.path),
              revealPath: target.path,
              temporaryExternalDirectory: true,
            },
          });
          return;
        }

        const ownerWorkspace = findFileLinkOwnerWorkspace(
          target.path,
          target.workspaceIdentity,
          target.workspaceRemoteSessionId,
        );
        if (ownerWorkspace) {
          openFileTreeRequest({
            target: {
              workspacePath: ownerWorkspace.workspacePath,
              workspaceName: ownerWorkspace.label,
              workspaceIdentity: ownerWorkspace.workspaceIdentity,
              workspaceRemoteSessionId: ownerWorkspace.remoteSessionId,
              revealPath: areWorkspaceFilePathsEqual(ownerWorkspace.workspacePath, target.path)
                ? undefined
                : target.path,
            },
          });
          return;
        }

        openFileTreeRequest({
          target: {
            workspacePath: target.path,
            workspaceName: target.label || getPathLeaf(target.path),
            revealPath: target.path,
            temporaryExternalDirectory: true,
          },
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        logger.warn("[WorkspaceShell] Failed to open markdown file link", {
          path: target.path,
          error: message,
        });
        if (shouldFallbackWorkspacePathToCodeViewer(target)) {
          // Bugfix: markdown file link may point to a path that no longer exists.
          // When stat fails, keep the old behavior and hand it over to CodeViewer to display specific file reading errors to avoid no feedback at all when clicking.
          handleOpenCodeViewer({
            type: "file",
            title: getPathLeaf(target.path),
            path: target.path,
            ...buildFileLinkLineFocus(target.lineRanges),
            workspacePath: target.workspacePath,
            workspaceIdentity: target.workspaceIdentity,
            workspaceRemoteSessionId: target.workspaceRemoteSessionId,
          });
        }
        toast(intl.formatMessage({ id: "workspaceFileTree.openFailed" }));
      }
    },
    [
      findFileLinkOwnerWorkspace,
      baseServices.fileService,
      handleOpenBrowserUrl,
      handleOpenCodeViewer,
      intl,
      isWebRemoteControlShell,
      openFileTreeRequest,
      services.fileService,
      workspaceReadOnlyReason,
    ],
  );
  useEffect(
    () =>
      addWorkspacePathOpenRequestListener((target) => {
        void handleOpenMarkdownFileLink(target);
      }),
    [handleOpenMarkdownFileLink],
  );
  const handleRevealGitFileInTree = useCallback(
    (path: string) => {
      if (workspaceReadOnlyReason) {
        return;
      }
      openFileTreeRequest({
        target: {
          workspacePath: workspaceAbsPath,
          workspaceName: projectName,
          workspaceIdentity,
          workspaceRemoteSessionId,
          revealPath: path,
        },
      });
    },
    [
      openFileTreeRequest,
      projectName,
      workspaceAbsPath,
      workspaceIdentity,
      workspaceRemoteSessionId,
      workspaceReadOnlyReason,
    ],
  );
  const activeSelectionSideChatSessionId = activeTaskId
    ? (getActiveSelectionSideChatTab(sidePaneState, {
        workspaceKey,
        parentSessionId: activeTaskId,
      })?.childSessionId ?? null)
    : null;
  const handleOpenSelectionSideConversationLauncher = useCallback(() => {
    if (!activeTaskId) return;
    const requested = requestSelectionSideChatOpen(
      buildSelectionSideChatKey(workspaceKey, activeTaskId),
    );
    if (!requested) {
      // The fixed entry is taken by the current main SessionPane; if the pane has not been mounted, the shell is not allowed to splice the remote identity or protocol by itself.
      logger.warn(
        "[WorkspaceShell] Secondary session entry has no available primary session controller",
        {
          parentSessionId: activeTaskId,
          workspaceKey,
        },
      );
    }
  }, [activeTaskId, workspaceKey]);
  const hasUpdateStatusButton =
    updateReadyVersion !== null ||
    updateState?.kind === "update-available" ||
    updateState?.kind === "download-progress" ||
    updateState?.kind === "update-downloaded";
  const renderSidePanePanel = (options: { mobileOverlay?: boolean } = {}) => (
    <AnimatedSidePanePanel
      services={services}
      isDesktop={isDesktop}
      isWindowsDesktop={isWindowsDesktop}
      frameClassName={resolveWorkspaceShellWindowChromeClass({
        isMacDesktop,
        isWindowsDesktop,
        isLinuxDesktop,
        macOSMajorVersion: desktopWindowChromeState?.macOSMajorVersion,
        isWindowsMaximized: desktopWindowChromeState?.isMaximized ?? false,
        supportsNativeRoundedCorners:
          desktopWindowChromeState?.supportsNativeRoundedCorners ?? null,
      })}
      showWindowControls={!options.mobileOverlay && usesInlineWindowControls}
      // Workspace keep-alive and sidebar animation will retain the DOM; independent guest floating layers must obey the display state of the current page synchronously.
      isVisible={
        isWorkspaceVisible &&
        workspaceMainView === "chat" &&
        isSidePaneOpen &&
        (options.mobileOverlay || isSidePaneVisible)
      }
      onCloseSidePane={handleToggleSidePane}
      toggleSidePaneShortcutLabel={toggleSidePaneShortcutLabel}
      fullViewToggle={
        !options.mobileOverlay && fullViewController
          ? {
              active: isFullView,
              onToggle: fullViewController.toggle,
              shortcutLabel: toggleSidePaneFullViewShortcutLabel,
            }
          : undefined
      }
      fullView={
        !options.mobileOverlay && activeFullView && fullViewController
          ? {
              surface: activeFullView.surface,
              conversationTitle: fullViewConversationTitle,
              leadingInsetClassName: resolveTopOverlayLeadingPaddingClass({
                isSidebarVisible,
                isMacDesktop,
                isMacFullscreen,
                hasUpdateReady: hasUpdateStatusButton,
              }),
              onSelectSurface: fullViewController.setSurface,
            }
          : null
      }
      fullViewSlotRef={options.mobileOverlay ? undefined : setFullViewSlotElement}
      sidePaneState={sidePaneState}
      recentClosedSidePaneTabs={recentClosedSidePaneTabs}
      isBrowserOpen={isBrowserOpen}
      supportsEmbeddedBrowser={supportsEmbeddedBrowser}
      workspaceAbsPath={workspaceAbsPath}
      taskCwd={
        resolvedActiveTaskMeta?.taskId === activeTaskId ? resolvedActiveTaskMeta?.cwd : undefined
      }
      workspaceIdentity={workspaceIdentity}
      workspaceRemoteSessionId={workspaceRemoteSessionId}
      activeTaskId={activeTaskId}
      sidePaneOwnerId={sidePaneOwnerId}
      gitState={gitState}
      activeGitSourceId={activeGitSourceId}
      panelRef={options.mobileOverlay ? mobileSidePanePanelRef : sidePanePanelRef}
      panelElementRef={
        options.mobileOverlay ? mobileSidePanePanelElementRef : sidePanePanelElementRef
      }
      browserNavigationRequest={browserNavigationRequest}
      browserRestoreUrls={browserRestoreUrls}
      screenshotSurfaceRequest={options.mobileOverlay ? null : screenshotSurfaceRequest}
      screenshotSurfaceTabId={options.mobileOverlay ? null : (screenshotSurfaceTab?.id ?? null)}
      fileChangeFindActiveIndex={fileChangeFindActiveIndex}
      fileChangeFindNavigationRequestId={fileChangeFindNavigationRequestId}
      fileChangeFindQuery={fileChangeFindQuery}
      onFileChangeFindMatchCountChange={onFileChangeFindMatchCountChange}
      onCloseCodeViewer={handleCloseCodeViewer}
      onCloseGit={handleCloseGit}
      onActivateTab={handleActivateSidePaneTab}
      onOpenNewTab={handleOpenNewSidePaneTab}
      onReorderTab={handleReorderSidePaneTab}
      onCloseTab={handleCloseSidePaneTab}
      onCloseOtherTabs={handleCloseOtherSidePaneTabs}
      onCloseAllTabs={handleCloseAllSidePaneTabs}
      onReopenClosedTab={handleReopenClosedSidePaneTab}
      onOpenBrowserTab={handleOpenBrowserTab}
      onOpenBrowserPermissionSettings={handleOpenBrowserPermissionSettings}
      onOpenWhiteboard={handleOpenWhiteboard}
      onOpenDeveloperTools={handleOpenDeveloperTools}
      onOpenFileManager={handleOpenFileManager}
      onNavigateFileManager={handleNavigateFileManager}
      onCodeViewerFocusRequestApplied={handleCodeViewerFocusRequestApplied}
      onOpenPluginMarket={handleOpenPluginMarket}
      onCreateTask={handleCreateTaskInChat}
      isMacDesktop={isMacDesktop}
      onOpenTerminalTab={handleOpenTerminalTab}
      onOpenReviewTab={handleToggleGit}
      onOpenSelectionSideConversation={handleOpenSelectionSideConversationLauncher}
      onRevealGitFileInTree={handleRevealGitFileInTree}
      onOpenBrowserUrl={handleOpenBrowserUrl}
      onOpenCodeViewer={handleOpenCodeViewer}
      onOpenFileLink={handleOpenMarkdownFileLink}
      onOpenBackgroundBash={handleOpenBackgroundBash}
      onOpenSubagentSession={handleOpenSubagentSession}
      onOpenWorkflowActorSession={handleOpenWorkflowActorSession}
      onOpenWorkflowWorkspace={handleOpenWorkflowWorkspace}
      onOpenWorkflowArtifact={handleOpenWorkflowArtifact}
      onOpenWorkflowRun={handleOpenWorkflowRun}
      onRefreshGit={handleRefreshGit}
      onBrowserNavigationRequestHandled={handleBrowserNavigationRequestHandled}
      onBrowserUrlChange={handleBrowserUrlChange}
      onBrowserPageMetadataChange={handleBrowserPageMetadataChange}
      onSelectGitSource={setGitSelectedSourceId}
      mobileOverlay={options.mobileOverlay}
      mobileStacked={isWebRemoteControlShell}
    />
  );
  const sidePanePanel = renderSidePanePanel();
  // Reason for repair: Draft previously maintained a set of independent lightweight headers, resulting in side pane, caption safe area and drag entry
  // Fork with Task Header. WorkspaceHeader is reused uniformly on the desktop, and only task-specific content is trimmed by variant;
  // When the mobile phone remote control has no active task, it still does not render the desktop chrome and continues to respect the replayable overlay boundary.
  const shouldRenderMainViewHeader =
    workspaceMainView !== "automations" && workspaceMainView !== "plugin-store";
  const shouldRenderWorkspaceHeader =
    shouldRenderMainViewHeader && (activeTaskId !== null || isDesktop);
  // Reason for repair: If the array of ErrorBoundary resetKeys is re-created every time it is rendered,
  // Even if the workspace/task does not change, it will continue to appear as subtree props changes in the React DevTools Components track.
  const workspaceOnlyResetKeys = useMemo(() => [workspaceKey], [workspaceKey]);
  const workspaceDraftResetKeys = useMemo(
    () => [workspaceKey, activeTaskId ?? "draft"],
    [workspaceKey, activeTaskId],
  );
  const workspaceSidebarVisibilityResetKeys = useMemo(
    () => [workspaceKey, isSidebarVisible],
    [workspaceKey, isSidebarVisible],
  );

  // Mobile home and desktop sidebar share the same project entry; Shell only receives navigation completion events.
  // The sidebar does not consume code preview; the callback changes with the session, and passing it in will cause irrelevant lists to penetrate memo.
  const renderWorkspaceSidebar = (mobile?: {
    navigateToChat(): void;
    setSwitching(switching: boolean): void;
  }) => (
    <WorkspaceSidebar
      workspacePath={workspaceAbsPath}
      workspaceIdentity={workspaceIdentity}
      workspaceRemoteSessionId={workspaceRemoteSessionId}
      onOpenFileManager={
        mobile
          ? (target) => {
              handleOpenSidebarFiles(target);
              // The mobile phone Home does not mount the side pane, and the file entry must be entered into Chat at the same time.
              mobile.navigateToChat();
            }
          : handleOpenSidebarFiles
      }
      onSelectTask={handleSelectTaskInChat}
      onStartDraftInWorkspace={handleStartDraftInWorkspaceInChat}
      onOpenBrowserUrl={handleOpenBrowserUrl}
      fileTreeOpenRequest={fileTreeOpenRequest}
      onCreateTask={handleCreateTaskInChat}
      onCreateConversationTask={onCreateConversationTask ?? handleCreateTaskInChat}
      onCreateConversationTaskOnSource={onCreateConversationTaskOnSource}
      onOpenFolderFromWorkspaceMenu={onOpenFolderFromWorkspaceMenu}
      onOpenRemoteWorkspace={onOpenRemoteWorkspace}
      webRemoteControlWorkspaceSwitcher={webRemoteControlWorkspaceSwitcher}
      theme={theme}
      onConnectRemote={onConnectRemote}
      onSelectRemoteProject={onSelectRemoteProject}
      onCancelRemoteProject={onCancelRemoteProject}
      onReconnectRemoteWorkspace={onReconnectRemoteWorkspace}
      reconnectingRemoteWorkspaceKeys={reconnectingRemoteWorkspaceKeys}
      remoteWorkspaceRecoveryByWorkspaceKey={remoteWorkspaceRecoveryByWorkspaceKey}
      remoteWorkspaceErrorByWorkspaceKey={remoteWorkspaceErrorByWorkspaceKey}
      onLogout={onLogout}
      onLogin={onLogin}
      user={user}
      isDesktop={isDesktop}
      isWebRemoteControl={isWebRemoteControlShell}
      isMacDesktop={isMacDesktop}
      isWindowsDesktop={isWindowsDesktop}
      isSidebarVisible={isSidebarVisible}
      onToggleSidebar={handleToggleSidebar}
      toggleSidebarShortcutLabel={toggleSidebarShortcutLabel}
      canGoBack={canPrimaryNavigationBack}
      canGoForward={canTaskNavForward}
      onGoBack={primaryNavigationBack}
      onGoForward={handleTaskNavForward}
      goBackShortcutLabel={goBackShortcutLabel}
      goForwardShortcutLabel={goForwardShortcutLabel}
      onOpenCommandCenter={handleOpenCommandCenter}
      onOpenAutomations={handleOpenAutomations}
      automationsActive={workspaceMainView === "automations"}
      onOpenPluginStore={handleOpenPluginStore}
      pluginStoreActive={workspaceMainView === "plugin-store"}
      navPrimarySlot={navPrimarySlot}
      // There is no mobile navigation action on the desktop; inline packaging once allowed the right switch to penetrate the sidebar memo and render all items repeatedly.
      onWebRemoteTaskOpen={
        mobile
          ? (event) => {
              handleWebRemoteTaskOpen(event);
              // Cross-workspaces are navigated after the target Root consumes the chat intent, and old conversations cannot be displayed in advance.
              if (!event.crossWorkspace) mobile.navigateToChat();
            }
          : handleWebRemoteTaskOpen
      }
      onWebRemoteTaskSwitchingChange={
        mobile
          ? (switching) => {
              handleWebRemoteTaskSwitchingChange(switching);
              mobile.setSwitching(switching);
            }
          : handleWebRemoteTaskSwitchingChange
      }
    />
  );

  // The breakpoint switch was used to uninstall and view the Reporter, and then return and clear the manual unread after forging a leave.
  // The same Shell holds viewing and mobile navigation, and only replaces the layout content; the real Home/background still cancels viewing immediately.
  const renderRemoteShell = (wideContent: ReactNode) =>
    webRemoteControlWorkspaceSwitcher ? (
      <WebRemoteControlMobileShell
        isMobileViewport={isWebRemoteControlMobileViewport}
        taskViewEnabled={
          isWorkspaceVisible && workspaceMainView === "chat" && !isWebRemoteControlTaskSwitching
        }
        activeTaskId={activeTaskId}
        activeWorkspaceIdentity={workspaceIdentity}
        activeWorkspacePath={workspaceAbsPath}
        initialNavigationIntent={initialWebRemoteControlMobileNavigationIntent}
        webRemoteControlTerminalTransportState={webRemoteControlTerminalTransportState}
        isSidePaneOpen={isSidePaneOpen}
        onCloseSidePane={isSidePaneOpen ? handleToggleSidePane : undefined}
        renderTaskHome={renderWorkspaceSidebar}
        switcher={webRemoteControlWorkspaceSwitcher}
        renderChatHeader={() =>
          shouldRenderWorkspaceHeader ? (
            <ScopedErrorBoundary
              scope="workspace-header"
              resetKeys={workspaceOnlyResetKeys}
              variant="compact"
              className="border-b"
            >
              <WorkspaceHeader
                variant={activeTaskId === null ? "draft" : "task"}
                draftDropTargetController={
                  activeTaskId === null ? draftHeaderDropTargetController : undefined
                }
                readOnlyReason={workspaceReadOnlyReason}
                workspaceAbsPath={workspaceAbsPath}
                remoteSessionId={workspaceRemoteSessionId}
                workspaceIdentity={workspaceIdentity}
                remoteTarget={workspaceRemoteTarget}
                localWorkspacePath={workspaceLocalPathForRemoteMcpSync}
                projectName={projectName}
                activeTaskTitle={activeTaskTitle}
                activeTaskChangeSummary={activeTaskChangeSummary}
                hasUpdateReady={hasUpdateStatusButton}
                activeTaskId={activeTaskId}
                user={user}
                activeTraceId={activeTraceId}
                activeSessionId={activeSessionId}
                activeTaskProvider={activeTaskProvider}
                resolvedActiveTaskMeta={resolvedActiveTaskMeta}
                sessionLogPath={taskSessionFile.path}
                nativeSessionLogProvider={taskNativeSessionLogFile.provider}
                nativeSessionLogPath={taskNativeSessionLogFile.path}
                nativeSessionLogExists={taskNativeSessionLogFile.exists}
                nativeSessionLogLoading={taskNativeSessionLogFile.loading}
                providerWorkspaceConfigPath={providerConfigFile.path}
                providerWorkspaceConfigExists={providerConfigFile.exists}
                providerWorkspaceConfigLoading={providerConfigFile.loading}
                workspaceHeaderState={workspaceShellPixCodeState}
                gitSummary={gitState.summary}
                gitDirtyFileCount={gitDirtyFileCount}
                isMacDesktop={isMacDesktop}
                isMacFullscreen={isMacFullscreen}
                isWindowsDesktop={isWindowsDesktop}
                isWebRemoteControl={isWebRemoteControlShell}
                windowsWindowControlsRightPaddingPx={windowsWindowControlsRightPaddingPx}
                isDesktop={isDesktop}
                simplifyForNarrowRemote
                isSidebarVisible={isSidebarVisible}
                isTerminalOpen={isTerminalOpen}
                isSidePaneOpen={isSidePaneOpen}
                onRefreshGit={handleRefreshGit}
                onToggleTerminal={handleToggleTerminal}
                onToggleBrowser={handleToggleBrowser}
                onToggleSidePane={handleToggleSidePane}
                toggleSidePaneShortcutLabel={toggleSidePaneShortcutLabel}
                onReloadSession={handleReloadSession}
                reloadSessionDisabled={workspaceSessionActionDisabled}
                reloadSessionPending={reloadSessionPending}
                onCreateTask={handleCreateTaskInChat}
                onOpenWorkspace={onOpenWorkspace}
                allowOpenWorkspace={allowOpenWorkspace}
              />
            </ScopedErrorBoundary>
          ) : null
        }
        chatOverlay={workspaceMainView === "chat" ? renderChatFindDialog() : undefined}
        chatContent={
          workspaceMainView === "automations" && !isWebRemoteControlShell ? (
            <main
              id={AUTOMATIONS_TOAST_ANCHOR_ID}
              className="flex h-full min-h-0 flex-1 flex-col bg-background"
            >
              <AutomationsMainBreadcrumbFrame
                isDesktop={Boolean(isDesktop)}
                sectionLabel={intl.formatMessage({
                  id: "settings.automations.title",
                })}
                ariaLabel={intl.formatMessage({
                  id: "automations.breadcrumbLabel",
                })}
              >
                <div
                  // Reason for repair: The content height of different Automations tabs is different, and the appearance/disappearance of scroll bars will change.
                  // mx-auto The available width of the content column, causing the entire page to bounce left and right; a stable slot is reserved to keep the centering reference unchanged.
                  className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]"
                >
                  <ScopedErrorBoundary
                    scope="automations-main"
                    resetKeys={workspaceOnlyResetKeys}
                    variant="panel"
                    className="min-h-full"
                  >
                    <div className="mx-auto flex w-full max-w-5xl flex-col px-4 py-4 md:px-6 md:py-6">
                      <AutomationsSection
                        workspacePath={workspaceAbsPath}
                        workspaceIdentity={workspaceIdentity}
                        onCreateViaChat={handleCreateAutomationInChat}
                        onNavigateToLaunchedRun={handleNavigateToLaunchedRun}
                        onOpenWorkflowRun={handleOpenSavedWorkflowRun}
                        onOpenWorkflowArtifact={handleOpenSavedWorkflowArtifact}
                        openAutomationId={openAutomationId}
                        openAutomationTab={openAutomationTab}
                        onOpenAutomationConsumed={onOpenAutomationConsumed}
                        openWorkflow={openWorkflow}
                        onOpenWorkflowConsumed={onOpenWorkflowConsumed}
                        onOpenSession={({ sessionId, workspacePath, workspaceIdentity }) =>
                          handleSelectTaskInChat(workspacePath, sessionId, workspaceIdentity)
                        }
                      />
                    </div>
                  </ScopedErrorBoundary>
                </div>
              </AutomationsMainBreadcrumbFrame>
            </main>
          ) : workspaceMainView === "plugin-store" && !isWebRemoteControlShell ? (
            <main className="flex h-full min-h-0 flex-1 flex-col bg-background">
              <AutomationsMainBreadcrumbFrame
                isDesktop={Boolean(isDesktop)}
                sectionLabel={intl.formatMessage({
                  id: "workspace.openPluginsSettings",
                })}
                ariaLabel={intl.formatMessage({
                  id: "settings.breadcrumbLabel",
                })}
              >
                <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
                  <div className="mx-auto flex w-full max-w-4xl flex-col px-4 py-4 md:px-6 md:py-6">
                    <PluginStorePage
                      isDesktop={isDesktop}
                      isMacDesktop={isMacDesktop}
                      isWindowsDesktop={isWindowsDesktop}
                      isWebRemoteControl={isWebRemoteControlShell}
                      key={`plugin-store:${pluginStoreOpenVersion}`}
                      workspacePath={workspaceAbsPath}
                      workspaceIdentity={workspaceIdentity}
                      // Bug root cause: The independent plug-in page bypassed the packaging callback of switching back to the chat page. Although the task was created,
                      // The view still stops at the plug-in details, and the user sees "Try Now" and the sample prompt click has no response.
                      onCreateTask={handleCreateTaskInChat}
                      onOpenDraftUi={handleOpenDraftPluginUi}
                      sessionId={activeTaskId}
                      remoteSessionId={workspaceRemoteSessionId}
                    />
                  </div>
                </div>
              </AutomationsMainBreadcrumbFrame>
            </main>
          ) : (
            <div className="relative flex h-full min-h-0 min-w-0 flex-1 flex-col">
              {/* Bugfix: The middle layer of the mobile phone remote control chat page must continue to provide flex height links.
                Only h-full ordinary blocks will invalidate ChatView's flex-1, leaving the draft empty and stuck to the top and the internal scrolling being cut off by the outer layer. */}
              <ScopedErrorBoundary
                scope="workspace-chat"
                resetKeys={workspaceDraftResetKeys}
                variant="panel"
                className="h-full"
              >
                {/* Bugfix (2026-07-05, M3 acceptance): Same as desktop layout - bind activeTaskId instead of meta-derived
                  activeSessionId, to prevent new v4 sessions from being stuck in draft because the meta cache is not refreshed. */}
                {/* Bug root cause: The plan details function only receives callbacks for the desktop V4WorkspaceChatArea, so the mobile card
                  The button is displayed but the drawer cannot be opened; both ends must reuse the same renderer Side Pane entrance. */}
                <V4ChatPane
                  allowEscapeStopOutsidePane={
                    isWorkspaceVisible && !isSidePaneOpen && !isSidePaneVisible
                  }
                  readOnly={Boolean(workspaceReadOnlyReason)}
                  readOnlyReason={workspaceReadOnlyReason}
                  workspacePath={workspaceAbsPath}
                  workspaceIdentity={workspaceIdentity}
                  isDesktop={isDesktop === true}
                  compactForRemoteControl={isWebRemoteControlShell}
                  sessionId={activeTaskId}
                  provider={activeTaskProvider ?? undefined}
                  onSessionCreated={handleV4SessionCreated}
                  onSessionDeleted={handleV4SessionDeleted}
                  draftComposerHeader={draftComposerHeader}
                  gitSummary={gitState.summary}
                  gitDirtyFileCount={gitDirtyFileCount}
                  gitWorktreeReviewSourceId={gitWorktreeReviewSourceId}
                  gitWorktreeChangeSummary={gitWorktreeChangeSummary}
                  activeTaskChangeSummary={activeTaskChangeSummary}
                  onRefreshGit={handleRefreshGit}
                  onOpenGitReview={handleOpenGitReview}
                  onOpenBrowserUrl={handleOpenBrowserUrl}
                  onOpenAutomationsMain={handleOpenAutomations}
                  onOpenCodeViewer={handleOpenCodeViewer}
                  onAutoOpenAssistantPptx={
                    isDesktop && !isWebRemoteControlShell ? handleAutoOpenAssistantPptx : undefined
                  }
                  onOpenFileLink={handleOpenMarkdownFileLink}
                  onOpenBackgroundBash={handleOpenBackgroundBash}
                  onOpenSubagentSession={handleOpenSubagentSession}
                  onOpenSubagentDirectory={handleOpenSubagentDirectory}
                  onSyncSubagentSessionTabs={handleSyncSubagentSessionTabs}
                  onOpenPlanDetail={handleOpenPlanDetail}
                  onOpenWorkflowRun={handleOpenWorkflowRun}
                  onOpenWorkflowArtifact={handleOpenWorkflowArtifact}
                  onOpenWorkflowRunDirectory={handleOpenWorkflowRunDirectory}
                  onOpenWorkflowActorSession={handleOpenWorkflowActorSession}
                  onOpenWorkflowWorkspace={handleOpenWorkflowWorkspace}
                  conversationFindQuery={conversationFindQuery}
                  conversationFindActiveIndex={conversationFindActiveIndex}
                  conversationFindNavigationRequestId={conversationFindNavigationRequestId}
                  onConversationFindMatchStateChange={onConversationFindMatchStateChange}
                  searchResultHighlightRequest={activeSearchResultHighlightRequest}
                  onSearchResultHighlightDone={onSearchResultHighlightDone}
                />
              </ScopedErrorBoundary>
            </div>
          )
        }
        sidePaneContent={renderSidePanePanel({ mobileOverlay: true })}
      >
        {wideContent}
      </WebRemoteControlMobileShell>
    ) : (
      wideContent
    );

  const wideContent = (
    // Complete the two shell drop points on the card (docs/dynamic-workflow/transcript-and-notifications.md "Saving the
    // run, and running it again"): The chip opens to the hub page, and "run it again" is started and switches to a new session. Only covers desktop
    // This one - the mobile phone remote control case does not provide a hub, the chip there is pure text.
    <SavedWorkflowHubProvider
      openWorkflow={handleOpenSavedWorkflowInHub}
      navigateToRun={handleNavigateToLaunchedRun}
    >
      <div
        ref={workspaceShellRef}
        data-workspace-shell="true"
        style={workspaceShellSplitStyle}
        className={cn(
          "relative flex h-full min-h-0 w-full overflow-hidden [anchor-scope:--sidebar-task-list-divider]",
          // Reason for repair: When the window is resized natively, the outer react-resizable-panels will resize each frame
          // All are written into the layout store, and the sidebar tooltip/menu subtree is committed repeatedly. Change here to
          // A special split driven by CSS variables, ordinary window resize only follows the browser layout and does not trigger the React state.
          isWebRemoteControlShell && "max-md:flex-col",
        )}
      >
        <div
          ref={workspaceSidebarPanelElementRef}
          data-panel=""
          data-workspace-sidebar-panel="true"
          id="sidebar"
          className={cn(
            "w-[var(--workspace-sidebar-panel-width)] max-w-[50%] flex-none overflow-hidden duration-200 ease-out transition-[width,opacity] data-[workspace-sidebar-resizing=true]:transition-opacity motion-reduce:transition-none",
            // Bugfix: Performance optimization once deleted the expand/collapse width transition, causing the sidebar to instantly cut.
            // Restore the original animation; dragging still follows the hand directly, without turning pointer displacement into a delayed size transition.
            isWebRemoteControlShell &&
              cn(
                // Bugfix: Web remote control still reuses the desktop horizontal shell in the mobile browser.
                // The 264px sidebar + 320px content area will directly exceed the viewport width, causing the page to only scroll horizontally.
                // Here, the main layout is changed to stacked up and down only at the small screen breakpoint in remote control mode, and the original columns are still maintained on the desktop.
                // Interactive fix: The remote control mobile terminal changes to dragging the button on the lower border of the WorkspaceHeader to control the top height.
                // Here, CSS variables are used to synchronize the height to avoid unloading navigation content or interrupting the task list state when dragging.
                renderWebRemoteNavigationPanel
                  ? "max-md:!h-[var(--web-remote-navigation-height)] max-md:!min-h-0 max-md:!w-full max-md:!max-w-none max-md:!flex-none max-md:!basis-auto max-md:border-b max-md:border-border max-md:bg-sidebar"
                  : "max-md:!h-0 max-md:!min-h-0 max-md:!w-full max-md:!max-w-none max-md:!flex-none max-md:!basis-0 max-md:!border-b-0",
              ),
            isSidebarPanelVisible ? "opacity-100" : "pointer-events-none opacity-0",
          )}
        >
          {/* Bugfix: Keep components mounted when collapsing the top navigation of the remote control to avoid reloading the entire sidebar after expansion. */}
          <aside
            id={isWebRemoteControlShell ? "web-remote-control-navigation-panel" : undefined}
            ref={sidebarContainerRef}
            className={cn(
              "h-full overflow-hidden select-none",
              isWebRemoteControlShell && "max-md:min-h-0 max-md:flex-1",
              !renderWebRemoteNavigationPanel && "max-md:hidden",
            )}
            aria-hidden={!isSidebarPanelVisible || !renderWebRemoteNavigationPanel}
          >
            <ScopedErrorBoundary
              scope="workspace-sidebar"
              resetKeys={workspaceOnlyResetKeys}
              variant="panel"
              className="h-full"
            >
              <V4SplitPaneEntryProvider
                enabled={!isWebRemoteControlShell && !isWebRemoteControlMobileViewport}
              >
                <WorkflowRunOpenProvider onOpenRun={handleOpenSidebarWorkflowRun}>
                  {renderWorkspaceSidebar()}
                </WorkflowRunOpenProvider>
              </V4SplitPaneEntryProvider>
            </ScopedErrorBoundary>
          </aside>
        </div>

        {isSidebarPanelVisible && renderWebRemoteNavigationPanel ? (
          <div
            role="separator"
            tabIndex={0}
            aria-controls="sidebar"
            aria-label={workspaceSidebarResizeLabel}
            aria-orientation="vertical"
            aria-valuemin={WORKSPACE_SIDEBAR_MIN_WIDTH_PX}
            aria-valuenow={Math.round(workspaceSidebarPanelWidthPx)}
            data-testid="resizable-handle"
            onKeyDown={handleWorkspaceSidebarResizeKeyDown}
            onPointerCancel={(event) => finishWorkspaceSidebarResize(event, true)}
            onPointerDown={handleWorkspaceSidebarResizeStart}
            onPointerMove={handleWorkspaceSidebarResizeMove}
            onPointerUp={(event) => finishWorkspaceSidebarResize(event)}
            className={cn(
              "group/handle relative z-10 flex h-full w-1 shrink-0 touch-none cursor-ew-resize items-center justify-center bg-transparent outline-none [app-region:no-drag] focus:outline-none focus-visible:ring-0",
              "after:pointer-events-none after:absolute after:rounded-full after:bg-foreground-subtlest/50 platform-mac-desktop:after:bg-resize-handle platform-windows-desktop:after:bg-resize-handle platform-linux-desktop:after:bg-resize-handle after:opacity-0 after:transition-opacity after:content-[''] after:inset-y-[var(--workspace-panel-radius)] after:w-0.5",
              "hover:after:opacity-100 data-[separator=hover]:after:opacity-100 data-[separator=active]:after:opacity-100 focus-visible:after:opacity-100 [[data-workspace-sidebar-resizing=true]_&]:after:opacity-100",
              hasDesktopPanelInset && "after:inset-y-[var(--workspace-resize-handle-inset)]",
              isWebRemoteControlShell && "max-md:hidden",
            )}
          />
        ) : null}
        {isSidebarPanelVisible && renderWebRemoteNavigationPanel ? (
          // Reason: The sidebar overflow cuts off the end of the horizontal line; the extended decoration is placed in the common layout container and does not change the drag hit area.
          <span
            aria-hidden="true"
            data-sidebar-divider-extension="true"
            className={cn(
              "pointer-events-none absolute h-px w-1 bg-border/50 [left:anchor(--sidebar-task-list-divider_right,-4px)] [top:anchor(--sidebar-task-list-divider_top,-1px)]",
              isWebRemoteControlShell && "max-md:hidden",
            )}
          />
        ) : null}
        {/* Main workspace on the right: header on the top, session + terminal on the left below, shared browser/code-viewer slot on the right */}
        <div
          data-panel=""
          id="content"
          className={cn(
            "flex min-w-[320px] flex-1 flex-col",
            hasDesktopPanelInset ? (isWindowsDesktop ? "pr-1.5 pb-1.5" : "pr-1 pb-1") : "p-0",
            isWebRemoteControlShell &&
              "max-md:!w-full max-md:!min-w-0 max-md:!flex-1 max-md:!basis-0",
          )}
        >
          {
            hasDesktopPanelInset && (
              <div className={cn("w-full [app-region:drag]", isWindowsDesktop ? "h-1.5" : "h-1")} />
            ) /* Fixed the issue where the top window control button in macOS is blocked by the header and cannot be clicked. */
          }
          <ResizablePanelGroup
            layoutId="workspace-body-layout"
            panelIds={WORKSPACE_BODY_PANEL_IDS}
            className={cn(
              "min-h-0 flex-1",
              isWebRemoteControlShell && "max-md:!flex-col",
              // Full view: The panel frame covers the entire row with Group as the positioning container, and the dialog content is fixed by the host.
              // Reason for repair: CSS was used to press the dialog column flex to 0, react-resizable-panels used each panel offsetWidth
              // The sum is used as the group size. When the panel is collapsed and expanded, both are 0, resize gets NaN, and the panel always stays in the collapsed state.
              // The flex managed by the library is not changed here, and the saved panel ratio is not written.
              isFullView && "relative",
            )}
          >
            <ResizablePanel
              id="conversation-column"
              // The dialog bar gives way to the browser and preview: it is as wide as the input box can be placed, and it is not stuck according to the window ratio (11-11 user feedback 35% cannot be dragged)
              minSize={isWebRemoteControlShell ? "0px" : "360px"}
              defaultSize={isSidePaneVisible ? "52%" : undefined}
              className={
                isWebRemoteControlShell
                  ? "max-md:!w-full max-md:!min-w-0 max-md:!flex-1 max-md:!basis-0"
                  : undefined
              }
            >
              <SidePaneFullViewConversationHost
                mode={fullViewMode}
                floating={activeFullView?.floating ?? "collapsed"}
                anchor={floatingAnchor}
                slotElement={fullViewSlotElement}
                onFloatingChange={handleFullViewFloatingChange}
                onAnchorChange={handleFloatingAnchorChange}
                onOpenConversation={handleOpenFullViewConversation}
              >
                <ResizablePanelGroup
                  orientation="vertical"
                  layoutId="workspace-conversation-column-layout"
                  panelIds={WORKSPACE_CONVERSATION_PANEL_IDS}
                  className="h-full min-h-0"
                >
                  <ResizablePanel
                    id="conversation"
                    elementRef={conversationPanelElementRef}
                    minSize="35%"
                  >
                    <section
                      data-workspace-conversation-frame="true"
                      className={cn(
                        "relative flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-background",
                        isSidePaneVisible
                          ? "rounded-[var(--workspace-panel-radius)] border border-border"
                          : resolveWorkspaceShellWindowChromeClass({
                              isMacDesktop,
                              isWindowsDesktop,
                              isLinuxDesktop,
                              macOSMajorVersion: desktopWindowChromeState?.macOSMajorVersion,
                              isWindowsMaximized: desktopWindowChromeState?.isMaximized ?? false,
                              supportsNativeRoundedCorners:
                                desktopWindowChromeState?.supportsNativeRoundedCorners ?? null,
                            }),
                        isTerminalVisible && "rounded-b-[var(--workspace-panel-radius)] border-b",
                        "border-[0.5px]",
                        !isFullView && "shadow-xs",
                        isWebRemoteControlShell &&
                          "max-md:rounded-none max-md:border-x-0 max-md:border-b-0",
                        // For a complete view, the panel frame or floating window frame assumes the border and rounded corners, and the dialog frame no longer overlaps.
                        isFullView && "rounded-none border-0",
                      )}
                    >
                      {shouldRenderWorkspaceHeader && !isFullView ? (
                        <ScopedErrorBoundary
                          scope="workspace-header"
                          resetKeys={workspaceOnlyResetKeys}
                          variant="compact"
                          className="border-b"
                        >
                          <WorkspaceHeader
                            reserveWindowControls={!isSidePaneVisible}
                            variant={activeTaskId === null ? "draft" : "task"}
                            draftDropTargetController={
                              activeTaskId === null ? draftHeaderDropTargetController : undefined
                            }
                            readOnlyReason={workspaceReadOnlyReason}
                            workspaceAbsPath={workspaceAbsPath}
                            remoteSessionId={workspaceRemoteSessionId}
                            workspaceIdentity={workspaceIdentity}
                            remoteTarget={workspaceRemoteTarget}
                            localWorkspacePath={workspaceLocalPathForRemoteMcpSync}
                            projectName={projectName}
                            activeTaskTitle={activeTaskTitle}
                            activeTaskChangeSummary={activeTaskChangeSummary}
                            hasUpdateReady={hasUpdateStatusButton}
                            activeTaskId={activeTaskId}
                            user={user}
                            activeTraceId={activeTraceId}
                            activeSessionId={activeSessionId}
                            activeTaskProvider={activeTaskProvider}
                            resolvedActiveTaskMeta={resolvedActiveTaskMeta}
                            sessionLogPath={taskSessionFile.path}
                            nativeSessionLogProvider={taskNativeSessionLogFile.provider}
                            nativeSessionLogPath={taskNativeSessionLogFile.path}
                            nativeSessionLogExists={taskNativeSessionLogFile.exists}
                            nativeSessionLogLoading={taskNativeSessionLogFile.loading}
                            providerWorkspaceConfigPath={providerConfigFile.path}
                            providerWorkspaceConfigExists={providerConfigFile.exists}
                            providerWorkspaceConfigLoading={providerConfigFile.loading}
                            workspaceHeaderState={workspaceShellPixCodeState}
                            gitSummary={gitState.summary}
                            gitDirtyFileCount={gitDirtyFileCount}
                            isMacDesktop={isMacDesktop}
                            isMacFullscreen={isMacFullscreen}
                            isWindowsDesktop={isWindowsDesktop}
                            isWebRemoteControl={isWebRemoteControlShell}
                            windowsWindowControlsRightPaddingPx={
                              windowsWindowControlsRightPaddingPx
                            }
                            isDesktop={isDesktop}
                            simplifyForNarrowRemote={simplifyHeaderForNarrowRemote}
                            isSidebarVisible={isSidebarVisible}
                            isTerminalOpen={isTerminalOpen}
                            isSidePaneOpen={isSidePaneOpen}
                            onRefreshGit={handleRefreshGit}
                            onToggleTerminal={handleToggleTerminal}
                            onToggleBrowser={handleToggleBrowser}
                            onToggleSidePane={handleToggleSidePane}
                            toggleSidePaneShortcutLabel={toggleSidePaneShortcutLabel}
                            onReloadSession={handleReloadSession}
                            reloadSessionDisabled={workspaceSessionActionDisabled}
                            reloadSessionPending={reloadSessionPending}
                            onCreateTask={handleCreateTaskInChat}
                            onOpenWorkspace={onOpenWorkspace}
                            allowOpenWorkspace={allowOpenWorkspace}
                          />
                        </ScopedErrorBoundary>
                      ) : null}
                      {isWebRemoteControlShell ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-md"
                          data-web-remote-navigation-resize-handle="true"
                          className={cn(
                            "absolute left-1/2 z-30 hidden -translate-x-1/2 -translate-y-1/2 touch-none cursor-ns-resize border-border bg-surface text-foreground-subtle shadow-sm hover:bg-surface-hover hover:text-foreground max-md:inline-flex [app-region:no-drag]",
                            shouldRenderWorkspaceHeader ? "top-12" : "top-0",
                            isWebRemoteControlNavigationDragging &&
                              "border-border-hover bg-surface-hover text-foreground",
                          )}
                          aria-expanded={!isWebRemoteControlNavigationCollapsed}
                          aria-controls="web-remote-control-navigation-panel"
                          aria-label={intl.formatMessage({
                            id: isWebRemoteControlNavigationCollapsed
                              ? "webRemoteControl.expandNavigation"
                              : "webRemoteControl.collapseNavigation",
                          })}
                          onPointerDown={handleWebRemoteNavigationResizeStart}
                          onPointerMove={handleWebRemoteNavigationResizeMove}
                          onPointerUp={(event) => {
                            finishWebRemoteNavigationResize(event);
                          }}
                          onPointerCancel={(event) => {
                            finishWebRemoteNavigationResize(event, true);
                          }}
                          onClick={handleWebRemoteNavigationHandleClick}
                        >
                          <GripHorizontal className="size-4" />
                        </Button>
                      ) : null}
                      <div className="min-h-0 flex-1 overflow-hidden">
                        {workspaceMainView === "automations" && !isWebRemoteControlShell ? (
                          <main
                            id={AUTOMATIONS_TOAST_ANCHOR_ID}
                            className="flex h-full min-h-0 flex-1 flex-col bg-background"
                          >
                            <AutomationsMainBreadcrumbFrame
                              isDesktop={Boolean(isDesktop)}
                              sectionLabel={intl.formatMessage({
                                id: "settings.automations.title",
                              })}
                              ariaLabel={intl.formatMessage({
                                id: "automations.breadcrumbLabel",
                              })}
                            >
                              <div
                                // Reason for repair: The content height of different Automations tabs is different, and the appearance/disappearance of scroll bars will change.
                                // mx-auto The available width of the content column, causing the entire page to bounce left and right; a stable slot is reserved to keep the centering reference unchanged.
                                className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]"
                              >
                                <ScopedErrorBoundary
                                  scope="automations-main"
                                  resetKeys={workspaceOnlyResetKeys}
                                  variant="panel"
                                  className="min-h-full"
                                >
                                  <div className="mx-auto flex w-full max-w-5xl flex-col px-4 py-4 md:px-6 md:py-6">
                                    <AutomationsSection
                                      workspacePath={workspaceAbsPath}
                                      workspaceIdentity={workspaceIdentity}
                                      onCreateViaChat={handleCreateAutomationInChat}
                                      onNavigateToLaunchedRun={handleNavigateToLaunchedRun}
                                      onOpenWorkflowRun={handleOpenSavedWorkflowRun}
                                      onOpenWorkflowArtifact={handleOpenSavedWorkflowArtifact}
                                      openAutomationId={openAutomationId}
                                      openAutomationTab={openAutomationTab}
                                      onOpenAutomationConsumed={onOpenAutomationConsumed}
                                      openWorkflow={openWorkflow}
                                      onOpenWorkflowConsumed={onOpenWorkflowConsumed}
                                      onOpenSession={({
                                        sessionId,
                                        workspacePath,
                                        workspaceIdentity,
                                      }) =>
                                        handleSelectTaskInChat(
                                          workspacePath,
                                          sessionId,
                                          workspaceIdentity,
                                        )
                                      }
                                    />
                                  </div>
                                </ScopedErrorBoundary>
                              </div>
                            </AutomationsMainBreadcrumbFrame>
                          </main>
                        ) : workspaceMainView === "plugin-store" && !isWebRemoteControlShell ? (
                          <main className="flex h-full min-h-0 flex-1 flex-col bg-background">
                            <AutomationsMainBreadcrumbFrame
                              isDesktop={Boolean(isDesktop)}
                              sectionLabel={intl.formatMessage({
                                id: "workspace.openPluginsSettings",
                              })}
                              ariaLabel={intl.formatMessage({
                                id: "settings.breadcrumbLabel",
                              })}
                            >
                              <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
                                <div className="mx-auto flex w-full max-w-4xl flex-col px-4 py-4 md:px-6 md:py-6">
                                  <PluginStorePage
                                    isDesktop={isDesktop}
                                    isMacDesktop={isMacDesktop}
                                    isWindowsDesktop={isWindowsDesktop}
                                    isWebRemoteControl={isWebRemoteControlShell}
                                    key={`plugin-store:${pluginStoreOpenVersion}`}
                                    workspacePath={workspaceAbsPath}
                                    workspaceIdentity={workspaceIdentity}
                                    onCreateTask={handleCreateTaskInChat}
                                    onOpenDraftUi={handleOpenDraftPluginUi}
                                    sessionId={activeTaskId}
                                    remoteSessionId={workspaceRemoteSessionId}
                                  />
                                </div>
                              </div>
                            </AutomationsMainBreadcrumbFrame>
                          </main>
                        ) : (
                          <main className="relative flex h-full min-h-0 flex-1 flex-col overflow-hidden">
                            {renderChatFindDialog()}
                            <ScopedErrorBoundary
                              scope="workspace-chat"
                              resetKeys={workspaceDraftResetKeys}
                              variant="panel"
                              className="h-full"
                            >
                              {/* Bugfix (2026-07-05, M3 acceptance): pane binding must use the original selection state activeTaskId,
                                  The activeSessionId derived from meta cannot be used - v4 createSession newly created session
                                  Not in the taskListCache/optimistic cache, meta parsing to null will make pane
                                  Always stop at draft. Under v4 semantics, sessionId ≡ taskId, meta only serves Header display.
                                  M5⑤: The desktop main area is upgraded to a split-screen host (Layout/Focus two layers); primary pane
                                  The binding semantics remain unchanged from the testid contract (paneId=workspace-main). */}
                              {handoffCreation ? (
                                <div className="absolute inset-0 z-10 flex flex-col bg-background">
                                  <ManagedWorktreeCreationView creation={handoffCreation} />
                                </div>
                              ) : null}
                              {viewedCreation ? (
                                <ManagedWorktreeCreationView creation={viewedCreation} />
                              ) : (
                                <V4WorkspaceChatArea
                                  allowEscapeStopOutsidePane={
                                    isWorkspaceVisible && !isSidePaneOpen && !isSidePaneVisible
                                  }
                                  readOnly={Boolean(workspaceReadOnlyReason)}
                                  readOnlyReason={workspaceReadOnlyReason}
                                  foregroundEnabled={isWorkspaceVisible}
                                  workspacePath={workspaceAbsPath}
                                  workspaceIdentity={workspaceIdentity}
                                  isDesktop={isDesktop === true}
                                  remoteSessionId={workspaceRemoteSessionId}
                                  compactForRemoteControl={isWebRemoteControlShell}
                                  sessionId={activeTaskId}
                                  activeSelectionSideChatSessionId={
                                    activeSelectionSideChatSessionId
                                  }
                                  provider={activeTaskProvider ?? undefined}
                                  onSessionCreated={handleV4SessionCreated}
                                  onSessionDeleted={handleV4SessionDeleted}
                                  draftComposerHeader={draftComposerHeader}
                                  onPrimaryDraftDropTargetControllerChange={
                                    registerDraftHeaderDropTarget
                                  }
                                  gitSummary={gitState.summary}
                                  gitDirtyFileCount={gitDirtyFileCount}
                                  activeTaskChangeSummary={activeTaskChangeSummary}
                                  gitWorktreeReviewSourceId={gitWorktreeReviewSourceId}
                                  gitWorktreeChangeSummary={gitWorktreeChangeSummary}
                                  onRefreshGit={handleRefreshGit}
                                  onOpenGitReview={handleOpenGitReview}
                                  onPaneActiveSessionChange={handlePaneActiveSessionChange}
                                  onOpenBrowserUrl={handleOpenBrowserUrl}
                                  onOpenAutomationsMain={handleOpenAutomations}
                                  onOpenCodeViewer={handleOpenCodeViewer}
                                  onAutoOpenAssistantPptx={
                                    isDesktop && !isWebRemoteControlShell
                                      ? handleAutoOpenAssistantPptx
                                      : undefined
                                  }
                                  onOpenBackgroundBash={handleOpenBackgroundBash}
                                  onOpenSubagentSession={handleOpenSubagentSession}
                                  onOpenSubagentDirectory={handleOpenSubagentDirectory}
                                  onSyncSubagentSessionTabs={handleSyncSubagentSessionTabs}
                                  onOpenSelectionSideChat={handleOpenSelectionSideChat}
                                  onOpenPlanDetail={handleOpenPlanDetail}
                                  onOpenWorkflowRun={handleOpenWorkflowRun}
                                  onOpenWorkflowArtifact={handleOpenWorkflowArtifact}
                                  onOpenWorkflowRunDirectory={handleOpenWorkflowRunDirectory}
                                  onOpenWorkflowActorSession={handleOpenWorkflowActorSession}
                                  onOpenWorkflowWorkspace={handleOpenWorkflowWorkspace}
                                  onOpenFileLink={handleOpenMarkdownFileLink}
                                  conversationFindQuery={conversationFindQuery}
                                  conversationFindActiveIndex={conversationFindActiveIndex}
                                  conversationFindNavigationRequestId={
                                    conversationFindNavigationRequestId
                                  }
                                  onConversationFindMatchStateChange={
                                    onConversationFindMatchStateChange
                                  }
                                  searchResultHighlightRequest={activeSearchResultHighlightRequest}
                                  onSearchResultHighlightDone={onSearchResultHighlightDone}
                                />
                              )}
                            </ScopedErrorBoundary>
                          </main>
                        )}
                      </div>
                    </section>
                  </ResizablePanel>
                  {isWebRemoteControlShell ||
                  (workspaceMainView !== "automations" && workspaceMainView !== "plugin-store") ? (
                    <AnimatedTerminalPanel
                      frameClassName={cn(
                        isSidePaneVisible
                          ? "rounded-[var(--workspace-panel-radius)] border border-border"
                          : resolveWorkspaceShellWindowChromeClass({
                              isMacDesktop,
                              isWindowsDesktop,
                              isLinuxDesktop,
                              macOSMajorVersion: desktopWindowChromeState?.macOSMajorVersion,
                              isWindowsMaximized: desktopWindowChromeState?.isMaximized ?? false,
                              supportsNativeRoundedCorners:
                                desktopWindowChromeState?.supportsNativeRoundedCorners ?? null,
                            }),
                        "rounded-t-[var(--workspace-panel-radius)] border-t",
                      )}
                      services={services}
                      workspaceAbsPath={workspaceAbsPath}
                      workspaceIdentity={workspaceIdentity}
                      openWorkspaceKeys={openWorkspaceKeys}
                      isVisible={isTerminalVisible}
                      isWindowsDesktop={isWindowsDesktop}
                      panelRef={terminalPanelRef}
                      panelElementRef={terminalPanelElementRef}
                      onClose={() => setIsTerminalOpen(false)}
                      onOpenBrowserUrl={handleOpenBrowserUrl}
                    />
                  ) : null}
                </ResizablePanelGroup>
              </SidePaneFullViewConversationHost>
            </ResizablePanel>
            {/* Bugfix: Browser Guest Host must be decoupled from main view routing to avoid automations/plugin
                    The Guest is unloaded when switching; during the screenshot request, the real panel is temporarily expanded by the upper layer to host the synthesized WebContents. */}
            {sidePanePanel}
          </ResizablePanelGroup>
        </div>
        <ScopedErrorBoundary
          scope="desktop-top-overlay"
          resetKeys={workspaceSidebarVisibilityResetKeys}
          variant="silent"
        >
          <DesktopTopOverlay
            newTaskDisabledReason={workspaceReadOnlyReason}
            workspaceAbsPath={workspaceAbsPath}
            isMacDesktop={isMacDesktop}
            isMacFullscreen={isMacFullscreen}
            macWindowControlsLeftPaddingPx={macWindowControlsLeftPaddingPx}
            windowsWindowControlsRightPaddingPx={windowsWindowControlsRightPaddingPx}
            isWindowsDesktop={isWindowsDesktop}
            isDesktop={isDesktop}
            isSidebarVisible={isSidebarVisible}
            updateReadyVersion={updateReadyVersion}
            updateState={updateState}
            toggleSidebarShortcutLabel={toggleSidebarShortcutLabel}
            newTaskShortcutLabel={newTaskShortcutLabel}
            goBackShortcutLabel={goBackShortcutLabel}
            goForwardShortcutLabel={goForwardShortcutLabel}
            canTaskNavBack={canPrimaryNavigationBack}
            canTaskNavForward={canTaskNavForward}
            canGoBack={canGoBack}
            canGoForward={canGoForward}
            showNewTaskButton={showTopOverlayNewTaskButton}
            appLogoUrl={appLogoUrl}
            platform={platform}
            onToggleSidebar={handleToggleSidebar}
            onCreateTask={handleCreateTaskInChat}
            onGoBack={primaryNavigationBack}
            onGoForward={handleTaskNavForward}
            hideTaskNavigationButtons={simplifyHeaderForNarrowRemote}
          />
        </ScopedErrorBoundary>

        {isWebRemoteControlShell && isWebRemoteControlTaskSwitching ? (
          <div
            className="absolute inset-0 z-40 flex items-center justify-center bg-background/72 backdrop-blur-[1px]"
            aria-live="polite"
            aria-busy="true"
          >
            <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-ui-base text-foreground-subtle shadow-sm">
              <LoaderCircle className="size-4 animate-spin" />
              {/* Bugfix: When clicking a task across workspaces, the old page will be unloaded quickly. Previously, there was a lack of unified placeholder before unloading, which visually looked like "white screen first and then rendering".
                  Add a global loading overlay here to give stable feedback to the switching process. */}
              {intl.formatMessage({ id: "common.loading" })}
            </div>
          </div>
        ) : null}
      </div>
    </SavedWorkflowHubProvider>
  );
  return (
    <DesktopWindowFrame
      title={`PixCode / ${getPathLeaf(workspaceAbsPath)}`}
      showHeader
      isDesktop={isDesktop}
      isMacDesktop={isMacDesktop}
      isWindowsDesktop={isWindowsDesktop}
      headerTestId={TID_APP_HEADER}
    >
      {isWebRemoteControlShell ? renderRemoteShell(wideContent) : wideContent}
    </DesktopWindowFrame>
  );
});
