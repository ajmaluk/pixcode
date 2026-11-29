import type { IExtensionsService } from "@pixcode/services";
import { logger } from "@/logger.js";
import { buildWorkbenchReport } from "@/extension-slots/domain/workbenchReport.js";
import type { WorkbenchPaneReport } from "@/extension-slots/contract.js";

// Screen session report (③ Renderer report): Each dialog pane registers its own item, and when it changes, the entire report is synthesized and sent to the Window Host.
// Multiple changes in the same round of event loop (React effect is cleaned first and then registered) are merged into one using queueMicrotask; the content will not be sent if it does not change.
// Event driven, no polling.

export interface WorkbenchReporter {
  /** Register or update a pane; return the unregister function. */
  set(key: string, entry: WorkbenchPaneReport): () => void;
}

const reporters = new WeakMap<IExtensionsService, WorkbenchReporter>();

export function getWorkbenchReporter(service: IExtensionsService): WorkbenchReporter {
  const existing = reporters.get(service);
  if (existing) return existing;
  const panes = new Map<string, WorkbenchPaneReport>();
  let scheduled = false;
  let lastSent = "";
  const flush = () => {
    scheduled = false;
    const report = buildWorkbenchReport(panes.values());
    const serialized = JSON.stringify(report);
    if (serialized === lastSent) return;
    lastSent = serialized;
    // Pane, focus and draft model changes only come here and are infrequent.
    logger.lifecycle.info("[extension-slots] workbench report", {
      sessions: report.sessions.length,
      drafts: report.sessions.filter((session) => session.isDraft).length,
    });
    void service.reportWorkbench(report).catch((error: unknown) => {
      logger.lifecycle.warn("[extension-slots] workbench report failed", {
        message: error instanceof Error ? error.message : String(error),
      });
    });
  };
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(flush);
  };
  const reporter: WorkbenchReporter = {
    set(key, entry) {
      panes.set(key, entry);
      schedule();
      return () => {
        if (panes.get(key) !== entry) return;
        panes.delete(key);
        schedule();
      };
    },
  };
  reporters.set(service, reporter);
  return reporter;
}
