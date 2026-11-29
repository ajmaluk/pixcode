import {
  WORKBENCH_REPORT_MAX_SESSIONS,
  type WorkbenchReport,
  type WorkbenchReportSession,
} from "@pixcode/shared/extension-host";
import type { WorkbenchPaneReport } from "@/extension-slots/contract.js";

// Pure function: combine the reports of each pane into a screen session report (docs/plugins/extension-host.md §3.4).

/** When the same session appears in multiple panes, it will only be reported once; if any pane has focus, it is focused. Panes that do not yet have valid sessions are not reported. */
export function buildWorkbenchReport(panes: Iterable<WorkbenchPaneReport>): WorkbenchReport {
  const bySession = new Map<string, WorkbenchReportSession>();
  for (const pane of panes) {
    if (!pane.sessionId) continue;
    const existing = bySession.get(pane.sessionId);
    if (existing) {
      existing.focused ||= pane.focused;
      continue;
    }
    bySession.set(pane.sessionId, {
      sessionId: pane.sessionId,
      workspace: {
        workspacePath: pane.workspacePath,
        ...(pane.workspaceIdentity ? { workspaceIdentity: pane.workspaceIdentity } : {}),
      },
      isDraft: pane.isDraft,
      focused: pane.focused,
      ...(pane.isDraft && pane.draftModel ? { draftModel: pane.draftModel } : {}),
    });
  }
  // The sequence is stable: the serialization result will not change even if the report content does not change, and the receiver will remove duplicates accordingly.
  const sessions = [...bySession.values()].sort((a, b) => a.sessionId.localeCompare(b.sessionId));
  return { sessions: sessions.slice(0, WORKBENCH_REPORT_MAX_SESSIONS) };
}
