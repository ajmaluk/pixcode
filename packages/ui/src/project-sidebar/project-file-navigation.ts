import {
  buildRemoteHostWorkspaceIdentity,
  type IRemoteProjectService,
  type ProjectSidebarProps,
  type SidebarFileTreeTarget,
  type VirtualProject,
} from "@/project-sidebar/contract.js";
import { attachRemoteProjectWorkspace } from "@/project-sidebar/remote-navigation.js";

/** The file reading target only takes the root selected by the user; the current tab with the same path cannot be used to guess the remote identity. */
export async function resolveProjectFileTarget(input: {
  project: VirtualProject;
  rootPath: string;
  isRemote: boolean;
  props: Pick<
    ProjectSidebarProps,
    | "workspacePath"
    | "workspaceIdentity"
    | "webRemoteControlWorkspaceSwitcher"
    | "onConnectRemote"
    | "onSelectRemoteProject"
    | "onCancelRemoteProject"
  >;
  remoteService?: IRemoteProjectService;
  findSession(identity: string): { sessionId: string } | undefined;
  waitForPendingConnection?(workspaceKey: string): Promise<void>;
  /** This view is still the latest intention; after being replaced, it will no longer connect devices, bind directories, or rewrite tabs. */
  isCurrent(): boolean;
}): Promise<SidebarFileTreeTarget | null> {
  const { project, rootPath, props } = input;
  if (!project.roots.some((root) => root.rootPath === rootPath))
    throw new Error("project.root-not-found");
  const identity = input.isRemote
    ? buildRemoteHostWorkspaceIdentity(project.hostId, rootPath)
    : undefined;
  let sessionId = identity ? input.findSession(identity)?.sessionId : undefined;
  if (props.webRemoteControlWorkspaceSwitcher) {
    if ((props.workspaceIdentity?.trim() || props.workspacePath) !== (identity || rootPath)) {
      await props.webRemoteControlWorkspaceSwitcher.switchWorkspace(identity || rootPath, {
        mobileNavigationIntent: "chat",
        openFileManager: true,
      });
      // Switching will rebuild Root, initialize the file panel by the target page, and the old page will no longer process the target.
      return null;
    }
    // The mobile phone only reuses trusted attachments; it does not call the desktop connector to create a new remote runtime.
    sessionId = identity ? input.findSession(identity)?.sessionId : undefined;
  } else if (identity && !sessionId) {
    if (!input.remoteService) throw new Error("project.connection-unavailable");
    sessionId = await attachRemoteProjectWorkspace({
      hostId: project.hostId,
      workspacePath: rootPath,
      workspaceIdentity: identity,
      remoteService: input.remoteService,
      isCurrent: input.isCurrent,
      findSession: input.findSession,
      waitForPendingConnection: input.waitForPendingConnection,
      connect: props.onConnectRemote,
      bind: (id, path, guard) => props.onSelectRemoteProject(id, path, undefined, identity, guard),
      cancel: props.onCancelRemoteProject,
    });
  }
  return {
    workspacePath: rootPath,
    workspaceName: project.name,
    ...(identity ? { workspaceIdentity: identity } : {}),
    ...(sessionId ? { workspaceRemoteSessionId: sessionId } : {}),
  };
}
