/**
 * Shared types for storage management (the resource manager's "Storage" tab).
 * Data is produced by the StorageService held by the main process and delivered to the resource manager renderer
 * via preload `window.resourceManager.storage`; the storage module in the services layer and the UI only reference types from here.
 */
/** Two data roots: .pixcode under the user's home directory, and .pixcode under the "data storage path". */
export type StorageRootId = "home" | "dataBaseDir";

export const STORAGE_CATEGORY_IDS = [
  "sessionStore",
  "subagentTranscripts",
  "toolOutputs",
  "modelTrajectory",
  "devTraces",
  "logs",
  "backups",
  "exports",
  "runtimes",
  "preinstalledTools",
  "config",
  "other",
] as const;

export type StorageCategoryId = (typeof STORAGE_CATEGORY_IDS)[number];

/** Placeholder path for the folded entry once entries exceed the limit; the UI shows it as "N more items". */
export const STORAGE_MORE_ENTRIES_PATH = "…";

/** none: no cleanup offered; safe: clean directly; confirm: requires a second confirmation. */
export type StorageCleanability = "none" | "safe" | "confirm";

/** Scan input: roots resolved by RootsResolverPort. */
export interface StorageRootSpec {
  id: StorageRootId;
  path: string;
  /** Whether a custom data storage path is enabled; when enabled, v2 under the home root is treated as an old copy and grouped into "Other". */
  hasCustomDataBaseDir: boolean;
}

export interface StorageVolume {
  /** Stable key of the same physical volume (stat().dev); roots with the same key merge into one disk card. */
  deviceId: string;
  /** Mount point path on mac/Linux, drive-letter root on Windows. */
  mountPoint: string;
  totalBytes: number;
  freeBytes: number;
}

export interface StorageEntryUsage {
  /** Path relative to the root directory. */
  relativePath: string;
  bytes: number;
  fileCount: number;
}

export interface StorageCategoryUsage {
  id: StorageCategoryId;
  bytes: number;
  fileCount: number;
  cleanability: StorageCleanability;
  /** Drill-down detail: aggregated to the level below the rule-matched path, sorted by bytes descending, with a count limit. */
  entries: StorageEntryUsage[];
}

export interface StorageRootUsage {
  id: StorageRootId;
  path: string;
  /** null when statfs fails: show usage only, without disk capacity. */
  volume: StorageVolume | null;
  bytes: number;
  fileCount: number;
  categories: StorageCategoryUsage[];
}

export type StorageScanStatus = "scanning" | "complete" | "cancelled" | "failed";

export interface StoragePathError {
  path: string;
  code: string;
}

export interface StorageUsageSnapshot {
  jobId: string;
  status: StorageScanStatus;
  startedAt: number;
  finishedAt?: number;
  roots: StorageRootUsage[];
  /** Partial errors such as EACCES / ENOENT; they do not interrupt the scan. */
  errors: StoragePathError[];
}

export interface StorageCleanRequest {
  rootId: StorageRootId;
  categoryId: StorageCategoryId;
}

export interface StorageCleanResult {
  freedBytes: number;
  deletedCount: number;
  /** Number of files skipped by protection rules (e.g. today's logs, session directories within 24h). */
  skippedCount: number;
  failures: StoragePathError[];
}

/** Volume view: roots on the same physical volume aggregated together for disk cards. */
export interface StorageVolumeGroup {
  /** volume.deviceId; roots whose probe failed form their own group keyed by root path. */
  key: string;
  volume: StorageVolume | null;
  roots: StorageRootUsage[];
  bytes: number;
}

/**
 * Group roots by physical volume: roots with the same deviceId go into one group; roots whose probe failed each form their own group.
 * Pure function; root order within a group matches the input, and groups are sorted by bytes descending.
 */
export function groupStorageRootsByVolume(roots: StorageRootUsage[]): StorageVolumeGroup[] {
  const groups = new Map<string, StorageVolumeGroup>();
  for (const root of roots) {
    const key = root.volume ? `dev:${root.volume.deviceId}` : `path:${root.path}`;
    const group = groups.get(key);
    if (group) {
      group.roots.push(root);
      group.bytes += root.bytes;
      continue;
    }
    groups.set(key, { key, volume: root.volume, roots: [root], bytes: root.bytes });
  }
  return [...groups.values()].sort((a, b) => b.bytes - a.bytes);
}

/** Command surface shared by the main-process storage service and the renderer bridge. */
export interface StorageManagementApi {
  /** Start a scan; an in-progress job is canceled first. */
  startScan(): Promise<{ jobId: string }>;
  /** Cancel the given job; a non-current job is a no-op. */
  cancelScan(jobId: string): Promise<void>;
  /** Latest snapshot (in progress or finished), or null if never scanned. */
  getSnapshot(): Promise<StorageUsageSnapshot | null>;
  /** Clean by category; the caller is responsible for the second confirmation. Calling during a scan cancels the current scan first. */
  clean(request: StorageCleanRequest): Promise<StorageCleanResult>;
}

/** Bridge exposed by preload to the resource manager renderer: `window.resourceManager.storage`. */
export interface StorageManagementBridge extends StorageManagementApi {
  /** Progress event: throttled to at most once per 300ms, payload is the full snapshot; terminal states are emitted through it too. Returns an unsubscribe function. */
  subscribeScanProgress(listener: (snapshot: StorageUsageSnapshot) => void): () => void;
  /** Reveal a path in the system file manager (must be inside a data root; validated on the main side). */
  revealPath(absolutePath: string): Promise<void>;
}
