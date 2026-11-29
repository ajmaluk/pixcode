import type { PluginUiRowPinResolver } from "@/plugin-ui/index.js";
import type { BotTopicPreparation } from "@pixcode/shared";
import type {
  AssistantTextRow,
  ConversationRow,
  HookInvocationRow,
  SessionPhase,
  TimelineMarkerRow,
  TurnHeaderRow,
  UserInputRow,
  WorkflowLaunchMeta,
} from "@pixcode/shared/pixcode-protocol-v4";
import type { AssistantWorkRow, ConversationTurnFlowItem } from "@/v4/conversationTurnFlowItems.js";
import type {
  ConversationTurnWorkSegment,
  ConversationTurnWorkStatus,
} from "@/v4/conversationTurnWorkSegments.js";
import type { HighspeedOutputFooterMark } from "@/highspeed/highspeedOutputFooter.js";

export interface ConversationTurnRenderUnit extends HighspeedOutputFooterMark {
  /** Unaccepted Bot message display projection, does not write to CLI rows or navigation/sharing index. */
  topicPreparations?: readonly BotTopicPreparation[];
  key: string;
  turnId: string;
  header?: TurnHeaderRow;
  visibleUserInputs: UserInputRow[];
  assistantWorkRows: AssistantWorkRow[];
  /**
   * Historical row aggregation of all visual work segments, compatible with copy, preview, and legacy calls only.
   * The actual fold boundaries read workSegments, and the CLI row order must be maintained within each segment.
   */
  assistantHistoryRows: AssistantWorkRow[];
  /** Operate the row after the text anchor point and before the real tail marker; keep the CLI in full order and render in place. */
  assistantFollowingRows: AssistantWorkRow[];
  assistantTailRows: AssistantWorkRow[];
  /** Browser automatic tail screenshot: the completion state is rendered after the file diff summary and before the message action bar. */
  browserTurnEndRows: AssistantWorkRow[];
  /** turn-local Hook product rows; does not enter assistant work/folding, only provides detailed actions at the end of the wheel. */
  hookInvocations: HookInvocationRow[];
  /** S2: All assistant text segments in the entire round, used for copy/preview aggregation, do not represent rendering positions. */
  assistantTextRows: AssistantTextRow[];
  /** Light border (modelChange, S13): Render the wheel top separation before user input. */
  leadingBoundaryRows: TimelineMarkerRow[];
  /** The final text at the end of the completed state; fork/retry/action/preview only hangs this paragraph. */
  latestAssistantTextRow?: AssistantTextRow;
  /** Visible interleaving order of user/assistant within the same product turn; adjacent work rows remain grouped. */
  flowItems: ConversationTurnFlowItem[];
  /** The original input segment; the guides taken from the same drain boundary share the first opened segment, and the segment header comes from header.workSegments. */
  workSegments?: ConversationTurnWorkSegment[];
  renderRows: ConversationRow[];
  isLastTurn: boolean;
  isRunning: boolean;
  assistantHistoryDefaultOpen: boolean;
  timelineOnly: boolean;
  /** Turn-level aggregation work status, only compatible with old calls; new components consume workSegments[].workStatus. */
  workStatus?: ConversationTurnWorkStatus;
  startedAt?: number;
  /** The hub directly launches the launch metadata of the wheel (see `workflowLaunchTurn.ts` for rules); the wheel is presented by the run card when present, without user bubbles. */
  workflowLaunch?: WorkflowLaunchMeta;
}

export interface BuildConversationTurnRenderUnitsOptions {
  nowMs?: number;
  sessionPhase?: SessionPhase;
  /** Plug-in card folding ruling (timeline assembled by derivation results + manual status). */
  pluginUiPinResolver?: PluginUiRowPinResolver;
}
