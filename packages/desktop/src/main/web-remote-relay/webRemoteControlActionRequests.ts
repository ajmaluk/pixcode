import {
  normalizeWebRemoteControlWorkspaceName,
  resolveWebRemoteControlWorkspaceKey,
  type WebRemoteControlAppPayload,
  type WebRemoteControlTaskArchiveRequestPayload,
  type WebRemoteControlTaskPinRequestPayload,
  type WebRemoteControlWorkspaceCreateRequestPayload,
} from "@pixcode/shared";
import type {
  WebRemoteControlRendererActionInput,
  WebRemoteControlRendererActionSuccess,
} from "#src/main/web-remote-relay/webRemoteControlRendererAction.js";

export type WebRemoteControlActionRequestPayload =
  | WebRemoteControlTaskPinRequestPayload
  | WebRemoteControlTaskArchiveRequestPayload
  | WebRemoteControlWorkspaceCreateRequestPayload;

export type RunWebRemoteControlRendererAction = (
  windowId: number,
  action: WebRemoteControlRendererActionInput,
) => Promise<WebRemoteControlRendererActionSuccess>;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function taskTarget(
  request: WebRemoteControlTaskPinRequestPayload | WebRemoteControlTaskArchiveRequestPayload,
) {
  return {
    taskId: request.taskId,
    workspacePath: request.workspacePath,
    ...(request.workspaceIdentity ? { workspaceIdentity: request.workspaceIdentity } : {}),
  };
}

/**
 * Mobile action request → response payload. Only protocol translation is done, and execution is left to Renderer;
 * Any failure will be converted into a success:false response to ensure that the mobile terminal will not wait for timeout due to desktop abnormality.
 */
export async function respondToWebRemoteControlActionRequest(
  windowId: number,
  request: WebRemoteControlActionRequestPayload,
  runRendererAction: RunWebRemoteControlRendererAction | undefined,
): Promise<WebRemoteControlAppPayload> {
  switch (request.pixcode_type) {
    case "task-pin-request":
      try {
        if (!runRendererAction) throw new Error("Task pin is unavailable on this desktop.");
        await runRendererAction(windowId, {
          kind: "task-pin",
          ...taskTarget(request),
          pinned: request.pinned,
        });
        return {
          pixcode_type: "task-pin-response",
          requestId: request.requestId,
          taskId: request.taskId,
          success: true,
          pinned: request.pinned,
        };
      } catch (error) {
        return {
          pixcode_type: "task-pin-response",
          requestId: request.requestId,
          taskId: request.taskId,
          success: false,
          error: errorMessage(error),
        };
      }
    case "task-archive-request": {
      const archived = request.archived ?? true;
      try {
        if (!runRendererAction) throw new Error("Task archive is unavailable on this desktop.");
        await runRendererAction(windowId, {
          kind: "task-archive",
          ...taskTarget(request),
          archived,
        });
        return {
          pixcode_type: "task-archive-response",
          requestId: request.requestId,
          taskId: request.taskId,
          success: true,
          archived,
        };
      } catch (error) {
        return {
          pixcode_type: "task-archive-response",
          requestId: request.requestId,
          taskId: request.taskId,
          success: false,
          error: errorMessage(error),
        };
      }
    }
    case "workspace-create-request":
      try {
        // Illegal names are directly rejected in Main and do not allow mobile phone input to enter the Renderer or file system.
        const name = normalizeWebRemoteControlWorkspaceName(request.name);
        if (!runRendererAction)
          throw new Error("Workspace creation is unavailable on this desktop.");
        const result = await runRendererAction(windowId, { kind: "workspace-create", name });
        if (!result.workspacePath) throw new Error("Workspace creation returned no path.");
        return {
          pixcode_type: "workspace-create-response",
          requestId: request.requestId,
          success: true,
          workspacePath: result.workspacePath,
          workspaceKey: resolveWebRemoteControlWorkspaceKey({
            workspacePath: result.workspacePath,
          }),
          ...(result.projectId ? { projectId: result.projectId } : {}),
          ...(result.hostId ? { hostId: result.hostId } : {}),
        };
      } catch (error) {
        return {
          pixcode_type: "workspace-create-response",
          requestId: request.requestId,
          success: false,
          error: errorMessage(error),
        };
      }
  }
}
