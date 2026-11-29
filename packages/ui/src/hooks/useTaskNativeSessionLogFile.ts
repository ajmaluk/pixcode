import { useEffect, useRef, useState } from "react";
import type { PixCodeProvider } from "@pixcode/shared";
import { logger } from "@/logger.js";
import { usePixCodeTaskService } from "@/hooks/usePixCodeTaskService.js";

/**
 * The exported return type of useWorkspaceActiveTaskState indirectly references this interface, and claims generation requires it to be exportable.
 * @lintignore
 */
export interface TaskNativeSessionLogFileState {
  provider: PixCodeProvider | null;
  path: string | null;
  exists: boolean;
  loading: boolean;
  error: string | null;
}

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

const INITIAL_STATE: TaskNativeSessionLogFileState = {
  provider: null,
  path: null,
  exists: false,
  loading: false,
  error: null,
};

export function supportsTaskNativeSessionLogFile(
  _provider: PixCodeProvider | null | undefined,
): boolean {
  // Only the glm provider remains, which always supports reading native session logs.
  return true;
}

/**
 * Read the native session log path corresponding to the current task.
 *
 * Path rules are uniformly parsed through pixcodeTaskService to avoid the UI layer guessing the provider's own directory structure.
 */
export function useTaskNativeSessionLogFile(
  workspacePath: string,
  taskId: string | null,
  providerHint?: PixCodeProvider | null,
  workspaceIdentity?: string,
  options: { enabled?: boolean } = {},
) {
  const pixcodeTaskService = usePixCodeTaskService(workspacePath, undefined, workspaceIdentity);
  const [state, setState] = useState<TaskNativeSessionLogFileState>(INITIAL_STATE);
  const requestVersionRef = useRef(0);
  const enabled = options.enabled ?? true;

  useEffect(() => {
    let disposed = false;

    if (!enabled || !workspacePath || !taskId) {
      requestVersionRef.current += 1;
      // The native log path is only used in menu actions; each row should not send path RPC when dragging.
      setState(INITIAL_STATE);
      return () => {
        disposed = true;
      };
    }

    if (!supportsTaskNativeSessionLogFile(providerHint)) {
      requestVersionRef.current += 1;
      setState({
        provider: providerHint ?? null,
        path: null,
        exists: false,
        loading: false,
        error: null,
      });
      return () => {
        disposed = true;
      };
    }

    const requestVersion = requestVersionRef.current + 1;
    requestVersionRef.current = requestVersion;

    setState({
      provider: providerHint ?? null,
      path: null,
      exists: false,
      loading: true,
      error: null,
    });

    void pixcodeTaskService
      .getTaskNativeSessionLogFile({
        taskId,
        workspacePath,
        ...(workspaceIdentity ? { workspaceIdentity } : {}),
      })
      .then((result) => {
        if (disposed || requestVersionRef.current !== requestVersion) {
          return;
        }

        setState({
          provider: result.provider ?? providerHint ?? null,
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
        logger.warn("[useTaskNativeSessionLogFile] Failed to read task native log path", {
          workspacePath,
          taskId,
          providerHint,
          workspaceIdentity,
          error: message,
        });
        setState({
          provider: providerHint ?? null,
          path: null,
          exists: false,
          loading: false,
          error: message,
        });
      });

    return () => {
      disposed = true;
    };
  }, [enabled, pixcodeTaskService, providerHint, taskId, workspaceIdentity, workspacePath]);

  return state;
}
