import type {
  WebRemoteControlMobileNavigationIntent,
  WebRemoteControlTaskTarget,
} from "@pixcode/shared";
import { resolveWebRemoteControlWorkspaceKey } from "@pixcode/shared";
import { logger } from "@/logger.js";
import type { WebRemoteControlWorkspaceSwitcherApi } from "@/root/types.js";

export function buildWebRemoteControlTaskRowKey(task: WebRemoteControlTaskTarget): string {
  return `${resolveWebRemoteControlWorkspaceKey(task)}:${task.taskId}`;
}

interface OpenWebRemoteControlTaskOptions {
  switcher: WebRemoteControlWorkspaceSwitcherApi;
  activeWorkspacePath: string;
  activeWorkspaceIdentity?: string;
  activeTaskId: string | null;
  task: WebRemoteControlTaskTarget;
  markTaskReadOnOpen?: boolean;
  mobileNavigationIntent?: WebRemoteControlMobileNavigationIntent;
  onSelectTask: (
    targetWorkspacePath: string,
    taskId: string,
    targetWorkspaceIdentity?: string,
  ) => void;
  onNavigateToChat?: () => void;
  onTaskOpen?: (options: { crossWorkspace: boolean }) => void;
  onSwitchingChange?: (switching: boolean) => void;
  onNavigateHome?: () => void;
  setSwitchingTaskKey?: (taskKey: string | null) => void;
  setError?: (error: string | null) => void;
}

function isDisconnectedRemoteWorkspaceBridgeError(message: string): boolean {
  // Compatible with both the old Chinese error copy and the new English copy of historical messages.
  return (
    message.includes("remote workspace is not connected") ||
    message.includes("Reconnect first") ||
    message.includes("The remote workspace is not connected yet") ||
    message.includes("Please reconnect first")
  );
}

export async function openWebRemoteControlTask({
  activeWorkspaceIdentity,
  activeWorkspacePath,
  markTaskReadOnOpen,
  mobileNavigationIntent,
  onNavigateHome,
  onNavigateToChat,
  onSelectTask,
  onSwitchingChange,
  onTaskOpen,
  setError,
  setSwitchingTaskKey,
  switcher,
  task,
}: OpenWebRemoteControlTaskOptions): Promise<void> {
  const activeWorkspaceKey = resolveWebRemoteControlWorkspaceKey({
    workspacePath: activeWorkspacePath,
    workspaceIdentity: activeWorkspaceIdentity,
  });
  const taskWorkspaceKey = resolveWebRemoteControlWorkspaceKey(task);
  const isCrossWorkspace = taskWorkspaceKey !== activeWorkspaceKey;
  onTaskOpen?.({ crossWorkspace: isCrossWorkspace });

  if (!isCrossWorkspace) {
    if (markTaskReadOnOpen && typeof task.unreadAt === "number" && switcher.markTaskRead) {
      const logReadFailure = (err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        // Unread write failures do not prevent the user from opening tasks; the blue point is restored by the authoritative tasks-index snapshot after returning to the home page.
        logger.warn("[useWebRemoteControlTaskOpen] Mark the mobile task as read failed", {
          error: message,
          taskId: task.taskId,
          workspaceKey: taskWorkspaceKey,
        });
      };
      try {
        // Reason for repair: The unread items in the sidebar of the mobile project come from the Host's task row snapshot and the current Root's query cache.
        // May not be hydrated yet. "User has viewed" is explicitly expressed here, and you cannot continue to rely on cache hits for desktop selection logic.
        void switcher.markTaskRead(task).catch(logReadFailure);
      } catch (err) {
        logReadFailure(err);
      }
    }
    onSelectTask(task.workspacePath, task.taskId, task.workspaceIdentity);
    try {
      await switcher.updateMobileViewState?.(taskWorkspaceKey, task.taskId);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error(
        "[useWebRemoteControlTaskOpen] Failed to update mobile terminal to view status",
        {
          error: message,
          taskId: task.taskId,
          workspaceKey: taskWorkspaceKey,
        },
      );
    }
    onNavigateToChat?.();
    return;
  }

  const rowKey = buildWebRemoteControlTaskRowKey(task);
  onSwitchingChange?.(true);
  setSwitchingTaskKey?.(rowKey);
  setError?.(null);
  logger.info("[useWebRemoteControlTaskOpen] Start switching remote control workspace", {
    taskId: task.taskId,
    workspaceKey: taskWorkspaceKey,
  });

  try {
    await switcher.switchWorkspace(taskWorkspaceKey, {
      taskId: task.taskId,
      ...(task.hostId ? { taskHostId: task.hostId } : {}),
      ...(mobileNavigationIntent ? { mobileNavigationIntent } : {}),
      ...(markTaskReadOnOpen && typeof task.unreadAt === "number"
        ? { markTaskReadExpectedUnreadAt: task.unreadAt }
        : {}),
    });
  } catch (err) {
    // The bridge requester rejects ordinary objects that retain reason; direct String will discard the error text.
    const message =
      err && typeof err === "object" && "message" in err && typeof err.message === "string"
        ? err.message
        : String(err);
    logger.error("[useWebRemoteControlTaskOpen] Failed to open remote task", {
      error: message,
      taskId: task.taskId,
      workspaceKey: taskWorkspaceKey,
    });
    setSwitchingTaskKey?.(null);
    onSwitchingChange?.(false);
    if (isDisconnectedRemoteWorkspaceBridgeError(message)) {
      // Bugfix: After the mobile phone reconnects, the workspace list may not be synchronized to the new remoteSessionId.
      // If you open the task at this time, the desktop main will refuse to create the bridge. Return to the project sidebar homepage here.
      // Let users see disconnection and reconnect buttons instead of being stuck in an error message on the chat page.
      onNavigateHome?.();
      return;
    }
    setError?.(message);
  }
}
