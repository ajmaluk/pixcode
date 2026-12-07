import type { ToolSearchDelivery } from "@pixcode/contracts";
import { OFF_PEAK_EXECUTION_TOOL_DENYLIST } from "@pixcode/shared";
import type {
  CompactPhase,
  CompactReason,
  MessageId,
  ModelStreamRecoveryStatus,
  Model,
  ModelSelection,
  OutputStylePromptConfig,
  SessionEvent,
  TraceContext,
  TraceId,
  TurnId,
} from "../deps.js";
import type { ActiveTurnSteeringState } from "../types.js";
import type { ModelToolContract, SubagentRunOptions } from "@pixcode/contracts";
import type { DrainedPendingInputDiagnostics, ModelExecutionContext } from "../types.js";
import type { TurnMachineImpl } from "../deps.js";
import type { RuntimeAttachmentEntry, RuntimeMessageEntry } from "../../agent/message-history.js";
import type { InputAttachmentCollectionReason } from "../helpers/total-tokens-budget.js";

export type PendingStreamRecoveryRequest = ModelStreamRecoveryStatus;

export const RAPID_REFILL_TOOL_TURN_THRESHOLD = 3;
export const MAX_CONSECUTIVE_RAPID_REFILLS = 3;
export const AUTOMATION_MUTATION_TOOL_NAMES = ["CronCreate", "CronUpdate", "CronDelete"] as const;
/** Execution wheel self-pause tool; only visible when the loop has Host admission injection automationId, it does not belong to the mutation list. */
export const AUTOMATION_SELF_PAUSE_TOOL_NAME = "CronPauseSelf";
const AUTOMATION_QUERY_ID_PREFIX = "automation-";
/**
 * Off-time dispatch wheel hidden tool; OffPeakList is read-only reserved.
 * - OffPeakCreate: Prevent idle-time tasks from recursively self-derivating and infinite scheduling.
 * - Workflow and dynamic execution entry: The independent workflow runner has not yet joined the idle ticket life cycle.
 *
 * Independent constant, never merged into AUTOMATION_MUTATION_TOOL_NAMES - explicitly released by cron automation turn
 * OffPeakCreate (scheduled idle time task), mixed in will cause automation turn to deny falsely.
 */
export const OFF_PEAK_MUTATION_TOOL_NAMES = OFF_PEAK_EXECUTION_TOOL_DENYLIST;
// The traceId of the init segment distributed during idle time has no fixed prefix, only the resume segment is `${offPeakTaskId}:resume:*`
// (starting with offpeak-); the prefix is ​​just the resume cover signal, and the main signal must be explicit offPeakTaskId.
const OFF_PEAK_QUERY_ID_PREFIX = "offpeak-";

export interface CompactLoopTracking {
  consecutiveRapidRefills: number;
  toolTurnsSinceCompact: number;
}

export interface RapidRefillDecision {
  consecutiveRapidRefills: number;
  shouldBlock: boolean;
  toolTurnsSinceCompact: number;
}

export type CompactAttemptOutcome = "skipped" | "compacted" | "failed";

export type AutoCompactOutcome = CompactAttemptOutcome | "rapid_refill_blocked";

export interface AutoCompactLoopContext {
  getAgentListingTools?: () => readonly { name: string }[];
  compactReason: CompactReason;
  modelStepIndex: number;
  phase: CompactPhase;
  rapidRefill: RapidRefillDecision;
  model: Model;
  turnRequestState: TurnRequestState;
  getContinuationTools?: () => readonly ModelToolContract[];
}

export interface ReactiveCompactLoopContext {
  agentListingTools?: readonly { name: string }[];
  activeEntries?: readonly RuntimeMessageEntry[];
  modelStepIndex: number;
  model: Model;
  rapidRefillCount: number;
  turnRequestState: TurnRequestState;
  getContinuationTools?: () => readonly ModelToolContract[];
}

export interface TurnRequestState {
  /** This request candidate will only become a historical fact when a valid assistant is submitted. */
  toolSearchDelivery?: ToolSearchDelivery;
  entries: readonly RuntimeMessageEntry[];
  outputTokenContinuationCount: number;
}

export interface RegularTurnLoopState {
  offPeakExecutionId?: string;
  activeTurn?: ActiveTurnSteeringState;
  /** Host admission's current automation identity passed explicitly; cannot be inferred from persistent task metadata. */
  automationId?: string;
  /** The idle task identity of this round passed explicitly by Host admission; mutually exclusive with automationId and not inferred from persistent meta. */
  offPeakTaskId?: string;
  /** After CronCreate hits the global upper limit, this user's turn will be permanently switched to plain text reply, prohibiting the model from restoring itself. */
  automationCreateLimitReached?: boolean;
  anomalyWarningsInjected: number;
  /** Whether the background result notification sourced from subagent has been consumed in this round. */
  backgroundSubagentResultConsumed: boolean;
  /** Whether the background notification sourced from workflow (dynamic-workflow run) has been consumed this round. */
  workflowResultConsumed: boolean;
  compactTracking?: CompactLoopTracking;
  currentUserMessageId: MessageId;
  drainedSteerForNextRequest?: DrainedPendingInputDiagnostics;
  events: SessionEvent[];
  input: string;
  inputId?: string;
  modelResponse: string;
  /** Visual explanation turns must end with a ::visualize reference; tolerate models that forget it. */
  requiresVisualReference?: boolean;
  /** Latest HTML artifact written under this session's Gen UI output directory. */
  visualArtifactPath?: string;
  /** The callable model is fixed for this round; configuration changes only affect Loops created in the future. */
  model: Model;
  /** execution means that the current Active Model cannot be overwritten by the guide in the same loop. */
  modelSelectionScope?: "execution";
  /** This round executes the downgrade statement of Selection; it is cleared after one hit, and the returned model will no longer be downgraded twice. */
  selectionFallback?: ModelExecutionContext["selectionFallback"];
  /** Request period failure has hit the return statement but no return target is available; TurnError is issued accordingly, and the Renderer invalidates the matching card. */
  highspeedFallbackUnavailable?: boolean;
  /** Only the startup snapshot is used for expiration of the accelerator card; it is not used for ticket exchange during idle times. */
  highspeedFallbackSelection?: ModelSelection;
  /** Core Server's front-end child Selection override; takes precedence over profile and parent model inheritance. */
  subagentModelOverride?: SubagentRunOptions["modelOverride"];
  modelStepCount: number;
  /** The number of assistant/compact products that the current query has successfully written to the provider's visible persistent history. */
  historyRoundCount: number;
  completedRealToolResultBatch: boolean;
  /**
   * The reason will be recorded when preparing MCP snapshots and inputting attachments in the next loop iteration: at the beginning of the round, after the complete tool batch, and after the text reply is uploaded to the guide.
   * The reason is the only source: MCP snapshot refresh and notification are taken out to see if it is true, total_tokens_reminder determines whether to remind and restart based on the reason.
   */
  normalInputPreparationPending: InputAttachmentCollectionReason | false;
  pluginReferenceInput?: string;
  /** The context of this round of UserPromptSubmit is written at the end of the input attachment batch after the first input attachment is collected. */
  userPromptHookContext?: RuntimeAttachmentEntry;
  /** The current round has been stopped when the tool batch is settled; the text of the tool phase is used to determine the interruption mark. */
  interruptedDuringToolBatch?: boolean;
  reactiveCompactAttemptedInCurrentModelStep: boolean;
  repeatedToolCallSignature?: string;
  repeatedToolCallStreakCount: number;
  pendingStreamRecoveryRequest?: PendingStreamRecoveryRequest;
  stopHookContinuationCount: number;
  /** The starting point of the raw transcript of the final successful product turn; it is only assigned when it is confirmed that it will no longer continue. */
  stableProductStartMessageId?: MessageId;
  /** Final success assistant boundary; appears in pairs with stableProductStartMessageId. */
  stableBoundaryAssistantMessageId?: MessageId;
  streamRecoveryRetryCount: number;
  tokenCount: number;
  toolCallCount: number;
  /** current Turn of provider-local history;Turn Release directly after finishing. */
  turnRequestState: TurnRequestState;
  /** The current turn tool name is not exposed to the provider; the registry is still reserved for in-depth verification of execution boundaries. */
  pluginDiscoveryUi?: boolean;
  toolDisallowlist?: readonly string[];
  traceId: TraceId;
  turnAbortSignal: AbortSignal;
  turnId: TurnId;
  turnMachine: TurnMachineImpl;
  /** current Turn captured provider-visible output style; does not mean explicit subagent model override. */
  turnOutputStyle?: OutputStylePromptConfig;
  turnTraceContext: TraceContext;
  userMessageId: MessageId;
}

export function isAutomationMutationRestrictedTurn(state: RegularTurnLoopState): boolean {
  if (state.automationId?.trim()) return true;
  if (state.turnTraceContext.queryId?.trim().startsWith(AUTOMATION_QUERY_ID_PREFIX)) return true;

  const disallowedTools = new Set(state.toolDisallowlist ?? []);
  // active/busy automation input will merge the turn-scoped denylist into the current loop; even if the original
  // automationId is no longer the first input of the loop, and the same fact must be passed to the handler execution boundary.
  return AUTOMATION_MUTATION_TOOL_NAMES.every((toolName) => disallowedTools.has(toolName));
}

/**
 * Whether this round is automatically dispatched during idle time (need to deny OffPeakCreate). triple signal vs.
 * isAutomationMutationRestrictedTurn isomorphism: explicit offPeakTaskId is the main signal;
 * The traceId prefix of the resume segment and the turn denylist are in depth.
 */
export function isOffPeakCreateRestrictedTurn(state: RegularTurnLoopState): boolean {
  if (state.offPeakTaskId?.trim()) return true;
  if (state.turnTraceContext.queryId?.trim().startsWith(OFF_PEAK_QUERY_ID_PREFIX)) return true;

  // Only recognize the sentinel OffPeakCreate: the denylist distributed by the old host may not have the new tools.
  const disallowedTools = new Set(state.toolDisallowlist ?? []);
  return disallowedTools.has(OFF_PEAK_MUTATION_TOOL_NAMES[0]);
}

export function evaluateRapidRefill(
  tracking: CompactLoopTracking | undefined,
): RapidRefillDecision {
  const toolTurnsSinceCompact = tracking?.toolTurnsSinceCompact ?? 0;
  const consecutiveRapidRefills =
    tracking && toolTurnsSinceCompact < RAPID_REFILL_TOOL_TURN_THRESHOLD
      ? tracking.consecutiveRapidRefills + 1
      : 0;

  return {
    consecutiveRapidRefills,
    shouldBlock: consecutiveRapidRefills >= MAX_CONSECUTIVE_RAPID_REFILLS,
    toolTurnsSinceCompact,
  };
}

export function recordCompactSuccess(
  state: RegularTurnLoopState,
  decision: RapidRefillDecision,
): void {
  state.compactTracking = {
    consecutiveRapidRefills: decision.consecutiveRapidRefills,
    toolTurnsSinceCompact: 0,
  };
}

export function recordCompletedToolBatch(state: RegularTurnLoopState): void {
  state.normalInputPreparationPending = "tool_batch";
  // The old guard lives in the entire user turn and remains used after the complete tool batch ends, resulting in the subsequent real overflow being unable to be reactive compacted again.
  state.reactiveCompactAttemptedInCurrentModelStep = false;
  if (state.compactTracking) {
    state.compactTracking.toolTurnsSinceCompact += 1;
  }
}

export function recordModelHistoryRound(state: RegularTurnLoopState): void {
  // toolCallCount will expand the parallel tools by number and cannot express the rounds in which the model is actually written into history.
  // The call point follows the submission boundary of the existing modelStepCount and accumulates additional historical rounds without changing the loop control semantics.
  state.historyRoundCount += 1;
}

export function recordCompactHistoryRound(state: RegularTurnLoopState): void {
  // Compact summary is an independent provider that can see the persistent history, but it is not an ordinary model step and is accumulated separately.
  state.historyRoundCount += 1;
}
