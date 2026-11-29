import type {
  ForkCommitBundle,
  MessageId,
  MessageWithParts,
  ModelSelection,
  PartId,
  SessionEntryInfo,
  SessionGoal,
  SessionId,
  SessionInfo,
  TraceContext,
  TurnId,
} from "@pixcode/contracts";
import type { AgentRuntimeInternal } from "../internal.js";
import type {
  StableConversationForkGoalBoundary,
  StableConversationForkTarget,
  StableConversationForkTargetCwd,
} from "../types.js";

/** stable/compact-edit fork a one-time preallocated full child-local identity. */
export interface ForkIdentityMap {
  parentSessionId: SessionId;
  childSessionId: SessionId;
  messageIds: Map<MessageId, MessageId>;
  partIds: Map<PartId, PartId>;
  turnIds: Map<string, string>;
  productTurnIds: Map<string, string>;
  targetIds: Map<string, string>;
  verifierEntryIds: Map<string, string>;
  verificationIds: Map<string, string>;
  toolCallIds: Map<string, string>;
  notice: {
    hiddenMessageId: MessageId;
    hiddenPartId: PartId;
    messageId: MessageId;
    partId: PartId;
    turnId: TurnId;
    productTurnId: string;
  };
}

export interface AtomicConversationForkOptions {
  commandFact?: ForkCommitBundle["commandFact"];
  modelSelection?: ModelSelection;
  forkedSessionId?: SessionId;
  goalBoundary: StableConversationForkGoalBoundary;
  initialInput?: ForkCommitBundle["initialInput"];
  messages: readonly MessageWithParts[];
  parentSession: SessionInfo;
  revisionAtDecision?: number;
  sourceCommandId: string;
  targetMessageId: MessageId;
  target?: StableConversationForkTarget;
  /** Only serve explicit forkAssistant; by default the child session inherits the cwd of the parent session. */
  targetCwd?: StableConversationForkTargetCwd;
  traceContext: TraceContext;
  kind?: "fork" | "selection_side_chat";
}

/** Retain existing runtime parameters and do not introduce new owner or port implementations. */
export type ForkCommitRuntime = AgentRuntimeInternal;
export interface ForkIdentityInput {
  childSessionId: SessionId;
  entries: readonly SessionEntryInfo[];
  goalSnapshots: readonly SessionGoal[];
  messages: readonly MessageWithParts[];
  parentSessionId: SessionId;
}
