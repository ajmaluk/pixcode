import type { IProjectService, ProjectDirectories } from "#src/project/contract.js";
import type { IRemoteProjectService, RemoteProjectHost } from "#src/remote-projects/contract.js";
import type { WindowHostRemoteWorkspaceDescriptor } from "@pixcode/shared";
export type { ProjectDirectories, WindowHostRemoteWorkspaceDescriptor };
export interface ProjectNavigationRequest {
  projectId?: string | null;
  hostId?: string;
  draftId?: string;
  reuseDraft?: boolean;
  task?: { taskId: string; workspaceKey: string };
}
export interface ProjectNavigationResult extends ProjectDirectories {
  hostId: string;
  /** Returned by window Registry admission; there is no remote descriptor locally. */
  remote?: WindowHostRemoteWorkspaceDescriptor;
}
export interface ProjectNavigationPort {
  projectService: Pick<
    IProjectService,
    "readProjects" | "readTree" | "prepareSession" | "resolveSessionDirectories"
  >;
  remoteProjectService: Pick<IRemoteProjectService, "readDirectory">;
  readConnectionOwner(hostId: string): object | undefined;
  /** Only reuse online physical connections; await assertCurrent before submitting the Registry. If it fails, it will only recycle its own provisional scope. */
  openRemoteWorkspace(input: {
    host: RemoteProjectHost;
    directories: ProjectDirectories;
    owner: object;
    assertCurrent(): Promise<void>;
  }): Promise<WindowHostRemoteWorkspaceDescriptor>;
}
/** Window Host is responsible for directory resolution and admission; main does not interpret project/task, nor does it create physical connections. */
export interface ProjectWorkspaceNavigation {
  prepare(request: ProjectNavigationRequest): Promise<ProjectNavigationResult>;
}
