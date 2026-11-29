import { useEffect, useRef, useState } from "react";
import { logger } from "@/logger.js";
import { usePixCodeTaskService } from "@/hooks/usePixCodeTaskService.js";

/**
 * The exported return type of useWorkspaceActiveTaskState indirectly references this interface, and claims generation requires it to be exportable.
 * @lintignore
 */
export interface TaskSessionFilePathState {
  path: string | null;
  exists: boolean;
  loading: boolean;
  error: string | null;
}

const INITIAL_STATE: TaskSessionFilePathState = {
  path: null,
  exists: false,
  loading: false,
  error: null,
};

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message || error.name || String(error);
  }

  if (typeof error === "object" && error !== null && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.length > 0) {
      return message;
    }
  }

  return String(error);
}

/**
 * Read the persistent snapshot file path corresponding to the current task.
 *
 * Before the UI, access crypto.subtle directly in the browser to calculate the workspace hash.
 * In non-secure contexts such as http preview or remote access, subtle may not exist, and an error will be thrown directly in the side effect phase.
 * Here, we use pixcodeTaskService to parse the final path in a unified manner, which does not allow the UI to guess the directory rules, but is also compatible with the remote home directory of the remote workspace.
 */
export function useTaskSessionFilePath(
  workspacePath: string,
  taskId: string | null,
  workspaceIdentity?: string,
  options: { enabled?: boolean } = {},
) {
  const pixcodeTaskService = usePixCodeTaskService(workspacePath, undefined, workspaceIdentity);
  const [state, setState] = useState<TaskSessionFilePathState>(INITIAL_STATE);
  const requestVersionRef = useRef(0);
  const enabled = options.enabled ?? true;

  useEffect(() => {
    let disposed = false;

    if (!enabled || !workspacePath || !taskId) {
      requestVersionRef.current += 1;
      // The task path only serves the right-click menu; stop RPC when the menu is not open to avoid dragging and re-arranging which will cause a path query storm.
      setState(INITIAL_STATE);
      return () => {
        disposed = true;
      };
    }

    const requestVersion = requestVersionRef.current + 1;
    requestVersionRef.current = requestVersion;

    setState({
      path: null,
      exists: false,
      loading: true,
      error: null,
    });

    void pixcodeTaskService
      .getTaskSessionFilePath({
        workspacePath,
        taskId,
        ...(workspaceIdentity ? { workspaceIdentity } : {}),
      })
      .then((result) => {
        if (disposed || requestVersionRef.current !== requestVersion) {
          return;
        }

        setState({
          path: result.path,
          exists: result.exists,
          loading: false,
          error: null,
        });
      })
      .catch((error: unknown) => {
        if (disposed || requestVersionRef.current !== requestVersion) {
          return;
        }

        const message = getErrorMessage(error);
        logger.warn("[useTaskSessionFilePath] Failed to read task snapshot path", {
          workspacePath,
          taskId,
          workspaceIdentity,
          error: message,
        });
        setState({
          path: null,
          exists: false,
          loading: false,
          error: message,
        });
      });

    return () => {
      disposed = true;
    };
  }, [enabled, pixcodeTaskService, taskId, workspaceIdentity, workspacePath]);

  return state;
}
