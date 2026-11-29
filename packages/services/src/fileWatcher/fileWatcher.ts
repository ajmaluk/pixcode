import type { Event } from "@pixcode/rpc";
import type { FileWatchEvent } from "@pixcode/shared";
import { ServiceChannels } from "@pixcode/shared";
import { createServiceDescriptor } from "../descriptors.js";

/**
 * File system monitoring service
 *
 * Manage watcher instances at path granularity. The UI calls non-recursive watch() when expanding the directory.
 * Workspace-level status like Git can call recursive watch(). Events are streamed as RPC events via onDynamicChange.
 */
export interface IFileWatcherService {
  /** Start monitoring the path. Returns watcherId, used for unwatch and event subscriptions */
  watch(params: { path: string; recursive?: boolean }): Promise<{ id: string }>;
  /** Stop monitoring. Release watcher and related resources */
  unwatch(params: { id: string }): Promise<void>;
  /** Stop all monitoring. Used to uniformly release the underlying fs.watch handle when the host exits cleanup */
  disposeAll(): void;
  /** Subscribe to change events by watcherId (onDynamic* mode, RPC automatic routing) */
  onDynamicChange(id: string): Event<FileWatchEvent>;
}

export const IFileWatcherService = createServiceDescriptor<IFileWatcherService>(
  ServiceChannels.FileWatcher,
);
