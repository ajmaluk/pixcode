import {
  buildRemoteHostWorkspaceIdentity,
  parseRemoteWorkspaceIdentity,
} from "@/project-sidebar/contract.js";
import type {
  ProjectTask,
  ProjectTree,
  VirtualProject,
  RemoteProjectDirectory,
  RemoteProjectEntry,
  ProjectAvailability,
  WindowHostTaskAddress,
  WindowHostControllerTaskActivity,
} from "@/project-sidebar/contract.js";
import { attachTaskListRowActivity } from "@/v4/taskListRowActivity.js";
import { compareTaskListItemsByTime, comparePixCodeTaskListItems } from "@/lib/taskListOrdering.js";
import { buildTaskEntityKey } from "@/lib/taskQueryCache.js";
import { LEGACY_SINGLE_ROOT_PROJECT_PREFIX } from "@/project-sidebar/contract.js";
import {
  areStabilizedValuesEquivalent,
  stabilizeTaskListItems,
} from "@/v4/taskListItemStabilization.js";

/** The active state only overwrites the UI sidecar of existing rows; the Controller snapshot cannot replace the row collection and facts of the project tree. */
export function applyProjectTaskActivities(
  tree: ProjectTree,
  activities: readonly {
    address: WindowHostTaskAddress;
    activity: WindowHostControllerTaskActivity;
  }[],
): ProjectTree {
  const byKey = new Map(
    activities.map(({ address, activity }) => [buildTaskEntityKey(address), activity]),
  );
  return {
    ...tree,
    tasks: tree.tasks.map((task) => {
      const activity = byKey.get(buildTaskEntityKey(task));
      return activity ? attachTaskListRowActivity(task, activity) : task;
    }),
  };
}

/** Reuse equivalent objects to preserve row memo; organization changes and activities are compared, and old project ownership is not stuck on the row. */
export function stabilizeProjectTree(previous: ProjectTree, next: ProjectTree): ProjectTree {
  const previousProjects = new Map(
    previous.projects.map((project) => [projectKey(project), project]),
  );
  let sameProjects = previous.projects.length === next.projects.length;
  const projects = next.projects.map((project, index) => {
    const old = previousProjects.get(projectKey(project));
    const stable = old && areStabilizedValuesEquivalent(old, project) ? old : project;
    if (previous.projects[index] !== stable) sameProjects = false;
    return stable;
  });
  const tasks = stabilizeTaskListItems(previous.tasks, next.tasks);
  return sameProjects &&
    tasks === previous.tasks &&
    areStabilizedValuesEquivalent(previous.deletedTasks, next.deletedTasks)
    ? previous
    : { ...next, projects: sameProjects ? previous.projects : projects, tasks };
}

export type ProjectRowSelection =
  | { kind: "project"; projectId: string | null; hostId?: string }
  | { kind: "timeline" }
  | { kind: "unread" }
  | { kind: "pinned" };

/** The selector and row list share the same comparator to prevent the timeline from being overwritten by run priority during rendering. */
export function compareProjectTaskRows(
  left: ProjectTask,
  right: ProjectTask,
  kind: ProjectRowSelection["kind"],
): number {
  return (
    (kind === "timeline" || kind === "unread"
      ? compareTaskListItemsByTime(left, right, "updated")
      : comparePixCodeTaskListItems(left, right, "updated")) ||
    JSON.stringify([right.hostId, buildTaskEntityKey(right)]).localeCompare(
      JSON.stringify([left.hostId, buildTaskEntityKey(left)]),
    )
  );
}
/** The display is derived only from rows that Host has submitted; identical cwds do not represent identical items. */
export function selectProjectRows(
  tree: ProjectTree,
  selection: ProjectRowSelection,
): ProjectTask[] {
  if (selection.kind === "unread")
    return selectUnreadProjectRows(tree).sort((left, right) =>
      compareProjectTaskRows(left, right, selection.kind),
    );
  return tree.tasks
    .filter((task) => {
      if (selection.kind === "pinned") return task.pinned && !task.archived;
      if (selection.kind === "timeline") return !task.archived;
      return (
        task.projectId === selection.projectId &&
        (!selection.hostId || task.hostId === selection.hostId) &&
        !task.archived &&
        !task.pinned
      );
    })
    .sort((left, right) => compareProjectTaskRows(left, right, selection.kind));
}

export function projectHasUnread(
  tree: ProjectTree,
  project: Pick<VirtualProject, "id" | "hostId">,
): boolean {
  // Sticking to the top only changes the display position, but does not change the item ownership; it cannot be summarized only from the visible rows that are truncated/excluded from the top.
  return tree.tasks.some(
    (task) =>
      task.projectId === project.id &&
      task.hostId === project.hostId &&
      !task.archived &&
      Boolean(task.unreadAt),
  );
}

/**
 * The unread count of the taskbar/Dock corner icon: has the same origin as the sidebar blue dot (the authoritative tree of host readTree),
 * The filter conditions are consistent with projectHasUnread (non-archive + unreadAt), press host+workspace+task to remove duplicates.
 * You cannot read the renderer's taskListCache/taskQueryCache: they only load the list of active workspaces,
 * When there are blue dots in the background work area, the two caches are empty and the corner markers will be lost.
 *
 * The semantics of the corner mark is "the new unreads added during this app run": the existing historical unreads at startup will not be lit. See the baseline.
 * mergeBaselineForHostsInTree. Demarcation uses task identity (key) instead of time comparison - remote workspace
 * unreadAt is written by the remote clock, and will be penetrated by the clock deviation when compared with the local "start time"; the entire identity comparison process
 * Homologous (two reads from the same tree), no external variables. spec see docs/desktop/windows-taskbar-unread-badge.md.
 */

/**
 * Start baseline: hostId → unread snapshot (key → unreadAt) when the host is read successfully for the first time.
 * Process memory will not be dropped to disk or written back, and will be destroyed along with the process (it will be cleared when the app is restarted).
 * The granularity is host instead of a global snapshot: the directory tree is gradually completed by host (remote Source Server
 * If the connection is later than the first read, if the first read fails, the local solution will be taken). A global snapshot will record the unread history of the late host.
 * Misjudged to be new for this run.
 */
export type UnreadAtBaseline = Map<string, Map<string, number>>;

/**
 * Idempotent merge: Only snapshots are taken of hosts in onlineHostIds that have not yet been baselined, and hosts that have already been baselined are not overwritten.
 *
 * onlineHostIds is the "host collection that successfully obtained authoritative snapshots this round" explicitly returned by the reading layer (including the returned
 * host of an empty tree), cannot be inferred from tree: cached item lines are still entered into the tree when the remote read fails (showing projection),
 * The task is only one of the results of success - the empty tree host has no tasks. If the task inference is successful, the
 * When the first new one is not read into the tree, it will be counted and skipped due to "host has no baseline", and then it will be absorbed by the first baseline.
 * The new events in this run are swallowed and the index is always 0. If the empty host is successfully read under the explicit collection, an empty baseline will be established.
 * Subsequent new unreads are correctly lit from the first frame.
 *
 * Baseline snapshot iterates through all tree.tasks instead of showing the selector selectUnreadProjectRows: the latter
 * Exclude archived tasks, and restore archives only by changing archived and leaving unreadAt - if the archive has not been read, it will not enter the baseline.
 * The moment of recovery will be misjudged as a newly completed light-up corner mark. Archive/project visibility only constrains the current count, not the baseline.
 */
export function mergeBaselineForHosts(
  onlineHostIds: ReadonlySet<string>,
  tree: ProjectTree,
  baseline: UnreadAtBaseline,
): void {
  for (const hostId of onlineHostIds) {
    if (baseline.has(hostId)) continue;
    const hostBaseline = new Map<string, number>();
    for (const task of tree.tasks) {
      if (task.hostId !== hostId || task.unreadAt == null) continue;
      const key = unreadTaskKey(task);
      // Just keep the first value of the same key: the baseline only takes the "marker at the snapshot time", and repeated rows do not change the semantics.
      if (!hostBaseline.has(key)) hostBaseline.set(key, task.unreadAt);
    }
    baseline.set(hostId, hostBaseline);
  }
}

export function countUnreadTasksSinceBaseline(
  tree: ProjectTree,
  baseline: UnreadAtBaseline,
): number {
  let count = 0;
  for (const task of selectUnreadProjectRows(tree)) {
    if (task.unreadAt == null) continue;
    const hostBaseline = baseline.get(task.hostId);
    // The host has no baseline yet = it has not yet been read successfully: the entire host is not counted. Its history will be unread next time
    // Merge is absorbed when establishing the baseline (the unread data in transit at the moment when the host is read successfully is merged into it, which belongs to the startup boundary).
    if (!hostBaseline) continue;
    const baselineAt = hostBaseline.get(unreadTaskKey(task));
    // key is not in the baseline = new unreads appeared after the host went online; unreadAt is different from the baseline = the baseline task is completed again.
    if (baselineAt === undefined || baselineAt !== task.unreadAt) count += 1;
  }
  return count;
}

function unreadTaskKey(task: ProjectTask): string {
  return JSON.stringify([
    task.hostId,
    task.workspaceIdentity?.trim() || task.workspacePath,
    task.taskId,
  ]);
}

/** Filtering and tags share the same collection to prevent the unread list from displaying historical orphan tasks that cannot correspond to the tags. */
function selectUnreadProjectRows(tree: ProjectTree): ProjectTask[] {
  // Only the items actually rendered in the sidebar are counted (not soft deleted): orphan tasks (the item does not exist) and deleted items
  // There is no blue dot on the interface for unread items, and only a ghost reminder of “corner mark but no blue dot” will be generated.
  const renderedProjectKeys = new Set(
    tree.projects
      .filter((project) => !project.deleted)
      .map((project) => `${project.hostId}::${project.id}`),
  );
  const seen = new Set<string>();
  const rows: ProjectTask[] = [];
  for (const task of tree.tasks) {
    if (task.archived || !task.unreadAt) {
      continue;
    }

    // Visibility aligned rendering partitions: the top area is rendered across projects; the local non-project task area is only rendered
    // null-project tasks with host=local; remaining tasks must belong to the rendering project.
    const visible =
      task.pinned ||
      (task.projectId == null && task.hostId === "local") ||
      renderedProjectKeys.has(`${task.hostId}::${task.projectId}`);
    if (!visible) {
      continue;
    }

    const key = unreadTaskKey(task);
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push(task);
  }

  return rows;
}

export function projectKey(project: Pick<VirtualProject, "id" | "hostId">): string {
  return JSON.stringify([project.hostId, project.id]);
}

export function resolveEntryProject(
  entry: RemoteProjectEntry,
  tree: ProjectTree,
): VirtualProject | undefined {
  const exact = tree.projects.find(
    (project) => project.hostId === entry.hostId && project.id === entry.projectId,
  );
  if (exact) return exact;
  const legacyRoot =
    entry.projectId?.startsWith(LEGACY_SINGLE_ROOT_PROJECT_PREFIX) && entry.roots.length === 1
      ? entry.roots[0]!.rootPath
      : entry.projectId
        ? undefined
        : entry.legacyWorkspace?.workspacePath;
  const candidates = tree.projects.filter(
    (project) =>
      project.hostId === entry.hostId &&
      !project.deleted &&
      legacyRoot !== undefined &&
      project.roots.some((root) => root.rootPath === legacyRoot),
  );
  return candidates.length === 1 ? candidates[0] : undefined;
}

/** Aggregation is a display projection and does not copy remote facts; only the local entry basic cache is retained after offline. */
export function mergeProjectTrees(
  local: ProjectTree,
  directory: RemoteProjectDirectory,
  remote: ReadonlyMap<string, ProjectTree>,
): {
  tree: ProjectTree;
  availability: Map<string, ProjectAvailability>;
  /**
   * The set of hosts that successfully obtained authoritative snapshots in this round (local + remote hosts that successfully read, including hosts that returned empty trees).
   * Consumers such as the corner mark baseline need to use it to determine "read success" and cannot be inferred from the tree: the cache item line is at the remote end
   * When it fails, it still enters the tree (displays the projection), and the task is only one of the results of success but not all (an empty tree host has no tasks).
   */
  onlineHostIds: Set<string>;
} {
  const projects = [...local.projects];
  const tasks = [...local.tasks];
  const deletedTasks = [...(local.deletedTasks ?? [])];
  const availability = new Map(
    local.projects.map((project) => [projectKey(project), { online: true } as ProjectAvailability]),
  );
  const retainedHosts = new Set(directory.hosts.map((host) => host.id));
  for (const entry of directory.entries) {
    if (!retainedHosts.has(entry.hostId)) continue;
    const tree = remote.get(entry.hostId);
    const resolved = tree && resolveEntryProject(entry, tree);
    const source: VirtualProject = resolved ?? {
      id: entry.projectId ?? `legacy:${entry.id}`,
      hostId: entry.hostId,
      name: entry.name,
      roots: entry.roots,
      pinned: false,
      // Reason for the bug: The cache line has been written to death and has not been deleted. Items deleted online reappear when offline or remote reading fails; read and refresh the written deleted state cache.
      deleted: entry.deleted === true,
      nameOverridden: false,
      position: projects.length,
      createdAt: 0,
      updatedAt: 0,
    };
    const project =
      entry.initialPosition == null ? source : { ...source, position: entry.initialPosition };
    const key = projectKey(project);
    if (!availability.has(key)) projects.push(project);
    availability.set(key, {
      entryId: entry.id,
      ...(entry.initialPosition == null ? {} : { upgradeEntryId: entry.id }),
      online: Boolean(resolved),
      ...(!resolved && tree ? { unresolved: true } : {}),
    });
  }
  for (const [hostId, tree] of remote) {
    if (!retainedHosts.has(hostId)) continue;
    deletedTasks.push(...(tree.deletedTasks ?? []).filter((task) => task.hostId === hostId));
    for (const task of tree.tasks) {
      if (task.hostId !== hostId) continue;
      if (
        task.projectId == null ||
        availability.get(projectKey({ hostId, id: task.projectId }))?.online
      )
        tasks.push(task);
    }
  }
  // The tree of member instances other than retainedHosts has been eliminated at the reading layer, and is converged again according to the entry list;
  // local is always successful (the local readTree has returned when it is merged).
  const onlineHostIds = new Set<string>(["local"]);
  for (const hostId of remote.keys()) {
    if (retainedHosts.has(hostId)) onlineHostIds.add(hostId);
  }
  return {
    tree: { projects, tasks, ...(deletedTasks.length ? { deletedTasks } : {}) },
    availability,
    onlineHostIds,
  };
}

/** Host position only serves as a seed for first initialization of the console; actual display order is overridden by sidebar preferences. */
export function selectSortedProjects(tree: ProjectTree): VirtualProject[] {
  return tree.projects
    .filter((project) => !project.deleted)
    .sort((a, b) => a.position - b.position);
}

export function projectSourceServerId(project: VirtualProject): string | undefined {
  return project.hostId === "local"
    ? undefined
    : parseRemoteWorkspaceIdentity(
        buildRemoteHostWorkspaceIdentity(project.hostId, project.roots[0]?.rootPath ?? "/"),
      )?.sourceServerId;
}

/** Internal error codes are only used for judgment; display the known status of boundary translation and retain diagnostic information for unknown service errors. */
export function formatProjectError(
  cause: unknown,
  formatMessage: (descriptor: { id: string }) => string,
): string {
  const code = cause instanceof Error ? cause.message : String(cause);
  if (code === "remote-project.host-removed") return formatMessage({ id: "project.hostRemoved" });
  if (code === "project.connection-unavailable")
    return formatMessage({ id: "project.connectionUnavailable" });
  if (code === "project.undo-unavailable") return formatMessage({ id: "project.undoUnavailable" });
  if (code === "project.data-session-running")
    return formatMessage({ id: "project.dataSessionRunning" });
  if (code === "project.data-session-referenced")
    return formatMessage({ id: "project.dataSessionReferenced" });
  if (code === "project.data-delete-failed")
    return formatMessage({ id: "project.dataDeleteFailed" });
  if (code === "project.data-unavailable") return formatMessage({ id: "project.dataUnavailable" });
  return String(cause);
}
