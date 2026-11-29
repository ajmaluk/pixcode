import { useEffect } from "react";
import type {
  IPlatformService,
  WebRemoteControlRendererActionRequest,
  WebRemoteControlRendererActionResult,
} from "@pixcode/shared";
import { useBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { resolveRemoteWorkspaceSessionIdForTarget } from "@/hooks/useResolvedRemoteWorkspaceSessionId.js";
import { mutateProjectTask } from "@/project-sidebar/task-mutation.js";
import type {
  IProjectService,
  IWindowControllerService,
  IPixCodeTaskService,
} from "@/project-sidebar/contract.js";
import { useRemoteWorkspaceSessionStore } from "@/store/remoteWorkspaceSessionStore.js";
import { usePixCodeSessionStore } from "@/store/pixcodeSessionStore.js";
import { logger } from "@/logger.js";

export interface WebRemoteControlRendererActionPorts {
  services: {
    pixcodeTaskService: IPixCodeTaskService;
    windowControllerService?: IWindowControllerService;
    /** Desktop only scratch workspace Directory creation capabilities (~/PixCodeProject/<name>). */
    fileService: { createScratchWorkspace(params: { name: string }): Promise<{ path: string }> };
    projectService?: IProjectService;
  };
  resolveRemoteSessionId: (target: {
    workspacePath: string;
    workspaceIdentity?: string;
  }) => string | null;
  removeTaskState: (workspacePath: string, taskId: string, workspaceIdentity?: string) => void;
}

async function createLocalProject(
  ports: WebRemoteControlRendererActionPorts,
  name: string,
): Promise<{ workspacePath: string; projectId?: string; hostId?: string }> {
  // Directory and checksum multiplexing desktop scratch workspace:~/PixCodeProject/<name>, the directory with the same name can be reused idempotently.
  const { path: workspacePath } = await ports.services.fileService.createScratchWorkspace({ name });
  const projectService = ports.services.projectService;
  if (!projectService) return { workspacePath };
  // When the same directory has been registered as a project, it can be reused directly to avoid repeated clicks on the mobile phone to generate multiple projects with the same root.
  const existing = (await projectService.readProjects()).find(
    (project) =>
      !project.deleted &&
      !project.legacySingleRoot &&
      project.roots.some((root) => root.rootPath === workspacePath),
  );
  const project =
    existing ??
    (await projectService.saveProject({
      name,
      defaultName: name,
      roots: [workspacePath],
      primaryRoot: workspacePath,
    }));
  return { workspacePath, projectId: project.id, hostId: project.hostId };
}

/**
 * Perform mobile actions. Pinned/Archived and sidebar useProjectTaskActions have the same mutateProjectTask path.
 * After writing, the host's state:projects broadcast drives the desktop sidebar and mobile rereading, and no additional snapshots are pushed here.
 */
export async function executeWebRemoteControlRendererAction(
  request: WebRemoteControlRendererActionRequest,
  ports: WebRemoteControlRendererActionPorts,
): Promise<WebRemoteControlRendererActionResult> {
  if (request.kind === "workspace-create") {
    return {
      requestId: request.requestId,
      success: true,
      ...(await createLocalProject(ports, request.name)),
    };
  }
  const target = {
    taskId: request.taskId,
    workspacePath: request.workspacePath,
    ...(request.workspaceIdentity ? { workspaceIdentity: request.workspaceIdentity } : {}),
  };
  const taskPorts = {
    service: ports.services.pixcodeTaskService,
    controller: ports.services.windowControllerService,
  };
  const remoteSessionId = ports.resolveRemoteSessionId(target);
  if (request.kind === "task-pin") {
    await mutateProjectTask(
      taskPorts,
      target,
      { kind: "pin", pinned: request.pinned },
      remoteSessionId,
    );
  } else {
    await mutateProjectTask(
      taskPorts,
      target,
      { kind: "archive", archived: request.archived },
      remoteSessionId,
    );
    // Consistent with sidebar archiving: clear the session status of this window after archiving, otherwise the main area will continue to display archived tasks; canceling the archive will not clear it.
    if (request.archived) {
      ports.removeTaskState(target.workspacePath, target.taskId, target.workspaceIdentity);
    }
  }
  return { requestId: request.requestId, success: true };
}

/** Root-level registration: Only the desktop platform provides this IPC, and the web/mobile shell layer is naturally skipped. */
export function useWebRemoteControlRendererActions(platform: IPlatformService): void {
  const services = useBaseWorkspaceServices();
  useEffect(() => {
    if (!platform.onWebRemoteControlRendererAction) return;
    return platform.onWebRemoteControlRendererAction(async (request) => {
      try {
        return await executeWebRemoteControlRendererAction(request, {
          services,
          resolveRemoteSessionId: (target) =>
            resolveRemoteWorkspaceSessionIdForTarget({
              workspacePath: target.workspacePath,
              workspaceIdentity: target.workspaceIdentity,
              state: useRemoteWorkspaceSessionStore.getState(),
            }),
          removeTaskState: (...args) => usePixCodeSessionStore.getState().removeTaskState(...args),
        });
      } catch (error) {
        logger.warn("[web-remote-control] Mobile phone action execution failed", {
          kind: request.kind,
          error,
        });
        return {
          requestId: request.requestId,
          success: false,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    });
  }, [platform, services]);
}
