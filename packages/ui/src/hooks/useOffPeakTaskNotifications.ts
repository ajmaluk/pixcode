import { useEffect, useRef } from "react";
import type { IPlatformService } from "@pixcode/shared";
import type { PixCodeOffPeakTaskStatus } from "@pixcode/shared";
import type { IOffPeakTaskService } from "@pixcode/services";
import type { IntlInstance } from "@/i18n/index.js";
import { logger } from "@/logger.js";

// System notifications for idle tasks (notifications; authoritative path within the application, click on the notification to jump to the session; style to be designed).
// Global mounting (App root, one copy per window): main process dispatchTaskNotification press (status:taskId) for 3s to remove duplicates,
// Only one window will be displayed for repeated triggering, so there is no need to select the main window. Polling is independent of host sync (renderer has no sqlite access).

const OFF_PEAK_NOTIFICATION_POLL_MS = 30_000;

/** Off-Peak aggregation only notifies the final state; permission/elicitation is handled by the ordinary session notification link to avoid repeated notifications. */
function notifiableStatus(status: PixCodeOffPeakTaskStatus): "completed" | "failed" | null {
  if (status === "completed") return "completed";
  if (status === "failed") return "failed";
  return null;
}

export function useOffPeakTaskNotifications(params: {
  offPeakTaskService: IOffPeakTaskService;
  platform: Pick<IPlatformService, "showTaskNotification"> | null | undefined;
  enabled: boolean;
  formatMessage: IntlInstance["formatMessage"];
}): void {
  const { offPeakTaskService, platform, enabled, formatMessage } = params;
  // offPeakTaskId → last seen state; only triggered on the edge of "new → notification state" to avoid retransmission in each round.
  const seenStatusRef = useRef(new Map<string, PixCodeOffPeakTaskStatus>());

  useEffect(() => {
    if (!enabled || !platform) return;
    let disposed = false;

    const tick = async () => {
      try {
        const tasks = await offPeakTaskService.list();
        if (disposed) return;
        const seen = seenStatusRef.current;
        const alive = new Set<string>();
        for (const task of tasks) {
          alive.add(task.offPeakTaskId);
          const previous = seen.get(task.offPeakTaskId);
          seen.set(task.offPeakTaskId, task.status);
          if (previous === task.status) continue;
          const kind = notifiableStatus(task.status);
          if (!kind) continue;
          // When the first time you see it, it is the final state (such as the stock when you first open the app). Historical notifications will not be reissued, but will only be notified when the actual conversion occurs.
          if (previous === undefined) continue;
          const titleKey =
            kind === "completed" ? "offPeak.notify.completed.title" : "offPeak.notify.failed.title";
          const bodyKey =
            kind === "completed" ? "offPeak.notify.completed.body" : "offPeak.notify.failed.body";
          try {
            platform.showTaskNotification({
              // Click to jump and use the taskId of the run session (the final state without a session cannot be jumped, use offPeakTaskId for the taskId).
              taskId: task.sessionId ?? task.conversationId ?? task.offPeakTaskId,
              status: kind === "completed" ? "completed" : "failed",
              title: formatMessage({ id: titleKey }),
              body: formatMessage({ id: bodyKey }, { title: task.title || task.prompt }),
            });
          } catch (error) {
            logger.warn("[off-peak] notification dispatch failed", error);
          }
        }
        // Clean up disappeared (deleted) tasks to prevent the Map from growing indefinitely.
        for (const id of seen.keys()) {
          if (!alive.has(id)) seen.delete(id);
        }
      } catch (error) {
        logger.warn("[off-peak] notification poll failed", error);
      }
    };

    void tick();
    const timer = setInterval(() => void tick(), OFF_PEAK_NOTIFICATION_POLL_MS);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, [enabled, platform, offPeakTaskService, formatMessage]);
}
