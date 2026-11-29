import { watch, type FSWatcher } from "node:fs";
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { Emitter, Event, type Event as RpcEvent } from "@pixcode/rpc";
import type { FileWatchEvent } from "@pixcode/shared";
import { createServiceLogger, type ServiceLogger } from "#src/logger/serviceLogger.js";
import type { IFileWatcherService } from "./fileWatcher.js";
import { registerMemoryDiagnosticsProvider } from "#src/memoryDiagnostics.js";

/** Anti-shake time (ms) - avoid frequent refreshes when batch file changes (such as git checkout) */
const DEBOUNCE_MS = 150;
const MAX_WAIT_MS = 1_000;

interface PendingChange {
  changedPaths: Set<string>;
  hasUnknownChangedPath: boolean;
  sawRename: boolean;
}

interface WatcherInstance {
  path: string;
  watcher: FSWatcher;
  changeEmitter: Emitter<FileWatchEvent>;
  /** Anti-shake timer */
  debounceTimer: ReturnType<typeof setTimeout> | null;
  /** The same anti-shake window only contains a clear path and is transparently transmitted to avoid filtering out target file events in the same batch. */
  pendingChangedPaths: Set<string>;
  hasUnknownChangedPath: boolean;
  /** Maximum wait timer to ensure final visibility when writing continuously */
  maxWaitTimer: ReturnType<typeof setTimeout> | null;
  /** A rename event occurred in this closing window; the identity verification is postponed until closing and is only done once */
  sawRename: boolean;
  flushing: boolean;
  flushRequested: boolean;
  /** Directory identity at creation time. stat semantics (following symlinks) are consistent with the parsing target of the fs.watch binding */
  targetIdentity: { dev: number; ino: number; isDirectory: boolean };
}

export function resolveFileWatchChangedPath(
  watchedDirectoryPath: string,
  fileName: string | Buffer | null,
): string | undefined {
  if (fileName === null) {
    return undefined;
  }
  const normalizedFileName = fileName.toString().trim();
  return normalizedFileName ? resolve(watchedDirectoryPath, normalizedFileName) : undefined;
}

export function createFileWatcherService(options?: {
  logger?: ServiceLogger;
  watchFactory?: typeof watch;
  statPath?: typeof stat;
  debounceMs?: number;
  maxWaitMs?: number;
}): IFileWatcherService {
  const log = options?.logger ?? createServiceLogger("file-watcher");
  const watchFactory = options?.watchFactory ?? watch;
  const statPath = options?.statPath ?? stat;
  const debounceMs = options?.debounceMs ?? DEBOUNCE_MS;
  const maxWaitMs = options?.maxWaitMs ?? MAX_WAIT_MS;
  const watchers = new Map<string, WatcherInstance>();
  let nextId = 0;
  // Memory diagnostic counter: when the client is disconnected and does not recycle the watcher
  // It will only increase, not decrease.
  const memoryDiagnostics = registerMemoryDiagnosticsProvider("fileWatcher", () => ({
    open: watchers.size,
  }));

  function cleanup(id: string): void {
    const w = watchers.get(id);
    if (!w) return;
    if (w.debounceTimer) clearTimeout(w.debounceTimer);
    if (w.maxWaitTimer) clearTimeout(w.maxWaitTimer);
    w.watcher.close();
    w.changeEmitter.dispose();
    watchers.delete(id);
  }

  function emitChange(instance: WatcherInstance, change: PendingChange): void {
    const onlyChangedPath =
      !change.hasUnknownChangedPath && change.changedPaths.size === 1
        ? change.changedPaths.values().next().value
        : undefined;
    instance.changeEmitter.fire({
      dirPath: instance.path,
      ...(onlyChangedPath ? { changedPath: onlyChangedPath } : {}),
    });
  }

  function takePendingChange(instance: WatcherInstance): PendingChange {
    const change = {
      changedPaths: instance.pendingChangedPaths,
      hasUnknownChangedPath: instance.hasUnknownChangedPath,
      sawRename: instance.sawRename,
    };
    instance.pendingChangedPaths = new Set();
    instance.hasUnknownChangedPath = false;
    instance.sawRename = false;
    return change;
  }

  function clearFlushTimers(instance: WatcherInstance): void {
    if (instance.debounceTimer) {
      clearTimeout(instance.debounceTimer);
      instance.debounceTimer = null;
    }
    if (instance.maxWaitTimer) {
      clearTimeout(instance.maxWaitTimer);
      instance.maxWaitTimer = null;
    }
  }

  function scheduleChange(id: string, instance: WatcherInstance): void {
    if (instance.debounceTimer) {
      clearTimeout(instance.debounceTimer);
    }
    instance.debounceTimer = setTimeout(() => void flushChange(id, instance), debounceMs);
    if (!instance.maxWaitTimer) {
      // Bugfix: With only trailing debounce, continued writes below the debounce interval will delay flushing forever.
      // Independent max-wait is not reset with events, ensuring that subscribers can still be notified periodically during long writes.
      instance.maxWaitTimer = setTimeout(() => void flushChange(id, instance), maxWaitMs);
    }
  }

  async function flushChange(id: string, instance: WatcherInstance): Promise<void> {
    clearFlushTimers(instance);
    if (instance.flushing || watchers.get(id) !== instance) {
      instance.flushRequested = true;
      return;
    }

    instance.flushing = true;
    const change = takePendingChange(instance);
    if (change.sawRename) {
      // The same batch of rename is only checked once; new events during the waiting period enter the next batch and are not cleared by old checks.
      let identityValid: boolean;
      try {
        const current = await statPath(instance.path);
        // fs.watch binds the resolved target, stat must follow the symbolic link and compare the identity of the directory when it was created.
        identityValid =
          current.dev === instance.targetIdentity.dev &&
          current.ino === instance.targetIdentity.ino &&
          current.isDirectory() === instance.targetIdentity.isDirectory;
      } catch {
        identityValid = false;
      }
      if (watchers.get(id) !== instance) return;
      if (!identityValid) {
        // Bug reason: fs.watch is still bound to the removed inode; events during the check are merged when invalid.
        // Issue a final refresh and close the watcher. You cannot continue to pass off old directory events as original path events.
        log.warn(
          undefined,
          "Watch directory identity changes, send the final event and close the watcher",
          {
            path: instance.path,
          },
        );
        emitChange(instance, {
          changedPaths: new Set(),
          hasUnknownChangedPath: true,
          sawRename: false,
        });
        cleanup(id);
        return;
      }
    }

    if (watchers.get(id) !== instance) return;
    emitChange(instance, change);
    instance.flushing = false;
    if (instance.flushRequested) {
      instance.flushRequested = false;
      void flushChange(id, instance);
    }
  }

  return {
    async watch(params: { path: string; recursive?: boolean }): Promise<{ id: string }> {
      const id = String(nextId++);
      const changeEmitter = new Emitter<FileWatchEvent>();
      const recursive = params.recursive ?? false;

      let fsWatcher: FSWatcher;
      try {
        const targetStat = await statPath(params.path);
        // The default is to watch a single directory non-recursively; workspace-level signals such as Git status explicitly turn recursive on.
        fsWatcher = watchFactory(params.path, { recursive }, (eventType, fileName) => {
          const instance = watchers.get(id);
          if (!instance) return;

          const changedPath = resolveFileWatchChangedPath(instance.path, fileName);
          if (changedPath) {
            instance.pendingChangedPaths.add(changedPath);
          } else {
            instance.hasUnknownChangedPath = true;
          }

          if (eventType === "rename") {
            // SG-01: rename only sets the mark, and the identity verification is postponed until the closing time; enter anti-shake scheduling immediately,
            // Avoid emitting an empty event missing changedPath during the verification delay.
            instance.sawRename = true;
          }
          scheduleChange(id, instance);
        });

        watchers.set(id, {
          path: params.path,
          watcher: fsWatcher,
          changeEmitter,
          debounceTimer: null,
          pendingChangedPaths: new Set(),
          hasUnknownChangedPath: false,
          maxWaitTimer: null,
          sawRename: false,
          flushing: false,
          flushRequested: false,
          targetIdentity: {
            dev: targetStat.dev,
            ino: targetStat.ino,
            isDirectory: targetStat.isDirectory(),
          },
        });
      } catch (error) {
        changeEmitter.dispose();
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`Failed to watch directory '${params.path}': ${message}`);
      }

      // Watch when a directory is deleted/renamed, send a final event and clean up
      fsWatcher.on("error", (error) => {
        const instance = watchers.get(id);
        if (instance) {
          log.warn(undefined, "File listener exception, clean watcher", {
            id,
            path: instance.path,
            error: error instanceof Error ? error.message : String(error),
          });
          instance.changeEmitter.fire({ dirPath: instance.path });
          cleanup(id);
        }
      });

      return { id };
    },

    async unwatch(params: { id: string }): Promise<void> {
      cleanup(params.id);
    },

    disposeAll(): void {
      memoryDiagnostics.dispose();
      const ids = Array.from(watchers.keys());
      for (const id of ids) {
        cleanup(id);
      }
    },

    onDynamicChange(id: string): RpcEvent<FileWatchEvent> {
      const watcher = watchers.get(id);
      if (!watcher) {
        // After watch() returns successfully, before the renderer subscribes to onDynamicChange, the underlying fs.watch
        // Cleanup may still be triggered by directory deletion/rename/platform watcher errors. stale watcher id
        // It is a recoverable state and cannot be thrown to the RPC event subscription link to cause the host process to exit.
        log.warn(undefined, "Ignore expired file listening subscriptions", { id });
        return Event.None;
      }
      return watcher.changeEmitter.event;
    },
  };
}
