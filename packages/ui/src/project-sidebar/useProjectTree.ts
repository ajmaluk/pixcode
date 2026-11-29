import { flushSync } from "react-dom";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type {
  ProjectTree,
  ProjectTaskRef,
  ProjectAvailability,
  RemoteProjectDirectory,
} from "@/project-sidebar/contract.js";
import { readProjectSidebarTree } from "@/project-sidebar/project-tree-reader.js";
import { stabilizeProjectTree, applyProjectTaskActivities } from "@/project-sidebar/view.js";
import { useBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { useTabStore } from "@/store/TabStoreProvider.js";
import { isWorkspaceTab } from "@/store/tabStore.js";
import { usePixCodeSessionStore } from "@/store/pixcodeSessionStore.js";
import { onTaskNavigationCommitted } from "@/store/pixcodeSessionStoreNavigation.js";
import { useWorkspaceSessionsIndexItems } from "@/v4/useWorkspaceSessionsIndexItems.js";
import { getTaskListRowActivity } from "@/v4/taskListRowActivity.js";
import { getWindowControllerTaskListRegistry } from "@/v4/windowControllerTaskListRegistry.js";
import { buildRemoteHostWorkspaceIdentity } from "@/project-sidebar/contract.js";
import { logger } from "@/logger.js";
import { useProjectUnreadSignals } from "@/project-sidebar/useProjectUnreadSignals.js";
import { areStabilizedValuesEquivalent } from "@/v4/taskListItemStabilization.js";

const subscribeToNothing = () => () => {};
const sameReadErrors = (left: ReadonlyMap<string, string>, right: ReadonlyMap<string, string>) =>
  left.size === right.size && [...left].every(([hostId, message]) => right.get(hostId) === message);
// The successful host collection only publishes new references when the content changes, consistent with the anti-shaking caliber of availability.
const sameOnlineHostIds = (left: ReadonlySet<string>, right: ReadonlySet<string>) =>
  left.size === right.size && [...right].every((hostId) => left.has(hostId));
const sameAvailability = (
  left: ReadonlyMap<string, ProjectAvailability>,
  right: ReadonlyMap<string, ProjectAvailability>,
) =>
  left.size === right.size &&
  [...right].every(([key, value]) => areStabilizedValuesEquivalent(left.get(key), value));
const zeroRevision = () => 0;
const EMPTY: ProjectTree = { projects: [], tasks: [] };
export function useProjectTree(isDesktop = false) {
  const services = useBaseWorkspaceServices();
  // The base service of the remote bridge belongs to Source; the sidebar read, write and failure streams must come from the window directory.
  const directoryServices = services.windowProjectDirectory ?? services;
  const service = directoryServices.projectService;
  const remoteService = directoryServices.remoteProjectService;
  const projectChanges = services.windowProjectDirectory?.changesService;
  const controller = services.windowControllerService;
  const registry = useMemo(
    () => (controller ? getWindowControllerTaskListRegistry(controller) : null),
    [controller],
  );
  const revision = useSyncExternalStore(
    registry?.subscribe ?? subscribeToNothing,
    registry?.getRevision ?? zeroRevision,
    registry?.getRevision ?? zeroRevision,
  );
  const directoryRevision = registry?.getDirectoryRevision() ?? 0;
  const sourceRevision = registry?.getSourceRevision() ?? 0;
  const tabs = useTabStore((state) => state.tabs);
  const version = usePixCodeSessionStore((state) =>
    Object.values(state.workspaces).reduce((n, workspace) => n + workspace.taskListVersion, 0),
  );
  const [tree, setTree] = useState<ProjectTree>(EMPTY);
  const [availability, setAvailability] = useState<ReadonlyMap<string, ProjectAvailability>>(
    new Map(),
  );
  const [directory, setDirectory] = useState<RemoteProjectDirectory>({ hosts: [], entries: [] });
  // The host that successfully obtained the authoritative snapshot in this round (including the empty tree host); the corner baseline uses it to determine the success of the read and does not infer from the tree.
  const [onlineHostIds, setOnlineHostIds] = useState<ReadonlySet<string>>(new Set());
  // The latest project read by Host failed; it is only used for display projection and will not be placed on the disk. It will be cleared the next time it is read successfully.
  const [hostReadErrors, setHostReadErrors] = useState<ReadonlyMap<string, string>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const serial = useRef(0);
  const reads = useMemo(
    () => ({ flight: null as Promise<void> | null, dirty: false }),
    [service, remoteService],
  );
  const pendingCommits = useRef(
    new Set<{
      target: ProjectTaskRef;
      commit(): void;
      organize?(): Promise<void>;
      finish(error?: unknown): void;
    }>(),
  );
  const removeTaskState = usePixCodeSessionStore((state) => state.removeTaskState);
  const accepted = useRef<{
    service: typeof service;
    remote: typeof remoteService;
    tree: ProjectTree;
    errors: ReadonlyMap<string, string>;
  } | null>(null);
  const readOnce = useCallback(async () => {
    const request = serial.current;
    // Read the tasks opened by navigation while in transit (workspaceKey + taskId). See the repair instructions for archive cleaning below.
    const navigatedDuringRead = new Set<string>();
    const navigation = onTaskNavigationCommitted((target) =>
      navigatedDuringRead.add(
        JSON.stringify([target.workspaceIdentity?.trim() || target.workspacePath, target.taskId]),
      ),
    );
    try {
      if (!service) throw new Error("project.service-unavailable");
      const result = await readProjectSidebarTree({
        projectService: service,
        remoteProjectService: remoteService,
      });
      if (request === serial.current) {
        const previous = accepted.current;
        if (previous?.service === service) {
          for (const project of result.tree.projects) {
            const before = previous.tree.projects.find(
              (item) => item.id === project.id && item.hostId === project.hostId,
            );
            if (before && before.primaryRootStatus !== project.primaryRootStatus) {
              logger.debug("[project-sidebar] Project home directory status changes", {
                projectId: project.id,
                hostId: project.hostId,
                previous: before.primaryRootStatus,
                current: project.primaryRootStatus,
              });
            }
          }
        }
        // Reading is triggered by events, and the failure may continue; it is only recorded when the error changes to avoid repeatedly flushing the log for the same fault.
        for (const [hostId, message] of result.errors)
          if (previous?.errors.get(hostId) !== message)
            logger.warn("[project-sidebar] Failed to read remote project", {
              hostId,
              error: message,
            });
        accepted.current = {
          service,
          remote: remoteService,
          tree: result.tree,
          errors: result.errors,
        };
        // Bugfix: Automatic archiving only changes Host archived, and UI cleaning of manual archiving is not performed, causing the list to disappear and details to remain.
        // Only explicit state transitions in accepted snapshots are processed; first archived, offline missing rows, and late responses are not archive events.
        if (previous?.service === service && previous.remote === remoteService) {
          const key = (task: ProjectTree["tasks"][number]) =>
            JSON.stringify([
              task.hostId,
              task.workspaceIdentity?.trim() || task.workspacePath,
              task.taskId,
            ]);
          const before = new Map(previous.tree.tasks.map((task) => [key(task), task]));
          for (const task of result.tree.tasks) {
            if (task.archived && before.get(key(task))?.archived === false) {
              // Reason for fix (PLM-EXT-P3C runtime evidence): The read is single-flight, new changes during the read are only queued to the next round,
              // Snapshots accepted here may have expired. The plug-in "Archive → Unarchive → Open" in about 10ms: readTree reads in
              // Between archiving and unarchiving (archived=true), the snapshot is accepted only after the "open" submission is made, and the newly opened session is cleaned up.
              // When you exit the pane, you cannot exit even if archived=false is read in the next round. Subsequent navigation is intended to be updated and not cleaned up in this round;
              // When the task is indeed still archived, it is displayed as if the archive history was explicitly opened.
              const navigated = JSON.stringify([
                task.workspaceIdentity?.trim() || task.workspacePath,
                task.taskId,
              ]);
              if (navigatedDuringRead.has(navigated)) {
                logger.info(
                  "[project-sidebar] The task is open during reading, archive cleanup is skipped",
                  {
                    taskId: task.taskId,
                    workspacePath: task.workspacePath,
                    workspaceIdentity: task.workspaceIdentity,
                  },
                );
                continue;
              }
              logger.info("[project-sidebar] Display of cleaning tasks after archiving", {
                taskId: task.taskId,
                workspacePath: task.workspacePath,
                workspaceIdentity: task.workspaceIdentity,
              });
              removeTaskState(task.workspacePath, task.taskId, task.workspaceIdentity);
            }
          }
        }
        const ready = [...pendingCommits.current].filter(({ target }) =>
          result.tree.tasks.some(
            (task) =>
              task.taskId === target.taskId &&
              (task.workspaceIdentity?.trim() || task.workspacePath) ===
                (target.workspaceIdentity?.trim() || target.workspacePath),
          ),
        );
        // Root cause: After putting the organization RPC into the shared read barrier, a non-reply request will block the entire directory and all firsts.
        // Organizational actions are submitted independently after real row confirmation; catalog publishing, detail promotion and navigation cancellation do not wait for it.
        for (const pending of ready) {
          if (pending.organize)
            void Promise.resolve()
              .then(pending.organize)
              .catch((cause) =>
                logger.error("[project-sidebar] First organization submission failed", cause),
              );
        }
        const commit = () => {
          setTree((previous) => stabilizeProjectTree(previous, result.tree));
          // The tree has reused equivalent references, but the connection/entry is a new object every RPC, and the entire directory is still broadcast.
          // Compare the complete content at the receiving boundary; connection changes and entry removals are still published, and fields are not ignored in the component memo.
          setAvailability((previous) =>
            sameAvailability(previous, result.availability) ? previous : result.availability,
          );
          setDirectory((previous) =>
            areStabilizedValuesEquivalent(previous, result.directory) ? previous : result.directory,
          );
          setOnlineHostIds((previous) =>
            sameOnlineHostIds(previous, result.onlineHostIds) ? previous : result.onlineHostIds,
          );
          setHostReadErrors((previous) =>
            sameReadErrors(previous, result.errors) ? previous : result.errors,
          );
          setError(null);
          for (const pending of ready) {
            try {
              pending.commit();
              logger.info("[project-sidebar] First catalog and details submission", pending.target);
              pending.finish();
            } catch (cause) {
              pending.finish(cause);
              throw cause;
            }
          }
        };
        // The root cause of the bug: the directory is React state, and the details are bound to an external store; the first launch cannot rely solely on the sequence of events.
        // Guaranteed same visible frame. After the real row arrives, it is submitted here together, and the original initial callback is used.
        if (ready.length) flushSync(commit);
        else commit();
      }
    } catch (cause) {
      if (request === serial.current) {
        setError(String(cause));
        for (const pending of pendingCommits.current) pending.finish(cause);
        logger.error("[project-sidebar] Failed to read project tree", cause);
      }
      // Bug reason: Reading first waits for the remote entry directory; it continues to fail during cold start (such as Source Directory initialization failure),
      // The sidebar doesn't have any snapshots and the local projects are empty too. When there is no successful snapshot, only the local tree is read; when there is a snapshot
      // Keep the last complete tree to avoid canceling ongoing remote navigation, editing and first submission after the remote project disappears.
      if (service && request === serial.current && accepted.current?.service !== service) {
        const local = await readProjectSidebarTree({ projectService: service }).catch(() => null);
        if (local && request === serial.current) {
          // Bug reason: Read-only local tree returns new availability/directory object every time; directory continues to fail every time it is refreshed
          // will rebroadcast the entire sidebar. Use the same equivalence judgment as the successful path, and keep the original reference without changing the content.
          setTree((previous) => stabilizeProjectTree(previous, local.tree));
          setAvailability((previous) =>
            sameAvailability(previous, local.availability) ? previous : local.availability,
          );
          setDirectory((previous) =>
            areStabilizedValuesEquivalent(previous, local.directory) ? previous : local.directory,
          );
          // Reason for the bug: After the success signal (onlineHostIds) of the corner mark baseline was changed to be explicitly released by the reading layer, it was missed here——
          // When the cold start directory continues to fail, Doubi is the only path to publish the tree status, and local has no baseline: during Doubi
          // The new completion is first skipped by the count, and then is absorbed by the first baseline as a whole after the directory is restored. "New for this run" is swallowed.
          // The bottom-level read also goes through readProjectSidebarTree, and the successful set is {"local"}, which is the same as the successful path.
          setOnlineHostIds((previous) =>
            sameOnlineHostIds(previous, local.onlineHostIds) ? previous : local.onlineHostIds,
          );
        }
      }
    } finally {
      navigation.dispose();
      if (request === serial.current) setLoading(false);
    }
  }, [service, remoteService, removeTaskState]);
  const refresh = useCallback(() => {
    reads.dirty = true;
    if (reads.flight) return reads.flight;
    const generation = serial.current;
    const flight = (async () => {
      // Fact changes only mark the next read, and the current results cannot be discarded repeatedly, otherwise continuous changes will starve the list.
      while (reads.dirty && generation === serial.current) {
        reads.dirty = false;
        await readOnce();
      }
    })().finally(() => {
      if (reads.flight === flight) reads.flight = null;
    });
    reads.flight = flight;
    return flight;
  }, [readOnce, reads]);
  const commitCreatedTask = useCallback(
    (
      target: ProjectTaskRef,
      commit: () => void,
      signal?: AbortSignal,
      organize?: () => Promise<void>,
    ) => {
      if (signal?.aborted && !organize) return Promise.resolve();
      return new Promise<void>((resolve, reject) => {
        const complete = (error?: unknown) => {
          signal?.removeEventListener("abort", cancel);
          if (error) reject(error);
          else resolve();
        };
        const cancel = () => {
          // Navigation cancellation immediately ends the UI wait; unconfirmed organizational intents are retained until the real row arrives, and accepted placements are not discarded.
          if (!organize) pendingCommits.current.delete(pending);
          complete();
        };
        const pending = {
          target,
          organize,
          commit: () => {
            if (!signal?.aborted) commit();
          },
          finish(error?: unknown) {
            pendingCommits.current.delete(pending);
            complete(error);
          },
        };
        pendingCommits.current.add(pending);
        if (signal?.aborted) cancel();
        else signal?.addEventListener("abort", cancel, { once: true });
        void refresh();
      });
    },
    [refresh],
  );
  useEffect(
    () => () => {
      serial.current++;
      reads.flight = null;
      for (const pending of pendingCommits.current) pending.finish();
    },
    [reads],
  );
  useEffect(() => {
    void refresh();
  }, [refresh, version, tabs, directoryRevision]);
  const scopes = useMemo(() => {
    const byKey = new Map<string, { workspacePath: string; workspaceIdentity?: string }>();
    for (const task of tree.tasks) byKey.set(task.workspaceIdentity || task.workspacePath, task);
    for (const project of tree.projects)
      for (const root of project.roots) {
        const identity =
          registry && project.hostId !== "local"
            ? buildRemoteHostWorkspaceIdentity(project.hostId, root.rootPath)
            : undefined;
        byKey.set(identity || root.rootPath, {
          workspacePath: root.rootPath,
          ...(identity ? { workspaceIdentity: identity } : {}),
        });
      }
    for (const tab of tabs)
      if (isWorkspaceTab(tab) && !tab.workspaceIdentity && !tab.remoteSessionId)
        byKey.set(tab.workspacePath, { workspacePath: tab.workspacePath });
    return [...byKey.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, { workspacePath, workspaceIdentity }]) => ({
        workspacePath,
        ...(workspaceIdentity ? { workspaceIdentity } : {}),
      }));
  }, [tree, tabs, registry]);
  const scopeKey = JSON.stringify(scopes);
  useProjectUnreadSignals(scopes, refresh, isDesktop);
  const sourceVersion = JSON.stringify(
    directory.hosts.map((host) => [host.id, host.membershipId, host.connectionStatus]).sort(),
  );
  const observeSources = useCallback(async () => {
    if (!registry || !scopes.length) return;
    // It turns out that the activity revision repeatedly registers observations and rereads the directory; observations only change with scope/Source.
    // The return row does not enter the project tree, and an explicit refresh can still retry failed registrations.
    await registry
      .list(
        "project-sidebar-activity",
        {
          controllerRevision: sourceRevision,
          taskListVersionSignature: scopeKey,
          workspaceSourceGenerationSignature: `${sourceRevision}:${sourceVersion}`,
        },
        {
          kind: "timeline",
          workspaceScopes: JSON.parse(scopeKey),
          sortBy: "updated",
          limit: 0,
        },
      )
      .catch((cause) =>
        logger.warn("[project-sidebar] Controller activity subscription failed", cause),
      );
  }, [registry, scopeKey, sourceRevision, sourceVersion]);
  useEffect(() => {
    void observeSources();
  }, [observeSources]);
  const refreshDirectory = useCallback(async () => {
    await Promise.all([refresh(), observeSources()]);
  }, [refresh, observeSources]);
  useEffect(() => {
    // Finder/terminal moving or restoring the directory will not generate project write events; recheck and resume observation when returning to the window.
    const onFocus = () => void refreshDirectory();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refreshDirectory]);
  useEffect(() => {
    const subscriptions = (registry ? [] : scopes).map((scope) =>
      services.pixcodeTaskService.onDynamicWorkspaceEvent(scope)((event) => {
        if (event.type === "workspace_task_list_changed") void refresh();
      }),
    );
    const broadcast = projectChanges
      ? projectChanges.onDidChange(() => void refresh())
      : services.broadcastService.onMessage((event) => {
          if (event.channel === "state:projects") void refresh();
        });
    return () => {
      subscriptions.forEach((subscription) => subscription.dispose());
      broadcast.dispose();
    };
  }, [scopeKey, services, projectChanges, refresh, registry]);
  const activity = useWorkspaceSessionsIndexItems(registry ? [] : scopes);
  const lastDisplay = useRef<ProjectTree>(EMPTY);
  const displayedTree = useMemo(() => {
    const activities = registry
      ? registry.readActivities()
      : activity.items.flatMap((task) => {
          const live = getTaskListRowActivity(task);
          return live
            ? [
                {
                  address: {
                    taskId: task.taskId,
                    workspacePath: task.workspacePath,
                    workspaceIdentity: task.workspaceIdentity,
                  },
                  activity: live,
                },
              ]
            : [];
        });
    const next = applyProjectTaskActivities(tree, activities);
    lastDisplay.current = stabilizeProjectTree(lastDisplay.current, next);
    return lastDisplay.current;
  }, [tree, activity.items, registry, revision]);
  return useMemo(
    () => ({
      tree: displayedTree,
      factTree: tree,
      directory,
      availability,
      onlineHostIds,
      hostReadErrors,
      service,
      remoteService,
      refresh: refreshDirectory,
      commitCreatedTask,
      error,
      loading,
    }),
    [
      displayedTree,
      tree,
      directory,
      availability,
      onlineHostIds,
      hostReadErrors,
      service,
      remoteService,
      refreshDirectory,
      commitCreatedTask,
      error,
      loading,
    ],
  );
}
