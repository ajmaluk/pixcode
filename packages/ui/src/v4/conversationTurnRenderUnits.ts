// Bugfix: This file is in the shared read-only timeline closure, and importing it from the `@/plugin-ui/index.js` bucket file will cause plugin-ui
// After dragging all components into web-share to build, sub-paths such as `@pixcode/shared/mcp-apps` cannot be resolved, and the shared landing page image fails to be built.
// So directly reference the pure function module.
import { isPluginUiPinnedToolRow } from "@/plugin-ui/domain/pluginUiRowPolicy.js";
import type {
  ConversationTurnRenderUnit,
  BuildConversationTurnRenderUnitsOptions,
} from "@/v4/conversationTurnRenderUnitTypes.js";
export type {
  ConversationTurnRenderUnit,
  BuildConversationTurnRenderUnitsOptions,
} from "@/v4/conversationTurnRenderUnitTypes.js";
import type {
  AssistantTextRow,
  ConversationRow,
  ConversationRowsPartition,
  HookInvocationRow,
  SessionPhase,
  TimelineMarkerRow,
  TurnHeaderRow,
  UserInputRow,
} from "@pixcode/shared/pixcode-protocol-v4";
import type { AssistantWorkRow, ConversationTurnFlowItem } from "@/v4/conversationTurnFlowItems.js";
import {
  isWorkflowLaunchUserInputRow,
  resolveWorkflowLaunchMeta,
} from "@/v4/workflowLaunchTurn.js";
import {
  buildConversationTurnWorkSegments,
  resolveConversationTurnWorkDurationMs,
  resolveConversationTurnWorkStatus,
} from "@/v4/conversationTurnWorkSegments.js";
import { markHighspeedOutputFooterUnits } from "@/highspeed/highspeedOutputFooter.js";

export type { AssistantWorkRow, ConversationTurnFlowItem } from "@/v4/conversationTurnFlowItems.js";
export type {
  ConversationTurnWorkSegment,
  ConversationTurnWorkStatus,
} from "@/v4/conversationTurnWorkSegments.js";

interface DraftTurnRenderUnit {
  key: string;
  turnId: string;
  header?: TurnHeaderRow;
  userInputs: UserInputRow[];
  assistantWorkRows: AssistantWorkRow[];
  hookInvocations: HookInvocationRow[];
  orderedRows: ConversationRow[];
}

function isAssistantTextRow(row: ConversationRow): row is AssistantTextRow {
  return row.kind === "assistantText";
}

function isTurnHeaderRow(row: ConversationRow): row is TurnHeaderRow {
  return row.kind === "turnHeader";
}

function isUserInputRow(row: ConversationRow): row is UserInputRow {
  return row.kind === "userInput";
}

function isTimelineMarkerRow(row: ConversationRow): row is TimelineMarkerRow {
  return row.kind === "timelineMarker";
}

function isHookInvocationRow(row: ConversationRow): row is HookInvocationRow {
  return row.kind === "hookInvocation";
}

function isVisibleAssistantWorkRow(row: AssistantWorkRow): boolean {
  // There is no authoritative target identity when the wrapping parameters are incomplete, and generic cards bypass hidden rules such as Todo.
  // Only the parameter generation period is hidden; the original renderer is reused after the target identity is reached, and feedback on failure and stop is still retained.
  if (
    row.kind === "toolCall" &&
    row.toolName === "DeferredToolCall" &&
    row.status === "inputStreaming"
  ) {
    return false;
  }
  if (row.kind === "reasoning" && row.text.trim().length === 0) {
    // reasoning_start/reasoning_end may form an empty final state block; only shared
    // The render-unit boundary clips it to prevent the completed state from bypassing the streaming renderer's empty line filtering.
    return false;
  }
  // EnterPlanMode is just an internal mode switching boundary. Put it into "Worked" as a normal tool.
  // A "Tool call executed" message with no user value will be displayed. Only filter in render unit, do not rewrite protocol projection,
  // To retain the running state and recovery semantics shared by desktop continuous / web remote replayable.
  return row.kind !== "toolCall" || row.toolName !== "EnterPlanMode";
}

function isVisibleConversationRow(row: ConversationRow): boolean {
  if (isUserInputRow(row)) return true;
  if (isTurnHeaderRow(row)) return false;
  if (isHookInvocationRow(row)) return false;
  return isVisibleAssistantWorkRow(row);
}

// The placement semantics (lane) are issued by the CLI projection decision (the UI must not infer it by itself based on the marker type).
// lane Default (should not happen) by assistantWork - demote into folding group without losing rows.
function isTurnEndingTimelineMarkerRow(row: AssistantWorkRow): row is TimelineMarkerRow {
  return row.kind === "timelineMarker" && row.lane === "turnTailBoundary";
}

/**
 * The artifact line is the output of the shared projection appended to the end of the wheel (insertDiscoveredArtifacts inserted in this
 * after the last row of productTurn), but it also belongs to AssistantWorkRow and will become the last row of the flow.
 * Therefore, the hidden condition of the folding anchor point "the last line is assistantText" becomes invalid - public projection prohibits actions.
 * The sharing page only has this bottom line - the final reply is rolled into "Worked" and expanded by default throughout the round.
 *
 * It is an additional output and does not belong to the dialogue flow. It can be processed at the end of the round; the same is true for the browserTurnEndRows screenshot of the end of the round.
 * Note that you cannot change it to "get the last assistantText in the flow": that will cause CUA to respond to the text in the middle.
 * Promote to final reply and break up groups with the same assistantResponseId.
 */
function isTurnTrailingArtifactRow(row: AssistantWorkRow): boolean {
  return row.kind === "artifact";
}

function splitTurnTailRows(rows: readonly AssistantWorkRow[]): {
  flowRows: AssistantWorkRow[];
  tailRows: AssistantWorkRow[];
} {
  let tailStart = rows.length;
  while (
    tailStart > 0 &&
    (isTurnEndingTimelineMarkerRow(rows[tailStart - 1]!) ||
      isTurnTrailingArtifactRow(rows[tailStart - 1]!))
  ) {
    tailStart -= 1;
  }
  return {
    flowRows: rows.slice(0, tailStart),
    tailRows: rows.slice(tailStart),
  };
}

function isBrowserTurnEndRow(row: AssistantWorkRow): boolean {
  // Automatically screenshot the completed tool row and persist it after the final text. The old grouping only
  // The timeline boundary is recognized as the end of the wheel, causing the screenshot to be moved into the "Worked" folding area above and invisible.
  return (
    row.kind === "toolCall" &&
    row.display?.kind === "node_repl_images" &&
    row.display.source === "browser_turn_end"
  );
}

function isLightBoundaryMarkerRow(row: AssistantWorkRow): row is TimelineMarkerRow {
  return row.kind === "timelineMarker" && row.lane === "lightBoundary";
}

function isCompletionBlockingWorkRowRunning(row: AssistantWorkRow): boolean {
  switch (row.kind) {
    case "assistantText":
    case "reasoning":
      return row.state === "streaming";
    case "toolCall":
      return (
        row.backgrounded !== true &&
        (row.status === "inputStreaming" ||
          row.status === "pendingApproval" ||
          row.status === "running")
      );
    case "subagent":
      return row.backgrounded !== true && row.status === "running";
    case "timelineMarker":
      return "status" in row.marker && row.marker.status === "running";
    default:
      return false;
  }
}

function resolveTurnRunning(
  draft: DraftTurnRenderUnit,
  options: BuildConversationTurnRenderUnitsOptions,
): boolean {
  if (draft.header) {
    if (draft.header.executionKind === "controlOnly") return false;
    // turnHeader is the projection's authoritative turn boundary; a finalized main turn cannot be
    // The background tool/subagent lines that are still running in the same round are re-pushed to running.
    return draft.header.state === "running";
  }
  if (
    options.sessionPhase === "completedSuccess" ||
    options.sessionPhase === "completedInterrupted" ||
    options.sessionPhase === "error"
  ) {
    // The turnHeader may be cropped when the cold snapshot only retains the tail window; the old fallback will
    // The isolated inputStreaming/running tool row is re-deployed as thinking, and the final state control must take priority.
    return false;
  }
  // Only compatible with older projections that lack a turnHeader; background-only work does not block the main turn from completing.
  return draft.assistantWorkRows.some(isCompletionBlockingWorkRowRunning);
}

function shouldForceOpenAbnormalHistory(
  header: TurnHeaderRow | undefined,
  sessionPhase: SessionPhase | undefined,
): boolean {
  if (header) {
    return header.state === "completedInterrupted" || header.state === "failed";
  }
  return sessionPhase === "completedInterrupted" || sessionPhase === "error";
}

function materializeDraftUnit(
  draft: DraftTurnRenderUnit,
  index: number,
  total: number,
  options: BuildConversationTurnRenderUnitsOptions,
): ConversationTurnRenderUnit {
  const workflowLaunch = resolveWorkflowLaunchMeta(draft.header, draft.userInputs);
  // The user line that launches the wheel is represented by the run card, which takes no visible input or streams.
  const renderedRows =
    workflowLaunch === undefined
      ? draft.orderedRows
      : draft.orderedRows.filter((row) => !isWorkflowLaunchUserInputRow(row));
  const visibleUserInputs = renderedRows.filter(isUserInputRow);
  const visibleAssistantWorkRows = draft.assistantWorkRows.filter(isVisibleAssistantWorkRow);
  const visibleOrderedRows = renderedRows.filter(isVisibleConversationRow);
  const timelineOnly =
    visibleUserInputs.length === 0 &&
    visibleAssistantWorkRows.length > 0 &&
    visibleAssistantWorkRows.every(isTimelineMarkerRow);

  // modelChange is the light border on the top of the wheel, which is rendered before user input and does not enter the workflow.
  const leadingBoundaryRows = timelineOnly
    ? []
    : visibleAssistantWorkRows.filter(isLightBoundaryMarkerRow);
  const leadingBoundaryRowIds = new Set(leadingBoundaryRows.map((row) => row.rowId));
  const bodyRows = timelineOnly
    ? visibleAssistantWorkRows
    : visibleAssistantWorkRows.filter((row) => !isLightBoundaryMarkerRow(row));
  // Browser's automatic screenshot will skip the file diff summary and become the last content block, so it is extracted separately first;
  // The remaining rows are still processed in CLI full order, and only the continuous real tail marker suffixes can be detached from the flow.
  const browserTurnEndRows: AssistantWorkRow[] = [];
  const nonBrowserRows: AssistantWorkRow[] = [];
  if (!timelineOnly) {
    for (const row of bodyRows) {
      if (isBrowserTurnEndRow(row)) {
        browserTurnEndRows.push(row);
      } else {
        nonBrowserRows.push(row);
      }
    }
  }
  // You cannot use filter to extract all turnTailBoundary and force ExitPlanMode into tail.
  // The plan and intermediate markers will be moved from the original tool row to the bottom of the wheel. The remaining rows must remain in the flow.
  const { flowRows, tailRows: assistantTailRows } = timelineOnly
    ? { flowRows: [], tailRows: [] }
    : splitTurnTailRows(nonBrowserRows);

  const isLastTurn = index === total - 1;
  const isRunning = resolveTurnRunning(draft, options);
  const isInterrupted = draft.header
    ? draft.header.state === "completedInterrupted"
    : options.sessionPhase === "completedInterrupted";
  // The old expansion rules only look at running and the final text. Once the abnormal final state is retained, partial assistant text
  // It will be closed as normal completion, hiding the interrupt/failure context. The final state must be authoritative with header; cold recovery
  // The session phase will be rolled back only when the header is missing in the tail window. Desktop continuous and mobile replayable share this boundary.
  const forceOpenHistory = shouldForceOpenAbnormalHistory(draft.header, options.sessionPhase);

  // The final body of the product turn remains the only action target; the visual workpiece only changes the fold boundaries.
  const assistantTextRows = flowRows.filter(isAssistantTextRow);
  const actionAssistantTextRow = assistantTextRows.find(
    (row) => row.actions?.canFork === true || row.actions?.canRetry === true,
  );
  const lastFlowRow = flowRows.at(-1);
  const latestAssistantTextRow =
    actionAssistantTextRow ??
    (!isRunning && lastFlowRow && isAssistantTextRow(lastFlowRow) ? lastFlowRow : undefined);
  const workDurationMs = resolveConversationTurnWorkDurationMs(draft.header, options, isRunning);
  const workStatus = resolveConversationTurnWorkStatus(
    draft.header,
    bodyRows,
    isRunning,
    workDurationMs,
    isInterrupted,
  );
  const browserTurnEndRowIds = new Set(browserTurnEndRows.map((row) => row.rowId));
  const orderedBodyRows = visibleOrderedRows.filter(
    // main's workSegments will rebuild the flow from orderedRows; if here only from
    // bodyRows extracts the screenshot, it will still be stuffed back into the body stream and rendered again at the end of the round, causing duplication and disordered order.
    (row) => !leadingBoundaryRowIds.has(row.rowId) && !browserTurnEndRowIds.has(row.rowId),
  );
  const workSegments = buildConversationTurnWorkSegments({
    key: draft.key,
    header: draft.header,
    orderedRows: orderedBodyRows,
    assistantTailRows,
    latestAssistantTextRow,
    isRunning,
    isLastTurn,
    isInterrupted,
    forceOpenHistory,
    timelineOnly,
    nowMs: options.nowMs,
    ...(options.pluginUiPinResolver ? { pluginUiPinResolver: options.pluginUiPinResolver } : {}),
  });
  const orderedAssistantHistoryRows = workSegments.flatMap(
    (segment) => segment.assistantHistoryRows,
  );
  const assistantFollowingRows = workSegments.flatMap((segment) => segment.assistantFollowingRows);
  const flowItems = workSegments.flatMap((segment) => segment.flowItems);
  const mustOpenHistory = workSegments.at(-1)?.assistantHistoryDefaultOpen ?? false;
  return {
    key: draft.key,
    turnId: draft.turnId,
    ...(draft.header ? { header: draft.header } : {}),
    visibleUserInputs,
    // The light border is already independently carried by leadingBoundaryRows and can no longer be counted as assistant work.
    assistantWorkRows: bodyRows,
    assistantHistoryRows: orderedAssistantHistoryRows,
    assistantFollowingRows,
    assistantTailRows,
    browserTurnEndRows,
    hookInvocations: draft.hookInvocations,
    assistantTextRows,
    leadingBoundaryRows,
    ...(latestAssistantTextRow ? { latestAssistantTextRow } : {}),
    flowItems,
    workSegments,
    // renderRows is a flat view used for search/diagnosis and must also obey the CLI row order.
    renderRows: visibleOrderedRows,
    isLastTurn,
    isRunning,
    assistantHistoryDefaultOpen: mustOpenHistory,
    timelineOnly,
    ...(workStatus ? { workStatus } : {}),
    ...(draft.header ? { startedAt: draft.header.startedAt } : {}),
    ...(workflowLaunch ? { workflowLaunch } : {}),
  };
}

function createDraftUnit(turnId: string): DraftTurnRenderUnit {
  return {
    // The cold snapshot may be truncated from the middle of the assistant/tool ​​line of the same turn and filled in
    // The first visible rowId will change after turnHeader. The virtual list key must only rely on the protocol stable turnId,
    // Otherwise, the supplementary page will re-hang the original turn as a new node, losing the height measurement cache and viewport anchor point.
    key: turnId,
    turnId,
    userInputs: [],
    assistantWorkRows: [],
    hookInvocations: [],
    orderedRows: [],
  };
}

function shouldKeepRenderUnit(unit: ConversationTurnRenderUnit): boolean {
  // After the invisible rows are cleared (the projection no longer produces non-renderable markers), any work row can be rendered;
  // "Which markers can be rendered" is no longer a UI decision.
  return (
    unit.visibleUserInputs.length > 0 ||
    unit.assistantWorkRows.length > 0 ||
    unit.hookInvocations.some((row) => row.executions.some((execution) => execution.didExecute)) ||
    unit.leadingBoundaryRows.length > 0 ||
    // Launch the wheel directly: the user row is invisible, no helper content, the wheel is presented by the run card - which of course remains.
    unit.workflowLaunch !== undefined ||
    unit.isRunning
  );
}

function normalizeRenderUnitPosition(
  unit: ConversationTurnRenderUnit,
  index: number,
  total: number,
  options: BuildConversationTurnRenderUnitsOptions,
): ConversationTurnRenderUnit {
  const isLastTurn = index === total - 1;
  const forceOpenHistory = shouldForceOpenAbnormalHistory(unit.header, options.sessionPhase);
  const assistantHistoryDefaultOpen =
    unit.workSegments && unit.workSegments.length > 0
      ? !unit.timelineOnly &&
        (forceOpenHistory ||
          (isLastTurn && unit.workSegments.at(-1)?.workStatus?.state === "running") ||
          (unit.workSegments.length === 1 &&
            unit.latestAssistantTextRow === undefined &&
            unit.assistantWorkRows.length > 0))
      : !unit.timelineOnly &&
        (forceOpenHistory ||
          (isLastTurn && unit.workStatus?.state === "running") ||
          (unit.latestAssistantTextRow === undefined && unit.assistantWorkRows.length > 0));
  const lastSegment = unit.workSegments?.at(-1);
  const lastSegmentDefaultOpen = lastSegment
    ? !unit.timelineOnly &&
      (forceOpenHistory ||
        (isLastTurn && lastSegment.workStatus?.state === "running") ||
        (unit.workSegments?.length === 1 &&
          unit.latestAssistantTextRow === undefined &&
          lastSegment.assistantWorkRows.length > 0))
    : undefined;
  if (
    unit.isLastTurn === isLastTurn &&
    unit.assistantHistoryDefaultOpen === assistantHistoryDefaultOpen &&
    lastSegmentDefaultOpen === lastSegment?.assistantHistoryDefaultOpen
  ) {
    return unit;
  }
  // The old implementation copied the segment for all rounds before deciding it had changed; a long history would produce a large number of objects each frame that were subsequently discarded.
  const workSegments = unit.workSegments?.map((segment) =>
    segment === lastSegment && segment.assistantHistoryDefaultOpen !== lastSegmentDefaultOpen
      ? { ...segment, assistantHistoryDefaultOpen: lastSegmentDefaultOpen === true }
      : segment,
  );
  return {
    ...unit,
    isLastTurn,
    assistantHistoryDefaultOpen,
    ...(workSegments ? { workSegments } : {}),
  };
}

export function buildConversationTurnRenderUnits(
  rows: readonly ConversationRow[],
  options: BuildConversationTurnRenderUnitsOptions = {},
): ConversationTurnRenderUnit[] {
  return buildRenderUnits(rows, options, materializeDraftUnit);
}

// The root cause of the bug: the selector's reuse judgment originally used zustand shallow. When it compares arrays or objects, it builds a Map for each side.
// The judgment is run for each historical round in each frame. This becomes the number one hotspot for the renderer main thread when streaming output for long sessions.
// (~1.75ms per frame at ~8000 lines; cost increases with history length after widescreen issue catalog is populated with full history).
// Reuse only requires reference-by-reference comparisons, so comparisons that do not allocate objects are changed.
export function sameItems<T>(a: readonly T[], b: readonly T[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return false;
  }
  return true;
}

/** Consistent with shallow's object semantics: the set of own fields is the same and field-by-field Object.is; one field can be ignored. */
function sameFields(a: object | undefined, b: object | undefined, ignoredKey?: string): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  let fieldCount = 0;
  for (const key in left) {
    if (key === ignoredKey) continue;
    if (!Object.hasOwn(right, key) || !Object.is(left[key], right[key])) return false;
    fieldCount += 1;
  }
  for (const key in right) {
    if (key !== ignoredKey) fieldCount -= 1;
  }
  return fieldCount === 0;
}

function groupDraftUnits(rows: readonly ConversationRow[]): DraftTurnRenderUnit[] {
  const units: DraftTurnRenderUnit[] = [];
  const unitByTurnId = new Map<string, DraftTurnRenderUnit>();

  const getOrCreateUnit = (turnId: string) => {
    const existing = unitByTurnId.get(turnId);
    if (existing) {
      return existing;
    }
    const unit = createDraftUnit(turnId);
    units.push(unit);
    unitByTurnId.set(turnId, unit);
    return unit;
  };

  for (const row of rows) {
    const unit = getOrCreateUnit(row.turnId);
    if (isTurnHeaderRow(row)) {
      unit.header = row;
      continue;
    }
    unit.orderedRows.push(row);
    if (isUserInputRow(row)) {
      unit.userInputs.push(row);
      continue;
    }
    if (isHookInvocationRow(row)) {
      unit.hookInvocations.push(row);
      continue;
    }
    unit.assistantWorkRows.push(row);
  }
  return units;
}

function buildRenderUnits(
  rows: readonly ConversationRow[],
  options: BuildConversationTurnRenderUnitsOptions,
  materialize: typeof materializeDraftUnit,
): ConversationTurnRenderUnit[] {
  const units = groupDraftUnits(rows);
  const materializedUnits = units.map((unit, index) =>
    materialize(unit, index, units.length, options),
  );
  const keptUnits = materializedUnits.filter(shouldKeepRenderUnit);
  const normalizedUnits = keptUnits.map((unit, index) =>
    normalizeRenderUnitPosition(unit, index, keptUnits.length, options),
  );
  return markHighspeedOutputFooterUnits(normalizedUnits, options.nowMs ?? Date.now());
}

function hasHighspeedCard(unit: ConversationTurnRenderUnit): boolean {
  return unit.visibleUserInputs.some((row) => row.highspeed !== undefined);
}

/** The render unit corresponding to the rows partition (spec: docs/ui/chat-virtual-scroll.md "Per-frame derived cost"). */
export interface ConversationTurnRenderUnitsPartition {
  /** The unit of the historical segment; the reference is only replaced when the historical derived result changes. */
  readonly history: readonly ConversationTurnRenderUnit[];
  /** The unit of the tailwheel (usually 0–1). */
  readonly tail: readonly ConversationTurnRenderUnit[];
}

/**
 * The output is item-by-item equivalent to a full build of history ++ tail , but only materializes the tail wheel each frame.
 *
 * Root cause of the bug: The original selector must group all rows every frame, and confirm "no change" row by row for each historical round.
 * The cost increases linearly with the history length; after the widescreen problem directory completes the complete history, the long session streaming output is obviously stuck.
 * History segment results are now cached by the history array reference. Only rounds without header (read phase) exist in history,
 * The cache key only has the corresponding input when the round is still running (reading the clock) or the plug-in card can be fixed (reading the fixed ruling).
 * Cross-round rules are processed during merging: when the tail wheel unit is filtered out, the last item in history is renormalized according to the last round;
 * The highspeed footer only closes the unit containing the card. The unit without the card neither affects nor gets the footer.
 * Therefore, closing on the sub-sequence of "including card history unit + tail wheel unit" will have the same result as closing in full.
 */
export function createConversationTurnRenderUnitsSelector() {
  type Entry = {
    draft: DraftTurnRenderUnit;
    isLast: boolean;
    phase: SessionPhase | undefined;
    clock: number | undefined;
    pinnedRows: ConversationRow[];
    unit: ConversationTurnRenderUnit;
  };
  type UnitMap = Map<string, ConversationTurnRenderUnit>;
  type HistoryCache = {
    rows: readonly ConversationRow[];
    draftCount: number;
    phaseDependent: boolean;
    phase: SessionPhase | undefined;
    clockDependent: boolean;
    clock: number;
    pinDependent: boolean;
    resolver: BuildConversationTurnRenderUnitsOptions["pluginUiPinResolver"];
    // Filtered and normalized by "There's a tailwheel behind", not yet closed footer.
    units: ConversationTurnRenderUnit[];
    cardIndexes: number[];
    /**
     * When all tail wheel units are filtered, the last item in history is the historical array renormalized according to the last round.
     * Root cause of the bug: Originally, this array was created every time it was called, the history reference changed every time, and all the downstream derivation cached by history became invalid.
     * Normalized read-only unit and session phase, so cache by phase.
     */
    tailDropped?: { phase: SessionPhase | undefined; units: readonly ConversationTurnRenderUnit[] };
  };
  // The materialize reuse table is divided into the historical segment and the tail segment according to the turn key; both sides are checked when the round is transferred between the two segments.
  let historyEntries = new Map<string, Entry>();
  let tailEntries = new Map<string, Entry>();
  // The reuse table of the final unit (after footer is closed).
  let historyFinalByKey: UnitMap = new Map();
  let tailFinalByKey: UnitMap = new Map();
  let history: HistoryCache | null = null;
  let historyFinal: {
    base: readonly ConversationTurnRenderUnit[];
    units: ConversationTurnRenderUnit[];
  } | null = null;

  const materializeReusing = (
    draft: DraftTurnRenderUnit,
    index: number,
    total: number,
    options: BuildConversationTurnRenderUnitsOptions & { nowMs: number },
    lookup: (key: string) => Entry | undefined,
    next: Map<string, Entry>,
  ): Entry => {
    const old = lookup(draft.key);
    const isLast = index === total - 1;
    const phase = draft.header ? undefined : options.sessionPhase;
    const clock = resolveTurnRunning(draft, options) ? options.nowMs : undefined;
    // The resolver is rebuilt as the plugin is derived, but normal messages do not change the actual fold resolution of the plugin.
    const pinnedRows = draft.orderedRows.filter((row) =>
      isPluginUiPinnedToolRow(row, options.pluginUiPinResolver),
    );
    const unchanged =
      old &&
      old.draft.header === draft.header &&
      sameItems(old.draft.orderedRows, draft.orderedRows) &&
      old.isLast === isLast &&
      old.phase === phase &&
      old.clock === clock &&
      sameItems(old.pinnedRows, pinnedRows);
    const entry: Entry = {
      draft,
      isLast,
      phase,
      clock,
      pinnedRows,
      unit: unchanged ? old.unit : materializeDraftUnit(draft, index, total, options),
    };
    next.set(draft.key, entry);
    return entry;
  };

  // The card-level footer is re-closed every time; only the last final unit is reused when the value and other derived fields have not changed.
  const reuseFinal = (
    unit: ConversationTurnRenderUnit,
    lookup: (key: string) => ConversationTurnRenderUnit | undefined,
  ): ConversationTurnRenderUnit => {
    const old = lookup(unit.key);
    if (!old || old === unit) return unit;
    const target = unit.highspeedOutputFooterTarget;
    const oldTarget = old.highspeedOutputFooterTarget;
    return sameFields(unit, old, "highspeedOutputFooterTarget") &&
      target?.cardId === oldTarget?.cardId &&
      sameFields(target?.metrics, oldTarget?.metrics)
      ? old
      : unit;
  };

  const isHistoryReusable = (
    cache: HistoryCache | null,
    rows: readonly ConversationRow[],
    options: BuildConversationTurnRenderUnitsOptions & { nowMs: number },
  ): cache is HistoryCache =>
    cache !== null &&
    cache.rows === rows &&
    (!cache.phaseDependent || cache.phase === options.sessionPhase) &&
    (!cache.clockDependent || cache.clock === options.nowMs) &&
    (!cache.pinDependent || cache.resolver === options.pluginUiPinResolver);

  return (
    partition: ConversationRowsPartition,
    options: BuildConversationTurnRenderUnitsOptions = {},
  ): ConversationTurnRenderUnitsPartition => {
    const currentOptions = { ...options, nowMs: options.nowMs ?? Date.now() };
    const previousHistoryEntries = historyEntries;
    const previousTailEntries = tailEntries;
    const previousHistoryFinalByKey = historyFinalByKey;
    const previousTailFinalByKey = tailFinalByKey;
    const tailDrafts = groupDraftUnits(partition.tail);

    if (!isHistoryReusable(history, partition.history, currentOptions)) {
      const drafts = groupDraftUnits(partition.history);
      // When the tail wheel is not empty, the historical draft is not the last; when the window is empty, both segments are empty.
      const total = drafts.length + tailDrafts.length;
      const next = new Map<string, Entry>();
      let clockDependent = false;
      const materialized = drafts.map((draft, index) => {
        const entry = materializeReusing(
          draft,
          index,
          total,
          currentOptions,
          (key) => previousHistoryEntries.get(key) ?? previousTailEntries.get(key),
          next,
        );
        if (entry.clock !== undefined) clockDependent = true;
        return entry.unit;
      });
      historyEntries = next;
      const kept = materialized.filter(shouldKeepRenderUnit);
      // First press "There is a tail wheel unit behind" to normalize; the situation where the tail wheel is filtered out will be dealt with when merging below.
      const units = kept.map((unit, index) =>
        normalizeRenderUnitPosition(unit, index, kept.length + 1, currentOptions),
      );
      history = {
        rows: partition.history,
        draftCount: drafts.length,
        phaseDependent: drafts.some((draft) => !draft.header),
        phase: currentOptions.sessionPhase,
        clockDependent,
        clock: currentOptions.nowMs,
        // When resolver is not passed, isPluginUiPinnedToolRow just determines "whether the row is affected by fixed ruling".
        pinDependent: drafts.some((draft) =>
          draft.orderedRows.some((row) => isPluginUiPinnedToolRow(row)),
        ),
        resolver: currentOptions.pluginUiPinResolver,
        units,
        cardIndexes: units.flatMap((unit, index) => (hasHighspeedCard(unit) ? [index] : [])),
      };
    }

    const historyDraftCount = history.draftCount;
    const tailNext = new Map<string, Entry>();
    const tailKept = tailDrafts
      .map(
        (draft, index) =>
          materializeReusing(
            draft,
            historyDraftCount + index,
            historyDraftCount + tailDrafts.length,
            currentOptions,
            (key) => previousTailEntries.get(key) ?? previousHistoryEntries.get(key),
            tailNext,
          ).unit,
      )
      .filter(shouldKeepRenderUnit);
    tailEntries = tailNext;
    const historyCount = history.units.length;
    const tailUnits = tailKept.map((unit, index) =>
      normalizeRenderUnitPosition(
        unit,
        historyCount + index,
        historyCount + tailKept.length,
        currentOptions,
      ),
    );

    let historyUnits: readonly ConversationTurnRenderUnit[] = history.units;
    const lastIndex = historyCount - 1;
    if (tailUnits.length === 0 && lastIndex >= 0) {
      if (!history.tailDropped || history.tailDropped.phase !== currentOptions.sessionPhase) {
        // Normalization only changes isLastTurn and default expansion, and only reads other fields, so just do it again for the normalized unit.
        const last = normalizeRenderUnitPosition(
          history.units[lastIndex]!,
          lastIndex,
          historyCount,
          currentOptions,
        );
        history.tailDropped = {
          phase: currentOptions.sessionPhase,
          units:
            last === history.units[lastIndex]
              ? history.units
              : [...history.units.slice(0, -1), last],
        };
      }
      historyUnits = history.tailDropped.units;
    }

    const cardIndexes = history.cardIndexes;
    const marked = markHighspeedOutputFooterUnits(
      [...cardIndexes.map((index) => historyUnits[index]!), ...tailUnits],
      currentOptions.nowMs,
    );
    const historyLookup = (key: string) =>
      previousHistoryFinalByKey.get(key) ?? previousTailFinalByKey.get(key);
    const markedCards = cardIndexes.map((_, index) => reuseFinal(marked[index]!, historyLookup));
    const previousFinal = historyFinal;
    if (
      previousFinal?.base !== historyUnits ||
      cardIndexes.some((unitIndex, index) => previousFinal.units[unitIndex] !== markedCards[index])
    ) {
      const units = historyUnits.map((unit) => reuseFinal(unit, historyLookup));
      cardIndexes.forEach((unitIndex, index) => {
        units[unitIndex] = markedCards[index]!;
      });
      historyFinal = { base: historyUnits, units };
      historyFinalByKey = new Map(units.map((unit) => [unit.key, unit]));
    }
    const tailFinal = marked
      .slice(cardIndexes.length)
      .map((unit) =>
        reuseFinal(
          unit,
          (key) => previousTailFinalByKey.get(key) ?? previousHistoryFinalByKey.get(key),
        ),
      );
    tailFinalByKey = new Map(tailFinal.map((unit) => [unit.key, unit]));
    return { history: historyFinal!.units, tail: tailFinal };
  };
}
