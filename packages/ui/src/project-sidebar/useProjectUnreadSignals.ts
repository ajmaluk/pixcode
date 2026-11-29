import { useEffect, useRef } from "react";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import type {
  ProjectTaskRef,
  WebRemoteControlStatus,
  WindowHostTaskUnreadSignal,
} from "@/project-sidebar/contract.js";
import { mutateProjectTask, readProjectTaskMeta } from "@/project-sidebar/task-mutation.js";
import { useBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { useTabStoreApi } from "@/store/TabStoreProvider.js";
import { isWorkspaceTab } from "@/store/tabStore.js";
import { usePixCodeSessionStore } from "@/store/pixcodeSessionStore.js";
import { onTaskNavigationCommitted } from "@/store/pixcodeSessionStoreNavigation.js";
import { logger } from "@/logger.js";

/** Completion of the re-marking record at the front desk: written = written, marker = unread version of the rewritten package (CAS credentials that are automatically cleared). */
interface ForegroundCompletionEntry {
  target: WindowHostTaskUnreadSignal["address"];
  written: boolean;
  marker?: number;
}
type ForegroundCompletionMap = Map<string, ForegroundCompletionEntry>;

/** Directory Provider is the only consumer; only the receiving water level and in-transit commands are saved, and no unread status is saved. */
export function useProjectUnreadSignals(
  scopes: Array<{ workspacePath: string; workspaceIdentity?: string }>,
  refresh: () => Promise<void>,
  observeRemoteViewing = false,
) {
  const services = useBaseWorkspaceServices();
  const availablePlatform = useOptionalPlatform();
  const platform = observeRemoteViewing ? availablePlatform : null;
  const tabs = useTabStoreApi();
  const scopeKey = JSON.stringify(scopes);
  const latestRefresh = useRef(refresh);
  latestRefresh.current = refresh;
  const received = useRef(new Map<string, { updatedAt: number; status: string }>());
  // dependency changes such as useRef instead of Map:scopeKey in the effect will cause the effect to rerun.
  // Records that have not been rewritten/cleared cannot be lost along with the closure.
  const foregroundCompletionsRef = useRef<ForegroundCompletionMap>(new Map());
  // The serial queue and in-transit mark of the same task must survive across effects: effect rerun (scopeKey/services
  // After the change), the unfinished mark-unread of the old instance and the retry/clear of the new instance still share the same chain.
  // Otherwise, the late and old supplementary writing will be dropped into the library after automatic clearing, and unread items that cannot be automatically cleared will be re-created.
  const foregroundQueuesRef = useRef(new Map<string, Promise<void>>());
  // The in-flight write-in is saved according to the task. Promise: focus is earlier than the write-in reply packet arrives, flushThenClear must
  // Wait for the Promise in transit to settle before clearing the marker CAS, otherwise the clearing will fail because the marker cannot be read.
  const foregroundPendingWritesRef = useRef(new Map<string, Promise<void>>());
  const foregroundPendingClearsRef = useRef(new Set<string>());
  const taskKey = (target: ProjectTaskRef) =>
    JSON.stringify([target.workspaceIdentity?.trim() || target.workspacePath, target.taskId]);
  // The queue is hung on the component-level ref: serialized across effects; the command itself is responsible for verifying whether the current record is still valid.
  const enqueueForegroundCommand = (target: ProjectTaskRef, command: () => Promise<void>) => {
    const key = taskKey(target);
    const previous = foregroundQueuesRef.current.get(key) ?? Promise.resolve();
    const current = previous.then(command);
    const settled = current
      .catch(() => {})
      .finally(() => {
        if (foregroundQueuesRef.current.get(key) === settled) {
          foregroundQueuesRef.current.delete(key);
        }
      });
    foregroundQueuesRef.current.set(key, settled);
    return current;
  };
  useEffect(() => {
    let disposed = false;
    const pending = new Set<{
      target: WindowHostTaskUnreadSignal["address"];
      viewed: boolean;
      started: boolean;
    }>();
    const ports = {
      service: services.pixcodeTaskService,
      controller: services.windowControllerService,
    };
    const foregroundCompletions = foregroundCompletionsRef.current;
    // Solution A: When the foreground is completed, the unread data will not be written immediately, but only recorded; it will be rewritten when leaving the window (out of focus/minimized/hidden page).
    // Unread has the marker/blue dot light up and the exact marker written back is pressed automatically when the user returns to the window and the task is still in front of them
    // Clear - does not allow "the blue dot is stuck on the open task, you must click away and then click back". It will never be re-recorded during the focus period.
    // spec: docs/ui/task-unread-state.md passively marks unread "remainder of departure completed by the foreground".
    // The serial queue and in-transit mark for rewriting/clearing are hung on the component-level ref (shared across effects): effect reruns
    // Unfinished commands of the old instance are continued by the new instance according to the shared record, and will not be silently skipped or written repeatedly.
    const flushOnLeave = () => {
      const writes: Array<Promise<void>> = [];
      for (const [key, entry] of foregroundCompletions) {
        if (entry.written) continue;
        // There is a catch-up in progress: wait for it to complete (instead of skipping it). Skipping will cause the following
        // Automatically clear unread markers, and unread markers will be permanently stuck on the open task.
        const pendingWrite = foregroundPendingWritesRef.current.get(key);
        if (pendingWrite) {
          writes.push(pendingWrite);
          continue;
        }
        const command = enqueueForegroundCommand(entry.target, async () => {
          // Late return packets no longer drive the state when the record has been overwritten/cleared by a new signal.
          if (foregroundCompletionsRef.current.get(key) !== entry) return;
          const meta = await mutateProjectTask(
            ports,
            entry.target,
            { kind: "mark-unread" },
            entry.target.remoteSessionId,
          );
          // Set written only if the writing is successful; keep false if it fails, and try again at the next life cycle event without losing the reminder.
          entry.written = true;
          if (meta?.unreadAt != null) entry.marker = meta.unreadAt;
        })
          .then(async () => {
            foregroundPendingWritesRef.current.delete(key);
            if (!disposed) await latestRefresh.current();
          })
          .catch((error: unknown) => {
            foregroundPendingWritesRef.current.delete(key);
            if (!disposed) {
              logger.warn("[project-sidebar] The frontend failed to complete the unread write.", {
                ...entry.target,
                error,
              });
              void latestRefresh.current();
            }
          });
        foregroundPendingWritesRef.current.set(key, command);
        writes.push(command);
      }
      return Promise.all(writes);
    };
    const clearOnFocus = () => {
      for (const [key, entry] of [...foregroundCompletions]) {
        // Only clear the records that "have been added and the task is still in front of you when the user returns to the window";
        // Those that have not been rewritten (have not left yet) are kept as records and wait for the actual departure event.
        if (!entry.written || entry.marker == null) continue;
        // focus and visibilitychange-visible may be sent consecutively: clear out duplicates in transit to avoid repeated mark-reads.
        if (foregroundPendingClearsRef.current.has(key)) continue;
        if (!(isDesktopViewing(entry.target) || isRemoteViewing(entry.target))) continue;
        foregroundPendingClearsRef.current.add(key);
        // mark-read is queued in the same task queue and executed after supplementary writing: at this time, the supplementary write-back packet has arrived and the marker is in place.
        // The marker is still empty, indicating that the rewriting failed (keep the record and try again next time you leave); the record will be removed only after CAS is successful.
        // This command will not be interrupted when the effect is re-run; late return packets will be based on "the record is still there" and will not be silently discarded before clearing.
        void enqueueForegroundCommand(entry.target, async () => {
          if (entry.marker == null) return;
          await mutateProjectTask(
            ports,
            entry.target,
            { kind: "mark-read", expectedUnreadAt: entry.marker },
            entry.target.remoteSessionId,
          );
          if (foregroundCompletionsRef.current.get(key) === entry) {
            foregroundCompletionsRef.current.delete(key);
          }
        })
          .then(async () => {
            foregroundPendingClearsRef.current.delete(key);
            if (!disposed) await latestRefresh.current();
          })
          .catch((error: unknown) => {
            foregroundPendingClearsRef.current.delete(key);
            if (!disposed) {
              logger.warn("[project-sidebar] Foreground completion auto-read failed", {
                ...entry.target,
                error,
              });
              void latestRefresh.current();
            }
          });
      }
    };
    let remoteView: WebRemoteControlStatus["mobileTaskView"];
    let statusEventSeen = false;
    let statusReady = !platform;
    let releaseStatus!: () => void;
    const initialStatus = new Promise<void>((resolve) => {
      releaseStatus = resolve;
    });
    if (statusReady) releaseStatus();
    const isRemoteViewing = (target: WindowHostTaskUnreadSignal["address"]) =>
      remoteView?.taskId === target.taskId &&
      (remoteView.workspaceIdentity?.trim() || remoteView.workspacePath) ===
        (target.workspaceIdentity?.trim() || target.workspacePath) &&
      (!remoteView.remoteSessionId ||
        !target.remoteSessionId ||
        remoteView.remoteSessionId === target.remoteSessionId);
    const acceptStatus = (status: WebRemoteControlStatus) => {
      if (disposed) return;
      // Only consumes the instantaneous view fact after Main validation; neither the last navigation position nor the connection state grace can replace it.
      const previousViewKey = remoteView
        ? JSON.stringify([taskKey(remoteView), remoteView.remoteSessionId])
        : null;
      remoteView = status.mobileTaskView;
      statusReady = true;
      releaseStatus();
      let pendingWrite = false;
      for (const operation of pending)
        if (isRemoteViewing(operation.target)) {
          operation.viewed = true;
          pendingWrite ||= operation.started;
        }
      if (
        !remoteView ||
        previousViewKey === JSON.stringify([taskKey(remoteView), remoteView.remoteSessionId]) ||
        pendingWrite
      )
        return;
      const target = remoteView;
      // The exact return CAS will be used when writing in progress; the authoritative marker will be read only after writing a new view that has been completed.
      // Subsequent completion commands are ranked after this read and CAS, and new markers generated after leaving cannot be read.
      void enqueueForegroundCommand(target, async () => {
        const meta = await readProjectTaskMeta(ports, target, target.remoteSessionId);
        if (disposed || meta?.unreadAt == null) return;
        await mutateProjectTask(
          ports,
          target,
          { kind: "mark-read", expectedUnreadAt: meta.unreadAt },
          target.remoteSessionId,
        );
      })
        .then(() => {
          if (!disposed) return latestRefresh.current();
        })
        .catch((error) => {
          if (!disposed) {
            logger.warn("[project-sidebar] View task read and write failed", { ...target, error });
            void latestRefresh.current();
          }
        });
    };
    // Must be handled event by event; React state batching will lose the "leave immediately after viewing" fact.
    const unsubscribeStatus = platform?.onWebRemoteControlStatusChanged?.((status) => {
      statusEventSeen = true;
      acceptStatus(status);
    });
    if (platform)
      void platform
        .getWebRemoteControlStatus()
        .then((status) => {
          if (!statusEventSeen) acceptStatus(status);
        })
        .catch((error) => {
          if (disposed || statusEventSeen) return;
          // No guessing "already seen" when the status is unreadable, nor letting local completion writes wait forever; new valid views will still converge via exact CAS.
          statusReady = true;
          releaseStatus();
          logger.warn("[project-sidebar] Initial read of view status failed", error);
        });
    const isDesktopViewing = (target: ProjectTaskRef) => {
      const tabState = tabs.getState();
      const tab = tabState.tabs.find((item) => item.id === tabState.activeTabId);
      const key = target.workspaceIdentity?.trim() || target.workspacePath;
      const state = usePixCodeSessionStore.getState();
      const route = state.taskNavHistory.entries[state.taskNavHistory.cursor];
      // Foreground completion only recognizes the complete navigation address; caching activeTaskId or tasks with the same name in other workspaces does not represent the current page.
      return Boolean(
        route?.kind === "task" &&
        route.taskId === target.taskId &&
        (route.workspaceIdentity?.trim() || route.workspacePath) === key &&
        tab &&
        isWorkspaceTab(tab) &&
        (tab.workspaceIdentity?.trim() || tab.workspacePath) === key &&
        state.getWorkspaceState(target.workspacePath, target.workspaceIdentity).activeTaskId ===
          target.taskId,
      );
    };
    // Activating tabs first across workspaces exposes cached tasks, and drafts may retain old history; only the complete target of the selected commit is consumed.
    const onVisibilityChange = () => {
      // Minimize/occlude = leave (rewrite); restore visible = come back (retry rewrite first, then automatically clear the one in front of you).
      if (document.hidden) flushOnLeave();
      else flushThenClear();
    };
    const flushThenClear = async () => {
      // Return to the window/restore visible: wait for the rewrite to be finalized (please add a reminder after the source is restored),
      // Then automatically clear tasks that have been filled in and are still in front of you. Sequential clearing ensures that only written markers are consumed.
      await flushOnLeave();
      clearOnFocus();
    };
    window.addEventListener("blur", flushOnLeave);
    window.addEventListener("focus", flushThenClear);
    document.addEventListener("visibilitychange", onVisibilityChange);
    const navigation = onTaskNavigationCommitted((target) => {
      for (const operation of pending) {
        if (
          operation.target.taskId === target.taskId &&
          (operation.target.workspaceIdentity?.trim() || operation.target.workspacePath) ===
            (target.workspaceIdentity?.trim() || target.workspacePath) &&
          isDesktopViewing(target)
        )
          operation.viewed = true;
      }
    });
    const receive = (signal: WindowHostTaskUnreadSignal) => {
      if (disposed) return;
      const target = signal.address;
      const key = JSON.stringify([
        target.workspaceIdentity?.trim() || target.workspacePath,
        target.taskId,
      ]);
      const previous = received.current.get(key);
      if (
        previous &&
        (previous.updatedAt > signal.updatedAt ||
          (previous.updatedAt === signal.updatedAt && previous.status === signal.status))
      )
        return;
      received.current.set(key, signal);
      if (isDesktopViewing(target) || isRemoteViewing(target)) {
        // When the signal arrives, the page has been hidden (minimized), there will be no blur event, and it will be written directly.
        foregroundCompletions.set(taskKey(target), { target, written: false });
        if (document.hidden) flushOnLeave();
        return;
      }
      // The non-view path should be written as unread, and any remaining foreground completion records should be cleared to avoid repeated write-ins.
      foregroundCompletions.delete(taskKey(target));
      const operation = { target, viewed: false, started: false };
      pending.add(operation);
      let committed = false;
      void enqueueForegroundCommand(target, async () => {
        try {
          if (!statusReady) await initialStatus;
          if (disposed || operation.viewed || isDesktopViewing(target) || isRemoteViewing(target))
            return;
          operation.started = true;
          const meta = await mutateProjectTask(
            ports,
            target,
            { kind: "mark-unread" },
            target.remoteSessionId,
          );
          committed = true;
          if (disposed) return;
          if (operation.viewed && meta?.unreadAt != null)
            await mutateProjectTask(
              ports,
              target,
              { kind: "mark-read", expectedUnreadAt: meta.unreadAt },
              target.remoteSessionId,
            );
        } finally {
          // Removed at the end of JS synchronization to prevent new viewing commands from being lost when the return packet processing is completed but pending.
          pending.delete(operation);
        }
      })
        .then(async () => {
          if (!disposed) await latestRefresh.current();
        })
        .catch((error: unknown) => {
          if (disposed) return;
          if (!committed && received.current.get(key) === signal) received.current.delete(key);
          logger.warn("[project-sidebar] Failed to complete unread writes in the background", {
            ...target,
            error,
          });
          void latestRefresh.current();
        })
        .finally(() => pending.delete(operation));
    };
    const subscriptions = services.windowControllerService
      ? [services.windowControllerService.onDynamicTaskUnreadSignal()(receive)]
      : scopes.map((scope) =>
          services.pixcodeTaskService.onDynamicWorkspaceEvent(scope)((event) => {
            if (
              event.type !== "workspace_task_list_changed" ||
              event.reason !== "task_status_changed" ||
              event.unreadSignal !== "background_terminal" ||
              !event.taskMeta ||
              (event.taskMeta.status !== "completed" && event.taskMeta.status !== "error")
            )
              return;
            receive({
              address: {
                taskId: event.taskId ?? event.taskMeta.taskId,
                workspacePath: event.workspacePath,
                ...(event.workspaceIdentity ? { workspaceIdentity: event.workspaceIdentity } : {}),
              },
              updatedAt: event.taskMeta.updatedAt,
              status: event.taskMeta.status,
            });
          }),
        );
    return () => {
      disposed = true;
      subscriptions.forEach((subscription) => subscription.dispose());
      navigation.dispose();
      unsubscribeStatus?.();
      window.removeEventListener("blur", flushOnLeave);
      window.removeEventListener("focus", flushThenClear);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      releaseStatus();
    };
  }, [services, tabs, platform, services.windowControllerService ? "controller" : scopeKey]);
}
