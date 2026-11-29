import type { PixCodeTaskPersistStatus, PixCodeTaskRuntimeStatus } from "@pixcode/shared";

interface TaskRestoreTimestampedMessageLike {
  role: "user" | "assistant";
  timestamp: number;
}

interface ResolveTaskRuntimeStatusAfterRestoreOptions {
  persistedStatus?: PixCodeTaskPersistStatus;
  persistedUpdatedAt?: number;
  latestUserMessageTimestamp?: number | null;
  runtimeMainActive?: boolean;
}

interface ShouldShowTaskConfigLoadingOnSwitchParams {
  previousTaskId: string | null;
  nextTaskId: string | null;
}

export function shouldKeepTaskStreamingDuringRestore(
  taskStatus: PixCodeTaskRuntimeStatus,
): boolean {
  // Bugfix: When the task is switched to the background and then switched back, if this task is actually continuing to output,
  // Restoring a link cannot bring it back to restoring/ready first.
  // Otherwise, ChatView will mistakenly think that the generation has ended, and the "thinking" animation will disappear directly after switching back.
  return taskStatus === "streaming";
}

export function shouldShowTaskConfigLoadingOnSwitch(
  params: ShouldShowTaskConfigLoadingOnSwitchParams,
): boolean {
  const nextTaskId = params.nextTaskId?.trim() ?? "";
  if (!nextTaskId) {
    return false;
  }

  const previousTaskId = params.previousTaskId?.trim() ?? "";
  // Bugfix: If you continue to use the configOptions of the previous task in the workspace during task switching,
  // The toolbar will briefly display the old model until resume/config_option_update is returned.
  // Here, switch according to the taskId to determine whether to enter loading first. The model echo of the previous task will no longer be exposed during the holding period.
  return previousTaskId !== nextTaskId;
}

export function getLatestTaskUserMessageTimestamp(
  messages: readonly TaskRestoreTimestampedMessageLike[],
): number | null {
  let latestTimestamp: number | null = null;
  for (const message of messages) {
    if (message.role !== "user") {
      continue;
    }
    latestTimestamp =
      latestTimestamp === null ? message.timestamp : Math.max(latestTimestamp, message.timestamp);
  }
  return latestTimestamp;
}

function toTerminalRuntimeStatus(status: PixCodeTaskPersistStatus): PixCodeTaskRuntimeStatus {
  if (status === "running") {
    return "streaming";
  }
  return status === "error" ? "failed" : "completed";
}

export function resolveTaskRuntimeStatusAfterRestore(
  taskStatus: PixCodeTaskRuntimeStatus,
  hasRestoredSession: boolean,
  options?: ResolveTaskRuntimeStatusAfterRestoreOptions,
): PixCodeTaskRuntimeStatus {
  if (!hasRestoredSession) {
    return "notReady";
  }

  const persistedStatus = options?.persistedStatus;
  const persistedUpdatedAt = options?.persistedUpdatedAt;
  const latestUserMessageTimestamp = options?.latestUserMessageTimestamp ?? null;

  if (
    persistedStatus &&
    persistedStatus !== "running" &&
    typeof persistedUpdatedAt === "number" &&
    (latestUserMessageTimestamp === null || persistedUpdatedAt >= latestUserMessageTimestamp)
  ) {
    // Bugfix: When historical tasks are restored, the streaming running state of the previous frame may still remain in the store.
    // If the host has persisted the real ending of this round (completed/error) to meta.status,
    // Continuing to use the old streaming will cause the UI to always display "Generating".
    // Here, the persistent final state is required to cover at least the latest user message, and then use it to close the running state.
    // Avoid accidentally applying the "last round of completed snapshot" to the new round of prompts that are still running.
    return toTerminalRuntimeStatus(persistedStatus);
  }

  if (options?.runtimeMainActive === true) {
    // Reason for fix: mainActive snapshot is the fact that agent/session is still running in main turn.
    // But it can only be used to restore runtime.status first; the real UI mainActive tag will be written after status=streaming.
    return "streaming";
  }

  return shouldKeepTaskStreamingDuringRestore(taskStatus) ? "streaming" : "ready";
}
