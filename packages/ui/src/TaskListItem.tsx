import { RemoteTaskDeviceLabel } from "@/remote-connection/RemoteTaskDeviceLabel.js";
/* eslint-disable max-lines -- task item carries the shared interaction of the default list and timeline two-line layout at the same time. First, keep the action links centralized to avoid archiving/top regression. */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  Clock,
  CloudUpload,
  GitBranch,
  LoaderCircle,
  ListTree,
  Moon,
  Pin,
  Smartphone,
} from "lucide-react";
import { isCronTask, isOffPeakTask, type PixCodeTaskMeta } from "@pixcode/shared";
import {
  TID_TASK_ARCHIVE,
  TID_TASK_ITEM,
  TID_TASK_ROW_WORKTREE_ICON,
  testId,
} from "@pixcode/shared/test-ids";
import { formatWorktreeLabel } from "@/managed-worktrees/index.js";
import { Badge } from "@/components/ui/badge.js";
import { Button } from "@/components/ui/button.js";
import { cn } from "@/components/lib/utils.js";
import { ControlHintTooltip } from "@/ControlHintTooltip.js";
import { getPathLeaf } from "@/lib/path.js";
import { formatTaskTitleWithChanges, getTaskChangeSummary } from "@/lib/taskChangeSummary.js";
import { TaskRowIdentityHoverCard } from "@/task-row-hover/index.js";
import {
  deriveTaskLeadingIndicator,
  formatTaskRelativeTime,
  isTaskRowRenameBlockedTarget,
} from "@/lib/taskListItemPresentation.js";
import {
  getTaskListAttention,
  getTaskListRowActivity,
  isTaskListRowRunning,
} from "@/v4/taskListRowActivity.js";
import { TaskListItemContextMenu } from "@/TaskListItemContextMenu.js";
import { TaskInteractionBadge } from "@/TaskInteractionBadge.js";
import { useTaskListItemContextActions } from "@/useTaskListItemContextActions.js";
import { useFeedbackStore } from "@/feedback/feedbackStore.js";
import { useModelTrajectoryStore } from "@/store/modelTrajectoryStore.js";
import { buildTaskFeedbackDescription } from "@/lib/taskFeedbackDraft.js";
import { toast } from "@/components/ui/toast.js";
import { buildTaskWorkspaceKey } from "@/lib/taskQueryCache.js";
import { useV4SplitPaneEntry } from "@/v4/splitPaneEntryContext.js";
import { buildWorkbenchSessionKey, useWorkbenchGroupStore } from "@/v4/workbenchGroupStore.js";
import { useTaskInteractionAutoResolutionSnooze } from "@/hooks/useTaskInteractionAutoResolutionSnooze.js";
import {
  WORKBENCH_SESSION_DRAG_MIME,
  clearActiveWorkbenchSessionDragPayload,
  serializeWorkbenchSessionDragPayload,
  setActiveWorkbenchSessionDragPayload,
} from "@/v4/workbenchDragDrop.js";
import { useOptionalTabStore } from "@/store/TabStoreProvider.js";
import { isWorkspaceReadOnly } from "@/store/tabStore.js";
import { TaskTitleOverflowText } from "@/components/TaskTitleOverflowText.js";
import { createTaskWorkbenchDragPreview } from "@/lib/taskWorkbenchDragPreview.js";
import { resolveTaskSourceLabel } from "@/lib/taskSourceAttribution.js";
import { logger } from "@/logger.js";
import { runUserAction, runUserActionAsync } from "@/lib/userActionTelemetry.js";
import { TaskRowActionButton } from "@/workspace-grouped-tasks/task-row-action-button.js";
import { TaskWorkflowRunLines } from "@/components/workflow-run-line/TaskWorkflowRunLines.js";

type TaskListItemIntl = {
  formatMessage: (desc: { id: string }, values?: Record<string, string>) => string;
};

interface TaskListItemProps {
  workspacePath: string;
  remoteSessionId?: string;
  task: PixCodeTaskMeta;
  isPinned: boolean;
  isArchived?: boolean;
  isActive: boolean;
  isMobileActive?: boolean;
  hoverEnabled?: boolean;
  connectionOverlay?: "disconnected" | "reconnecting";
  onSelectTask: (taskId: string) => void;
  onArchiveTaskInline: (e: React.MouseEvent, taskId: string) => void;
  onCancelArchiveConfirm: () => void;
  isArchiveConfirming: boolean;
  onTogglePinTask: (taskId: string, pinned: boolean) => void;
  onStartRenameTask: (taskId: string, currentTitle: string) => void;
  onArchiveTask: (taskId: string) => void;
  onMarkTaskAsUnread: (taskId: string) => void;
  onOpenTaskContextMenu?: (taskId: string) => void;
  onOpenFileTree?: () => void | Promise<void>;
  variant?: "default" | "timeline";
  showPinAction?: boolean;
  intl: TaskListItemIntl;
  actionsDisabled?: boolean;
  actionsDisabledReason?: string;
  renameOnDoubleClick?: boolean;
}

export function shouldShowRemoteConnectionOverlay(params: {
  workspaceIdentity?: string;
  connectionOverlay?: "disconnected" | "reconnecting";
}): boolean {
  const workspaceIdentity = params.workspaceIdentity?.trim() ?? "";
  return Boolean(workspaceIdentity.startsWith("remote:") && params.connectionOverlay);
}

function areJsonFieldsEqual(left: unknown, right: unknown) {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
}

function getTaskAutomationIdentity(task: PixCodeTaskMeta): string | undefined {
  return (
    task.cronAutomationId ?? (task as PixCodeTaskMeta & { automationId?: string }).automationId
  );
}

function areTaskListItemTaskFieldsEqual(left: PixCodeTaskMeta, right: PixCodeTaskMeta) {
  if (left === right) {
    return true;
  }

  return (
    left.taskId === right.taskId &&
    left.workspacePath === right.workspacePath &&
    left.workspaceIdentity === right.workspaceIdentity &&
    left.provider === right.provider &&
    left.title === right.title &&
    left.forkedFromTaskId === right.forkedFromTaskId &&
    left.updatedAt === right.updatedAt &&
    left.unreadAt === right.unreadAt &&
    getTaskAutomationIdentity(left) === getTaskAutomationIdentity(right) &&
    left.status === right.status &&
    resolveTaskSourceLabel(left) === resolveTaskSourceLabel(right) &&
    areJsonFieldsEqual(left.pendingInteraction, right.pendingInteraction) &&
    areJsonFieldsEqual(getTaskListRowActivity(left), getTaskListRowActivity(right)) &&
    areJsonFieldsEqual(left.changeSummary, right.changeSummary)
  );
}

function areTaskListItemPropsEqual(left: TaskListItemProps, right: TaskListItemProps) {
  return (
    left.workspacePath === right.workspacePath &&
    left.remoteSessionId === right.remoteSessionId &&
    areTaskListItemTaskFieldsEqual(left.task, right.task) &&
    left.isPinned === right.isPinned &&
    left.isArchived === right.isArchived &&
    left.isActive === right.isActive &&
    left.isMobileActive === right.isMobileActive &&
    left.hoverEnabled === right.hoverEnabled &&
    left.connectionOverlay === right.connectionOverlay &&
    left.isArchiveConfirming === right.isArchiveConfirming &&
    left.variant === right.variant &&
    left.showPinAction === right.showPinAction &&
    left.intl === right.intl &&
    left.actionsDisabled === right.actionsDisabled &&
    left.actionsDisabledReason === right.actionsDisabledReason &&
    left.renameOnDoubleClick === right.renameOnDoubleClick &&
    left.onSelectTask === right.onSelectTask &&
    left.onArchiveTaskInline === right.onArchiveTaskInline &&
    left.onCancelArchiveConfirm === right.onCancelArchiveConfirm &&
    left.onTogglePinTask === right.onTogglePinTask &&
    left.onStartRenameTask === right.onStartRenameTask &&
    left.onArchiveTask === right.onArchiveTask &&
    left.onMarkTaskAsUnread === right.onMarkTaskAsUnread &&
    left.onOpenTaskContextMenu === right.onOpenTaskContextMenu &&
    left.onOpenFileTree === right.onOpenFileTree
  );
}

export const MemoTaskItem = memo(function TaskListItem({
  workspacePath,
  remoteSessionId,
  task,
  isPinned,
  isArchived = false,
  isActive,
  isMobileActive = false,
  hoverEnabled = true,
  connectionOverlay,
  onSelectTask,
  onArchiveTaskInline,
  onCancelArchiveConfirm,
  isArchiveConfirming,
  onTogglePinTask,
  onStartRenameTask,
  onOpenTaskContextMenu,
  onOpenFileTree,
  variant = "default",
  showPinAction = true,
  intl,
  actionsDisabled = false,
  actionsDisabledReason,
  renameOnDoubleClick = true,
}: TaskListItemProps) {
  const [hoverActionsVisible, setHoverActionsVisible] = useState(false);
  const [focusActionsVisible, setFocusActionsVisible] = useState(false);
  const [isHoverNone] = useState(
    () =>
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(hover: none)").matches,
  );
  const itemRef = useRef<HTMLLIElement | null>(null);
  const workspaceActionsDisabled = useOptionalTabStore(
    (state) =>
      actionsDisabled || isWorkspaceReadOnly(state, task.workspacePath, task.workspaceIdentity),
  );
  const workspaceActionsDisabledReason = workspaceActionsDisabled
    ? (actionsDisabledReason ??
      intl.formatMessage({ id: "workspaceSidebar.unavailableLocalDirectory" }))
    : undefined;
  const snoozeInteractionAutoResolution = useTaskInteractionAutoResolutionSnooze({
    workspacePath,
    ...(task.workspaceIdentity ? { workspaceIdentity: task.workspaceIdentity } : {}),
    ...(remoteSessionId ? { remoteSessionId } : {}),
    sessionId: task.taskId,
  });

  useEffect(() => {
    if (!isArchiveConfirming) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onCancelArchiveConfirm();
      }
    }

    function handlePointerDown(event: PointerEvent) {
      const target = event.target;
      if (target instanceof Node && itemRef.current?.contains(target)) {
        return;
      }
      onCancelArchiveConfirm();
    }

    // Confirmation key for global timeline and pinned list contains workspacePath, Windows
    // Backslashes spelled into CSS selectors will be treated as escaped, so the confirmation button will be misjudged as a click outside the item.
    // The confirmation item directly uses its own ref to determine the event boundary to avoid coupling the business key with CSS syntax.
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("pointerdown", handlePointerDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("pointerdown", handlePointerDown, true);
    };
  }, [isArchiveConfirming, onCancelArchiveConfirm]);

  const splitPaneEntryEnabled = useV4SplitPaneEntry().enabled;
  const taskWorkspaceScope = useMemo(
    () => ({
      workspacePath,
      ...(task.workspaceIdentity?.trim() ? { workspaceIdentity: task.workspaceIdentity } : {}),
      ...(remoteSessionId ? { remoteSessionId } : {}),
    }),
    [remoteSessionId, task.workspaceIdentity, workspacePath],
  );
  const taskWorkbenchSessionKey = useMemo(
    () => buildWorkbenchSessionKey(taskWorkspaceScope, task.taskId),
    [task.taskId, taskWorkspaceScope],
  );
  const isSessionInWorkbenchGroup = useWorkbenchGroupStore((state) =>
    Boolean(state.sessionIndex[taskWorkbenchSessionKey]),
  );
  const canDragToWorkbench =
    !workspaceActionsDisabled && splitPaneEntryEnabled && !isSessionInWorkbenchGroup;

  // V4 runtime/interaction has been projected by sessions-index, the old Zustand map is no longer received
  // Background session delta. row directly consumes the activity sidecar that arrives with the list entry to avoid spinner/attention false inactivity.
  const taskActivity = getTaskListRowActivity(task);
  const taskAttention = getTaskListAttention(task);
  const hasPendingInteraction = Boolean(task.pendingInteraction) || taskAttention !== null;
  const taskAttentionLabel = taskAttention
    ? intl.formatMessage({
        id: taskAttention.kind === "userInput" ? "taskList.userInputTag" : "taskList.permissionTag",
      })
    : null;
  const taskAttentionDisplay =
    taskAttention && taskAttentionLabel && taskAttention.count > 1
      ? intl.formatMessage(
          { id: "taskList.attentionCount" },
          { label: taskAttentionLabel, count: String(taskAttention.count) },
        )
      : taskAttentionLabel;
  const taskSourceLabel = resolveTaskSourceLabel(task);
  const taskTitle =
    task.title ||
    intl.formatMessage({
      id: task.forkedFromTaskId ? "taskList.forkedUntitled" : "taskList.untitled",
    });
  const handleSelect = useCallback(() => {
    runUserAction({
      input: { featureId: "task.lifecycle", action: "open", trigger: "button" },
      operation: () => onSelectTask(task.taskId),
      completed: { resultSource: "optimistic_projection" },
      failureStage: "task_open",
    });
  }, [onSelectTask, task.taskId]);
  const handleRowClick = useCallback(
    (event: React.MouseEvent<HTMLLIElement>) => {
      // The second click of the double-click is handed over to the renaming of onDoubleClick to avoid repeatedly opening tasks or repeatedly establishing remote connections.
      if (event.detail > 1) return;
      handleSelect();
    },
    [handleSelect],
  );
  const handleRowDoubleClick = useCallback(
    (event: React.MouseEvent<HTMLLIElement>) => {
      if (!renameOnDoubleClick || workspaceActionsDisabled || isArchived) return;
      if (isArchiveConfirming || isHoverNone || event.defaultPrevented) return;
      if (isTaskRowRenameBlockedTarget(event.target)) return;
      onStartRenameTask(task.taskId, task.title);
    },
    [
      isArchiveConfirming,
      isArchived,
      isHoverNone,
      onStartRenameTask,
      renameOnDoubleClick,
      task.taskId,
      task.title,
      workspaceActionsDisabled,
    ],
  );
  const handleDragStart = useCallback(
    (event: React.DragEvent<HTMLLIElement>) => {
      if (!canDragToWorkbench) {
        event.preventDefault();
        return;
      }
      // Reason: This line can be copied to the split screen and moved to the project at the same time; allowing only copy will cause the browser to refuse the move/drop of the project.
      event.dataTransfer.effectAllowed = "copyMove";
      const payload = {
        kind: "pixcode/session" as const,
        workspacePath,
        ...(task.workspaceIdentity?.trim() ? { workspaceIdentity: task.workspaceIdentity } : {}),
        ...(remoteSessionId ? { remoteSessionId } : {}),
        sessionId: task.taskId,
      };
      setActiveWorkbenchSessionDragPayload(payload);
      event.dataTransfer.setData(
        WORKBENCH_SESSION_DRAG_MIME,
        serializeWorkbenchSessionDragPayload(payload),
      );
      event.dataTransfer.setData("text/plain", taskTitle);
      // Bugfix: The default drag preview background of the browser is transparent and the border is unclear; the original line content is retained.
      // Only the background, borders and shadows used by the drag overlay are completed.
      const cleanupDragPreview = createTaskWorkbenchDragPreview({
        clientX: event.clientX,
        clientY: event.clientY,
        dataTransfer: event.dataTransfer,
        source: event.currentTarget,
      });
      const ownerWindow = event.currentTarget.ownerDocument.defaultView;
      if (ownerWindow) {
        ownerWindow.requestAnimationFrame(cleanupDragPreview);
      } else {
        cleanupDragPreview();
      }
    },
    [
      canDragToWorkbench,
      remoteSessionId,
      task.taskId,
      task.workspaceIdentity,
      taskTitle,
      workspacePath,
    ],
  );
  const handleDragEnd = useCallback(() => {
    clearActiveWorkbenchSessionDragPayload();
  }, []);
  const handleContextMenu = useCallback(() => {
    onOpenTaskContextMenu?.(task.taskId);
  }, [onOpenTaskContextMenu, task.taskId]);
  // Archiving only writes the task index and does not stop agent turn: after archiving is running, subsequent browser commands will still use the same sessionId.
  // Create a new tab, but the task has left the list and there is no scope to display or close it. Disable archiving while running and ask the user to stop the task first.
  const archiveDisabledReason =
    !isArchived && isTaskListRowRunning(task)
      ? intl.formatMessage({ id: "taskList.archiveBlockedWhileRunning" })
      : undefined;
  const handleArchive = useCallback(
    (event: React.MouseEvent) => {
      if (workspaceActionsDisabled || archiveDisabledReason) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      runUserAction({
        input: { featureId: "task.lifecycle", action: "archive", trigger: "button" },
        operation: () => onArchiveTaskInline(event, task.taskId),
        completed: { resultSource: "optimistic_projection" },
        failureStage: "task_archive",
      });
    },
    [archiveDisabledReason, onArchiveTaskInline, task.taskId, workspaceActionsDisabled],
  );
  const handleTogglePin = useCallback(
    (event: React.MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (workspaceActionsDisabled) {
        return;
      }
      onTogglePinTask(task.taskId, !isPinned);
    },
    [isPinned, onTogglePinTask, task.taskId, workspaceActionsDisabled],
  );
  const handleMouseEnter = useCallback(() => {
    setHoverActionsVisible(true);
  }, []);
  const handleMouseLeave = useCallback(() => {
    setHoverActionsVisible(false);
    // The secondary confirmation of archiving relies on the user's second click to confirm; just clear the hover display when the mouse leaves the row.
    // If the confirmation is canceled synchronously, the confirmation button will disappear after the user moves the mouse slightly away from the task line, causing the secondary confirmation to be unable to be completed stably.
  }, []);

  const leadingIndicator = useMemo(
    () => deriveTaskLeadingIndicator(task, taskActivity),
    [task, taskActivity],
  );
  const isTaskCron = isCronTask(task);
  // Moon identity is changed to persistent meta tag judgment; off-peak store reverse check will be lost after the task is deleted
  // Session traceability, and let each row carry an additional global store subscription.
  const isTaskOffPeak = isOffPeakTask(task);
  // worktree identifies the worktree root directory for read-only tasks (tasks-index worktree_root, docs/git/worktree.md §3.7).
  const worktreeLabel = formatWorktreeLabel(intl, task.worktreeRoot);
  const worktreeIcon = worktreeLabel ? (
    <GitBranch
      data-testid={TID_TASK_ROW_WORKTREE_ICON}
      aria-label={intl.formatMessage({ id: "taskList.managedWorktreeLabel" })}
      className="size-3.5 shrink-0"
    />
  ) : null;
  // Bugfix: The mobile phone remote control mark and the top status share the leading slot on the left.
  // If the pin continues to be displayed on a pinned task, it will overlap with the absolutely positioned mobile phone icon; when the mobile phone is activated, the mobile phone icon will be given priority by default, and the Pin operation will be displayed when hovering.
  const showPinnedState = isPinned && leadingIndicator === "none" && !isMobileActive;
  // Reason for repair: The mobile phone will synthesize mouseenter/focus before click; switching content at this time will cause the first click to only enter hover.
  // The remote control entrance fixes the operating area and meta information to avoid DOM switching caused by touch; the desktop still uses hover/focus display.
  const shouldSuppressWorkspaceTaskMetadata =
    hoverEnabled && (hoverActionsVisible || focusActionsVisible);
  const shouldMountWorkspaceTaskActions =
    !hoverEnabled || shouldSuppressWorkspaceTaskMetadata || isHoverNone;
  const taskTimeLabel = formatTaskRelativeTime(task.updatedAt, intl);
  const taskChangeSummary = getTaskChangeSummary(task);
  const isRemoteTask = Boolean(task.workspaceIdentity?.trim());
  const remoteConnectionUnavailable = shouldShowRemoteConnectionOverlay({
    workspaceIdentity: task.workspaceIdentity,
    connectionOverlay,
  });
  const remoteConnectionBadge = remoteConnectionUnavailable ? (
    <Badge
      data-remote-connection-overlay="true"
      className="h-5 shrink-0 border-transparent bg-warning-surface px-2 text-ui-xs font-medium text-warning-surface-foreground"
    >
      {intl.formatMessage({ id: "taskList.remoteConnectionUnknown" })}
    </Badge>
  ) : null;
  const archiveLabel = intl.formatMessage({
    id: isArchiveConfirming
      ? "common.confirm"
      : isArchived
        ? "taskList.unarchive"
        : "taskList.archive",
  });
  const taskTitleWithChanges = formatTaskTitleWithChanges(taskTitle, taskChangeSummary, intl);
  const workspaceLabel = getPathLeaf(task.workspacePath);
  const taskItemKey = `${buildTaskWorkspaceKey(task.workspacePath, task.workspaceIdentity)}:${task.taskId}`;
  // Workflow Run Line: The second lane under the title,
  // It does not occupy space with the front 16px slot (error > unread > spinner). Only mount the component when the session has a run digest.
  const hasWorkflowRunLines = taskActivity?.workflowActivity !== undefined;
  const workflowRunLinesNode = hasWorkflowRunLines ? (
    <TaskWorkflowRunLines
      activity={taskActivity.workflowActivity}
      isActive={isActive}
      intl={intl}
      session={{
        workspacePath: task.workspacePath,
        ...(task.workspaceIdentity ? { workspaceIdentity: task.workspaceIdentity } : {}),
        sessionId: task.taskId,
      }}
    />
  ) : null;
  const changeSummaryNode =
    !hasPendingInteraction && taskChangeSummary ? (
      <span className="shrink-0 text-ui-base">
        {taskChangeSummary.added > 0 ? (
          <span className="text-diff-added">+{taskChangeSummary.added}</span>
        ) : null}
        {taskChangeSummary.removed > 0 ? (
          <span className="ml-1 text-diff-removed">-{taskChangeSummary.removed}</span>
        ) : null}
      </span>
    ) : null;
  const shouldRenderArchiveAction =
    !workspaceActionsDisabled &&
    !hasPendingInteraction &&
    (shouldMountWorkspaceTaskActions || isArchiveConfirming);
  const archiveActionVisibilityClassName = isArchiveConfirming ? "flex" : "flex";
  const archiveActionNode = shouldRenderArchiveAction ? (
    /* Interaction adjustment: After the task enters "Waiting for archive confirmation", the archive button is no longer displayed in the hover area on the right.
       Otherwise, if an item appears in "Pending Confirmation Status" and "Archiveable Operation" at the same time, the visual focus will fight with each other. */
    <div className={cn("items-center gap-0.5", archiveActionVisibilityClassName)}>
      {isArchiveConfirming ? (
        <ControlHintTooltip title={archiveLabel} side="top" align="center">
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onMouseDown={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
            onClick={handleArchive}
            data-testid={testId(TID_TASK_ARCHIVE, task.taskId)}
            // Bugfix: The archive confirmation state is a state that explicitly waits for user decision-making, and the destructive button must be continuously displayed.
            className={cn("shrink-0 border-destructive/20 px-2", archiveActionVisibilityClassName)}
            aria-label={archiveLabel}
          >
            <span>{intl.formatMessage({ id: "common.confirm" })}</span>
          </Button>
        </ControlHintTooltip>
      ) : (
        // The common archive state reuses the hover background, size and prompt of the shared action.
        <TaskRowActionButton
          label={archiveLabel}
          onClick={handleArchive}
          showTooltip
          {...(archiveDisabledReason ? { disabledReason: archiveDisabledReason } : {})}
          testId={testId(TID_TASK_ARCHIVE, task.taskId)}
        >
          {isRemoteTask ? (
            // When local and remote tasks are mixed, the unified archive icon cannot indicate which SQLite the operation will fall on.
            // Remote tasks use cloud semantic icons to prevent users from mistaking remote archives for local archives.
            <CloudUpload className="h-3.5 w-3.5" />
          ) : (
            <Archive className="h-3.5 w-3.5" />
          )}
        </TaskRowActionButton>
      )}
    </div>
  ) : null;
  // Reason: Pinned tasks often span projects, and a separate entrance must be kept for viewing files; shared actions are reused to avoid clicking to select tasks.
  const fileTreeActionNode =
    onOpenFileTree &&
    !workspaceActionsDisabled &&
    !hasPendingInteraction &&
    (shouldMountWorkspaceTaskActions || isMobileActive) ? (
      <TaskRowActionButton
        label={intl.formatMessage({ id: "git.action.showTree" })}
        showTooltip
        testId={`task-files-${task.taskId}`}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          void runUserActionAsync({
            input: { featureId: "workbench.file", action: "open_tree", trigger: "button" },
            operation: async () => onOpenFileTree?.(),
            completed: { resultSource: "local_commit" },
            failureStage: "file_tree_open",
          }).catch((cause) => {
            logger.error("[task-list] Failed to view files", cause);
            toast(String(cause));
          });
        }}
      >
        <ListTree className="size-3.5" />
      </TaskRowActionButton>
    ) : null;
  const taskActionGroupNode =
    fileTreeActionNode || archiveActionNode ? (
      <span data-task-row-actions="true" className="flex shrink-0 items-center gap-0.5">
        {fileTreeActionNode}
        {archiveActionNode}
      </span>
    ) : null;
  const pinActionButton = (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      disabled={workspaceActionsDisabled}
      onMouseDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onClick={handleTogglePin}
      className="inline-flex size-4 min-w-0 rounded-sm p-0 text-foreground-subtle !bg-transparent hover:text-foreground"
      aria-label={intl.formatMessage({
        id: isPinned ? "taskList.unpin" : "taskList.pin",
      })}
    >
      <Pin className="size-4" />
    </Button>
  );
  // hover:none only makes the task actions on the right permanent; if it is also used to take over the leading slot,
  // The error, unread, and loading statuses on the touch screen will be permanently replaced by Pins.
  const shouldRenderPinAction =
    showPinAction && (showPinnedState || shouldSuppressWorkspaceTaskMetadata);
  const taskRow = (
    <li
      ref={itemRef}
      data-testid={testId(TID_TASK_ITEM, task.taskId)}
      data-task-item-key={taskItemKey}
      data-mobile-active-task={isMobileActive ? "true" : undefined}
      data-archive-confirming-task-id={isArchiveConfirming ? task.taskId : undefined}
      onClick={handleRowClick}
      onDoubleClick={handleRowDoubleClick}
      onContextMenu={handleContextMenu}
      draggable={canDragToWorkbench}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onMouseEnter={hoverEnabled ? handleMouseEnter : undefined}
      onMouseLeave={hoverEnabled ? handleMouseLeave : undefined}
      onFocusCapture={hoverEnabled ? () => setFocusActionsVisible(true) : undefined}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setFocusActionsVisible(false);
        }
      }}
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) {
          return;
        }
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          handleSelect();
        }
      }}
      className={cn(
        "group/task-item flex cursor-pointer gap-2 rounded-lg pl-2.5 pr-1 py-1 transition-[background-color,border-color,box-shadow]",
        // When the default line is 32px, the entire row of the front slot is centered; after the workflow running line is grown, the row body is a vertical column of two rows, and the slot is changed to align with the first row.
        variant === "timeline"
          ? "items-start py-1.5"
          : hasWorkflowRunLines
            ? "items-start"
            : "items-center",
        isActive ? "bg-selected" : hoverEnabled && "hover:bg-surface-hover",
      )}
    >
      {/* Bugfix: Previously, the task list relied on divide-y to draw dividing lines, and obvious black lines would appear above and below each item in the dark side column.
              It visually looks like it is sandwiched by two borders. Here it is changed to "leave the list blank + item has its own rounded corners".
              Let the hover/active hierarchy be assumed by the card background and no longer rely on dividers. */}

      <div
        className={cn(
          "relative flex size-4 shrink-0 items-center justify-center",
          // When the row body is a vertical column (title row + running row), the front slot is aligned with the first row instead of the entire row: the default is 24px, the first row is centered = 4px is left above.
          variant === "timeline" ? "mt-0.5" : hasWorkflowRunLines ? "mt-1" : undefined,
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "flex size-4 items-center justify-center transition-opacity",
            // SVG's own rotation recalculates styles frame by frame; existing HTML slots are combined into the rotation, preserving icon and state semantics.
            leadingIndicator === "loading" && "animate-spin",
            shouldRenderPinAction && "hidden",
            isMobileActive && "invisible",
          )}
        >
          {/* Stateless only retains the alignment slot and does not display the empty placeholder dot. */}
          {leadingIndicator === "error" ? (
            <span data-error-indicator="true" className="h-1.5 w-1.5 rounded-full bg-destructive" />
          ) : leadingIndicator === "unread" ? (
            <span data-unread-indicator="true" className="size-[7px] rounded-full bg-icon-blue" />
          ) : leadingIndicator === "loading" ? (
            <LoaderCircle className="size-4 text-foreground-subtle" />
          ) : null}
        </span>
        {shouldRenderPinAction ? (
          <ControlHintTooltip
            title={
              workspaceActionsDisabledReason ??
              intl.formatMessage({
                id: isPinned ? "taskList.unpin" : "taskList.pin",
              })
            }
            side="top"
            align="center"
          >
            {pinActionButton}
          </ControlHintTooltip>
        ) : null}
      </div>

      {variant === "timeline" ? (
        <div className="relative flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex min-w-0 items-center gap-1.5">
            {isMobileActive && !shouldSuppressWorkspaceTaskMetadata ? (
              <ControlHintTooltip
                title={intl.formatMessage({ id: "taskList.mobileActive" })}
                side="right"
                align="center"
                triggerClassName="absolute -left-6 top-2 z-10 -translate-y-1/2"
              >
                <span
                  data-mobile-active-task="true"
                  className="inline-flex size-4 items-center justify-center rounded-sm text-success"
                  aria-label={intl.formatMessage({
                    id: "taskList.mobileActive",
                  })}
                >
                  <Smartphone className="size-3.5" />
                </span>
              </ControlHintTooltip>
            ) : null}
            {remoteConnectionBadge}
            <TaskTitleOverflowText
              className="text-ui-base text-foreground"
              title={taskTitleWithChanges}
            >
              {/* Bugfix: If truncate is used before the task title, an ellipsis will be displayed at the end of the long title;
                      Here, it is uniformly changed to fade on the right side to avoid two truncation semantics in the same side column. */}
              {taskTitle}
            </TaskTitleOverflowText>
            {task.pendingInteraction ? (
              <TaskInteractionBadge
                interaction={task.pendingInteraction}
                formatMessage={(id) => intl.formatMessage({ id })}
                onSnoozeCountdown={snoozeInteractionAutoResolution}
              />
            ) : taskAttentionDisplay ? (
              <Badge className="h-5 shrink-0 border-transparent bg-success/14 px-2 text-ui-base font-medium text-success dark:bg-success/18">
                {taskAttentionDisplay}
              </Badge>
            ) : null}
          </div>
          <div className="flex min-w-0 items-center justify-between gap-2 text-ui-base text-foreground-subtle h-6">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate" data-task-workspace-label="true">
                {worktreeLabel ?? workspaceLabel}
              </span>
              {taskSourceLabel ? (
                <>
                  <span aria-hidden="true" className="text-foreground-subtlest">
                    ·
                  </span>
                  <RemoteTaskDeviceLabel task={task} className="truncate" />
                </>
              ) : null}
            </div>
            <div className="ml-auto flex shrink-0 items-center justify-end gap-1.5">
              {!hasPendingInteraction ? (
                <span
                  data-task-row-metadata="true"
                  className={cn(
                    "flex items-center gap-1.5",
                    isArchiveConfirming || shouldSuppressWorkspaceTaskMetadata
                      ? "hidden"
                      : undefined,
                  )}
                >
                  {changeSummaryNode}
                  {changeSummaryNode ? (
                    <span aria-hidden="true" className="shrink-0 text-foreground-subtlest">
                      ·
                    </span>
                  ) : null}
                  {isTaskCron ? (
                    // Bugfix: The scheduled task icon cannot occupy the status slot on the left; unread, running, and top hover will all take over there.
                    // Place it in front of the time, in the same column as other meta-information, and will not be lost when the status changes.
                    <Clock
                      data-cron-task-icon="true"
                      aria-label={intl.formatMessage({
                        id: "taskList.cronTaskLabel",
                      })}
                      className="size-3.5 shrink-0"
                    />
                  ) : isTaskOffPeak ? (
                    <Moon
                      data-off-peak-task-icon="true"
                      aria-label={intl.formatMessage({
                        id: "taskList.offPeakTaskLabel",
                      })}
                      className="size-3.5 shrink-0"
                    />
                  ) : null}
                  {worktreeIcon}
                  <span className="mr-1">{taskTimeLabel}</span>
                </span>
              ) : null}
              {taskActionGroupNode}
            </div>
          </div>
          {workflowRunLinesNode}
        </div>
      ) : (
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex min-w-0 items-center gap-2">
            <div className="relative min-w-0 flex h-6 flex-1 flex-wrap items-center gap-1.5">
              {isMobileActive && !shouldSuppressWorkspaceTaskMetadata ? (
                <ControlHintTooltip
                  title={intl.formatMessage({ id: "taskList.mobileActive" })}
                  side="right"
                  align="center"
                  triggerClassName="absolute -left-6 top-1/2 z-10 -translate-y-1/2"
                >
                  <span
                    data-mobile-active-task="true"
                    className="inline-flex size-4 items-center justify-center rounded-sm text-success"
                    aria-label={intl.formatMessage({
                      id: "taskList.mobileActive",
                    })}
                  >
                    {/* Bugfix: mobileViewState can already tell the desktop what task the mobile phone is viewing.
                        However, the list has not been consumed in this state, and users will mistakenly think that only the desktop is operating. The previous version used the icon as a flex child before the title.
                        will push the current row title to the right, causing the upper and lower task titles to be misaligned; here it is changed to absolute positioning to the original leading slot.
                        The title text still starts from the original position; at the same time, the mobile phone mark is hidden when hovering, and the original top button is returned to the user. */}
                    <Smartphone className="size-3.5" />
                  </span>
                </ControlHintTooltip>
              ) : null}
              {/* The default row shares the remote disconnection projection with the timeline, and the multi-row layout of the workflow does not change the connection status. */}
              {remoteConnectionBadge}
              <TaskTitleOverflowText
                className="text-ui-base text-foreground"
                title={taskTitleWithChanges}
              >
                {/* Bugfix: By default, workspace task item and timeline item share the title overflow rule;
                        Use mask fade instead of ellipsis, consistent with grouped task row. */}
                {taskTitle}
              </TaskTitleOverflowText>
              {changeSummaryNode ? (
                <span
                  className={cn(
                    isArchiveConfirming || shouldSuppressWorkspaceTaskMetadata
                      ? "hidden"
                      : undefined,
                  )}
                >
                  {changeSummaryNode}
                </span>
              ) : null}
              {task.pendingInteraction ? (
                <TaskInteractionBadge
                  interaction={task.pendingInteraction}
                  formatMessage={(id) => intl.formatMessage({ id })}
                  onSnoozeCountdown={snoozeInteractionAutoResolution}
                />
              ) : taskAttentionDisplay ? (
                <Badge className="h-5 shrink-0 border-transparent bg-success/14 px-2 text-ui-sm font-medium text-success dark:bg-success/18">
                  {taskAttentionDisplay}
                </Badge>
              ) : null}
            </div>

            {!hasPendingInteraction ? (
              // The interactive capsule already occupies the right status bit; continuing to display the relative time will squeeze the title side by side with "Waiting for confirmation".
              <span
                data-task-row-metadata="true"
                className={cn(
                  "mr-0.5 flex shrink-0 items-center gap-1 text-ui-sm text-foreground-subtle",
                  isArchiveConfirming || shouldSuppressWorkspaceTaskMetadata ? "hidden" : undefined,
                )}
              >
                {isTaskCron ? (
                  // The scheduled task icon belongs to the time meta-information, not the left status bit; otherwise unread/loading will push the icon away.
                  <Clock
                    data-cron-task-icon="true"
                    aria-label={intl.formatMessage({
                      id: "taskList.cronTaskLabel",
                    })}
                    className="size-3.5 shrink-0"
                  />
                ) : isTaskOffPeak ? (
                  <Moon
                    data-off-peak-task-icon="true"
                    aria-label={intl.formatMessage({ id: "taskList.offPeakTaskLabel" })}
                    className="size-3.5 shrink-0"
                  />
                ) : null}
                {worktreeIcon}
                {taskTimeLabel}
              </span>
            ) : null}

            {taskActionGroupNode}
          </div>
          {workflowRunLinesNode}
        </div>
      )}
    </li>
  );
  // The hover card is only mounted under desktop hover semantics; mobile remote control/Web remote keeps clicking to directly open the session.
  return hoverEnabled ? (
    <TaskRowIdentityHoverCard
      task={task}
      workspaceLabel={workspaceLabel}
      remoteSessionId={remoteSessionId}
    >
      {taskRow}
    </TaskRowIdentityHoverCard>
  ) : (
    taskRow
  );
}, areTaskListItemPropsEqual);

MemoTaskItem.displayName = "MemoTaskItem";

export function TaskListItemContextMenuContent({
  organizationActions,
  workspacePath,
  remoteSessionId,
  task,
  isPinned,
  isArchived = false,
  intl,
  onTogglePinTask,
  onStartRenameTask,
  onArchiveTask,
  onMarkTaskAsUnread,
  disableTaskActions = false,
  disabledReason,
}: {
  organizationActions?: React.ReactNode;
  workspacePath: string;
  remoteSessionId?: string;
  task: PixCodeTaskMeta;
  isPinned: boolean;
  isArchived?: boolean;
  intl: TaskListItemIntl;
  onTogglePinTask: (taskId: string, pinned: boolean) => void;
  onStartRenameTask: (taskId: string, currentTitle: string) => void;
  onArchiveTask: (taskId: string) => void;
  onMarkTaskAsUnread: (taskId: string) => void;
  disableTaskActions?: boolean;
  disabledReason?: string;
}) {
  const workspaceActionsDisabled = useOptionalTabStore(
    (state) =>
      disableTaskActions || isWorkspaceReadOnly(state, task.workspacePath, task.workspaceIdentity),
  );
  const archiveDisabledReason =
    !isArchived && isTaskListRowRunning(task)
      ? intl.formatMessage({ id: "taskList.archiveBlockedWhileRunning" })
      : undefined;
  const workspaceActionsDisabledReason = workspaceActionsDisabled
    ? (disabledReason ?? intl.formatMessage({ id: "workspaceSidebar.unavailableLocalDirectory" }))
    : undefined;
  const openFeedbackSubmit = useFeedbackStore((state) => state.openSubmit);
  const {
    taskSessionFile,
    taskNativeSessionLogFile,
    providerConfigFile,
    fileManagerLabel,
    handleCopyText,
    handleOpenTaskPathInFileManager,
    handleOpenProviderConfig,
  } = useTaskListItemContextActions({
    workspacePath,
    remoteSessionId,
    workspaceIdentity: task.workspaceIdentity,
    taskId: task.taskId,
    provider: task.provider,
    intl,
    // The row-level menu has been converged into a list-level singleton, and this component is only mounted when the menu is actually opened.
    // Therefore path detection and provider configuration detection can be run directly with the open state, avoiding subscription and calculation for each idle row.
    loadTaskPaths: true,
    loadProviderConfig: true,
  });
  const taskTitle =
    task.title ||
    intl.formatMessage({
      id: task.forkedFromTaskId ? "taskList.forkedUntitled" : "taskList.untitled",
    });

  const handleOpenTaskFeedback = useCallback(async () => {
    // The task right-click menu could only copy the log/path before, and the task context was missing when giving feedback.
    // The feedback center draft is reused here, and only the desensitized task clues are pre-filled, and the attachments are actively selected by the user.
    openFeedbackSubmit({
      title: intl
        .formatMessage(
          { id: "feedback.submit.template.section.taskFeedbackTitle" },
          { title: taskTitle },
        )
        .slice(0, 80),
      type: "bug",
      module: "Agent任务执行失败",
      severity: "P2-中",
      includeLogs: true,
      description: buildTaskFeedbackDescription({
        taskTitle,
        taskId: task.taskId,
        workspacePath,
        taskSessionPath: taskSessionFile.path,
        taskLogPath: taskNativeSessionLogFile.path,
        formatMessage: (id: string, values?: Record<string, string>) =>
          intl.formatMessage({ id }, values),
      }),
      screenshots: [],
    });
    toast(intl.formatMessage({ id: "taskList.feedbackOpened" }));
  }, [
    intl,
    openFeedbackSubmit,
    task.taskId,
    taskNativeSessionLogFile.path,
    taskSessionFile.path,
    taskTitle,
    workspacePath,
  ]);

  return (
    <TaskListItemContextMenu
      organizationActions={organizationActions}
      intl={intl}
      isPinned={isPinned}
      isArchived={isArchived}
      fileManagerLabel={fileManagerLabel}
      taskSessionFile={taskSessionFile}
      activeSessionId={task.taskId}
      taskNativeSessionLogFile={taskNativeSessionLogFile}
      providerConfigFile={providerConfigFile}
      disableTaskActions={workspaceActionsDisabled}
      disabledReason={workspaceActionsDisabledReason}
      archiveDisabledReason={archiveDisabledReason}
      onTogglePinTask={() => {
        onTogglePinTask(task.taskId, !isPinned);
      }}
      onStartRenameTask={() => {
        onStartRenameTask(task.taskId, task.title);
      }}
      onArchiveTask={() => {
        onArchiveTask(task.taskId);
      }}
      onMarkTaskAsUnread={() => {
        onMarkTaskAsUnread(task.taskId);
      }}
      onOpenTaskFeedback={() => {
        void handleOpenTaskFeedback();
      }}
      onOpenTaskPathInFileManager={() => {
        void handleOpenTaskPathInFileManager();
      }}
      onCopyWorkspacePath={() => {
        void handleCopyText(intl.formatMessage({ id: "appHeader.copyPath" }), workspacePath);
      }}
      onCopyTaskPath={() => {
        void handleCopyText(
          intl.formatMessage({ id: "appHeader.copyTaskPath" }),
          taskSessionFile.path,
        );
      }}
      onCopyTaskLogPath={() => {
        void handleCopyText(
          intl.formatMessage({ id: "appHeader.copyLogPath" }),
          taskNativeSessionLogFile.path,
        );
      }}
      onCopySessionId={() => {
        void handleCopyText(intl.formatMessage({ id: "appHeader.copySessionId" }), task.taskId);
      }}
      onViewModelTrajectory={() => {
        // Pass the "open track" request to the sidebar controller (useAppPanels) of the corresponding workspace through the singleton store.
        useModelTrajectoryStore.getState().requestOpen({
          taskId: task.taskId,
          workspaceKey: task.workspaceIdentity?.trim() || workspacePath,
          title: taskTitle,
        });
      }}
      onOpenProviderConfig={() => {
        void handleOpenProviderConfig();
      }}
    />
  );
}
