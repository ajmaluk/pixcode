import { useEffect } from "react";
import type { IFileWatcherService } from "@pixcode/services";
import { logger } from "@/logger.js";

const WATCH_DEBOUNCE_MS = 300;

/** The workspacePath may be a Windows path; use its own delimiters for subdirectories, and don't mix `/` into the `\\` path. */
function savedWorkflowsDirectoryPath(workspacePath: string): string {
  const separator = workspacePath.includes("\\") && !workspacePath.includes("/") ? "\\" : "/";
  const trimmed = workspacePath.replace(/[\\/]+$/u, "");
  return `${trimmed}${separator}.pixcode${separator}workflows`;
}

/**
 * Directory monitoring: the center is automatically updated after the SaveWorkflow is placed in the dialog.
 * watch will fail when the directory does not exist - that is the norm (most projects have not saved workflows), skip silently, rely on cutting tags/manually
 * Refresh and add. Non-recursive: only watch this level (there are known issues with recursive fs.watch on Linux). When the service instance changes (remote reconnection)
 * Effect dependency changes will tear down the old watcher and rebuild it, and the ID of the old host will not be leaked.
 *
 * The project group passes `workspacePath` (spelled out `<ws>/.pixcode/workflows`); the global group passes `directory` (the protocol list returns
 * Absolute directory, i.e. `~/.pixcode/workflows`), choose one of the two - `directory` takes precedence.
 */
export function useSavedWorkflowsDirectoryWatch({
  fileWatcherService,
  workspacePath,
  directory,
  enabled,
  refresh,
}: {
  fileWatcherService: IFileWatcherService;
  workspacePath?: string | null | undefined;
  directory?: string | null | undefined;
  enabled: boolean;
  refresh: (options: { bypassCache?: boolean }) => Promise<void>;
}): void {
  const resolvedDirectory =
    directory ?? (workspacePath ? savedWorkflowsDirectoryPath(workspacePath) : null);
  useEffect(() => {
    if (!enabled || !resolvedDirectory) return;
    let disposed = false;
    let watchId: string | null = null;
    let subscription: { dispose: () => void } | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const directoryPath = resolvedDirectory;
    void fileWatcherService
      .watch({ path: directoryPath })
      .then(({ id }) => {
        if (disposed) {
          void fileWatcherService.unwatch({ id });
          return;
        }
        watchId = id;
        subscription = fileWatcherService.onDynamicChange(id)(() => {
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => {
            timer = null;
            void refresh({ bypassCache: true });
          }, WATCH_DEBOUNCE_MS);
        });
      })
      .catch((error: unknown) => {
        logger.debug(
          "[SavedWorkflows] Listening for .pixcode/workflows failed (the directory may not exist yet)",
          {
            path: directoryPath,
            error: error instanceof Error ? error.message : String(error),
          },
        );
      });
    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      subscription?.dispose();
      if (watchId) void fileWatcherService.unwatch({ id: watchId });
    };
  }, [enabled, fileWatcherService, refresh, resolvedDirectory]);
}
