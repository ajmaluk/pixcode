import { useSourceServerDisplayNames } from "@/hooks/useSourceServerDisplayNames.js";
import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import {
  countUnreadTasksSinceBaseline,
  mergeBaselineForHosts,
  type UnreadAtBaseline,
} from "@/project-sidebar/view.js";
import { useProjectTree } from "@/project-sidebar/useProjectTree.js";
import { useProjectSidebarPreferences } from "@/project-sidebar/useProjectSidebarPreferences.js";
import { usePixCodeStoreWithDefault } from "@/store/StoreProvider.js";
import { useTaskGroups } from "@/project-sidebar/useTaskGroups.js";
import { selectSortedProjects } from "@/project-sidebar/view.js";
import { useProjectDisplayOrderSync } from "@/project-sidebar/useProjectDisplayOrderSync.js";

// The subscript baseline anchors the renderer process life cycle instead of the component life cycle: the owner may change due to services switching
// Remount (Root/RootWorkspaceContent/WorkspaceShellLayout three mounting points rely on context to remove duplicates, the same
// There is only one instance at a time) - ref will be absorbed into the new baseline and corner mark after re-hanging and rebuilding.
// Reset to zero; module-level Map is not affected by re-hanging and has the same semantics as "this app is running". Multiple windows for multiple renderers
// The processes are independent of each other and do not affect each other's baselines.
const unreadBaseline: UnreadAtBaseline = new Map();

function useDirectoryState(isDesktop: boolean) {
  const result = useProjectTree(isDesktop);
  // Having a project directory on a mobile phone does not mean that it has Source management rights; the name registry is only subscribed on the desktop, and the mobile phone continues to use the Host directory label.
  const deviceNames = useSourceServerDisplayNames(isDesktop);
  const groups = useTaskGroups(result.factTree);
  const sortedProjects = useMemo(
    () => selectSortedProjects(result.factTree),
    [result.factTree.projects],
  );
  const preferences = useProjectSidebarPreferences(
    sortedProjects,
    result.loading,
    result.availability,
  );
  const projects = useMemo(() => {
    const sorted = preferences.sort(sortedProjects);
    return [...sorted.filter((p) => p.pinned), ...sorted.filter((p) => !p.pinned)];
  }, [sortedProjects, preferences.order]);
  // Before the first reading is completed, projects is just an empty directory. Reporting will cause the phone to briefly return to the position order.
  useProjectDisplayOrderSync(projects, isDesktop && !result.loading);
  // Context is not protected by consumer memo; when the parent updates children, the equivalent directory cannot be broadcast again.
  return useMemo(
    () => ({ ...result, preferences, projects, groups, deviceNames }),
    [result, preferences, projects, groups, deviceNames],
  );
}
type DirectoryState = ReturnType<typeof useDirectoryState>;
const Context = createContext<DirectoryState | null>(null);
type DirectoryActions = {
  commitCreatedTask: DirectoryState["commitCreatedTask"];
  refreshTaskGroups: DirectoryState["groups"]["refresh"];
};
const ActionsContext = createContext<DirectoryActions | null>(null);
type ProjectSelection = Pick<
  DirectoryState,
  | "projects"
  | "availability"
  | "directory"
  | "deviceNames"
  | "error"
  | "service"
  | "remoteService"
  | "refresh"
> & { allProjects: DirectoryState["tree"]["projects"] };
const ProjectSelectionContext = createContext<ProjectSelection | null>(null);
/** The sidebar and composer share reading and preferences to avoid having two project directories after each subscription. */
export function ProjectDirectoryProvider({
  children,
  isDesktop = false,
}: {
  children: ReactNode;
  isDesktop?: boolean;
}) {
  const existing = useContext(Context);
  return existing ? children : <DirectoryOwner isDesktop={isDesktop}>{children}</DirectoryOwner>;
}
function DirectoryOwner({ children, isDesktop }: { children: ReactNode; isDesktop: boolean }) {
  const directory = useDirectoryState(isDesktop);
  // The full directory Context will allow task activities to penetrate memo; broadcasts will be split according to consumption responsibilities on the same owner.
  const {
    commitCreatedTask,
    groups,
    projects,
    availability,
    directory: remoteDirectory,
    deviceNames,
    error,
    service,
    remoteService,
    refresh,
    tree,
  } = directory;
  const actions = useMemo(
    () => ({ commitCreatedTask, refreshTaskGroups: groups.refresh }),
    [commitCreatedTask, groups.refresh],
  );
  const projectSelection = useMemo(
    () => ({
      projects,
      allProjects: tree.projects,
      availability,
      directory: remoteDirectory,
      deviceNames,
      error,
      service,
      remoteService,
      refresh,
    }),
    [
      projects,
      tree.projects,
      availability,
      remoteDirectory,
      deviceNames,
      error,
      service,
      remoteService,
      refresh,
    ],
  );
  // The taskbar/tray corner icon has the same origin as the sidebar blue dot (both count the unread in the authoritative tree), but the counting semantics diverge: blue dot = all unread,
  // Subscript = Unread newly added in this run (baseline demarcation, see below). Hang on Provider owner (Root top level, resident
  // Not uninstalling) instead of ProjectSidebar: Unread changes done in the background during sidebar uninstallation are also synced to the taskbar/tray.
  // Skip when embedding pane/test environment without Provider.
  const platform = useOptionalPlatform();
  // The task notification switch simultaneously gates the taskbar/tray corner icon: Turn off notifications = turn off the resident reminders as well.
  // (Sync 0 clears the corner mark), the blue dot in the sidebar is not affected as the in-app status.
  const notificationEnabled = usePixCodeStoreWithDefault(
    (state) => state.notificationEnabled,
    true,
  );
  // Badge baseline (per-host, see view.ts comments and docs/desktop/windows-taskbar-unread-badge.md for the mechanism):
  // Snapshot the host when it is successfully read for the first time (onlineHostIds are returned explicitly by the read layer, including the empty tree host)
  // Unread; after that, only new unreads outside the baseline will be counted - when the user starts the computer with historical unreads, the marker will be 0, only this time
  // It lights up only after the new run is completed. Run merge every time the tree is refreshed/successful set changes, idempotent: host with established baseline
  // No overwriting, only newly successful hosts are absorbed (when the remote Source Server comes online late, its unread history will be
  // Baseline absorption will not be accidentally lit; an empty host will build an empty baseline first, and the first new unread during runtime will be lit from the first frame).
  useEffect(() => {
    mergeBaselineForHosts(directory.onlineHostIds, directory.tree, unreadBaseline);
  }, [directory.onlineHostIds, directory.tree]);
  const unreadTaskCount = useMemo(
    () => countUnreadTasksSinceBaseline(directory.tree, unreadBaseline),
    [directory.tree],
  );
  useEffect(() => {
    platform?.syncWindowUnreadCount(notificationEnabled ? unreadTaskCount : 0);
  }, [platform, notificationEnabled, unreadTaskCount]);
  return (
    <Context.Provider value={directory}>
      <ActionsContext.Provider value={actions}>
        <ProjectSelectionContext.Provider value={projectSelection}>
          {children}
        </ProjectSelectionContext.Provider>
      </ActionsContext.Provider>
    </Context.Provider>
  );
}
export function useProjectDirectory() {
  const directory = useContext(Context);
  if (!directory) throw new Error("project.directory-provider-required");
  return directory;
}

/** Embedded pane can have no sidebar; full shell must use the same directory owner. */
export function useOptionalProjectDirectory() {
  return useContext(Context);
}

/** Only send directory commands, do not subscribe to task activities. Embedded panes are allowed without a directory owner. */
export function useOptionalProjectDirectoryActions() {
  return useContext(ActionsContext);
}
/** The workspace selector only reads project and device information, and task status does not belong to its display input. */
export function useProjectSelectionDirectory() {
  const selection = useOptionalProjectSelectionDirectory();
  if (!selection) throw new Error("project.directory-provider-required");
  return selection;
}

/** Titles read only project/device information; full directory expansion preferences caused irrelevant session titles to be re-rendered. */
export function useOptionalProjectSelectionDirectory() {
  return useContext(ProjectSelectionContext);
}
