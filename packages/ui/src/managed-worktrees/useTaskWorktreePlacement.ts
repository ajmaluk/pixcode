// The session's cwd and managed worktree (docs/git/worktree.md §2.1, §3.7, §3.12).
// Read-only task metadata of Host tasks-index (same data source as session header); worktree tasks only appear locally,
// The remote session does not read. cwd defaults to the workspace directory.
import { useEffect, useState } from "react";
import { useIndexedTaskMeta } from "@/hooks/useWorkspaceActiveTaskState.js";
import { useServices } from "@/hooks/useServices.js";
import { useBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { logger } from "@/logger.js";

export interface TaskWorktreePlacement {
  cwd: string;
  /** Ordinary tasks are undefined. */
  worktreeRoot: string | undefined;
  /** It is false when the worktree has been deleted, and the task is processed as read-only; it is always true for ordinary tasks. */
  worktreeAvailable: boolean;
}

export function useTaskWorktreePlacement({
  workspacePath,
  workspaceIdentity,
  remoteSessionId,
  sessionId,
}: {
  workspacePath: string;
  workspaceIdentity?: string;
  remoteSessionId?: string | null;
  sessionId: string | null | undefined;
}): TaskWorktreePlacement {
  const { managedWorktreeService } = useServices();
  const { broadcastService } = useBaseWorkspaceServices();
  // Bug reason: It was read from the task list cache of the renderer store, and the new session and fork subtask are not in the cache.
  // cwd returns to the workspace, and the Git panel and fork menu treat worktree tasks as normal tasks.
  const local = !workspaceIdentity?.trim() && !remoteSessionId;
  const meta = useIndexedTaskMeta({
    workspacePath,
    workspaceIdentity,
    remoteSessionId,
    taskId: local ? (sessionId ?? null) : null,
  });
  const worktreeRoot = meta?.worktreeRoot;
  const [unavailableRoot, setUnavailableRoot] = useState<string | null>(null);
  useEffect(() => {
    if (!worktreeRoot || !managedWorktreeService) return;
    let disposed = false;
    // The serial number is incremented each time the check is performed, and only the latest result can be written to prevent earlier requests from overwriting new results if they arrive late.
    let latest = 0;
    const check = () => {
      const request = ++latest;
      void managedWorktreeService.isWorktreeAvailable({ worktreeRoot }).then(
        (available) => {
          if (!disposed && request === latest) setUnavailableRoot(available ? null : worktreeRoot);
        },
        // Query failure is not determined as read-only: read-only is only triggered by a determined "non-existence".
        (error: unknown) =>
          logger.warn("[worktree] Failed to read worktree availability", { error }),
      );
    };
    // Reason for repair: It was only queried when worktreeRoot changed; after deleting worktree, worktreeRoot remained unchanged and the task was opened.
    // The input area can still be written. After the deletion is successful, the Host publishes the project changes and uses it as the only trigger source to query again without polling (§3.12).
    const projects = broadcastService.onMessage((event) => {
      if (event.channel === "state:projects") check();
    });
    check();
    return () => {
      disposed = true;
      projects.dispose();
    };
  }, [broadcastService, managedWorktreeService, worktreeRoot]);
  return {
    cwd: meta?.cwd ?? workspacePath,
    worktreeRoot,
    worktreeAvailable: !worktreeRoot || unavailableRoot !== worktreeRoot,
  };
}
