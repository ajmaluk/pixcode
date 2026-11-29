/**
 * useFileWatcherService - file system monitoring hooks
 *
 * Add fs.watch subscription based on useReaddir.
 * Automatically refresh when directory content changes, no need to refresh manually.
 */
import { useState, useEffect, useCallback } from "react";
import type { FileEntry } from "@pixcode/shared";
import type { IDisposable } from "@pixcode/rpc";
import { useServices } from "./useServices.js";
import { logger } from "@/logger.js";

/**
 * Directory read hook with file system monitoring
 *
 * The same interface as useReaddir, but automatically watches the directory when mounting.
 * Automatically refresh when change events are received. Automatically unwatch when uninstalling.
 */
export function useWatchedReaddir(path: string) {
  const { fileService, fileWatcherService } = useServices();
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fileService.readdir({ path });
      setEntries(result);
    } catch (e) {
      setError(e instanceof Error ? e : new Error(String(e)));
    } finally {
      setLoading(false);
    }
  }, [fileService, path]);

  // initial read
  useEffect(() => {
    refresh();
  }, [refresh]);

  // File system monitoring: watch when mounting, unwatch when unmounting
  useEffect(() => {
    let cancelled = false;
    let watcherId: string | null = null;
    const disposables: IDisposable[] = [];

    // Use ref to save the refresh reference to avoid event callback closure expiration
    const refreshRef = { current: refresh };

    fileWatcherService
      .watch({ path })
      .then(({ id }) => {
        if (cancelled) {
          // The component has been unloaded, release the watcher immediately
          fileWatcherService.unwatch({ id });
          return;
        }
        watcherId = id;

        // Subscribe to change events and automatically refresh the directory list when received
        const sub = fileWatcherService.onDynamicChange(id)(() => {
          logger.info(`[FileWatcher] Directory changes, automatic refresh path=${path}`);
          refreshRef.current();
        });
        disposables.push(sub);
      })
      .catch((err) => {
        // Watch failure does not affect basic functions (readdir is still available), only logs are recorded
        if (!cancelled) {
          logger.warn(`[FileWatcher] Failed to monitor directory path=${path}:`, err);
        }
      });

    return () => {
      cancelled = true;
      for (const d of disposables) d.dispose();
      if (watcherId) fileWatcherService.unwatch({ id: watcherId });
    };
  }, [fileWatcherService, path, refresh]);

  return { entries, loading, error, refresh };
}
