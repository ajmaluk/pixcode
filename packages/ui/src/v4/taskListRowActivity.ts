import type { PixCodeTaskMeta } from "@pixcode/shared";
import type {
  PendingInteractionSummary,
  SessionSummary,
  SessionWorkflowActivity,
} from "@pixcode/shared/pixcode-protocol-v4";

// UI-only sidecar: Do not enter shared task meta/schema, nor write back tasks-index.
// Use an explicit internal prefix for field names to prevent callers from mistaking them for persistent task properties.
export const TASK_LIST_ROW_ACTIVITY_FIELD = "__pixcodeSessionActivity" as const;

export interface TaskListRowActivity {
  phase: SessionSummary["phase"];
  lastActivityAt: number;
  hasBackgroundWork: boolean;
  pendingInteractions?: PendingInteractionSummary;
  /** Data for the sidebar workflow run row; absent when there is no run. */
  workflowActivity?: SessionWorkflowActivity;
}

export type TaskListMetaWithActivity = PixCodeTaskMeta & {
  [TASK_LIST_ROW_ACTIVITY_FIELD]: TaskListRowActivity;
};

export function attachTaskListRowActivity<T extends PixCodeTaskMeta>(
  task: T,
  activity: TaskListRowActivity,
): T & TaskListMetaWithActivity {
  return {
    ...task,
    [TASK_LIST_ROW_ACTIVITY_FIELD]: activity,
  };
}

export function getTaskListRowActivity(task: PixCodeTaskMeta): TaskListRowActivity | null {
  const activity = (task as Partial<TaskListMetaWithActivity>)[TASK_LIST_ROW_ACTIVITY_FIELD];
  return activity ?? null;
}

/** Only the real-time phase of sessions-index is adopted; the remaining status=running of tasks-index cannot pin historical tasks to the top. */
export function isTaskListRowRunning(task: PixCodeTaskMeta): boolean {
  const phase = getTaskListRowActivity(task)?.phase;
  return phase === "prewarming" || phase === "running";
}

/**
 * Member judgment of the list running layer: the round is running (prewarming/running) ** or ** has background work (hasBackgroundWork).
 *
 * Dynamic workflow run is background work - after the startup round is closed, the parent session phase has returned to completedSuccess.
 * But each run progress event will still advance lastActivityAt. If the run layer only looks at phase, two sessions with one run each will be run.
 * They all fall into the non-running layer sorted by updatedAt, and swap positions with each other according to progress events. The same goes for background bash/detached subagents.
 * The circle icon still only recognizes phase (isTaskListRowRunning), and only the sorting layer is determined here.
 */
export function isTaskListRowActive(task: PixCodeTaskMeta): boolean {
  return isTaskListRowRunning(task) || getTaskListRowActivity(task)?.hasBackgroundWork === true;
}

export function getTaskListAttention(
  task: PixCodeTaskMeta,
): { kind: "permission" | "userInput"; count: number } | null {
  const summary = getTaskListRowActivity(task)?.pendingInteractions;
  if (!summary) {
    return null;
  }
  const count = summary.permissionCount + summary.userInputCount;
  if (count === 0) {
    return null;
  }
  return {
    kind: summary.userInputCount > 0 ? "userInput" : "permission",
    count,
  };
}

export function mergeTaskListMembershipFields(
  activityTask: PixCodeTaskMeta,
  membershipTask: PixCodeTaskMeta,
): PixCodeTaskMeta {
  const activity = getTaskListRowActivity(activityTask);
  if (!activity) {
    return membershipTask;
  }
  const membershipOwnsUnreadAt = Object.prototype.hasOwnProperty.call(membershipTask, "unreadAt");
  // The tasks-index response of rename/pin/archive/unread will carry its own updatedAt/status,
  // But the sidebar activity and Updated sorting only belong to sessions-index. mutation can only override membership/meta
  // fields, you cannot replace the entire row so that the task has no real activity but skips the sequence or loses the real-time phase.
  return attachTaskListRowActivity(
    {
      ...activityTask,
      ...membershipTask,
      createdAt: activityTask.createdAt,
      updatedAt: activity.lastActivityAt,
      status: activityTask.status,
      unreadAt: membershipOwnsUnreadAt ? membershipTask.unreadAt : activityTask.unreadAt,
    },
    activity,
  );
}
