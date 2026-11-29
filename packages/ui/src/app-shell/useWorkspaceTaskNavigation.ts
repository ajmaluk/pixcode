/* eslint-disable max-lines -- Workspace's tasks, automation and plug-in market share browser-style history, and centralized processing can ensure consistent forward/backward goals. */
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import {
  canGoBack as navCanGoBack,
  canGoForward as navCanGoForward,
  goBack,
  goForward,
  isAutomationsNavEntry,
  isPluginStoreNavEntry,
  type AutomationsNavigationTab,
} from "@/lib/taskNavigationHistory.js";
import { shouldBlockTaskSelectionDuringModelRestart } from "@/lib/taskSwitchGuard.js";
import { logger } from "@/logger.js";
import { toast } from "@/components/ui/toast.js";
import { usePixCodeSessionStore } from "@/store/pixcodeSessionStore.js";
import { buildTaskEntityKey, buildTaskWorkspaceKey } from "@/lib/taskQueryCache.js";
import {
  markTaskQueryCacheScopesStale,
  reconcileTaskQueryCacheUnread,
  rollbackTaskQueryCacheUnread,
  setTaskQueryCacheUnreadOverlay,
  useTaskQueryCacheStore,
} from "@/store/taskQueryCacheStore.js";
import { getRemoteWorkspaceSession } from "@/store/remoteWorkspaceSessionStore.js";
import { useTabStoreApi } from "@/store/TabStoreProvider.js";
import { isWorkspaceTab } from "@/store/tabStore.js";
import { bumpTaskListMembershipVersion } from "@/v4/taskListMembershipVersion.js";
import {
  onTaskNavigationCommitted,
  onTaskNavigationRequested,
} from "@/store/pixcodeSessionStoreNavigation.js";
import { ensureTaskNavigationWorkspace } from "@/app-shell/taskNavigationWorkspace.js";
import { selectWorkbenchSession } from "@/v4/workbenchSessionPlacement.js";

export interface AutomationsNavigationTarget {
  workspacePath: string;
  workspaceIdentity?: string;
  automationId?: string;
  automationTab?: AutomationsNavigationTab;
}

export function useWorkspaceTaskNavigation({
  intl,
  workspaceAbsPath,
  workspaceIdentity,
  isWebRemoteControl = false,
  activateTabByPath,
  onNavigateToTask,
  onNavigateToAutomations,
  onNavigateToPluginStore,
}: {
  intl: { formatMessage: (descriptor: { id: string }) => string };
  workspaceAbsPath: string;
  workspaceIdentity?: string;
  isWebRemoteControl?: boolean;
  activateTabByPath: (workspacePath: string, options?: { workspaceIdentity?: string }) => boolean;
  onNavigateToTask?: () => void;
  onNavigateToAutomations?: (target: AutomationsNavigationTarget) => void;
  onNavigateToPluginStore?: (target: Omit<AutomationsNavigationTarget, "automationId">) => void;
}) {
  // Cross-workspace selection will switch tabs synchronously first, but the ambient captured by React render this time
  // Services may still belong to the old remote attachment. local target must be pinned from window base attachment
  // Initiated and then routed by the Host Controller, the local path cannot be sent into the old remote scope.
  const baseServices = useBaseWorkspaceServices();
  const tabStoreApi = useTabStoreApi();
  const setActiveTaskId = usePixCodeSessionStore((s) => s.setActiveTaskId);
  const taskNavHistory = usePixCodeSessionStore((s) => s.taskNavHistory);
  const taskNavPushAutomations = usePixCodeSessionStore((s) => s.taskNavPushAutomations);
  const taskNavPushPluginStore = usePixCodeSessionStore((s) => s.taskNavPushPluginStore);
  const navigationVersion = useRef(0);
  useEffect(() => {
    const subscription = onTaskNavigationCommitted(() => {
      navigationVersion.current += 1;
    });
    return () => {
      navigationVersion.current += 1;
      subscription.dispose();
    };
  }, []);

  const handleSelectTask = useCallback(
    (
      targetWorkspacePath: string,
      taskId: string,
      targetWorkspaceIdentityHint?: string,
      selectedRowUnreadAt?: number,
    ) => {
      const targetWorkspaceState = usePixCodeSessionStore
        .getState()
        .getWorkspaceState(targetWorkspacePath, targetWorkspaceIdentityHint);
      if (
        shouldBlockTaskSelectionDuringModelRestart(
          targetWorkspaceState.modelSwitchPending,
          targetWorkspaceState.modelSwitchStage,
        )
      ) {
        // When model provider switching triggers runtime reconstruction, the task handle of the current provider-workspace will be temporarily recycled.
        // If you switch to another task at this time, resumeTask and the reconstruction process will be triggered concurrently, and it is easy to misjudge the switching failure as a task recovery failure.
        // Here, the task switching entrance is intercepted uniformly, and switching is allowed after the reconstruction is completed to prevent the UI from entering the false failure state of notReady/error.
        logger.info(
          `[App] During model runtime reconstruction, task switching is ignored workspace=${targetWorkspacePath} taskId=${taskId} stage=${targetWorkspaceState.modelSwitchStage}`,
        );
        toast(intl.formatMessage({ id: "taskList.switchBlockedByModelRestart" }));
        return;
      }

      // Unread cleanup of remote workspace can no longer rely solely on workspacePath to check the session.
      // When there are multiple remote tabs with the same path in the same window, the path mapping will hit the old session.
      // As a result, "click to open this task" writes the read status to another remote connection.
      // Here, the target tab is first activated, and then the more accurate remoteSessionId is read from the currently activated tab.
      // A global search can return directories that have not yet been opened; only activate will fail and leave the user in the original task.
      const workspaceResult = ensureTaskNavigationWorkspace({
        workspacePath: targetWorkspacePath,
        workspaceIdentity: targetWorkspaceIdentityHint,
        activateTabByPath,
        addLocalWorkspaceTab: (path) => {
          tabStoreApi.getState().addTab(path);
        },
      });
      if (!workspaceResult.accepted) {
        toast(intl.formatMessage({ id: "automations.runs.openSessionFailed" }));
        return;
      }
      const activeTab = tabStoreApi
        .getState()
        .tabs.find((tab) => tab.id === tabStoreApi.getState().activeTabId);
      const targetWorkspaceKey = buildTaskWorkspaceKey(
        targetWorkspacePath,
        targetWorkspaceIdentityHint,
      );
      const activeWorkspaceTabMatchesTarget = Boolean(
        activeTab &&
        isWorkspaceTab(activeTab) &&
        buildTaskWorkspaceKey(activeTab.workspacePath, activeTab.workspaceIdentity) ===
          targetWorkspaceKey,
      );
      const resolvedRemoteSessionId =
        activeTab && isWorkspaceTab(activeTab) && activeWorkspaceTabMatchesTarget
          ? activeTab.remoteSessionId
          : undefined;
      const targetWorkspaceIdentity =
        activeTab && isWorkspaceTab(activeTab) && activeWorkspaceTabMatchesTarget
          ? (activeTab.workspaceIdentity ?? targetWorkspaceIdentityHint)
          : targetWorkspaceIdentityHint;
      const targetTask = {
        taskId,
        workspacePath: targetWorkspacePath,
        ...(targetWorkspaceIdentity ? { workspaceIdentity: targetWorkspaceIdentity } : {}),
      };
      const taskEntityKey = buildTaskEntityKey(targetTask);
      const cachedTaskMeta = useTaskQueryCacheStore.getState().taskMetaByEntityKey[taskEntityKey];
      const previousUnreadAt = cachedTaskMeta?.unreadAt;
      // The "Task" timeline provides row data directly from the Window Controller, unlike the project list.
      // Write the tasks created in the background into the query cache. If you click on the transaction and only check the cache, the rows with blue dots will be mistakenly judged as read.
      // The clicked row is the snapshot actually seen by the user this time, and its unreadAt is used first to compare-and-clear;
      // Old entries without row snapshots will continue to be rolled back to the query cache to maintain compatibility.
      const expectedUnreadAt =
        typeof selectedRowUnreadAt === "number" ? selectedRowUnreadAt : previousUnreadAt;
      const shouldClearUnread = typeof expectedUnreadAt === "number";
      const isRemoteWorkspace = Boolean(
        targetWorkspaceIdentity ||
        (activeTab &&
          isWorkspaceTab(activeTab) &&
          activeWorkspaceTabMatchesTarget &&
          (activeTab.remoteSessionId || activeTab.remoteTarget)),
      );

      if (shouldClearUnread) {
        // Unread was previously only persisted and cleared after useTaskRestore's resumeTask.
        // When the user clicks the current task again, restore will not be performed again, and the unreadAt in the disk will remain.
        // It displays as "I have clicked and read it, but after restarting the app, it returned to unread."
        // Here, the explicitly selected task is also regarded as a read entry, ensuring that the persistent unread status can be cleared when the same task is entered repeatedly.
        // v4 task lines have been rendered by query cache, only old Zustand unread map is updated
        // Will not let blue points re-render. First add field-level overlay to the precise entity key, and the server will return the packet.
        // Reconcile later; the refresh of the old membership during the period cannot write back the blue points.
        setTaskQueryCacheUnreadOverlay(targetTask, undefined);
        const targetServices = resolvedRemoteSessionId
          ? (getRemoteWorkspaceSession(resolvedRemoteSessionId)?.services ?? null)
          : isRemoteWorkspace
            ? null
            : baseServices;
        if (!targetServices) {
          // When the remote workspace is disconnected, it cannot fall back to the same workspacePath.
          // Other remote sessions or local base services, otherwise the unread status of another workspace will be cleared.
          rollbackTaskQueryCacheUnread(targetTask, previousUnreadAt);
          logger.warn(
            `[App] Skip unread persistence when selecting task, remote workspace is not connected workspace=${targetWorkspacePath} taskId=${taskId}`,
          );
        } else {
          void targetServices.pixcodeTaskService
            .setTaskUnread({
              ...targetTask,
              unread: false,
              expectedUnreadAt,
            })
            .then((meta) => {
              reconcileTaskQueryCacheUnread(targetTask, meta.unreadAt);
              bumpTaskListMembershipVersion();
            })
            .catch((error: unknown) => {
              rollbackTaskQueryCacheUnread(targetTask, previousUnreadAt);
              markTaskQueryCacheScopesStale([targetTask]);
              bumpTaskListMembershipVersion();
              logger.warn(
                `[App] Failed to clear unread status when selecting task workspace=${targetWorkspacePath} taskId=${taskId}:`,
                error instanceof Error ? error.message : String(error),
              );
            });
        }
      }

      // slashCommands is a workspace identity level directory, not a task projection.
      // If you clear it first when selecting an existing task, then only the conversation projection will be restored.
      // The workspace directory read by composer never gets backfilled. The same identity bucket is retained here;
      // Cold recovery is filled independently by workspace catalog hydration when it is indeed empty.
      setActiveTaskId(targetWorkspacePath, taskId, targetWorkspaceIdentity);
      onNavigateToTask?.();
    },
    [activateTabByPath, intl, onNavigateToTask, baseServices, tabStoreApi, setActiveTaskId],
  );

  const handleOpenAutomations = useCallback(
    (automationId?: string, automationTab?: AutomationsNavigationTab) => {
      const normalizedAutomationId = automationId?.trim() || undefined;
      // Automations used to only switch the local view of WorkspaceShellLayout, completely bypassing
      // Browser-style navigation history, resulting in top forward/backward failure to return or restore the page. Here it is as
      // The formal navigation target of workspace identity isolation is pushed into the stack; historical playback only consumes entries and will not be pushed into the stack again.
      taskNavPushAutomations(
        workspaceAbsPath,
        workspaceIdentity,
        normalizedAutomationId,
        automationTab,
      );
      onNavigateToAutomations?.({
        workspacePath: workspaceAbsPath,
        ...(workspaceIdentity ? { workspaceIdentity } : {}),
        ...(normalizedAutomationId ? { automationId: normalizedAutomationId } : {}),
        ...(automationTab ? { automationTab } : {}),
      });
    },
    [onNavigateToAutomations, taskNavPushAutomations, workspaceAbsPath, workspaceIdentity],
  );

  const handleOpenPluginStore = useCallback(() => {
    taskNavPushPluginStore(workspaceAbsPath, workspaceIdentity);
    onNavigateToPluginStore?.({ workspacePath: workspaceAbsPath, workspaceIdentity });
  }, [onNavigateToPluginStore, taskNavPushPluginStore, workspaceAbsPath, workspaceIdentity]);

  const navigateHistory = useCallback(
    async (direction: "back" | "forward") => {
      const sessionStore = usePixCodeSessionStore.getState();
      const origin = sessionStore.getWorkspaceState(workspaceAbsPath, workspaceIdentity);
      if (
        shouldBlockTaskSelectionDuringModelRestart(
          origin.modelSwitchPending,
          origin.modelSwitchStage,
        )
      ) {
        toast(intl.formatMessage({ id: "taskList.switchBlockedByModelRestart" }));
        return;
      }
      const request = ++navigationVersion.current;
      const originalHistory = sessionStore.taskNavHistory;
      const originalTabId = tabStoreApi.getState().activeTabId;
      const isCurrent = () => {
        const state = usePixCodeSessionStore.getState();
        const current = state.getWorkspaceState(workspaceAbsPath, workspaceIdentity);
        return (
          request === navigationVersion.current &&
          state.taskNavHistory === originalHistory &&
          tabStoreApi.getState().activeTabId === originalTabId &&
          current.activeTaskId === origin.activeTaskId &&
          current.draftFocusVersion === origin.draftFocusVersion
        );
      };
      const step = direction === "back" ? goBack : goForward;
      let history = originalHistory;
      try {
        for (let next = step(history); next; next = step(history)) {
          const { entry } = next;
          if (isAutomationsNavEntry(entry) || isPluginStoreNavEntry(entry)) {
            if (!isCurrent()) return;
            usePixCodeSessionStore.setState({ taskNavHistory: next.history });
            activateTabByPath(entry.workspacePath, { workspaceIdentity: entry.workspaceIdentity });
            if (isAutomationsNavEntry(entry)) onNavigateToAutomations?.(entry);
            else onNavigateToPluginStore?.(entry);
            return;
          }
          const targetTab = tabStoreApi
            .getState()
            .tabs.find(
              (tab) =>
                isWorkspaceTab(tab) &&
                buildTaskWorkspaceKey(tab.workspacePath, tab.workspaceIdentity) ===
                  buildTaskWorkspaceKey(entry.workspacePath, entry.workspaceIdentity),
            );
          const remoteSessionId =
            targetTab && isWorkspaceTab(targetTab) ? targetTab.remoteSessionId : undefined;
          const remote = Boolean(
            entry.workspaceIdentity ||
            (targetTab && isWorkspaceTab(targetTab) && targetTab.remoteTarget),
          );
          const services = remoteSessionId
            ? getRemoteWorkspaceSession(remoteSessionId)?.services
            : remote
              ? undefined
              : baseServices;
          if (!services) throw new Error("Navigation target is disconnected");
          // The sidebar has been moved to the project tree, old cache misses do not mean deletion; only explicitly empty results from the Host index are trusted.
          // The real cursor is not moved during the query, and new selections, drafts, or connection iterations invalidate late results.
          const meta = await services.pixcodeTaskService.getTaskMeta({
            workspacePath: entry.workspacePath,
            workspaceIdentity: entry.workspaceIdentity,
            taskId: entry.taskId,
          });
          if (
            !isCurrent() ||
            (remoteSessionId && getRemoteWorkspaceSession(remoteSessionId)?.services !== services)
          )
            return;
          if (!meta) {
            // Only delete the exact entries of this query and keep the current position; deleting duplicate tasks in batches will skip adjacent targets.
            history = {
              entries: history.entries.filter((_, index) => index !== next.history.cursor),
              cursor: history.cursor - (next.history.cursor < history.cursor ? 1 : 0),
            };
            continue;
          }
          const targetState = usePixCodeSessionStore
            .getState()
            .getWorkspaceState(entry.workspacePath, entry.workspaceIdentity);
          if (
            shouldBlockTaskSelectionDuringModelRestart(
              targetState.modelSwitchPending,
              targetState.modelSwitchStage,
            )
          ) {
            toast(intl.formatMessage({ id: "taskList.switchBlockedByModelRestart" }));
            return;
          }
          const workspace = ensureTaskNavigationWorkspace({
            workspacePath: entry.workspacePath,
            workspaceIdentity: entry.workspaceIdentity,
            activateTabByPath,
            addLocalWorkspaceTab: (path) => {
              tabStoreApi.getState().addTab(path);
            },
          });
          if (!workspace.accepted) throw new Error("Navigation target is disconnected");
          // Select the shared workbench owner with the sidebar to avoid changing only the shell activeTaskId while still displaying the original session in split screen.
          if (!isWebRemoteControl)
            selectWorkbenchSession(
              origin.activeTaskId
                ? {
                    sessionId: origin.activeTaskId,
                    workspaceScope: { workspacePath: workspaceAbsPath, workspaceIdentity },
                  }
                : null,
              {
                workspacePath: entry.workspacePath,
                workspaceIdentity: entry.workspaceIdentity,
                remoteSessionId,
                sessionId: entry.taskId,
              },
            );
          usePixCodeSessionStore.setState({ taskNavHistory: next.history });
          handleSelectTask(
            entry.workspacePath,
            entry.taskId,
            entry.workspaceIdentity,
            meta.unreadAt,
          );
          return;
        }
        if (isCurrent()) {
          usePixCodeSessionStore.setState({ taskNavHistory: history });
          toast(
            intl.formatMessage({
              id: direction === "back" ? "taskNav.noMoreBack" : "taskNav.noMoreForward",
            }),
          );
        }
      } catch (error) {
        if (!isCurrent()) return;
        logger.warn(
          "[task-navigation] History target query or opening failed, current selection and history retained",
          {
            direction,
            error,
          },
        );
        toast(intl.formatMessage({ id: "automations.runs.openSessionFailed" }));
      }
    },
    [
      activateTabByPath,
      baseServices,
      handleSelectTask,
      intl,
      isWebRemoteControl,
      onNavigateToAutomations,
      onNavigateToPluginStore,
      tabStoreApi,
      workspaceAbsPath,
      workspaceIdentity,
    ],
  );
  const handleTaskNavBack = useCallback(() => {
    void navigateHistory("back");
  }, [navigateHistory]);
  const handleTaskNavForward = useCallback(() => {
    void navigateHistory("forward");
  }, [navigateHistory]);

  const canGoBack = navCanGoBack(taskNavHistory);
  const canGoForward = navCanGoForward(taskNavHistory);
  // The jump request of the deep component (specification 0.13) is implemented here: this hook is the only holder of handleSelectTask,
  // If the subscription is placed here, the second navigation path will not appear. The App only hangs once, so there is only one subscriber.
  const selectTaskRef = useRef(handleSelectTask);
  useLayoutEffect(() => {
    selectTaskRef.current = handleSelectTask;
  });
  useEffect(() => {
    const subscription = onTaskNavigationRequested((request) => {
      selectTaskRef.current(request.workspacePath, request.taskId, request.workspaceIdentity);
    });
    return () => subscription.dispose();
  }, []);

  const currentWorkspaceState = usePixCodeSessionStore
    .getState()
    .getWorkspaceState(workspaceAbsPath);
  const isTaskSwitchLockedByModelRestart = shouldBlockTaskSelectionDuringModelRestart(
    currentWorkspaceState.modelSwitchPending,
    currentWorkspaceState.modelSwitchStage,
  );
  const canTaskNavBack = canGoBack && !isTaskSwitchLockedByModelRestart;
  const canTaskNavForward = canGoForward && !isTaskSwitchLockedByModelRestart;

  return {
    handleSelectTask,
    handleOpenAutomations,
    handleOpenPluginStore,
    handleTaskNavBack,
    handleTaskNavForward,
    canGoBack,
    canGoForward,
    canTaskNavBack,
    canTaskNavForward,
  };
}
