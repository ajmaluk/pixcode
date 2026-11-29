import type { AppSessionRef } from "@pixcode/session-control/contracts";
import {
  ExtensionError,
  SESSION_LIST_MAX_ROWS,
  type SessionListEvent,
  type SessionListRow,
} from "@pixcode/shared/extension-host";
import type { WindowHostControllerTaskRow } from "@pixcode/shared/pixcode-protocol-v4";
import type { ServiceLogger } from "#src/logger/serviceLogger.js";
import type { CapabilitySubscription } from "#src/extensions/capabilityTypes.js";

// Session List Pump (docs/plugins/extension-host.md §17.5, P3b): Read the task projection of the Window Host controller, and the desktop sidebar,
// The same copy for mobile phone. Only subscribe to the projection when there are subscribers to the list, and unsubscribe when the last one unsubscribes.
//
//   Controller projection ──onChange──► Map to list row v1 ──► Compare with the previous row by row ──► delta (rev plus one)
//   New subscriber ──► Current entire snapshot (rev unchanged)
//
// Each callback of projection is compared according to the mapped row: only the activity time changes during streaming, the mapped row remains unchanged, and no increment is pushed.

/** Controller projection injected by the Window Host host (only within this process, not on any RPC channel). */
export interface ExtensionTaskRowsSource {
  read(): readonly WindowHostControllerTaskRow[];
  /** Any change in the projection row will be called back; it will be called back immediately when subscribing. */
  subscribe(onChange: () => void): { dispose(): void };
}

export interface SessionListPumpDeps {
  taskRows: ExtensionTaskRowsSource | undefined;
  localSourceServerId(): string | undefined;
  logger: Pick<ServiceLogger, "debug" | "info">;
}

export interface SessionListPump {
  subscribe(pluginId: string): CapabilitySubscription<SessionListEvent>;
  dispose(): void;
}

interface Entry {
  row: SessionListRow;
  json: string;
}

interface Running {
  subscription: { dispose(): void };
  entries: Map<string, Entry>;
  truncated: boolean;
}

const refKey = (ref: AppSessionRef) =>
  `${ref.sourceServerId ?? ""}\0${ref.workspaceIdentity?.trim() || ref.workspacePath}\0${ref.sessionId}`;

/** controller's liveStatus → session-control summary's status. */
function statusOf(liveStatus: WindowHostControllerTaskRow["liveStatus"]): SessionListRow["status"] {
  if (liveStatus === "running") return "running";
  if (liveStatus === "waiting") return "needs_attention";
  return "idle";
}

/** list row v1. The projection has no project ownership, so the reference does not have a project (write operations accept references without a project). */
function toRow(task: WindowHostControllerTaskRow, localSourceServerId: string): SessionListRow {
  const { address, meta, membership } = task;
  return {
    session: {
      kind: "app",
      sourceServerId: address.sourceServerId ?? localSourceServerId,
      workspacePath: address.workspacePath,
      ...(address.workspaceIdentity ? { workspaceIdentity: address.workspaceIdentity } : {}),
      sessionId: address.taskId,
    },
    title: meta.title,
    status: statusOf(task.liveStatus),
    ...(meta.updatedAt ? { updatedAt: new Date(meta.updatedAt).toISOString() } : {}),
    archived: membership.archived,
    pinned: membership.pinned,
    sourceAvailability: task.sourceAvailability,
  };
}

export function createSessionListPump(deps: SessionListPumpDeps): SessionListPump {
  const listeners = new Set<(event: SessionListEvent) => void>();
  let running: Running | null = null;
  let rev = 0;

  /** Mapping, take the first SESSION_LIST_MAX_ROWS rows in descending order by updatedAt (the same time, sort by reference, the result is stable). */
  const project = (source: ExtensionTaskRowsSource, local: string) => {
    const rows = source.read().map((task) => {
      const row = toRow(task, local);
      return { key: refKey(row.session), row, updatedAt: task.meta.updatedAt ?? 0 };
    });
    rows.sort((a, b) => b.updatedAt - a.updatedAt || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    const visible = rows.slice(0, SESSION_LIST_MAX_ROWS);
    return {
      entries: new Map(visible.map(({ key, row }) => [key, { row, json: JSON.stringify(row) }])),
      truncated: rows.length > visible.length,
    };
  };

  const snapshotEvent = (state: Running): SessionListEvent => ({
    kind: "snapshot",
    rev,
    sessions: [...state.entries.values()].map((entry) => entry.row),
    ...(state.truncated ? { truncated: true as const } : {}),
  });

  const refresh = (source: ExtensionTaskRowsSource, local: string) => {
    const state = running;
    if (!state) return;
    const next = project(source, local);
    const upserted: SessionListRow[] = [];
    for (const [key, entry] of next.entries) {
      if (state.entries.get(key)?.json !== entry.json) upserted.push(entry.row);
    }
    const removed = [...state.entries]
      .filter(([key]) => !next.entries.has(key))
      .map(([, entry]) => entry.row.session);
    state.entries = next.entries;
    state.truncated = next.truncated;
    if (upserted.length === 0 && removed.length === 0) return;
    rev += 1;
    const event: SessionListEvent = { kind: "delta", rev, upserted, removed };
    // Same frequency as session changes: only remember debug.
    deps.logger.debug(
      undefined,
      `session list delta rev=${rev} upserted=${upserted.length} removed=${removed.length}`,
    );
    for (const listener of listeners) listener(event);
  };

  const start = (source: ExtensionTaskRowsSource, local: string): Running => {
    if (running) return running;
    const initial = project(source, local);
    const state: Running = { subscription: { dispose() {} }, ...initial };
    running = state;
    // When subscribing, the projection will call back immediately: the content is the same as initial and no increment will be generated.
    state.subscription = source.subscribe(() => refresh(source, local));
    deps.logger.info(undefined, `session list pump started rows=${state.entries.size}`);
    return state;
  };

  const stop = () => {
    const state = running;
    if (!state) return;
    running = null;
    state.subscription.dispose();
    deps.logger.info(undefined, "session list pump stopped");
  };

  return {
    subscribe: (pluginId) => (listener, fail) => {
      const source = deps.taskRows;
      const local = deps.localSourceServerId();
      if (!source || !local) {
        fail(new ExtensionError("unavailable", "the session list is unavailable"));
        return { dispose() {} };
      }
      const state = start(source, local);
      listeners.add(listener);
      deps.logger.debug(undefined, `session list subscriber added plugin=${pluginId}`);
      listener(snapshotEvent(state));
      let disposed = false;
      return {
        dispose() {
          if (disposed) return;
          disposed = true;
          listeners.delete(listener);
          if (listeners.size === 0) stop();
        },
      };
    },
    dispose() {
      listeners.clear();
      stop();
    },
  };
}
