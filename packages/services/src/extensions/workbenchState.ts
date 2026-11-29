import { Emitter, type Event } from "@pixcode/rpc";
import {
  toWorkbenchSessions,
  workspaceScopeKey,
  type WorkbenchReport,
  type WorkbenchReportSession,
  type WorkbenchSession,
  type WorkspaceRef,
} from "@pixcode/shared/extension-host";

// Session on screen (docs/plugins/extension-host.md §3.4, §3.5 ③): The only owner is the Renderer.
// Window Host only holds the latest report, replaces the entire report, and does not maintain the second session state.

export interface WorkbenchState {
  /** Renderer report: Entire replacement. */
  report(next: WorkbenchReport): void;
  /** Expand visible sessions (selected models without drafts). */
  sessions(): WorkbenchSession[];
  /** An item in the report (containing draft selected models), for Window Host's own use only. */
  find(sessionId: string): WorkbenchReportSession | undefined;
  /** The workspace that appears in the report (deduplication), by which Data Pump subscribes to CLI notifications. */
  workspaces(): WorkspaceRef[];
  /** Triggered when the expanded visible session list changes (draft to model does not count). */
  readonly onDidChangeSessions: Event<WorkbenchSession[]>;
  /** Triggered every time the report is used for data pump (draft to model, workspace increase or decrease). */
  readonly onDidChangeReport: Event<WorkbenchReport>;
  dispose(): void;
}

export function createWorkbenchState(): WorkbenchState {
  let current: WorkbenchReport = { sessions: [] };
  let publicKey = "[]";
  const sessionsChanged = new Emitter<WorkbenchSession[]>();
  const reportChanged = new Emitter<WorkbenchReport>();
  return {
    report(next) {
      current = next;
      reportChanged.fire(next);
      const sessions = toWorkbenchSessions(next);
      const key = JSON.stringify(sessions);
      if (key === publicKey) return;
      publicKey = key;
      sessionsChanged.fire(sessions);
    },
    sessions: () => toWorkbenchSessions(current),
    find: (sessionId) => current.sessions.find((session) => session.sessionId === sessionId),
    workspaces() {
      const byKey = new Map<string, WorkspaceRef>();
      for (const session of current.sessions) {
        byKey.set(workspaceScopeKey(session.workspace), session.workspace);
      }
      return [...byKey.values()];
    },
    onDidChangeSessions: sessionsChanged.event,
    onDidChangeReport: reportChanged.event,
    dispose() {
      sessionsChanged.dispose();
      reportChanged.dispose();
    },
  };
}

/**
 * Subscribe to CLI notifications by workspace: Subscribe to workspaces that appear in reports; the subscription itself does not start the CLI (the agent service distributes events by workspace key).
 *
 * Only increase, not decrease, until the data pump stops (no extended subscription) and then all unsubscribe. Reason: A workspace that is off-screen may still have requests in transit
 * (For example, when switching to another workspace, the previous main wheel request is still being streamed.) Unsubscribing by report will miss its notification and generation rate.
 * Reports were briefly empty during draft first handover, that was a bug on the Renderer side, fixed in the Warmup Coordinator (§16.11).
 */
export function createWorkspaceSubscriptions<T>(
  subscribe: (workspace: WorkspaceRef) => Event<T> | undefined,
  onEvent: (workspace: WorkspaceRef, event: T) => void,
  onSubscribed?: (workspaceKey: string) => void,
): { sync(workspaces: readonly WorkspaceRef[]): void; disposeAll(): void; size(): number } {
  const active = new Map<string, { dispose(): void }>();
  return {
    sync(workspaces) {
      for (const workspace of workspaces) {
        const key = workspaceScopeKey(workspace);
        if (active.has(key)) continue;
        const event = subscribe(workspace);
        if (!event) continue;
        active.set(
          key,
          event((payload) => onEvent(workspace, payload)),
        );
        onSubscribed?.(key);
      }
    },
    disposeAll() {
      for (const subscription of active.values()) subscription.dispose();
      active.clear();
    },
    size: () => active.size,
  };
}
