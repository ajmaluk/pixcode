import type { AutoArchiveInput, ProjectRepositoryContract } from "#src/project-storage/contract.js";
import type { ProjectTaskRef } from "#src/project/contract.js";
import { createServiceLogger } from "#src/logger/serviceLogger.js";

/**
 * The scan only reads one setting + one small index query, and the cost is negligible; it takes 5 minutes to allow tasks that have just expired or lost protection.
 * Leave the list quickly and won't "disappear" like clicking on it.
 */
export const TASK_AUTO_ARCHIVE_SCAN_INTERVAL_MS = 5 * 60 * 1000;

/** Setting keys that need to be scanned immediately after changes. */
const TASK_AUTO_ARCHIVE_SETTING_KEYS: ReadonlySet<string> = new Set([
  "taskAutoArchiveEnabled",
  "taskAutoArchiveOlderThanDays",
]);

export function shouldRescanTaskAutoArchive(keys: readonly string[]): boolean {
  return keys.some((key) => TASK_AUTO_ARCHIVE_SETTING_KEYS.has(key));
}

export interface TaskAutoArchiveSchedulerOptions {
  /** Read the current policy; return null to indicate that automatic archiving is turned off. */
  readPolicy(): Promise<AutoArchiveInput | null>;
  repository(): Promise<Pick<ProjectRepositoryContract, "archiveInactive">>;
  /** Called after at least one archive is filed, responsible for broadcasting project changes and task-by-task archiving events; not called when there are no changes. */
  afterChange(archived: ProjectTaskRef[]): Promise<void>;
  intervalMs?: number;
}

export interface TaskAutoArchiveScheduler {
  /** Scan once immediately and repeat at fixed intervals; repeated calls have no effect. */
  start(): void;
  /** Serial scan; calls in progress of the scan are merged into one make-up scan. Return to this archived task. */
  scan(): Promise<ProjectTaskRef[]>;
  dispose(): void;
}

/**
 * The only triggerer of automatic archiving.
 *
 * Bug root cause (2026-09-14): Previously archiveInactive was hung on the project service readTree, and the sidebar was
 * If taskListVersion changes, readTree will be re-read. Click on an old unread task → CAS clear unread tasks → Refresh the list →
 * readTree conveniently archives the task that just became "no unread" → project tree false→true cleans the details and user perception
 * "Can't open after clicking". The archive determination cannot be triggered by any UI read or click, so the end is Host scheduled scanning:
 * Start the first round + fixed interval + automatic archiving to make up for the scan after setting changes.
 */
export function createTaskAutoArchiveScheduler(
  options: TaskAutoArchiveSchedulerOptions,
): TaskAutoArchiveScheduler {
  const log = createServiceLogger("task-auto-archive");
  const intervalMs = options.intervalMs ?? TASK_AUTO_ARCHIVE_SCAN_INTERVAL_MS;
  let timer: ReturnType<typeof setInterval> | null = null;
  let disposed = false;
  let running: Promise<ProjectTaskRef[]> | null = null;
  let queued: Promise<ProjectTaskRef[]> | null = null;

  const runOnce = async (): Promise<ProjectTaskRef[]> => {
    const policy = await options.readPolicy();
    if (!policy || disposed) return [];
    const archived = (await options.repository()).archiveInactive(policy);
    if (archived.length === 0) return archived;
    log.info(undefined, `Automatically archive ${archived.length} tasks`, {
      cutoff: policy.cutoff,
      taskIds: archived.map((task) => task.taskId),
    });
    await options.afterChange(archived);
    return archived;
  };

  const scan = (): Promise<ProjectTaskRef[]> => {
    if (disposed) return Promise.resolve([]);
    if (!running) {
      running = runOnce().finally(() => {
        running = null;
      });
      return running;
    }
    // Setting changes and timers may collide in the same round: the ongoing scan reads the old policy and must be scanned again after the end;
    // Multiple waiters share the same make-up scan to avoid queuing and duplicating write transactions.
    queued ??= running
      .catch(() => [])
      .then(() => {
        queued = null;
        return scan();
      });
    return queued;
  };

  const scanInBackground = () => {
    void scan().catch((error) => {
      log.warn(undefined, "Automatic archive scan failed, waiting for next round", {
        error: error instanceof Error ? error.message : String(error),
      });
    });
  };

  return {
    start() {
      if (timer || disposed) return;
      scanInBackground();
      timer = setInterval(scanInBackground, intervalMs);
      timer.unref?.();
    },
    scan,
    dispose() {
      disposed = true;
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
}
