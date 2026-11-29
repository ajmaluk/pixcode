// re-home product (to pave the way for deletion of pixcodeChatMessages, the mode is the same as pixcode-task-types-core).
// This file hosts the surviving stack in the old message conversion layer (pixcodeChatMessages/pixcodeChatMessageHelpers)
// type-only Consumption load-bearing type:TaskChatMessage / TaskChatToolCall / TaskChatMessagePart.
// Consumer: ToolCallBlocks(toolCallTree) / PermissionDialog / taskChangeSummary /
// treemappingActivity / codeViewer / toolDisplay / toolError / app-shell test injection channel.
// After the old message assembly runtime (pixcodeChatMessages.ts) was removed, this is the only source of truth for this type of facet.
import type {
  PixCodeAssistantMessagePart,
  PixCodeAssistantMessageFeedback,
  PixCodePromptAttachment,
  PixCodeTimelineMeta,
  PixCodeTaskSnapshotBodyRef,
  PixCodeTaskSnapshotToolFieldRef,
  PixCodeTaskSnapshotToolSlice,
} from "@pixcode/shared";

export interface TaskChatToolCall {
  toolId: string;
  /** Superior toolCallId; null means the main agent, non-null means it comes from a Task/Agent sub-tool. */
  parentToolUseId?: string | null;
  /** PixCode fixed tool name; kind still reserved for old PixCode Agent snapshot and UI aggregation category compatibility. */
  toolName?: string;
  kind: string;
  title?: string;
  input: unknown;
  status: string;
  /** ParentToolUseId belongs to the sub-agent text output. */
  content?: string;
  /** parentToolUseId belongs to the child agent thinking output. */
  thought?: string;
  output?: unknown;
  error?: string;
  raw?: unknown;
  /** A reference to the tool's large field after it has been clipped by the snapshot budget; used to backfill the tool's complete input/output/raw on demand. */
  snapshotRefs?: PixCodeTaskSnapshotToolFieldRef[];
  /** Tool call is the local time when the current message flow is first entered. It is only used to identify long-running tool calls. */
  startedAt?: number;
}

export type TaskChatMessagePart = PixCodeAssistantMessagePart;

export interface TaskModelChangeUiTimeline {
  type: "model_change";
  fromModelLabel: string;
  toModelLabel: string;
}

export type TaskUiTimelineMeta = TaskModelChangeUiTimeline;

export interface TaskChatMessage {
  id: string;
  /** Stable protocol messageId in session snapshot; live stream id may only temporarily reveal identity. */
  protocolMessageId?: string;
  /** Snapshot is the original messageId collection retained after merging assistant, used for timeline anchor to hit sub-messages before merging. */
  mergedMessageIds?: string[];
  role: "user" | "assistant";
  content: string;
  timestamp: number;
  /** The legacy goal belonging to the assistant displays iteration; it is only used for the historical area status copy and does not participate in the verifier round determination. */
  goalIteration?: number;
  /** UI-only streaming grouping; used to cut off model-only goal continuation and does not participate in goal round semantics. */
  streamGroupId?: string;
  mailboxMessage?: {
    content: string;
    createdAt?: string;
    fromSessionId: string;
    messageId: string;
  };
  /** The assistant history area is eventually time-consuming; it is only written after the end of this round to avoid re-guessing the UI every time it resumes. */
  durationMs?: number;
  /** Whether assistant ends with active stop/interruption; used for UI to suppress latest area misjudgment as "natural completion". */
  interrupted?: boolean;
  /** The user's local feedback on the assistant's reply; only for display/persistence, and does not enter the subsequent model context. */
  feedback?: PixCodeAssistantMessageFeedback;
  attachments?: PixCodePromptAttachment[];
  toolCalls?: TaskChatToolCall[];
  thought?: string;
  /**
   * Previously, assistant messages were only rendered based on the three aggregation fields of thought/tool/content.
   * Once there are both text and tool calls in the same round, the UI can only be fixed with "tools on top and text on the bottom".
   * Here, the actual arrival order of streaming events is additionally recorded, so that the rendering layer can play back in the order of events instead of hard typesetting by field grouping.
   */
  parts?: TaskChatMessagePart[];
  /** The conversation turn to which this message belongs, used to associate per-turn file change summaries and rollbacks */
  turnIndex?: number;
  /** The complete text quote of the first screen preview of the big news. When present the UI must treat the body as incompletely loaded. */
  bodyRefs?: PixCodeTaskSnapshotBodyRef[];
  /** Cursor information when tools are sliced ​​and returned according to the number of items; used for "View more tool calls" supplementary pull. */
  toolSlice?: PixCodeTaskSnapshotToolSlice;
  /** Whether it is still streaming output, it is only used for UI recovery during the current runtime and does not participate in persistence. */
  streaming?: boolean;
  /** PixCode Agent synthetic timeline message does not participate in assistant body, tool call and fork. */
  syntheticTimeline?: PixCodeTimelineMeta;
  /** UI-only synthetic timeline messages, do not enter protocol snapshots or local history. */
  uiTimeline?: TaskUiTimelineMeta;
  /** PixCode CLI turn steering status flag, only used for user message display. */
  turnSteer?: {
    status: "guided";
  };
}
