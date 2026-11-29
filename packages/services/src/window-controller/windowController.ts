import type {
  V4SessionDeletionPreview,
  V4SessionDeletionPreviewBatchResult,
  V4SessionDeletionResult,
} from "@pixcode/shared/pixcode-protocol-v4";
import type { Event } from "@pixcode/rpc";
import { isProxyMethodNotFoundError } from "@pixcode/rpc";
import { ServiceChannels } from "@pixcode/shared";
import type { PixCodeTaskMeta } from "@pixcode/shared";
import type {
  ControllerResyncParams,
  ControllerResyncResult,
  ControllerSubscribeParams,
  ControllerSubscribeResult,
  ControllerUnsubscribeParams,
  WindowHostControllerTaskFrame,
  WindowHostControllerTaskRow,
  WindowHostControllerWorkspaceFrame,
  WindowHostTaskAddress,
} from "@pixcode/shared/pixcode-protocol-v4";
import { createServiceDescriptor } from "../descriptors.js";
import type { PixCodeArchivedTaskDeletionResult } from "#src/session/pixcodeTaskService.js";
import type {
  PixCodeTaskListItem,
  PixCodeTaskListQuery,
  PixCodeTaskListResult,
} from "../session/pixcodeTaskListTypes.js";

export type WindowHostControllerMutation =
  | { kind: "rename"; title: string }
  | { kind: "pin"; pinned: boolean }
  | { kind: "archive"; archived: boolean }
  | { kind: "delete" }
  | { kind: "delete-archived" }
  | { kind: "mark-read"; expectedUnreadAt?: number }
  | { kind: "mark-unread" }
  | { kind: "open" }
  | { kind: "resume" };

export type WindowHostControllerTaskListItem = PixCodeTaskListItem & {
  sourceServerId?: string;
  serverDisplayName?: string;
  remoteSessionId?: string;
  sourceAvailability: "online" | "offline";
  liveStatus: WindowHostControllerTaskRow["liveStatus"];
  activity?: WindowHostControllerTaskRow["activity"];
};

export interface WindowHostControllerTaskListResult extends Omit<PixCodeTaskListResult, "items"> {
  items: WindowHostControllerTaskListItem[];
}

export type WindowHostControllerFrame =
  | WindowHostControllerTaskFrame
  | WindowHostControllerWorkspaceFrame;

/** Only sent in real time; list snapshot and resynchronization cannot replay once completed reminder. */
export interface WindowHostTaskUnreadSignal {
  address: WindowHostTaskAddress;
  updatedAt: number;
  status: "completed" | "error";
}

/** Archives are only sent in real time; permanent deletions can be reissued by persistent credentials, and the rendering layer idempotently cleans the offline cache and side pane. */
export interface WindowHostTasksRemovedSignal {
  workspacePath: string;
  workspaceIdentity?: string;
  remoteSessionId?: string;
  taskIds: string[];
  permanentlyDeleted?: boolean;
}

/** The display order keys of desktop sidebar items are the same as (hostId, projectId) of sidebar preferences. */
export interface ProjectDisplayOrderKey {
  hostId: string;
  projectId: string;
}

/**
 * The window-level Controller service only carries list projection and cross-source routing.
 * conversation/file/git/terminal is still provided by the scoped facade corresponding to attachment.
 */
export interface IWindowControllerService {
  previewArchivedTaskDeletion(params: {
    address: WindowHostTaskAddress;
  }): Promise<V4SessionDeletionPreview>;
  /** Pre-checking of a batch of addresses, the results are in order; grouped by the original source, one batch RPC for each group, single failure is only recorded in this item. */
  previewArchivedTaskDeletions(params: {
    addresses: WindowHostTaskAddress[];
  }): Promise<V4SessionDeletionPreviewBatchResult>;
  permanentlyDeleteArchivedTask(params: {
    address: WindowHostTaskAddress;
    revision: string;
    operationId: string;
  }): Promise<V4SessionDeletionResult>;
  deleteArchivedTask(params: { address: WindowHostTaskAddress }): Promise<boolean>;
  deleteArchivedTasks(params: {
    address: WindowHostTaskAddress;
    taskIds: string[];
  }): Promise<PixCodeArchivedTaskDeletionResult>;
  listTaskList(params: PixCodeTaskListQuery): Promise<WindowHostControllerTaskListResult>;
  /** Read the owner's lightweight meta directly; unread CAS must not use list projections that may be downgraded to old snapshots. */
  getTaskMeta(params: { address: WindowHostTaskAddress }): Promise<PixCodeTaskMeta | null>;
  mutateTask(params: {
    address: WindowHostTaskAddress;
    mutation: WindowHostControllerMutation;
  }): Promise<PixCodeTaskMeta | null>;
  subscribeControllerV4(params: ControllerSubscribeParams): Promise<ControllerSubscribeResult>;
  resyncControllerV4(params: ControllerResyncParams): Promise<ControllerResyncResult>;
  unsubscribeControllerV4(params: ControllerUnsubscribeParams): Promise<void>;
  onDynamicControllerFrame(): Event<WindowHostControllerFrame>;
  onDynamicTaskUnreadSignal(): Event<WindowHostTaskUnreadSignal>;
  onDynamicTasksRemovedSignal(): Event<WindowHostTasksRemovedSignal>;
  /**
   * The desktop renderer reports the actual order of items displayed in the sidebar (top area first), which is only used for mobile project tree projection.
   * Only the desktop attachment takes effect, and the mobile attachment call is a no-op; the projects.position of the Host is not written.
   */
  setProjectDisplayOrder(params: { order: ProjectDisplayOrderKey[] }): Promise<void>;
}

export const IWindowControllerService = createServiceDescriptor<IWindowControllerService>(
  ServiceChannels.WindowController,
);

/**
 * Version deviation determination of batch preflight: fixed message is thrown when the RPC agent of the old Host/Source does not recognize the batch method.
 * The caller accordingly calls individual preflights item by item.
 */
export function isArchivedTaskDeletionBatchUnsupported(error: unknown): boolean {
  return isProxyMethodNotFoundError(error, "previewArchivedTaskDeletions");
}
