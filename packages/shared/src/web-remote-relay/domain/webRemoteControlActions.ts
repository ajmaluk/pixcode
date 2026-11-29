/**
 * Mobile phone remote control task pinning/archiving and new local project contract.
 *
 * Starting from 3.16, the task list is read by the mobile phone via RPC `project.readTree`, and L2 only carries "action request + response";
 * The action is executed in the desktop Renderer according to the same controller path in the sidebar, and the change is made by the existing `state:projects`
 * Broadcast drives mobile phone rereading to avoid copying another task snapshot in L2.
 */

/** Main is the upper limit for waiting for Renderer to perform mobile actions; when creating a new project including directory creation and project registration, press 30s for a minimum. */
export const WEB_REMOTE_CONTROL_RENDERER_ACTION_TIMEOUT_MS = 30_000;

/** The fixed root directory of the new local project on the mobile phone (relative to the user's home directory) is consistent with the desktop scratch workspace. */
export const WEB_REMOTE_CONTROL_LOCAL_PROJECT_ROOT_DIR = "PixCodeProject";

export interface WebRemoteControlWorkspaceCreateRequestPayload {
  pixcode_type: "workspace-create-request";
  requestId: string;
  /** Project directory name: non-empty after removing leading and trailing blanks, and does not contain `/` or `\`. Directories with the same name are reused directly. */
  name: string;
}

export type WebRemoteControlWorkspaceCreateResponsePayload =
  | {
      pixcode_type: "workspace-create-response";
      requestId: string;
      success: true;
      workspacePath: string;
      workspaceKey: string;
      /** Newly created or reused projects; mobile phones can be opened directly with workspace-bridge-open.project. */
      projectId?: string;
      hostId?: string;
    }
  | {
      pixcode_type: "workspace-create-response";
      requestId: string;
      success: false;
      error: string;
    };

export interface WebRemoteControlTaskPinRequestPayload {
  pixcode_type: "task-pin-request";
  requestId: string;
  taskId: string;
  workspacePath: string;
  workspaceIdentity?: string;
  pinned: boolean;
}

export type WebRemoteControlTaskPinResponsePayload =
  | {
      pixcode_type: "task-pin-response";
      requestId: string;
      taskId: string;
      success: true;
      pinned: boolean;
    }
  | {
      pixcode_type: "task-pin-response";
      requestId: string;
      taskId: string;
      success: false;
      error: string;
    };

export interface WebRemoteControlTaskArchiveRequestPayload {
  pixcode_type: "task-archive-request";
  requestId: string;
  taskId: string;
  workspacePath: string;
  workspaceIdentity?: string;
  /** true=archive, false=cancel archiving; by default, it is processed as archived (compatible with old mobile phones that only issue archives). */
  archived?: boolean;
}

export type WebRemoteControlTaskArchiveResponsePayload =
  | {
      pixcode_type: "task-archive-response";
      requestId: string;
      taskId: string;
      success: true;
      /** Echo the archive status that takes effect this time. */
      archived: boolean;
    }
  | {
      pixcode_type: "task-archive-response";
      requestId: string;
      taskId: string;
      success: false;
      error: string;
    };

export type WebRemoteControlActionPayload =
  | WebRemoteControlWorkspaceCreateRequestPayload
  | WebRemoteControlWorkspaceCreateResponsePayload
  | WebRemoteControlTaskPinRequestPayload
  | WebRemoteControlTaskPinResponsePayload
  | WebRemoteControlTaskArchiveRequestPayload
  | WebRemoteControlTaskArchiveResponsePayload;

/** Main → Renderer: Mobile phone actions follow a unified IPC, differentiated by kind, to avoid paving a separate channel for each action. */
export type WebRemoteControlRendererActionRequest =
  | {
      requestId: string;
      kind: "task-pin";
      taskId: string;
      workspacePath: string;
      workspaceIdentity?: string;
      pinned: boolean;
    }
  | {
      requestId: string;
      kind: "task-archive";
      taskId: string;
      workspacePath: string;
      workspaceIdentity?: string;
      archived: boolean;
    }
  | {
      requestId: string;
      kind: "workspace-create";
      name: string;
    };

export type WebRemoteControlRendererActionResult =
  | {
      requestId: string;
      success: true;
      /** Returned only by workspace-create. */
      workspacePath?: string;
      projectId?: string;
      hostId?: string;
    }
  | {
      requestId: string;
      success: false;
      error: string;
    };

/** The same rules as the desktop scratch workspace; mobile phone requests are verified in Main first, and illegal names will not enter the Renderer. */
export function normalizeWebRemoteControlWorkspaceName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Workspace name is required.");
  if (/[\\/]/.test(trimmed)) throw new Error("Workspace name cannot contain path separators.");
  if (trimmed === "." || trimmed === "..") throw new Error("Workspace name is invalid.");
  return trimmed;
}

/**
 * Unrecognized request-type payloads need to return app-error, so that the old/new versions can downgrade each other.
 * Only "string pixcode_type + non-empty requestId + ending with -request" is recognized, and response/push/garbage data is still silently discarded.
 * This prevents both ends from replying to each other's unknown responses to form a loop.
 */
export function resolveUnrecognizedWebRemoteControlRequest(
  value: unknown,
): { requestId: string; pixcodeType: string } | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const pixcodeType = record.pixcode_type;
  const requestId = record.requestId;
  if (typeof pixcodeType !== "string" || !pixcodeType.endsWith("-request")) return null;
  if (typeof requestId !== "string" || !requestId.trim()) return null;
  return { requestId, pixcodeType };
}
