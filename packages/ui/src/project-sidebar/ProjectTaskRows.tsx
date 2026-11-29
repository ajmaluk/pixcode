import { Fragment, memo, useCallback, useContext, useMemo, useState } from "react";
import type { ProjectTask, ProjectSidebarProps } from "@/project-sidebar/contract.js";
import { TaskGroupTaskMenu } from "@/project-sidebar/TaskGroupTaskMenu.js";
import { TaskList } from "@/TaskList.js";
import { Button } from "@/components/ui/button.js";
import { useProjectTaskActions } from "@/project-sidebar/useProjectTaskActions.js";
import { ProjectTaskListContext } from "@/project-sidebar/ProjectTaskListContext.js";
import { compareProjectTaskRows } from "@/project-sidebar/view.js";
import { usePixCodeSessionStore } from "@/store/pixcodeSessionStore.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { timelineDateHeadings } from "@/project-sidebar/timelineDates.js";

const EMPTY: ProjectTask[] = [];
export const ProjectTaskRow = memo(function Row({
  task,
  onSelect,
  refresh,
  variant,
  showFiles,
  renameOnDoubleClick = true,
}: {
  task: ProjectTask;
  onSelect: ProjectSidebarProps["onSelectTask"];
  refresh(): Promise<void>;
  variant: "default" | "timeline";
  showFiles: boolean;
  renameOnDoubleClick?: boolean;
}) {
  const presentation = useContext(ProjectTaskListContext);
  const { remoteSessionId, rename, pin, archive, unread } = useProjectTaskActions(task, refresh);
  const workspaceKey = task.workspaceIdentity?.trim() || task.workspacePath;
  // Reason: Subscribing to the complete activeTaskId of each row will cause all rows in the same workspace to be updated with the selection; only the selected state of itself will be subscribed.
  const isActive = usePixCodeSessionStore(
    (state) => state.workspaces[workspaceKey]?.activeTaskId === task.taskId,
  );
  const rows = useMemo(() => [task], [task]);
  const select = useCallback(
    () =>
      onSelect(task.workspacePath, task.taskId, task.workspaceIdentity, undefined, task.unreadAt),
    [onSelect, task],
  );
  const openFiles = useCallback(
    () => presentation.onOpenTaskFiles?.(task, remoteSessionId ?? undefined),
    [presentation.onOpenTaskFiles, task, remoteSessionId],
  );
  // Reason: Inline JSX creates a new reference every time, causing the memo comparison of TaskList to fail.
  const organizationActions = useMemo(() => <TaskGroupTaskMenu task={task} />, [task]);
  // Project identity details are only carried by the project entrance; session lines use task cards and do not reuse project details.
  return (
    // Each row of the TaskList is rendered independently, and the outer layer is left blank to avoid the selection and hover background from sticking.
    <div className="py-px">
      <TaskList
        organizationActions={organizationActions}
        workspacePath={task.workspacePath}
        workspaceIdentity={task.workspaceIdentity}
        remoteSessionId={remoteSessionId ?? undefined}
        // pinnedTasks is only responsible for identifying styles; the real rendering collection of TaskList is always tasks.
        tasks={rows}
        pinnedTasks={task.pinned ? rows : EMPTY}
        activeTaskId={isActive ? task.taskId : null}
        isWorkspaceActive={presentation.activeWorkspaceKey === workspaceKey}
        mobileActiveTaskKey={presentation.mobileActiveTaskKey}
        onOpenFileTree={
          presentation.onOpenTaskFiles &&
          showFiles &&
          (!task.workspaceIdentity?.trim() || remoteSessionId)
            ? openFiles
            : undefined
        }
        showCreateButton={false}
        showFooter={false}
        showEmptyState={false}
        // Reason: The old wiring only transmits sorting and misses the timeline style, causing directory information and idle gray points to disappear.
        taskRowVariant={variant}
        hoverEnabled={!presentation.isWebRemoteControl}
        sortBy="updated"
        onSelectTask={select}
        onRenameTask={rename}
        onSetTaskPinned={pin}
        onArchiveTask={archive}
        isArchived={task.archived}
        onSetTaskUnread={unread}
        renameOnDoubleClick={renameOnDoubleClick}
      />
    </div>
  );
});

export function ProjectTaskRows({
  tasks,
  onSelect,
  refresh,
  kind = "project",
  showEmptyState = true,
}: {
  showEmptyState?: boolean;
  kind?: "project" | "pinned" | "timeline" | "unread";
  tasks: ProjectTask[];
  onSelect: ProjectSidebarProps["onSelectTask"];
  refresh(): Promise<void>;
}) {
  const { intl, locale } = usePixCodeIntl();
  const chronological = kind === "timeline" || kind === "unread";
  const pageSize = chronological ? 20 : 5;
  const [limit, setLimit] = useState(pageSize);
  const [showAll, setShowAll] = useState(false);
  const ordered = useMemo(
    () => [...tasks].sort((a, b) => compareProjectTaskRows(a, b, kind)),
    [tasks, kind],
  );
  const visible =
    kind === "pinned" ? (showAll ? ordered : ordered.slice(0, 20)) : ordered.slice(0, limit);
  const hasMore = kind === "pinned" ? ordered.length > 20 : ordered.length > limit;
  const headings = chronological
    ? timelineDateHeadings(
        visible.map((task) => task.updatedAt),
        Date.now(),
        locale,
      )
    : [];
  // Reason: After reusing TaskList row by row, the empty array no longer mounts the old empty state; the list owner is displayed once.
  if (!tasks.length)
    return kind === "pinned" || !showEmptyState ? null : (
      <div
        className="px-8.5 py-2 text-ui-base text-foreground-subtlest"
        data-testid="project-no-tasks"
      >
        {intl.formatMessage({
          id: kind === "unread" ? "taskList.noUnreadTasks" : "taskList.noTasks",
        })}
      </div>
    );
  return (
    <div
      className={kind === "pinned" || chronological ? "px-2" : undefined}
      data-testid={
        kind === "pinned"
          ? "project-pinned-tasks"
          : chronological
            ? `project-${kind}-tasks`
            : undefined
      }
    >
      {kind === "pinned" ? (
        // Reason: The reconstruction omitted the outer white space of the original top area and reduced the section title to an auxiliary font size.
        <h3 className="px-2.5 py-1 text-ui-base font-medium text-foreground-subtlest">
          {intl.formatMessage({ id: "taskList.pinnedSection" })}
        </h3>
      ) : null}
      {visible.map((task, index) => (
        // The date title and row share the complete task key; cross-date range updates cannot remount the task row being operated on.
        <Fragment
          key={JSON.stringify([
            task.hostId,
            task.workspaceIdentity?.trim() || task.workspacePath,
            task.taskId,
          ])}
        >
          {headings[index] ? (
            <h3
              data-timeline-date-heading={headings[index].key}
              className="px-2.5 pt-2 pb-1 text-ui-base font-medium text-foreground-subtle"
            >
              {intl.formatMessage({ id: headings[index].id }, headings[index].values)}
            </h3>
          ) : null}
          <ProjectTaskRow
            task={task}
            onSelect={onSelect}
            refresh={refresh}
            variant={chronological ? "timeline" : "default"}
            showFiles={kind === "pinned"}
            // The first click on Unread will clear the unread line and remove the line. The second click will have no target; the view will retain the right-click rename.
            renameOnDoubleClick={kind !== "unread"}
          />
        </Fragment>
      ))}
      {hasMore ? (
        <Button
          data-task-list-show-more="true"
          variant="ghost"
          size="sm"
          // Reason: The paging entry misuses the auxiliary font size and secondary color, which is inconsistent with the task title and empty state; it is only highlighted during interaction.
          className="ml-8.5 h-auto p-0 text-ui-base text-foreground-subtlest hover:bg-transparent focus-visible:text-foreground"
          onClick={() =>
            kind === "pinned" ? setShowAll((value) => !value) : setLimit((n) => n + pageSize)
          }
        >
          {intl.formatMessage({
            id: kind === "pinned" && showAll ? "taskList.showLess" : "taskList.showMore",
          })}
        </Button>
      ) : null}
    </div>
  );
}
