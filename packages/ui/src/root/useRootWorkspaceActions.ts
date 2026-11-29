import { stageV4ComposerDraftAttachments } from "@/v4/composer/composerDraftWorkspaceTransfer.js";
import { readProjectSidebarView } from "@/project-sidebar/index.js";
/* eslint-disable max-lines -- Root workspace action hook centrally arranges project, remote and conversation entries; the action boundaries are kept intact during the merge period, and subsequently split by fields. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  DesktopCommandIds,
  remoteHostIdFromWorkspaceIdentity,
  type AppSettings,
  type IPlatformService,
  type UserInfo,
  type PixCodeTaskClientMode,
} from "@pixcode/shared";
import type { IServiceAccessor } from "@pixcode/services";
import type {
  CreateTaskOptions,
  CreateTaskRequest,
  RemoteConnectionOpenPreference,
} from "@/app-shell/types.js";
import { useConfirmDialog } from "@/hooks/useConfirmDialog.js";
import { reportAppTelemetryEvent } from "@/lib/appTelemetry.js";
import { resolveLogoutProviderFamilyDomain } from "@/lib/providerFamilyDomainSettings.js";
import { isRendererReloadNavigation } from "@/lib/rendererNavigation.js";
import { parseWslUncWorkspacePath } from "@/lib/wslUncWorkspace.js";
import { logger } from "@/logger.js";
import { toast } from "@/components/ui/toast.js";
import { ensureTaskNavigationWorkspace } from "@/app-shell/taskNavigationWorkspace.js";
import { useComposerClientNamespace } from "@/hooks/useServices.js";
import {
  resolveComposerScope,
  ensurePendingTaskDraft,
  completePendingTaskDraft,
  bindPendingTaskDraft,
  rememberComposerWorkspaceScope,
  readComposerWorkspaceScope,
} from "@/v4/composer/composerDraftStore.js";
import { openFolderFromWorkspaceEntry } from "@/root/openWorkspaceFolderEntry.js";
import { useConversationWorkspaceActions } from "@/root/useConversationWorkspaceActions.js";
import { usePixCodeSessionStore } from "@/store/pixcodeSessionStore.js";
import { notifyTaskNavigationCommitted } from "@/store/pixcodeSessionStoreNavigation.js";
import { type TabStore, type TabStoreState } from "@/store/tabStore.js";
import type { RootProps } from "@/root/types.js";
import {
  hadPersistedPaneLayoutAtModuleLoad,
  INITIAL_PANE_LAYOUT,
  usePaneLayoutStore,
} from "@/v4/paneLayoutStore.js";
import { resolveWorkbenchNewTaskTarget } from "@/conversation-workspace-target/workbenchTarget.js";
import type { WorkbenchNewTaskTarget } from "@/conversation-workspace-target/workbenchTarget.js";
import { useWorkbenchGroupStore } from "@/v4/workbenchGroupStore.js";
import {
  persistV4ComposerDraft,
  readV4ComposerDraft,
  V4_DRAFT_SCOPE_ROOT,
} from "@/v4/composer/composerDraftStore.js";

/** New task landing point: identity is normalized to null by default for read-only verification and unified consumption by focus/addTab. */
export interface NewTaskTargetResolution {
  workspacePath: string;
  workspaceIdentity: string | null;
}

/**
 * Parse new task placement: when requesting an explicit targetWorkspace (initiating a saved workflow across projects), use it directly and no longer ask for workbench focus;
 * Otherwise fall back lazily to resolveWorkbenchNewTaskTarget. identity is normalized to null by default.
 */
export function resolveNewTaskTargetFromRequest(
  request: CreateTaskRequest | undefined,
  resolveFallback: () => WorkbenchNewTaskTarget | null,
): NewTaskTargetResolution | null {
  const targetWorkspace =
    typeof request === "string" || !request ? undefined : request.targetWorkspace;
  if (targetWorkspace) {
    return {
      workspacePath: targetWorkspace.workspacePath,
      workspaceIdentity: targetWorkspace.workspaceIdentity ?? null,
    };
  }
  const fallback = resolveFallback();
  if (!fallback) {
    return null;
  }
  return {
    workspacePath: fallback.workspacePath,
    workspaceIdentity: fallback.workspaceIdentity ?? null,
  };
}

export function useRootWorkspaceActions({
  intl,
  platform,
  services,
  tabStoreApi,
  addTab,
  activeWorkspacePath,
  activeWorkspaceIdentity,
  supportsSettings,
  isDesktop = false,
  allowOpenWorkspace,
  preferDirectoryBrowser,
  openDirectoryBrowser,
  refreshProviderState,
  updateAppSettings,
  setOAuthError,
  setUser,
  onProviderFamilyDomainClearedAfterLogout,
  setLogoutRelaunchPending,
  userId,
  onOpenRemoteConnection,
  openRemoteProjectWorkspace,
  openMobileProjectDraft,
  workbenchGroupClientMode = "desktop-continuous",
}: {
  intl: ReturnType<typeof import("@/i18n/IntlProvider.js").usePixCodeIntl>["intl"];
  platform: IPlatformService;
  services: IServiceAccessor;
  tabStoreApi: TabStore;
  addTab: TabStoreState["addTab"];
  activeWorkspacePath: string | null;
  activeWorkspaceIdentity: string | null;
  supportsSettings: boolean;
  isDesktop?: boolean;
  allowOpenWorkspace: NonNullable<RootProps["allowOpenWorkspace"]>;
  preferDirectoryBrowser: boolean;
  openDirectoryBrowser?: () => void;
  refreshProviderState: () => Promise<void>;
  updateAppSettings: (patch: Partial<AppSettings>) => Promise<void>;
  setOAuthError: (error: string | null) => void;
  setUser: (user: UserInfo | null) => void;
  onProviderFamilyDomainClearedAfterLogout?: () => void;
  /** The desktop exit process exposes the blocking state until the App restarts before the login portal; when true, Root only renders the startup screen. */
  setLogoutRelaunchPending: (pending: boolean) => void;
  userId?: string;
  onOpenRemoteConnection?: (preference?: RemoteConnectionOpenPreference) => void;
  openRemoteProjectWorkspace?: (target: {
    hostId: string;
    workspacePath: string;
    workspaceIdentity?: string;
    expectedMembershipId?: string;
    projectId: string | null;
    isCurrent?: () => boolean;
  }) => Promise<void>;
  openMobileProjectDraft?: (request: CreateTaskOptions) => Promise<void>;
  workbenchGroupClientMode?: PixCodeTaskClientMode;
}) {
  const navigationSequence = useRef(0);
  const [workspaceActionError, setWorkspaceActionError] = useState<string | null>(null);
  const requestConfirmation = useConfirmDialog();
  // Root's remote assembly relies on the action returned by this hook, and the function reference will change every round; it is only used for click execution.
  // The entire newly constructed entrance should not be destabilized. Consistent with task navigation, the most recently submitted implementation is read and the implementation of this operation is frozen.
  const remoteProjectOpener = useRef(openRemoteProjectWorkspace);
  useLayoutEffect(() => {
    remoteProjectOpener.current = openRemoteProjectWorkspace;
  });

  useEffect(() => {
    useWorkbenchGroupStore.getState().configureClientMode(workbenchGroupClientMode);
    if (workbenchGroupClientMode === "desktop-continuous" && !isRendererReloadNavigation()) {
      // group/pane is renderer-local persistent UI state. If the app is cold started directly
      // Activating them, even activeTaskId=null will display the historical session, violating the startup draft semantics.
      // Renderer reload retains the qualification for recovery and is used to refresh and continue the flow in the output.
      const workbenchState = useWorkbenchGroupStore.getState();
      const activeGroup = workbenchState.activeGroupId
        ? workbenchState.groups[workbenchState.activeGroupId]
        : null;
      const activeGroupWasRestored = Boolean(
        activeGroup &&
        [activeGroup.primaryBinding, ...Object.values(activeGroup.panes)].some(
          (binding) => binding.restoredUnvalidated,
        ),
      );
      if (activeGroupWasRestored) {
        workbenchState.deactivateActiveGroup();
      }
      if (hadPersistedPaneLayoutAtModuleLoad()) {
        usePaneLayoutStore.getState().resetToPrimaryPane();
      }
    }
  }, [workbenchGroupClientMode]);

  const composerClientNamespace = useComposerClientNamespace();
  const startDraftInWorkspace = useCallback(
    (workspacePath: string, workspaceIdentity?: string, options?: CreateTaskOptions) => {
      const projectId =
        options?.projectId !== undefined
          ? options.projectId
          : (readComposerWorkspaceScope(workspacePath, workspaceIdentity, composerClientNamespace)
              ?.projectId ?? null);
      const scope = resolveComposerScope(projectId, workspaceIdentity, composerClientNamespace);
      const savedDraft = readV4ComposerDraft(
        workspacePath,
        workspaceIdentity,
        V4_DRAFT_SCOPE_ROOT,
        scope,
      );
      const taskGroupId =
        options?.taskGroupId !== undefined
          ? options.taskGroupId
          : (savedDraft?.taskGroupId ?? null);
      rememberComposerWorkspaceScope(workspacePath, workspaceIdentity, scope);
      if (options?.draftId) bindPendingTaskDraft(scope, options.draftId, workspacePath);
      persistV4ComposerDraft(
        workspacePath,
        workspaceIdentity,
        V4_DRAFT_SCOPE_ROOT,
        {
          text: "",
          ...(options?.initialComposerDraft?.draft ?? savedDraft),
          projectId,
          taskGroupId,
        },
        scope,
      );
      if (workbenchGroupClientMode === "desktop-continuous") {
        useWorkbenchGroupStore.getState().deactivateActiveGroup();
        usePaneLayoutStore.getState().resetToPrimaryPane();
      }
      usePixCodeSessionStore
        .getState()
        .startDraft(workspacePath, options?.provider, workspaceIdentity, {
          projectId,
          taskGroupId,
        });
      if (options?.initialComposerDraft) {
        stageV4ComposerDraftAttachments(
          workspacePath,
          workspaceIdentity,
          usePixCodeSessionStore.getState().getWorkspaceState(workspacePath, workspaceIdentity)
            .draftFocusVersion,
          options.initialComposerDraft,
        );
      }
      // The project draft is only initialized by the Root of the receiving directory; the trailing spaces in the mention belong to the editing content.
      const initialPrompt = options?.initialPrompt;
      if (initialPrompt?.trim()) {
        const mention = options?.initialPromptMention;
        persistV4ComposerDraft(
          workspacePath,
          workspaceIdentity,
          V4_DRAFT_SCOPE_ROOT,
          {
            text: initialPrompt,
            projectId,
            taskGroupId,
            ...(mention ? { mention } : {}),
          },
          scope,
        );
        usePixCodeSessionStore
          .getState()
          .requestComposerTextInsert(workspacePath, initialPrompt, workspaceIdentity, mention);
      }
    },
    [workbenchGroupClientMode, composerClientNamespace],
  );

  const startNewTaskFromActiveWorkspace = useCallback(
    async (source: string, request?: CreateTaskRequest) => {
      const openRemoteProjectWorkspace = remoteProjectOpener.current;
      const sequence = ++navigationSequence.current;
      const originTab = tabStoreApi.getState().activeTabId;
      const originWorkspace = activeWorkspacePath
        ? usePixCodeSessionStore
            .getState()
            .getWorkspaceState(activeWorkspacePath, activeWorkspaceIdentity ?? undefined)
        : null;
      const isCurrent = () =>
        (typeof request !== "object" || request.isCurrent?.() !== false) &&
        sequence === navigationSequence.current &&
        tabStoreApi.getState().activeTabId === originTab &&
        (!activeWorkspacePath ||
          (() => {
            const state = usePixCodeSessionStore
              .getState()
              .getWorkspaceState(activeWorkspacePath, activeWorkspaceIdentity ?? undefined);
            return (
              state.activeTaskId === originWorkspace?.activeTaskId &&
              state.draftFocusVersion === originWorkspace?.draftFocusVersion
            );
          })());
      try {
        // Capture active tasks/drafts before first await; shortcut keys and sidebar new share the same organizational intent.
        const requestOptions = typeof request === "string" ? { provider: request } : { ...request };
        if (
          requestOptions.taskGroupId === undefined &&
          requestOptions.projectId === undefined &&
          readProjectSidebarView() === "grouped" &&
          activeWorkspacePath
        ) {
          const taskId = originWorkspace?.activeTaskId;
          const draftGroupId = originWorkspace?.draftTaskGroupId;
          const structure = taskId ? await services.taskGroupService?.read() : undefined;
          if (!isCurrent()) return;
          requestOptions.taskGroupId = taskId
            ? (structure?.members.find(
                (member) =>
                  member.taskId === taskId &&
                  member.workspaceKey === (activeWorkspaceIdentity?.trim() || activeWorkspacePath),
              )?.groupId ?? null)
            : (draftGroupId ?? null);
        }
        request = requestOptions;
        let projectId =
          typeof request === "string"
            ? undefined
            : (request?.projectId ?? request?.targetWorkspace?.projectId);
        let hostId =
          typeof request === "string"
            ? undefined
            : (request?.hostId ?? request?.targetWorkspace?.hostId);
        const hasExplicitProject =
          typeof request === "object" &&
          request !== null &&
          ("projectId" in request || Boolean(request.targetWorkspace?.projectId));
        const newTaskTarget = resolveNewTaskTargetFromRequest(request, () =>
          resolveWorkbenchNewTaskTarget({
            activeWorkspacePath,
            activeWorkspaceIdentity,
            activeGroup: useWorkbenchGroupStore.getState().activeGroupId
              ? (useWorkbenchGroupStore.getState().groups[
                  useWorkbenchGroupStore.getState().activeGroupId!
                ] ?? null)
              : null,
            paneLayout: usePaneLayoutStore.getState(),
          }),
        );
        if (!hasExplicitProject && newTaskTarget) {
          // Reason: Only remotely inheriting items will leave local shortcut keys unclassified. The ownership is read according to the complete identity of the task, and the item cannot be guessed by cwd.
          if (newTaskTarget.workspaceIdentity) {
            hostId =
              remoteHostIdFromWorkspaceIdentity(newTaskTarget.workspaceIdentity) ?? undefined;
            if (!hostId) throw new Error("project.host-identity-required");
          }
          const workspace = usePixCodeSessionStore
            .getState()
            .getWorkspaceState(
              newTaskTarget.workspacePath,
              newTaskTarget.workspaceIdentity ?? undefined,
            );
          const tree = workspace.activeTaskId
            ? await services.projectService?.readTree(hostId ? { hostId } : undefined)
            : undefined;
          if (workspace.activeTaskId && !tree) throw new Error("project.service-unavailable");
          projectId = workspace.activeTaskId
            ? (tree?.tasks.find(
                (task) =>
                  task.taskId === workspace.activeTaskId &&
                  (task.workspaceIdentity?.trim() || task.workspacePath) ===
                    (newTaskTarget.workspaceIdentity?.trim() || newTaskTarget.workspacePath),
              )?.projectId ?? undefined)
            : (workspace.draftProjectId ?? undefined);
          if (projectId && (!hostId || hostId === "local")) {
            // Soft deletion retains the history project_id; directly inheriting it to a new task will report not-found and stop at the old page.
            // Only valid projects with the same Host will be inherited, and the draft will be re-verified; an error will still be reported if the read fails, and the project will not be pretended to have been deleted.
            const projects = tree?.projects ?? (await services.projectService?.readProjects());
            if (!projects) throw new Error("project.service-unavailable");
            if (
              !projects.some(
                (project) =>
                  project.id === projectId && project.hostId === "local" && !project.deleted,
              )
            ) {
              logger.debug("[Root] New tasks do not inherit deleted local projects", { projectId });
              projectId = undefined;
            }
          }
          if (hostId && hostId !== "local" && !projectId)
            throw new Error("project.remote-project-required");
        }
        if (!isCurrent()) return;
        if (workbenchGroupClientMode === "web-remote-replayable") {
          if (!openMobileProjectDraft) throw new Error("project.remote-navigation-unavailable");
          // Attribution is first resolved at the shared entry, and the directory is still prepared only by the bridge owner; the old Root does not write the draft after handover.
          await openMobileProjectDraft({
            ...requestOptions,
            ...(projectId ? { projectId } : {}),
            ...(hostId ? { hostId } : {}),
          });
          return;
        }
        if (!services.projectService) throw new Error("project.service-unavailable");
        const draftScope = resolveComposerScope(null, undefined, composerClientNamespace);
        let pendingDraft =
          !projectId && (!hostId || hostId === "local") ? ensurePendingTaskDraft(draftScope) : null;
        let target;
        try {
          target = await services.projectService.prepareSession({
            ...(projectId ? { projectId } : {}),
            ...(hostId ? { hostId } : {}),
            // In worktree mode, the Host creates a new managed worktree and returns the cwd in it; the uncategorized draft directory is not reused.
            ...(typeof request === "object" && request.worktree && projectId
              ? { worktree: request.worktree }
              : {}),
            // Explicit local and omitting Host are the same entry. You cannot omit the identity to be sent and create another directory.
            ...(pendingDraft
              ? { draftId: pendingDraft.draftId, reuseDraft: Boolean(pendingDraft.workspacePath) }
              : {}),
          });
        } catch (prepareError) {
          const message =
            prepareError instanceof Error ? prepareError.message : String(prepareError);
          if (
            pendingDraft?.workspacePath &&
            (message.includes("project.directory-required") || message.includes("ENOENT"))
          ) {
            // Stale cached draft directory was removed from disk; reset and allocate a fresh draft directory.
            completePendingTaskDraft(draftScope, pendingDraft.draftId);
            pendingDraft = ensurePendingTaskDraft(draftScope);
            target = await services.projectService.prepareSession({
              draftId: pendingDraft.draftId,
              reuseDraft: false,
            });
          } else {
            throw prepareError;
          }
        }
        if (!isCurrent()) return;
        if (hostId && hostId !== "local") {
          if (!target.workspaceIdentity || !openRemoteProjectWorkspace)
            throw new Error("project.remote-navigation-unavailable");
          await openRemoteProjectWorkspace({
            ...target,
            hostId,
            isCurrent,
            ...(typeof request === "object" && request.remoteProjectMembershipId
              ? { expectedMembershipId: request.remoteProjectMembershipId }
              : {}),
          });
        }
        // Submit the navigation only if the directory preparation is successful; if it fails, the current session and split screen will be retained.
        if (!hostId || hostId === "local")
          addTab(target.workspacePath, {
            workspacePurpose: target.projectId ? "project" : "conversation",
            ...(target.workspaceIdentity ? { workspaceIdentity: target.workspaceIdentity } : {}),
          });
        startDraftInWorkspace(target.workspacePath, target.workspaceIdentity, {
          ...(typeof request === "string" ? { provider: request } : request),
          ...(pendingDraft ? { draftId: pendingDraft.draftId } : {}),
          projectId: target.projectId,
        });
        if (typeof request === "object") request.onComplete?.();
        setWorkspaceActionError(null);
        logger.info(`[Root] ${source}`, {
          workspacePath: target.workspacePath,
          projectId: target.projectId,
        });
      } catch (error) {
        if (!isCurrent()) return;
        logger.error("[Root] Failed to prepare new task", error);
        if (typeof request === "object" && request.onError) request.onError(error);
        else {
          // Reason: No one is displaying the original error status. After the directory is moved, the new and shortcut keys at the top will only fail silently.
          // Feedback at the action exit that is still valid; the caller with onError continues to be responsible for display to avoid repeated prompts.
          // Mobile bridge returns ordinary error objects, and instanceof Error cannot be used to discard messages.
          const message =
            error &&
            typeof error === "object" &&
            "message" in error &&
            typeof error.message === "string"
              ? error.message
              : String(error);
          toast(
            message === "project.primaryRootMissing" || message === "project.primaryRootUnavailable"
              ? intl.formatMessage({ id: message })
              : message,
          );
        }
      }
    },
    [
      services.projectService,
      intl,
      composerClientNamespace,
      activeWorkspacePath,
      activeWorkspaceIdentity,
      tabStoreApi,
      addTab,
      openMobileProjectDraft,
      workbenchGroupClientMode,
      startDraftInWorkspace,
    ],
  );

  const {
    handleSelectConversationWorkspace,
    handleResolveConversationWorkspace,
    handleEnsureConversationWorkspace,
    handleCreateConversationTask,
  } = useConversationWorkspaceActions({
    services,
    addTab,
    createTask: startNewTaskFromActiveWorkspace,
    setWorkspaceActionError,
  });

  const handleLogout = useCallback(async () => {
    let runningAgentSessionCount: number | null = null;
    try {
      const sessionActivity = await platform.getDesktopSessionActivity?.();
      runningAgentSessionCount =
        typeof sessionActivity?.runningAgentSessionCount === "number"
          ? sessionActivity.runningAgentSessionCount
          : null;
    } catch (error) {
      logger.warn(
        "[Root] Querying the number of running sessions on the desktop failed, use conservative logout copywriting",
        { error },
      );
    }

    const confirmed = await requestConfirmation({
      title: intl.formatMessage({ id: "logout.confirm.title" }),
      description:
        runningAgentSessionCount !== null && runningAgentSessionCount > 0
          ? intl.formatMessage(
              { id: "logout.confirm.descriptionWithRunningSessions" },
              { count: String(runningAgentSessionCount) },
            )
          : intl.formatMessage({ id: "logout.confirm.descriptionDefault" }),
      confirmLabel: intl.formatMessage({ id: "logout.confirm.ok" }),
      cancelLabel: intl.formatMessage({ id: "logout.confirm.cancel" }),
    });
    if (!confirmed) {
      return;
    }

    // Bug reason: telemetry is a secondary link; waiting for network retries delays logging out, even in older no-timeout implementations
    // Block the main process indefinitely. Only events are scheduled here, and the Main side is responsible for bounded retry and drain exit.
    void reportAppTelemetryEvent(
      platform,
      {
        elementName: "app_user_logout",
        eventRegion: "app_profile",
        eventType: "ck",
        eventExtraDetail: {},
        userId,
      },
      "Root",
    );
    const settingsBeforeLogout = await services.settingService.get();
    const nextProviderFamilyDomain = resolveLogoutProviderFamilyDomain({
      currentDomain: settingsBeforeLogout.providerFamilyDomain,
    });
    await services.oauthService.logout();
    await updateAppSettings({
      providerFamilyDomain: (nextProviderFamilyDomain ?? "") as AppSettings["providerFamilyDomain"],
      providerFamilyDomainUpdatedAt: Date.now(),
      providerFamilyDomainMigrated: true,
    });
    // Bug reason: OAuth flow is only saved in the current Host memory. The old process is exposed after opening the login page and settingUser(null) below.
    // Login portal, RelaunchApp is executed after about 1.5 seconds; the login initiated by the user during this period is lost when the Host exits, and the browser
    // After the authorization is completed, the new process can only report "OAuth state does not match or has expired". Desktop enters logout before login portal appears
    // Blocked until app restarts. The blocking state will unload the workspace, so do not enter it when confirming: keep the original interface when the earlier step fails.
    // Do not lose interface state that only exists in memory. Web's RelaunchApp is no-op. After exiting, the login entrance will be displayed directly without entering the blocking state.
    if (isDesktop) setLogoutRelaunchPending(true);
    try {
      if (!nextProviderFamilyDomain) {
        onProviderFamilyDomainClearedAfterLogout?.();
      }
      // The account-plan provider has been reverted to the App login image.
      // The derived Coding/Start key is uniformly cleaned up by the host hook of OAuth logout, and Root is only responsible for refreshing the display state.
      setOAuthError(null);
      setUser(null);
      // Refresh the Account Source and Registry after logging out to avoid continuing to display the Provider status before logging out.
      await refreshProviderState();
      // Coding Plan official website webview uses independent persistent partition, App logout must be cleared synchronously.
      await platform.executeDesktopCommand(DesktopCommandIds.ClearCodingPlanWebviewStorage);
      await platform.executeDesktopCommand(DesktopCommandIds.RelaunchApp);
    } catch (error) {
      // If the previous step of restarting fails, it will not restart again; the blocking state must be released, otherwise the interface will stop at the startup screen.
      // At this time, the user has been cleared, and the login entrance will be displayed after the release, which is consistent with the interface after the failure before repair.
      setLogoutRelaunchPending(false);
      throw error;
    }
  }, [
    intl,
    isDesktop,
    requestConfirmation,
    refreshProviderState,
    onProviderFamilyDomainClearedAfterLogout,
    platform,
    services.oauthService,
    services.modelSelectionService,
    services.settingService,
    setLogoutRelaunchPending,
    setOAuthError,
    setUser,
    updateAppSettings,
    userId,
  ]);

  const handleSelectProject = useCallback(
    async (path: string, activateOtherWindow = true) => {
      logger.info("[Root] handleSelectProject called with path:", path);
      const sequence = ++navigationSequence.current;
      const origin = tabStoreApi.getState();
      const readOriginDraft = () =>
        origin.activeWorkspacePath
          ? usePixCodeSessionStore
              .getState()
              .getWorkspaceState(
                origin.activeWorkspacePath,
                origin.activeWorkspaceIdentity ?? undefined,
              )
          : undefined;
      const originDraft = readOriginDraft();
      const isCurrent = () => {
        const current = readOriginDraft();
        return (
          sequence === navigationSequence.current &&
          tabStoreApi.getState().activeTabId === origin.activeTabId &&
          current?.activeTaskId === originDraft?.activeTaskId &&
          current?.draftFocusVersion === originDraft?.draftFocusVersion
        );
      };
      try {
        const wslUncWorkspace = parseWslUncWorkspacePath(path);
        if (wslUncWorkspace && onOpenRemoteConnection) {
          const shouldOpenWslConnection = await requestConfirmation({
            title: intl.formatMessage({ id: "workspace.wslUncPrompt.title" }),
            description: intl.formatMessage(
              { id: "workspace.wslUncPrompt.description" },
              {
                path,
              },
            ),
            confirmLabel: intl.formatMessage({ id: "workspace.wslUncPrompt.openWsl" }),
            cancelLabel: intl.formatMessage({ id: "workspace.wslUncPrompt.continuePath" }),
          });
          if (shouldOpenWslConnection) {
            logger.info("[Root] User chooses to open UNC workspace via WSL remote connection", {
              distro: wslUncWorkspace.distro,
              path,
            });
            onOpenRemoteConnection({
              preferredKind: "wsl",
              preferredWslDistro: wslUncWorkspace.distro,
            });
            return;
          }
        }

        if (!isCurrent()) return;
        // After the project model is migrated, addTab alone no longer gives project ownership. Desktop directory entry must first be made by
        // Host atomically reuses/creates the project and then initializes the draft. The old draft ownership of the directory cannot be inherited.
        let projectId: string | undefined;
        if (isDesktop) {
          if (!services.projectService) throw new Error("project.service-unavailable");
          projectId = (
            await services.projectService.saveProject({ roots: [path], reuseExistingRoot: true })
          ).id;
        }
        if (!isCurrent()) return;
        // Desktop: Check if there is another window opening the directory, and if so, activate the tab corresponding to the window
        const result = activateOtherWindow
          ? await platform.activateOrSetWorkspace(path)
          : { activated: false };
        if (!isCurrent()) return;
        if (result.activated) {
          logger.info(
            "The [Root] directory has been opened in another window, the corresponding tab of this window has been activated, and repeated opening will be skipped.",
          );
          return;
        }

        // Add a new tab (activate it if it is already open in this window)
        addTab(path);
        // Opening a workspace is a workspace-only intent, not "continue last session".
        // Even if an existing tab is hit, the activeTaskId of the workspace must be cleared and returned to the single-pane draft.
        startDraftInWorkspace(path, undefined, projectId ? { projectId } : undefined);
        setWorkspaceActionError(null);
        logger.info("[Root] Directory opened", { path, projectId });
      } catch (err) {
        if (!isCurrent()) return;
        logger.error("[Root] handleSelectProject error:", err);
        setWorkspaceActionError(err instanceof Error ? err.message : String(err));
      }
    },
    [
      addTab,
      intl,
      onOpenRemoteConnection,
      platform,
      requestConfirmation,
      services.projectService,
      isDesktop,
      startDraftInWorkspace,
      tabStoreApi,
    ],
  );

  const handleOpenWorkspace = useCallback(() => {
    if (!allowOpenWorkspace) {
      // Web remote control currently only guarantees "entering the desktop workspace that has been opened".
      // If you continue to release "Open Workspace" here, the user will be taken to the middle page of Open Workspace.
      // However, subsequent new workspace/new session links were not completed in the Web remote control mode, and it looked like the page was stuck all the time.
      // The entrance is directly blocked here to avoid bringing the user into a semi-supported state.
      logger.info(
        "[Root] The current mode does not support opening other workspaces, the request has been ignored",
      );
      return;
    }
    setWorkspaceActionError(null);

    if (preferDirectoryBrowser) {
      void openFolderFromWorkspaceEntry({
        preferDirectoryBrowser,
        openDirectoryBrowser,
        selectDirectory: () => platform.selectDirectory(),
        onSelectProject: (path) => {
          void handleSelectProject(path);
        },
      });
      return;
    }

    // Opening the middle page of the workspace as a "new tab" will start in an empty state, Cmd/Ctrl+O
    // and menus seize the full page when opening a workspace. Opening the workspace is now only reserved as an action: local priority and direct selection of the system directory.
    // You no longer enter the intermediate page; for shells that do not support system directory selection, the startup package is responsible for creating the default workspace.
    if (!supportsSettings) {
      void handleEnsureConversationWorkspace().catch((error) => {
        logger.error("[Root] Failed to create conversation workspace", { error });
      });
      return;
    }

    void openFolderFromWorkspaceEntry({
      selectDirectory: () => platform.selectDirectory(),
      onSelectProject: (path) => {
        void handleSelectProject(path);
      },
    });
  }, [
    allowOpenWorkspace,
    handleEnsureConversationWorkspace,
    handleSelectProject,
    openDirectoryBrowser,
    platform,
    preferDirectoryBrowser,
    supportsSettings,
  ]);

  const handleOpenFolderFromWorkspaceMenu = useCallback(() => {
    if (!allowOpenWorkspace) {
      logger.info(
        "[Root] The current mode does not support opening folders from empty menus, the request has been ignored",
      );
      return;
    }

    // The Open folder of the empty workspace menu needs to reuse the root-level open workspace action.
    // Therefore, the same entry function is called here, and only the selectDirectory and project selection callbacks in Root are injected into it.
    if (preferDirectoryBrowser) {
      void openFolderFromWorkspaceEntry({
        preferDirectoryBrowser,
        openDirectoryBrowser,
        selectDirectory: () => platform.selectDirectory(),
        onSelectProject: (path) => {
          void handleSelectProject(path);
        },
      });
      return;
    }

    if (!supportsSettings) {
      void handleEnsureConversationWorkspace().catch((error) => {
        logger.error("[Root] Creating conversation workspace from empty menu failed", { error });
      });
      return;
    }

    void openFolderFromWorkspaceEntry({
      selectDirectory: () => platform.selectDirectory(),
      onSelectProject: (path) => {
        void handleSelectProject(path);
      },
    });
  }, [
    allowOpenWorkspace,
    handleEnsureConversationWorkspace,
    handleSelectProject,
    openDirectoryBrowser,
    platform,
    preferDirectoryBrowser,
    supportsSettings,
  ]);

  const handleCreateTask = useCallback(
    (request?: CreateTaskRequest) => {
      return startNewTaskFromActiveWorkspace("sidebar new task", request);
    },
    [startNewTaskFromActiveWorkspace],
  );

  const handleBackFromSettings = useCallback(() => {
    if (!activeWorkspacePath) {
      return;
    }

    // When the settings page returns to the latest workspace, it cannot be activated by just pressing path.
    // Different remote identities may exist on the same path. Losing activeWorkspaceIdentity will cut the remote workspace to the path-only bucket.
    const activated = tabStoreApi
      .getState()
      .activateTabByPath(
        activeWorkspacePath,
        activeWorkspaceIdentity ? { workspaceIdentity: activeWorkspaceIdentity } : undefined,
      );
    const taskId = usePixCodeSessionStore
      .getState()
      .getWorkspaceState(activeWorkspacePath, activeWorkspaceIdentity ?? undefined).activeTaskId;
    if (activated && taskId) {
      notifyTaskNavigationCommitted({
        workspacePath: activeWorkspacePath,
        workspaceIdentity: activeWorkspaceIdentity ?? undefined,
        taskId,
      });
    }
  }, [activeWorkspaceIdentity, activeWorkspacePath, tabStoreApi]);

  // Settings page (share management) jumps to the specified session: shared workspace resolution with automated "open session",
  // Fail closed when the remote tab is not open; never fake a remote tab from identity alone.
  const handleOpenTaskFromSettings = useCallback(
    (target: { workspacePath: string; workspaceIdentity?: string; taskId: string }) => {
      const workspaceResult = ensureTaskNavigationWorkspace({
        workspacePath: target.workspacePath,
        workspaceIdentity: target.workspaceIdentity,
        activateTabByPath: (workspacePath, options) =>
          tabStoreApi.getState().activateTabByPath(workspacePath, options),
        addLocalWorkspaceTab: (workspacePath) => addTab(workspacePath),
      });
      if (!workspaceResult.accepted) {
        logger.warn("[Root] open task from settings rejected", {
          reason: "reason" in workspaceResult ? workspaceResult.reason : undefined,
        });
        toast(intl.formatMessage({ id: "automations.runs.openSessionFailed" }));
        return;
      }
      usePixCodeSessionStore
        .getState()
        .setActiveTaskId(target.workspacePath, target.taskId, target.workspaceIdentity);
      notifyTaskNavigationCommitted(target);
    },
    [addTab, intl, tabStoreApi],
  );

  return {
    workspaceActionError,
    setWorkspaceActionError,
    startDraftInWorkspace,
    startNewTaskFromActiveWorkspace,
    handleLogout,
    handleSelectProject,
    handleSelectConversationWorkspace,
    handleResolveConversationWorkspace,
    handleEnsureConversationWorkspace,
    handleCreateConversationTask,
    handleOpenWorkspace,
    handleOpenFolderFromWorkspaceMenu,
    handleCreateTask,
    handleBackFromSettings,
    handleOpenTaskFromSettings,
  };
}
