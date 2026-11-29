import { useCallback, useRef, useState } from "react";
import type { RemoteProjectEntry, VirtualProject } from "@/project-sidebar/contract.js";
import {
  formatCountMessage,
  type ProjectManagementRow,
} from "@/project-sidebar/project-management-view.js";
import { useProjectDirectory } from "@/project-sidebar/ProjectDirectoryProvider.js";
import { formatProjectError, projectKey } from "@/project-sidebar/view.js";
import { dismissToast, toast, updateToast } from "@/components/ui/toast.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import { formatBytes } from "@/resource-manager/resourceUsageView.js";

/** Items successfully removed in this batch; the remote portal is captured before removal and re-registered according to the original projectId / roots / membership when revoked. */
interface RemovedProject {
  row: ProjectManagementRow;
  entry?: RemoteProjectEntry;
  membershipId?: string;
}
export interface ProjectManagementFailure {
  kind: "remove" | "undo" | "restore" | "purge";
  count: number;
  name: string;
  reason: string;
  retry(): Promise<void>;
}

/** Measurement summary for "Also delete PixCode data" in confirmation dialog; only includes local candidates. */
export interface ProjectDataTotals {
  projects: number;
  sessions: number;
  sessionBytes: number;
  checkpointBytes: number;
  memoryBytes: number;
  totalBytes: number;
}
export interface ProjectRemovalOptions {
  /** When deleting data is checked, it is the total measurement amount at the time of confirmation; it can be defaulted when retrying (the progress is only advanced by the number of items). */
  deleteData?: { totalBytes?: number };
}

/** Data is only deleted locally: the data of the remote project is on its device, and the entry removal does not involve data. */
export const isProjectDataCandidate = (row: ProjectManagementRow) =>
  row.removal === "delete" && row.project.hostId === "local";

export function useProjectManagement() {
  const directory = useProjectDirectory();
  const { intl } = usePixCodeIntl();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ProjectManagementFailure | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);
  const latest = useRef(directory);
  latest.current = directory;
  // The banner only displays the cause itself without the "Error:" prefix; known error codes are still translated according to the project copy.
  const format = (cause: unknown) =>
    formatProjectError(cause instanceof Error ? cause.message : cause, intl.formatMessage);

  /**
   * Batches are executed sequentially in the order they were initiated: no concurrency and no discarding. The body can return the result callback, which will be executed after the refresh of this batch is completed (also executed if the refresh fails).
   * Bugfix: Operations initiated while the original batch is in transit are directly ignored. The toast will always close after being clicked, so click "Undo" in both cases.
   * All were swallowed silently, and the project can no longer be undone: ① The undo toast pops up before the end of refresh() of this batch; ② The toast of the previous batch
   * The user initiated a new batch while it was still visible (remote removal may last several seconds). Now the toast will not be played until the end of this batch, and the operation will be sent later.
   * Wait in line instead of being dropped. Queued duplicate removal is skipped because the row is no longer in the tree; undo and redo are inherently idempotent.
   */
  const exclusive = (body: () => Promise<(() => void) | void>) => {
    pending.current++;
    setBusy(true);
    const run = queue.current.then(async () => {
      setFailure(null);
      let report: (() => void) | void = undefined;
      try {
        report = await body();
        await latest.current.refresh();
      } finally {
        if (--pending.current === 0) setBusy(false);
        report?.();
      }
    });
    queue.current = run.catch(() => {});
    return run;
  };
  const fail = (
    kind: ProjectManagementFailure["kind"],
    failed: { name: string; cause: unknown }[],
    retry: () => Promise<void>,
  ) => {
    if (!failed.length) return;
    setFailure({
      kind,
      count: failed.length,
      name: failed[0]!.name,
      reason: format(failed[0]!.cause),
      retry,
    });
  };

  /** Read-only measurement; returns null when the old Agent is not supported and the service is unavailable, and the dialog box hides the options accordingly. */
  // Stable reference: Press "Batch + Measurement Function" in the dialog box to trigger measurement, and the function will be remeasured every time it is rendered.
  const measureData = useCallback(
    async (rows: readonly ProjectManagementRow[]): Promise<ProjectDataTotals | null> => {
      const ids = rows.filter(isProjectDataCandidate).map((row) => row.project.id);
      const service = latest.current.service;
      if (!ids.length || !service) return null;
      try {
        const { projects } = await service.measureProjectData(ids, "local");
        const sum = (pick: (entry: (typeof projects)[number]) => number) =>
          projects.reduce((total, entry) => total + pick(entry), 0);
        const totals = {
          projects: ids.length,
          sessions: sum((entry) => entry.sessions),
          sessionBytes: sum((entry) => entry.sessionBytes),
          checkpointBytes: sum((entry) => entry.checkpointBytes),
          memoryBytes: sum((entry) => entry.memoryBytes),
        };
        return {
          ...totals,
          totalBytes: totals.sessionBytes + totals.checkpointBytes + totals.memoryBytes,
        };
      } catch (cause) {
        logger.warn("[project-management] Failed to measure project data", {
          count: ids.length,
          cause,
        });
        return null;
      }
    },
    [],
  );

  /**
   * Delete the data of the removed native projects one by one, while displaying a persistent progress toast. The session is still running but is retained, or there are files that cannot be deleted.
   * Projects are considered failed: they remain soft deleted and can be restored or just retried.
   */
  const purgeRows = async (rows: readonly ProjectManagementRow[], totalBytes?: number) => {
    const failed: { row: ProjectManagementRow; cause: unknown }[] = [];
    let freed = 0;
    let done = 0;
    const progress = () => ({
      value: totalBytes ? freed / totalBytes : done / rows.length,
      label: totalBytes
        ? intl.formatMessage(
            { id: "projectManagement.data.progressAmount" },
            { done: formatBytes(freed), total: formatBytes(totalBytes) },
          )
        : formatBytes(freed),
      tone: "destructive" as const,
    });
    const id = toast(formatCountMessage(intl, "projectManagement.data.progress", rows.length), {
      position: "bottom-center",
      dedupeKey: "project-management-data-progress",
      variant: "info",
      durationMs: 0,
      progress: progress(),
    });
    for (const row of rows) {
      try {
        if (!latest.current.service) throw new Error("project.service-unavailable");
        const result = await latest.current.service.deleteProjectData(row.project.id, "local");
        freed += result.freedBytes;
        if (result.runningSessions > 0) throw new Error("project.data-session-running");
        if (result.referencedSessions > 0) throw new Error("project.data-session-referenced");
        if (result.failed > 0) throw new Error("project.data-delete-failed");
      } catch (cause) {
        failed.push({ row, cause });
        logger.error("[project-management] Failed to delete project data", {
          projectId: row.project.id,
          cause,
        });
      }
      done++;
      updateToast(id, { progress: progress() });
    }
    dismissToast(id);
    return { freed, failed };
  };

  const purge = (rows: readonly ProjectManagementRow[]) =>
    exclusive(async () => {
      const { freed, failed } = await purgeRows(rows);
      fail(
        "purge",
        failed.map(({ row, cause }) => ({ name: row.project.name, cause })),
        () => purge(failed.map(({ row }) => row)),
      );
      const succeeded = rows.length - failed.length;
      if (!succeeded) return;
      return () =>
        resultToast(
          formatCountMessage(intl, "projectManagement.data.deletedToast", succeeded, {
            size: formatBytes(freed),
          }),
        );
    });

  const resultToast = (message: string) =>
    toast(message, {
      position: "bottom-center",
      dedupeKey: "project-management-result",
      variant: "success",
      dismissible: true,
      dismissLabel: intl.formatMessage({ id: "projectManagement.dismiss" }),
    });

  /** purgeAlso: Items that have been removed and only need data deletion (the previous batch of data deletion failed, and the deletion failed and was retried). */
  const remove = (
    rows: readonly ProjectManagementRow[],
    options: ProjectRemovalOptions = {},
    purgeAlso: readonly ProjectManagementRow[] = [],
  ) =>
    exclusive(async () => {
      // Fixed identity collection at confirmation; subsequent refreshes, searches, or repeated clicks cannot expand the confirmed batch.
      const candidates = [...new Map(rows.map((row) => [row.key, row])).values()];
      const removed: RemovedProject[] = [];
      const failed: { row: ProjectManagementRow; cause: unknown }[] = [];
      for (const row of candidates) {
        const current = latest.current;
        // After confirmation, lines that have been deleted elsewhere or whose entry has been changed will be skipped directly, and no reissue command will be issued in the new state.
        const alive = current.tree.projects.some(
          (project) => projectKey(project) === row.key && !project.deleted,
        );
        const entryId = current.availability.get(row.key)?.entryId;
        if (!alive || (row.removal === "entry" && entryId !== row.entryId)) continue;
        try {
          if (row.removal === "delete") {
            if (!current.service) throw new Error("project.service-unavailable");
            await current.service.deleteProject(row.project.id, row.project.hostId);
            removed.push({ row });
          } else if (row.removal === "entry" && row.entryId) {
            if (!current.remoteService) throw new Error("remote-project.entry-not-found");
            const entry = current.directory.entries.find((item) => item.id === row.entryId);
            await current.remoteService.removeEntry(row.entryId);
            removed.push({
              row,
              ...(entry ? { entry } : {}),
              ...(row.host ? { membershipId: row.host.membershipId } : {}),
            });
          }
        } catch (cause) {
          failed.push({ row, cause });
          logger.error("[project-management] Failed to remove project", {
            projectId: row.project.id,
            hostId: row.project.hostId,
            removal: row.removal,
            cause,
          });
        }
      }
      if (options.deleteData) {
        const local = [
          ...removed.map(({ row }) => row).filter(isProjectDataCandidate),
          ...purgeAlso,
        ];
        // The item leaves the list first, and data deletion continues in the background; a refresh failure does not block deletion, and will be refreshed again at the end of this batch.
        if (local.length) await latest.current.refresh().catch(() => {});
        const purged = local.length
          ? await purgeRows(local, options.deleteData.totalBytes)
          : { freed: 0, failed: [] };
        const purgeFailed = purged.failed.map(({ row }) => row);
        // Reason for repair: Two banners were written to the same failure one after another. The removal failure covered the data deletion failure, and there is no retry entry for the latter.
        // Banners that failed to be removed are given priority and their retries are rerun in the same batch along with those items whose data removal failed.
        if (failed.length)
          fail(
            "remove",
            failed.map(({ row, cause }) => ({ name: row.project.name, cause })),
            () =>
              remove(
                failed.map(({ row }) => row),
                { deleteData: {} },
                purgeFailed,
              ),
          );
        else
          fail(
            "purge",
            purged.failed.map(({ row, cause }) => ({ name: row.project.name, cause })),
            () => purge(purgeFailed),
          );
        if (!removed.length) return;
        // Without undo: The local project cannot be restored. Only undoing the remote entry will be misleading.
        return () =>
          resultToast(
            formatCountMessage(intl, "projectManagement.data.removedToast", removed.length, {
              size: formatBytes(purged.freed),
            }),
          );
      }
      fail(
        "remove",
        failed.map(({ row, cause }) => ({ name: row.project.name, cause })),
        () => remove(failed.map(({ row }) => row)),
      );
      if (!removed.length) return;
      return () =>
        toast(formatCountMessage(intl, "projectManagement.removedToast", removed.length), {
          position: "bottom-center",
          dedupeKey: "project-management-result",
          // The default style does not render action buttons; results with undo use the notice (info) style.
          variant: "info",
          dismissible: true,
          dismissLabel: intl.formatMessage({ id: "projectManagement.dismiss" }),
          actionLabel: intl.formatMessage({ id: "projectManagement.undo" }),
          onAction: () => void undo(removed),
        });
    });

  const undo = (removed: readonly RemovedProject[]) =>
    exclusive(async () => {
      const failed: { item: RemovedProject; cause: unknown }[] = [];
      let restored = 0;
      for (const item of removed) {
        const { row, entry } = item;
        try {
          if (row.removal === "delete") {
            await latest.current.service!.restoreProject(row.project.id, row.project.hostId);
          } else {
            // The old portal without projectId does not have a remote identity. Re-registration will turn into another project and will only fail.
            if (!entry?.projectId || !latest.current.remoteService)
              throw new Error("project.undo-unavailable");
            await latest.current.remoteService.addEntry({
              hostId: entry.hostId,
              ...(item.membershipId ? { expectedMembershipId: item.membershipId } : {}),
              project: { projectId: entry.projectId, name: entry.name, roots: entry.roots },
            });
          }
          restored++;
        } catch (cause) {
          failed.push({ item, cause });
          logger.error("[project-management] Undo removal failed", {
            projectId: row.project.id,
            hostId: row.project.hostId,
            cause,
          });
        }
      }
      if (restored) restoredToast(restored);
      fail(
        "undo",
        failed.map(({ item, cause }) => ({ name: item.row.project.name, cause })),
        () => undo(failed.map(({ item }) => item)),
      );
    });

  const restore = (project: VirtualProject) =>
    exclusive(async () => {
      try {
        await latest.current.service!.restoreProject(project.id, project.hostId);
        restoredToast(1);
      } catch (cause) {
        logger.error("[project-management] Failed to restore project", {
          projectId: project.id,
          cause,
        });
        fail("restore", [{ name: project.name, cause }], () => restore(project));
      }
    });

  const restoredToast = (count: number) =>
    toast(formatCountMessage(intl, "projectManagement.restoredToast", count), {
      position: "bottom-center",
      dedupeKey: "project-management-result",
    });

  return {
    ...directory,
    busy,
    failure,
    remove,
    restore,
    measureData,
    dismissFailure: () => setFailure(null),
  };
}
