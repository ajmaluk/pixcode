import { useCallback, useEffect, useRef } from "react";
import type {
  IRemoteProjectService,
  ProjectSidebarProps,
  ProjectTask,
  RemoteProjectDirectory,
  VirtualProject,
} from "@/project-sidebar/contract.js";
import { getPathLeaf } from "@/lib/path.js";
import { resolveProjectFileTarget } from "@/project-sidebar/project-file-navigation.js";
import { useRemoteWorkspaceSessionStore } from "@/store/remoteWorkspaceSessionStore.js";
import { useRemoteWorkspaceConnectionGate } from "@/project-sidebar/useRemoteWorkspaceConnectionGate.js";

export function useProjectFileTree(
  props: ProjectSidebarProps,
  directory: RemoteProjectDirectory,
  remoteService?: IRemoteProjectService,
) {
  const {
    workspacePath,
    workspaceIdentity,
    webRemoteControlWorkspaceSwitcher,
    onConnectRemote,
    onSelectRemoteProject,
    onCancelRemoteProject,
    onOpenFileManager,
    fileTreeOpenRequest,
    reconnectingRemoteWorkspaceKeys,
  } = props;
  const { hosts } = directory;
  const request = useRef(0);
  const waitForConnection = useRemoteWorkspaceConnectionGate(reconnectingRemoteWorkspaceKeys);
  const consumedRequest = useRef<ProjectSidebarProps["fileTreeOpenRequest"]>(null);
  useEffect(
    () => () => {
      request.current++;
    },
    [],
  );
  useEffect(() => {
    const next = fileTreeOpenRequest;
    if (!next || consumedRequest.current === next || !onOpenFileManager) return;
    consumedRequest.current = next;
    request.current++;
    onOpenFileManager(next.target);
  }, [fileTreeOpenRequest, onOpenFileManager]);
  const openFiles = useCallback(
    async (project: VirtualProject, rootPath: string) => {
      const generation = ++request.current;
      const isCurrent = () => generation === request.current;
      // Bug reason: Generation only blocks the file panel at the end, and the replaced old request will still connect to the device and bind after waiting for the reconnection to complete.
      // Bind will switch tabs, create new drafts, and steal in-flight connections to the same device, causing the latest request to fail. Now leave the generation to navigation
      // and bind, the old request exits before initiating the connection, taking over the connection and writing the tab; the replacement is the user's new intention, and the old request does not prompt an error.
      const target = await resolveProjectFileTarget({
        isCurrent,
        project,
        rootPath,
        props: {
          workspacePath,
          workspaceIdentity,
          webRemoteControlWorkspaceSwitcher,
          onConnectRemote,
          onSelectRemoteProject,
          onCancelRemoteProject,
        },
        remoteService,
        isRemote: hosts.some((host) => host.id === project.hostId),
        findSession: (identity) =>
          Object.values(useRemoteWorkspaceSessionStore.getState().sessionsById).find(
            (session) => session.workspaceIdentity === identity,
          ),
        waitForPendingConnection: waitForConnection,
      }).catch((error: unknown) => {
        if (isCurrent()) throw error;
        return null;
      });
      // Reason: The connection may be completed later than another view/close, the old target must not overwrite the latest file tree selection.
      if (target && isCurrent()) onOpenFileManager?.(target);
    },
    // Reason: Relying on the entire props will propagate irrelevant changes such as the back button to all projects; retain real navigation dependencies and cancel generation.
    [
      workspacePath,
      workspaceIdentity,
      webRemoteControlWorkspaceSwitcher,
      onConnectRemote,
      onSelectRemoteProject,
      onCancelRemoteProject,
      onOpenFileManager,
      hosts,
      remoteService,
      waitForConnection,
    ],
  );

  const openTaskFiles = useCallback(
    async (task: ProjectTask, remoteSessionId?: string) => {
      const generation = ++request.current;
      const identity = task.workspaceIdentity?.trim();
      const key = identity || task.workspacePath;
      if (
        webRemoteControlWorkspaceSwitcher &&
        (workspaceIdentity?.trim() || workspacePath) !== key
      ) {
        await webRemoteControlWorkspaceSwitcher.switchWorkspace(key, {
          taskHostId: task.hostId,
          fileTreeTaskId: task.taskId,
          mobileNavigationIntent: "chat",
        });
        // Cross-workspace file requests are consumed by the new Root, and tags cannot be created again for old pages.
        return;
      }
      if (generation !== request.current) return;
      const sessions = useRemoteWorkspaceSessionStore.getState();
      const sessionId = identity
        ? (sessions.sessionIdByWorkspaceIdentity[identity] ?? remoteSessionId)
        : undefined;
      const session = sessionId ? sessions.sessionsById[sessionId] : undefined;
      // Reason: The remote cwd can have the same name as the local one; it only accepts the session corresponding to the identity of the task and cannot return to the local machine for reading.
      // The mobile bridge stores the identity binding separately in the index and does not necessarily write session metadata repeatedly.
      if (
        identity &&
        (!session ||
          (sessions.sessionIdByWorkspaceIdentity[identity] !== sessionId &&
            session.workspaceIdentity !== identity))
      )
        throw new Error("project.connection-unavailable");
      // The worktree task's files are in its own cwd, not in the project home directory (docs/git/worktree.md §3.7).
      const filesPath = task.cwd ?? task.workspacePath;
      onOpenFileManager?.({
        workspacePath: filesPath,
        workspaceName: getPathLeaf(filesPath) || filesPath,
        ...(identity ? { workspaceIdentity: identity, workspaceRemoteSessionId: sessionId } : {}),
      });
    },
    [webRemoteControlWorkspaceSwitcher, workspaceIdentity, workspacePath, onOpenFileManager],
  );
  return { openFiles, openTaskFiles };
}
