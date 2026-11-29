import type { SessionLifecycleSnapshot } from "@pixcode/shared";
// Transport seam (dependency injection) for the V4 session data layer.
// Desktop uses preload/MessagePort, and web uses ws relay—the data layer has zero awareness of both.
// This is where the principle of "dependency injection to solve desktop/web compatibility" lies in the v4 data layer.
import type {
  CommandAck,
  CommandEnvelope,
  CommandsQueryParams,
  CommandsQueryResult,
  ConversationRowTarget,
  ConversationTopicFrame,
  TopicFrameDeliveryKind,
  SubscribeParams,
  V4AttachmentPutParams,
  V4AttachmentPutResult,
  V4ConversationFileChangesParams,
  V4ConversationFileChangesResult,
  V4ConversationFileRewindPreviewParams,
  V4ConversationFileRewindPreviewResult,
  V4ConversationPlansParams,
  V4ConversationPlansResult,
  V4ConversationRowsRangeParams,
  V4ConversationRowsRangeResult,
  V4ConversationWorkflowRunArtifactDataParams,
  V4ConversationWorkflowRunArtifactDataResult,
  V4ConversationWorkflowRunArtifactReadParams,
  V4ConversationWorkflowRunArtifactReadResult,
  V4ConversationWorkflowRunArtifactsParams,
  V4ConversationWorkflowRunArtifactsResult,
  V4ConversationWorkflowRunNodeResultParams,
  V4ConversationWorkflowRunNodeResultResult,
  V4ConversationWorkflowRunWorkspaceParams,
  V4ConversationWorkflowRunWorkspaceResult,
  V4ConversationWorkflowRunEventsParams,
  V4ConversationWorkflowRunsParams,
  V4ConversationWorkflowRunEventsResult,
  V4ConversationWorkflowRunsResult,
  ConversationResyncParams,
  V4ConversationResyncResult,
  V4ConversationSubscribeResult,
} from "@pixcode/shared/pixcode-protocol-v4";
import type { AttachmentUploadOptions } from "@/v4/attachmentUploadTransaction.js";

/**
 * The v4 conversation transport surface over a host connection.
 * Split screen across workspaces = UI shell supports Map<workspaceKey, ConversationTransport>,
 * Each connection is assigned a SessionDataLayer.
 */
export interface ConversationTransport {
  getSessionLifecycle?(sessionId: string): Promise<SessionLifecycleSnapshot | null>;
  onSessionLifecycle?(listener: (snapshot: SessionLifecycleSnapshot) => void): () => void;
  /** v4/conversation/subscribe. The connectionId is completed by the transport implementation and does not enter the UI layer. */
  subscribe(params: SubscribeParams): Promise<V4ConversationSubscribeResult>;
  /** The store is activated after writing the ACK subscriptionId, and releases the notification before ACK in the original order. */
  activate(subscriptionId: string): void;
  /** Active subscription same-sub recovery; topic/connection/profile is checked by host owned registry. */
  resync(params: ConversationResyncParams): Promise<V4ConversationResyncResult>;
  /** v4/conversation/unsubscribe. */
  unsubscribe(subscriptionId: string): Promise<void>;
  /** v4/command; Agent replacement must retain the Host creation ownership context. */
  sendCommand(
    envelope: CommandEnvelope,
    context?: { projectId?: string | null },
  ): Promise<CommandAck>;
  /** v4/commands/query: Reconcile with CLI authoritative facts by commandId after reconnection. */
  queryCommands(params: CommandsQueryParams): Promise<CommandsQueryResult>;
  /** v4/conversation/rowsRange(loadOlder): Press the cursor to take a window of history rows upward. */
  rowsRange(params: V4ConversationRowsRangeParams): Promise<V4ConversationRowsRangeResult>;
  /** v4/conversation/plans: All final plans in the currently active branch. */
  plans(params: V4ConversationPlansParams): Promise<V4ConversationPlansResult>;
  /** v4/conversation/workflowRunEvents: event log paging for workflow run (cursor = journal sequence). */
  workflowRunEvents(
    params: V4ConversationWorkflowRunEventsParams,
  ): Promise<V4ConversationWorkflowRunEventsResult>;
  /** v4/conversation/workflowRuns: workflow run enum (discovered after restart of journal-backed). */
  workflowRuns(params: V4ConversationWorkflowRunsParams): Promise<V4ConversationWorkflowRunsResult>;
  /**
   * v4/conversation/workflowRunArtifacts: List of user interface products for workflow run (durable pronunciation of cold recovery).
   *
   * ⚠ Terminology: artifact = the output of the script published to the user via `artifact.*` (file/markdown/preset Kanban),
   * Not the top-level return value of run.
   */
  workflowRunArtifacts(
    params: V4ConversationWorkflowRunArtifactsParams,
  ): Promise<V4ConversationWorkflowRunArtifactsResult>;
  /** v4/conversation/workflowRunArtifactData: Preset kanban entry paging (cursor = journal sequence). */
  workflowRunArtifactData(
    params: V4ConversationWorkflowRunArtifactDataParams,
  ): Promise<V4ConversationWorkflowRunArtifactDataResult>;
  /** v4/conversation/workflowRunArtifactRead: Bytes of content artifacts, one piece at a time (≤ 512 KiB). */
  workflowRunArtifactRead(
    params: V4ConversationWorkflowRunArtifactReadParams,
  ): Promise<V4ConversationWorkflowRunArtifactReadResult>;
  /**
   * v4/conversation/workflowRunWorkspace: workflow run script transcript list
   * (journal lines of files.* / git.* / world.run without body).
   */
  workflowRunWorkspace(
    params: V4ConversationWorkflowRunWorkspaceParams,
  ): Promise<V4ConversationWorkflowRunWorkspaceResult>;
  /** v4/conversation/workflowRunNodeResult: The bounded text of a workspace node (taken only when expanded). */
  workflowRunNodeResult(
    params: V4ConversationWorkflowRunNodeResultParams,
  ): Promise<V4ConversationWorkflowRunNodeResultResult>;
  /** v4/conversation/fileChanges: Press turn row to expand file summary details and read-only diff. */
  fileChanges(params: V4ConversationFileChangesParams): Promise<V4ConversationFileChangesResult>;
  /** v4/conversation/fileRewindPreview: Press turn row to preview workspace-only file undo. */
  fileRewindPreview(
    params: V4ConversationFileRewindPreviewParams,
  ): Promise<V4ConversationFileRewindPreviewResult>;
  /** UI high-level attachment upload; production wire is begin/chunk/commit/abort. */
  attachmentPut(
    params: V4AttachmentPutParams,
    options?: AttachmentUploadOptions,
  ): Promise<V4AttachmentPutResult>;
  /** The image/video has been sent for high-level reading; Desktop local video can return the authorized URL, and the rest are small loops. */
  attachmentRead(
    params: ConversationAttachmentReadParams,
  ): Promise<{ bytes: Uint8Array; mediaType: string } | { url: string; mediaType: string }>;
  /** Authorized range reading of the sent PDF; the complete file will not be read into the renderer first. */
  attachmentReadRange(
    params: ConversationAttachmentReadParams & { offset: number; limit: number },
  ): Promise<{
    bytes: Uint8Array;
    mediaType: string;
    totalBytes: number;
    nextOffset: number | null;
  }>;
  /** Register for downstream frame monitoring (v4/conversation/frame) and return the release function. */
  onFrame(
    listener: (
      frame: ConversationTopicFrame,
      context?: { deliveryKind: TopicFrameDeliveryKind },
    ) => void,
  ): () => void;
  /** Physical assembly atomic failure; projection remains unchanged, single-flight resync initiated by store. */
  onAssemblyFault(
    listener: (fault: {
      topic: string;
      subscriptionId: string;
      reasonCode?: string;
      deliveryKind?: TopicFrameDeliveryKind;
    }) => void,
  ): () => void;
  /** CLI runtime or hosting proxy replacement; transport ownership/barrier/assembler has been cleared first. */
  onRuntimeRestart(listener: (reason?: "runtimeRestart" | "transportReplaced") => void): () => void;
  /**
   * CLI runtime live state. unavailable arrives on the spot in workspace-dispose (the new runtime does not yet exist at this time,
   * Not resubscribeable); available arrives when a new process spawns, and has the same synonym as onRuntimeRestart.
   *
   * onRuntimeRestart is only sent when the new process spawns, and the agent is lazy started - CUA Helper is ready
   * After triggering dispose, no one pulls up the agent, so the generation change notification never arrives, the draft warm-up session is not rebuilt, and the attachment is stuck.
   * waitingSession will not be activated until the user manually clicks send. dispose Only this event can be observed on the spot.
   *
   * The consumer chooses one of the two subscription modes of sessionsIndexStore (this method does not subscribe to onRuntimeRestart),
   * Avoid the same generation being processed once by both channels. This method does not exist when the bearer does not expose the runtime lifecycle.
   */
  onRuntimeLifecycle?(listener: (state: "available" | "unavailable") => void): () => void;
}

export interface ConversationAttachmentReadParams {
  sessionId: string;
  ref: string;
  /** Only used to decide whether to query the Desktop local video source; the final MIME is still returned authoritatively by the CLI. */
  mediaType?: string;
  /** The new row has a stable identity; it remains ref-only compatible when the old snapshot is missing. */
  target?: ConversationRowTarget;
  attachmentIndex?: number;
  /** Stop subsequent chunking requests when Dialog is closed, switched, or unloaded. */
  signal?: AbortSignal;
}

/** conversation topic key (dual to parseConversationTopic on the CLI side), re-exported from the protocol package. */
export { conversationTopic } from "@pixcode/shared/pixcode-protocol-v4";
