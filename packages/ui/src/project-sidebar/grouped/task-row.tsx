import { TID_TASK_ITEM, TID_TASK_ROW_WORKTREE_ICON, testId } from "@pixcode/shared/test-ids";
import type { ProjectTask as PixCodeTaskMeta } from "@/project-sidebar/contract.js";
import { memo, useContext, useState } from "react";
import type { KeyboardEvent, MouseEvent } from "react";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import type { UniqueIdentifier } from "@dnd-kit/core";
import { isCronTask, isOffPeakTask } from "@pixcode/shared";
import { ArrowUpToLine, Clock, GitBranch, ListTree, LoaderCircle, Moon, X } from "lucide-react";
import { formatWorktreeLabel } from "@/managed-worktrees/index.js";
import { cn } from "@/components/lib/utils.js";
import { Badge } from "@/components/ui/badge.js";
import { toast } from "@/components/ui/toast.js";
import { ContextMenu, ContextMenuTrigger } from "@/components/ui/context-menu.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import {
  deriveTaskLeadingIndicator,
  formatTaskRelativeTime,
  isTaskRowRenameBlockedTarget,
} from "@/lib/taskListItemPresentation.js";
import { buildTaskWorkspaceKey } from "@/lib/taskQueryCache.js";
import { buildTaskFeedbackDescription } from "@/lib/taskFeedbackDraft.js";
import { useTaskListItemContextActions } from "@/useTaskListItemContextActions.js";
import { useFeedbackStore } from "@/feedback/feedbackStore.js";
import {
  getTaskListAttention,
  getTaskListRowActivity,
  isTaskListRowRunning,
} from "@/v4/taskListRowActivity.js";
import { GroupedTaskContextMenuContent } from "@/project-sidebar/grouped/task-context-menu-content.js";
import { ProjectTaskListContext } from "@/project-sidebar/ProjectTaskListContext.js";
import { TaskRowActionButton } from "@/workspace-grouped-tasks/task-row-action-button.js";
import { TaskInteractionBadge } from "@/TaskInteractionBadge.js";
import { TaskRowIdentityHoverCard } from "@/task-row-hover/index.js";
import {
  TASK_GROUP_ROW_CLASS,
  TASK_GROUP_ROW_LINE_CLASS,
  type TaskGroupMenuItem,
} from "@/project-sidebar/grouped/types.js";
import { TaskWorkflowRunLines } from "@/components/workflow-run-line/TaskWorkflowRunLines.js";
import { useTaskInteractionAutoResolutionSnooze } from "@/hooks/useTaskInteractionAutoResolutionSnooze.js";
import { useOptionalTabStore } from "@/store/TabStoreProvider.js";
import { isWorkspaceReadOnly } from "@/store/tabStore.js";
import { TaskTitleOverflowText } from "@/components/TaskTitleOverflowText.js";

interface GroupedTaskRowProps {
  task: PixCodeTaskMeta;
  currentGroupId?: string;
  groups: TaskGroupMenuItem[];
  remoteSessionId?: string;
  isActive: boolean;
  isMobileActive: boolean;
  workspaceLabel: string;
  onSelectTask: (workspacePath: string, taskId: string, workspaceIdentity?: string) => void;
  onCloseTask: (task: PixCodeTaskMeta) => void;
  onOpenFileTree?: (task: PixCodeTaskMeta) => void;
  onMoveTaskToGroup: (task: PixCodeTaskMeta, groupId: string | null) => void;
  onMoveTaskToTop: (task: PixCodeTaskMeta) => void;
  onStartRenameTask: (task: PixCodeTaskMeta) => void;
  onArchiveTask: (task: PixCodeTaskMeta) => void;
  onMarkTaskAsUnread: (task: PixCodeTaskMeta) => void;
  dragId?: UniqueIdentifier;
  dragging?: boolean;
  dragOverlay?: boolean;
  tooltipsDisabled?: boolean;
}

function useGroupedTaskRowDisplay({
  task,
  remoteSessionId,
  isActive,
  onOpenFileTree,
  dragOverlay,
}: Pick<
  GroupedTaskRowProps,
  "task" | "remoteSessionId" | "isActive" | "onOpenFileTree" | "dragOverlay"
>) {
  const { intl } = usePixCodeIntl();
  const presentation = useContext(ProjectTaskListContext);
  const workspaceActionsDisabled = useOptionalTabStore((state) =>
    isWorkspaceReadOnly(state, task.workspacePath, task.workspaceIdentity),
  );
  const workspaceActionsDisabledReason = workspaceActionsDisabled
    ? intl.formatMessage({ id: "workspaceSidebar.unavailableLocalDirectory" })
    : undefined;
  const snoozeInteractionAutoResolution = useTaskInteractionAutoResolutionSnooze({
    workspacePath: task.workspacePath,
    ...(task.workspaceIdentity ? { workspaceIdentity: task.workspaceIdentity } : {}),
    ...(remoteSessionId ? { remoteSessionId } : {}),
    sessionId: task.taskId,
  });
  const workspaceKey = buildTaskWorkspaceKey(task.workspacePath, task.workspaceIdentity);
  const taskActivity = getTaskListRowActivity(task);
  const taskAttention = getTaskListAttention(task);
  // The interaction capsule is the current highest priority right-hand state; whether from the sessions-index summary or
  // activity attention, should no longer display relative times side by side and squeeze task titles.
  const hasPendingInteraction = Boolean(task.pendingInteraction) || taskAttention !== null;
  // Bugfix: Opening the file tree when the remote session is not ready will definitely be rejected by the resolver, so do not expose it
  // Invalid action; the local task does not require remoteSessionId, and the entry is still available.
  const canOpenFileTree =
    Boolean(onOpenFileTree) && (!task.workspaceIdentity?.trim() || Boolean(remoteSessionId));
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
  const leadingIndicator = deriveTaskLeadingIndicator(task, taskActivity);
  const taskTitle =
    task.title ||
    intl.formatMessage({
      id: task.forkedFromTaskId ? "taskList.forkedUntitled" : "taskList.untitled",
    });
  const taskTimeLabel = formatTaskRelativeTime(task.updatedAt, intl);
  const isTaskCron = isCronTask(task);
  // Moon identity is changed to persistent meta tag judgment; off-peak store reverse check will be lost after the task is deleted
  // Session traceability, and let each row carry an additional global store subscription.
  const isTaskOffPeak = isOffPeakTask(task);
  // worktree identifies the worktree root directory for read-only tasks (tasks-index worktree_root, docs/git/worktree.md §3.7).
  const worktreeLabel = formatWorktreeLabel(intl, task.worktreeRoot);
  const statusDotClassName =
    leadingIndicator === "error"
      ? "bg-destructive"
      : leadingIndicator === "unread"
        ? // Bugfix: The unread points of the grouped task need to share the sky color with the ordinary task list to prevent the brand color from drifting under different themes.
          "bg-sky-500 dark:bg-sky-400"
        : null;
  const canShowHoverActions = !dragOverlay;
  // Workflow running line: the grouping line is also long under the title;
  // The drag overlay is purely for display and does not involve confirmation side effects or click entry.
  const workflowRunLinesNode =
    taskActivity?.workflowActivity && !dragOverlay ? (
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

  return {
    intl,
    presentation,
    workspaceActionsDisabled,
    workspaceActionsDisabledReason,
    snoozeInteractionAutoResolution,
    workspaceKey,
    taskActivity,
    hasPendingInteraction,
    canOpenFileTree,
    taskAttentionDisplay,
    leadingIndicator,
    taskTitle,
    taskTimeLabel,
    isTaskCron,
    isTaskOffPeak,
    worktreeLabel,
    statusDotClassName,
    canShowHoverActions,
    workflowRunLinesNode,
  };
}

function GroupedTaskRowOverlay(props: GroupedTaskRowProps) {
  const { task, isActive, dragging } = props;
  const {
    intl,
    hasPendingInteraction,
    taskAttentionDisplay,
    leadingIndicator,
    taskTitle,
    taskTimeLabel,
    isTaskCron,
    isTaskOffPeak,
    statusDotClassName,
  } = useGroupedTaskRowDisplay(props);

  return (
    <div
      role={undefined}
      tabIndex={undefined}
      data-mobile-active-task={undefined}
      className={cn(
        "group/task-row",
        TASK_GROUP_ROW_CLASS,
        "pointer-events-none cursor-grabbing border border-border bg-background shadow-lg opacity-100",
        isActive ? "bg-selected" : false,
        dragging && "opacity-0",
      )}
    >
      <span className={TASK_GROUP_ROW_LINE_CLASS}>
        <TaskTitleOverflowText as="span" className="text-foreground" title={undefined}>
          {/* Bugfix: Do not display the ellipsis when the title of grouped task exceeds the limit. Fading on the right side can preserve the continuity of the title and avoid being crowded with the state meta information on the right side. */}
          {taskTitle}
        </TaskTitleOverflowText>
        <span className="ml-auto flex shrink-0 items-center gap-1.5 text-ui-sm text-foreground-subtle">
          {task.pendingInteraction ? (
            <TaskInteractionBadge
              interaction={task.pendingInteraction}
              formatMessage={(id) => intl.formatMessage({ id })}
              onSnoozeCountdown={undefined}
            />
          ) : taskAttentionDisplay ? (
            <Badge className="h-5 border-transparent bg-success/14 px-2 text-ui-base font-medium text-success dark:bg-success/18">
              {taskAttentionDisplay}
            </Badge>
          ) : null}
          <span className="flex shrink-0 items-center gap-1">
            {leadingIndicator === "loading" ? (
              <LoaderCircle className="size-3.5 animate-spin text-foreground-subtle" />
            ) : statusDotClassName ? (
              <span aria-hidden="true" className="flex size-4 shrink-0 items-center justify-center">
                <span className={cn("size-1.5 rounded-full", statusDotClassName)} />
              </span>
            ) : null}
            {!hasPendingInteraction && isTaskCron ? (
              // Drag overlay also reuses grouped row meta-information; clock is placed in front of the time and cannot be mutually exclusive with unread points.
              <Clock
                data-cron-task-icon="true"
                aria-label={intl.formatMessage({ id: "taskList.cronTaskLabel" })}
                className="size-3.5 shrink-0"
              />
            ) : !hasPendingInteraction && isTaskOffPeak ? (
              <Moon
                data-off-peak-task-icon="true"
                aria-label={intl.formatMessage({ id: "taskList.offPeakTaskLabel" })}
                className="size-3.5 shrink-0"
              />
            ) : null}
            {!hasPendingInteraction ? <span className="mr-1">{taskTimeLabel}</span> : null}
          </span>
        </span>
      </span>
    </div>
  );
}

function GroupedTaskRowInteractive(props: GroupedTaskRowProps) {
  const {
    task,
    currentGroupId,
    groups,
    remoteSessionId,
    isActive,
    isMobileActive,
    workspaceLabel,
    onSelectTask,
    onCloseTask,
    onOpenFileTree,
    onMoveTaskToGroup,
    onMoveTaskToTop,
    onStartRenameTask,
    onArchiveTask,
    onMarkTaskAsUnread,
    dragId,
    dragging,
    dragOverlay,
    tooltipsDisabled,
  } = props;
  const {
    intl,
    presentation,
    workspaceActionsDisabled,
    workspaceActionsDisabledReason,
    snoozeInteractionAutoResolution,
    workspaceKey,
    hasPendingInteraction,
    canOpenFileTree,
    taskAttentionDisplay,
    leadingIndicator,
    taskTitle,
    taskTimeLabel,
    isTaskCron,
    isTaskOffPeak,
    worktreeLabel,
    statusDotClassName,
    workflowRunLinesNode,
  } = useGroupedTaskRowDisplay(props);

  const [contextMenuOpen, setContextMenuOpen] = useState(false);
  const [taskRowHovered, setTaskRowHovered] = useState(false);
  const [taskRowFocusWithin, setTaskRowFocusWithin] = useState(false);
  const [isHoverNone] = useState(
    () =>
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(hover: none)").matches,
  );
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
    workspacePath: task.workspacePath,
    remoteSessionId,
    workspaceIdentity: task.workspaceIdentity,
    taskId: task.taskId,
    provider: task.provider,
    intl,
    loadTaskPaths: contextMenuOpen,
    loadProviderConfig: contextMenuOpen,
  });
  const handleSelect = () => {
    onSelectTask(task.workspacePath, task.taskId, task.workspaceIdentity);
  };
  const handleRowClick = (event: MouseEvent<HTMLDivElement>) => {
    // The second click of the double-click is handed over to the renaming of onDoubleClick to avoid repeatedly opening tasks or repeatedly establishing remote connections.
    if (event.detail > 1) return;
    handleSelect();
  };
  const handleRowDoubleClick = (event: MouseEvent<HTMLDivElement>) => {
    if (workspaceActionsDisabled || dragging || contextMenuOpen) return;
    if (isHoverNone || event.defaultPrevented) return;
    if (isTaskRowRenameBlockedTarget(event.target)) return;
    onStartRenameTask(task);
  };
  // Archive when closed; archiving does not stop agent turn, and the newly created browser tab after archiving during running is nowhere to be seen and cannot be closed.
  const archiveDisabledReason = isTaskListRowRunning(task)
    ? intl.formatMessage({ id: "taskList.archiveBlockedWhileRunning" })
    : undefined;
  const handleCloseTask = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (workspaceActionsDisabled || archiveDisabledReason) {
      return;
    }
    onCloseTask(task);
  };
  const handleOpenFileTree = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (workspaceActionsDisabled) {
      return;
    }
    onOpenFileTree?.(task);
  };
  const handleMoveTaskToTop = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (workspaceActionsDisabled) {
      return;
    }
    onMoveTaskToTop(task);
  };
  const handleOpenTaskFeedback = async () => {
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
        workspacePath: task.workspacePath,
        taskSessionPath: taskSessionFile.path,
        taskLogPath: taskNativeSessionLogFile.path,
        formatMessage: (id: string, values?: Record<string, string>) =>
          intl.formatMessage({ id }, values),
      }),
      screenshots: [],
    });
    toast(intl.formatMessage({ id: "taskList.feedbackOpened" }));
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) {
      return;
    }
    if (event.key !== "Enter" && event.key !== " ") {
      return;
    }
    event.preventDefault();
    handleSelect();
  };
  const dragDisabled = workspaceActionsDisabled || !dragId || contextMenuOpen || dragOverlay;
  const draggable = useDraggable({
    id: dragId ?? `disabled:${workspaceKey}:${task.taskId}`,
    disabled: dragDisabled,
    data: { type: "grouped-task", taskKey: dragId },
  });
  const droppable = useDroppable({
    id: dragId ?? `disabled-drop:${workspaceKey}:${task.taskId}`,
    disabled: workspaceActionsDisabled || !dragId || dragOverlay,
    data: { type: "grouped-task", taskKey: dragId },
  });

  const setTaskRowRef = (element: HTMLDivElement | null) => {
    draggable.setNodeRef(element);
    droppable.setNodeRef(element);
  };
  const groupedTaskDomKey = typeof dragId === "string" ? encodeURIComponent(dragId) : undefined;
  // Reason for the bug: CSS hidden → flex will cause the action trigger to obtain the layout size only when the pointer arrives.
  // Tooltip Portal may be drawn first with unpositioned coordinates. Change to interactive state to determine whether the action is mounted.
  // At the same time, the entrance to the keyboard, touch device and mobile phone remote control active task is retained.
  const shouldMountHoverActions =
    !task.pendingInteraction &&
    (taskRowHovered || taskRowFocusWithin || isHoverNone || isMobileActive);
  // The touch screen side isHoverNone is only responsible for resident actions; time, status points and cron/off-peak meta information
  // It should still be retained and only give way during real hover / focus interactions to avoid permanent loss of task status on the mobile phone.
  const shouldSuppressTaskMetadata = taskRowHovered || taskRowFocusWithin;

  const interactiveTaskRow = (
    <div
      ref={setTaskRowRef}
      {...draggable.attributes}
      {...draggable.listeners}
      role="button"
      tabIndex={0}
      onClick={handleRowClick}
      onDoubleClick={handleRowDoubleClick}
      onKeyDown={handleKeyDown}
      onMouseEnter={() => setTaskRowHovered(true)}
      onMouseLeave={() => setTaskRowHovered(false)}
      onFocusCapture={() => setTaskRowFocusWithin(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setTaskRowFocusWithin(false);
        }
      }}
      data-grouped-task-key={groupedTaskDomKey}
      data-testid={testId(TID_TASK_ITEM, task.taskId)}
      data-task-item-key={groupedTaskDomKey}
      data-mobile-active-task={isMobileActive ? "true" : undefined}
      className={cn(
        "group/task-row",
        TASK_GROUP_ROW_CLASS,
        "cursor-pointer",
        isActive ? "bg-selected" : "hover:bg-surface-hover",
        dragging && "opacity-0",
      )}
    >
      <span className={TASK_GROUP_ROW_LINE_CLASS}>
        <TaskTitleOverflowText as="span" className="text-foreground" title={taskTitle}>
          {/* Bugfix: Do not display the ellipsis when the title of grouped task exceeds the limit. Fading on the right side can preserve the continuity of the title and avoid being crowded with the state meta information on the right side. */}
          {taskTitle}
        </TaskTitleOverflowText>
        <span className="ml-auto flex shrink-0 items-center gap-1.5 text-ui-sm text-foreground-subtle">
          {task.pendingInteraction ? (
            <TaskInteractionBadge
              interaction={task.pendingInteraction}
              formatMessage={(id) => intl.formatMessage({ id })}
              onSnoozeCountdown={snoozeInteractionAutoResolution}
            />
          ) : taskAttentionDisplay && !shouldSuppressTaskMetadata ? (
            <Badge className="h-5 border-transparent bg-success/14 px-2 text-ui-base font-medium text-success dark:bg-success/18">
              {taskAttentionDisplay}
            </Badge>
          ) : null}
          {!shouldSuppressTaskMetadata ? (
            <span className="flex shrink-0 items-center gap-1">
              {leadingIndicator === "loading" ? (
                <LoaderCircle className="size-3.5 animate-spin text-foreground-subtle" />
              ) : statusDotClassName ? (
                <span
                  aria-hidden="true"
                  className="flex size-4 shrink-0 items-center justify-center"
                >
                  <span className={cn("size-1.5 rounded-full", statusDotClassName)} />
                </span>
              ) : null}
              {!hasPendingInteraction && isTaskCron ? (
                // The interactive grouped row was missing the rendering clock before, causing the scheduled tasks in the Projects group to have no icon.
                // This is placed in front of the time just like the ordinary task list, and is no longer pushed out by the unread/running status.
                <Clock
                  data-cron-task-icon="true"
                  aria-label={intl.formatMessage({ id: "taskList.cronTaskLabel" })}
                  className="size-3.5 shrink-0"
                />
              ) : !hasPendingInteraction && isTaskOffPeak ? (
                <Moon
                  data-off-peak-task-icon="true"
                  aria-label={intl.formatMessage({ id: "taskList.offPeakTaskLabel" })}
                  className="size-3.5 shrink-0"
                />
              ) : null}
              {!hasPendingInteraction && worktreeLabel ? (
                <GitBranch
                  data-testid={TID_TASK_ROW_WORKTREE_ICON}
                  aria-label={intl.formatMessage({ id: "taskList.managedWorktreeLabel" })}
                  className="size-3.5 shrink-0"
                />
              ) : null}
              {!hasPendingInteraction ? <span className="mr-1">{taskTimeLabel}</span> : null}
            </span>
          ) : null}
          {shouldMountHoverActions ? (
            <span className="flex shrink-0 items-center gap-0.5">
              {canOpenFileTree ? (
                <TaskRowActionButton
                  label={intl.formatMessage({ id: "git.action.showTree" })}
                  onClick={handleOpenFileTree}
                  showTooltip
                  disabledReason={workspaceActionsDisabledReason}
                >
                  <ListTree className="size-3.5" />
                </TaskRowActionButton>
              ) : null}
              <TaskRowActionButton
                label={intl.formatMessage({ id: "taskGroup.moveToTop" })}
                onClick={handleMoveTaskToTop}
                showTooltip
                disabledReason={workspaceActionsDisabledReason}
              >
                <ArrowUpToLine className="size-3.5" />
              </TaskRowActionButton>
              <TaskRowActionButton
                label={intl.formatMessage({ id: "common.close" })}
                onClick={handleCloseTask}
                showTooltip
                disabledReason={workspaceActionsDisabledReason ?? archiveDisabledReason}
              >
                <X className="size-3.5" />
              </TaskRowActionButton>
            </span>
          ) : null}
        </span>
      </span>
      {workflowRunLinesNode}
    </div>
  );

  // Grouped row cannot use native buttons to host the entire row; there are also menu, close, file tree and other buttons in the row. The outer layer continues to use role=button to avoid nested buttons destroying the semantics of the keyboard and right-click menu.
  return (
    <ContextMenu onOpenChange={setContextMenuOpen}>
      {tooltipsDisabled ? (
        // When overlay is dragged, the real row under the pointer may still be recognized as hover by Radix, skipping the trigger to avoid the underlying row or action from popping up the floating card.
        <ContextMenuTrigger asChild>{interactiveTaskRow}</ContextMenuTrigger>
      ) : (
        <TaskRowIdentityHoverCard
          task={task}
          workspaceLabel={workspaceLabel}
          remoteSessionId={remoteSessionId}
          disabled={presentation.isWebRemoteControl}
        >
          <ContextMenuTrigger asChild>{interactiveTaskRow}</ContextMenuTrigger>
        </TaskRowIdentityHoverCard>
      )}
      {contextMenuOpen ? (
        // The right-click menu content has Radix Presence/Portal, and the resident mount will trigger a nested update loop when dragging and rearranging; the content is only mounted when the menu is open, and lazy loading with the path avoids flushing the task path RPC during the dragging process.
        <GroupedTaskContextMenuContent
          task={task}
          currentGroupId={currentGroupId}
          groups={groups}
          intl={intl}
          fileManagerLabel={fileManagerLabel}
          taskSessionFile={taskSessionFile}
          taskNativeSessionLogFile={taskNativeSessionLogFile}
          providerConfigFile={providerConfigFile}
          onMoveTaskToGroup={onMoveTaskToGroup}
          onMoveTaskToTop={onMoveTaskToTop}
          onStartRenameTask={onStartRenameTask}
          onArchiveTask={onArchiveTask}
          onMarkTaskAsUnread={onMarkTaskAsUnread}
          onOpenTaskPathInFileManager={() => void handleOpenTaskPathInFileManager()}
          onCopyText={(label, text) => void handleCopyText(label, text)}
          onOpenProviderConfig={() => void handleOpenProviderConfig()}
          onOpenTaskFeedback={() => void handleOpenTaskFeedback()}
          disabledReason={workspaceActionsDisabledReason}
          archiveDisabledReason={archiveDisabledReason}
        />
      ) : null}
    </ContextMenu>
  );
}

// Fix rules-of-hooks: Split pure display DragOverlay and interactive rows into independent components to avoid early return and skipping hooks.
function GroupedTaskRowComponent(props: GroupedTaskRowProps) {
  if (props.dragOverlay) {
    return <GroupedTaskRowOverlay {...props} />;
  }
  return <GroupedTaskRowInteractive {...props} />;
}
export const GroupedTaskRow = memo(GroupedTaskRowComponent);
