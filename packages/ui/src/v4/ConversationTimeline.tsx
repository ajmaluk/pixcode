import { useBotTopicPreparations } from "@/v4/BotTopicPreparation.js";
/* oxlint-disable eslint(max-lines) -- ConversationTimeline centrally hosts virtual scrolling, scroll anchoring, loadOlder and find highlighting coordination; dismantling will allow the same scrolling state to be passed across files. */
import {
  Component,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type TouchEvent as ReactTouchEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { flushSync } from "react-dom";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDownIcon } from "lucide-react";
import { TID_V4_TIMELINE, TID_V4_TIMELINE_BOTTOM } from "@pixcode/shared/test-ids";
import type {
  ApiRetryState,
  ConversationRow,
  ConversationRowTarget,
  QueueItem,
  SessionPhase,
} from "@pixcode/shared/pixcode-protocol-v4";
import { cn } from "@/components/lib/utils.js";
import { runUserAction } from "@/lib/userActionTelemetry.js";
import { Button } from "@/components/ui/button.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import { ConversationTurnGroup } from "@/v4/ConversationTurnGroup.js";
import {
  createLogicalUiInstancesSelector,
  getPluginUiDisclosureSnapshot,
  setPluginUiInstanceDerivation,
  subscribePluginUiDisclosure,
  type PluginUiRowPinResolver,
} from "@/plugin-ui/index.js";
import { ConversationPendingGuideList } from "@/v4/ConversationPendingGuideList.js";
import type { AssistantFeedbackHandler, UserInputEditHandler } from "@/v4/ConversationRowView.js";
import { ConversationTurnNavigator } from "@/v4/ConversationTurnNavigator.js";
import { syncConversationShareSelectionPanelLayout } from "@/v4/conversationShareSelectionPanelLayout.js";
import type { ConversationRowRenderContext } from "@/v4/conversationRowContext.js";
import {
  isSameConversationLatestTurnSummary,
  resolveConversationLatestTurnSummary,
  splitConversationTimelineLiveTail,
  withTopicPreparationUnits,
  type ConversationLatestTurnSummary,
} from "@/v4/conversationTimelineLiveTail.js";
import { armHighspeedFooterExpiryClock } from "@/highspeed/highspeedFooterExpiryClock.js";
import { resolveNextHighspeedExpiryMsInPartition } from "@/highspeed/highspeedConversationRows.js";
import { getConversationRowsPartition } from "@/v4/conversationProjectionStore.js";
import { getConversationContentWidthClassName } from "@/v4/conversationLayout.js";
import {
  createConversationTurnRenderUnitsSelector,
  type ConversationTurnRenderUnit,
} from "@/v4/conversationTurnRenderUnits.js";
import {
  CONVERSATION_TURN_NAVIGATOR_MIN_WIDTH_PX,
  createConversationTurnNavigatorQueryRowIdsSelector,
  resolveConversationTurnNavigatorActiveQueryRowId,
  resolveConversationTurnNavigatorHydrationRetryDelayMs,
  shouldHydrateConversationTurnNavigatorDirectory,
  type ConversationTurnNavigatorHydrationResult,
  type ConversationTurnNavigatorQueryPosition,
  type ConversationTurnNavigatorVirtualItem,
} from "@/v4/conversationTurnNavigatorHelpers.js";
import {
  DEFAULT_ROW_HEIGHT_ESTIMATE_PX,
  TimelineRowHeightCache,
} from "@/v4/timelineRowHeightCache.js";
import {
  readChatSessionScrollMemoryState,
  resolveChatSessionScrollRestoreTop,
  saveChatSessionScrollMemoryState,
  type ChatSessionScrollMemoryState,
} from "@/lib/chatSessionScrollMemory.js";
import type {
  ChatSearchResultHighlightRequest,
  ConversationFindMatchState,
} from "@/v4/legacyChatViewTypes.js";
import {
  anchorActionAfterContentChange,
  historyPrefetchTriggerPx,
  initialFollowing,
  prependScrollAdjustment,
  prependVirtualAnchorAdjustment,
  reconcileFollowingForContentAnchor,
  resolveFollowingAfterScroll,
  shouldAdjustVirtualizerForItemSizeChange,
  shouldShowBackToBottom,
  shouldTriggerLoadOlder,
  timelineKeyboardScrollIntent,
  timelineTouchScrollIntent,
  timelineWheelScrollIntent,
  type PrependVirtualAnchor,
  type TimelineUserScrollIntent,
} from "@/v4/timelineScrollAnchor.js";
import { useConversationTimelineFind } from "@/v4/useConversationTimelineFind.js";
import { ConversationSelectionTooltip } from "@/v4/ConversationSelectionTooltip.js";
import type {
  ConversationSelectionAppendResult,
  ConversationSelectionReference,
} from "@/lib/conversationSelectionReference.js";

// `pendingGuides = []` in the memo component parameter will create a new reference on each call,
// Lets rendering without passing this property bypass stable reference boundaries; sharing a read-only empty array keeps the default value constant.
const EMPTY_PENDING_GUIDES: readonly QueueItem[] = [];

// Root cause of the bug: The virtual unit is a whole round of long text, and the eight rounds before and after will simultaneously mount a large number of off-screen Markdown when the search jumps.
// Keep two rounds of scroll buffering to avoid enlarging the overscan of a small row list into dozens of screen layouts.
const ROW_OVERSCAN = 2;
const RUNNING_WORK_DURATION_TICK_MS = 1000;
const USER_SCROLL_INTENT_TTL_MS = 1200;
const LAYOUT_SCROLL_GUARD_MS = 250;
const CONTENT_WIDTH_RESIZE_SETTLE_MS = 120;
const SCROLL_MEMORY_RESTORE_TOLERANCE_PX = 1;

function scheduleMicrotask(callback: () => void): void {
  // Some WebView/minimum DOM runtimes do not have window.queueMicrotask; scheduling capabilities should start from
  // globalThis injection, and retain the Promise microtask downgrade to avoid rolling recovery from being directly interrupted in the commit phase.
  if (typeof globalThis.queueMicrotask === "function") {
    globalThis.queueMicrotask(callback);
    return;
  }
  void Promise.resolve().then(callback);
}

function isEditableScrollTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT"
  );
}

// When the v4 timeline rewrote the scroll control, the accessible name was mistakenly made into visible text, deviating from the old version
// The circular down arrow style; here, the icon button is concentrated to avoid visual differences between the two positioning branches again.
function ConversationBackToBottomButton({
  className,
  label,
  onClick,
}: {
  className: string;
  label: string;
  onClick: () => void;
}) {
  return (
    <Button
      aria-label={label}
      title={label}
      type="button"
      size="icon"
      variant="outline"
      className={cn(
        "rounded-full border-[0.5px] border-input-border bg-input bg-clip-border backdrop-blur-md shadow-(--shadow-composer-soft)",
        className,
      )}
      data-testid={TID_V4_TIMELINE_BOTTOM}
      onClick={() =>
        runUserAction({
          input: { featureId: "conversation.navigation", action: "jump_bottom", trigger: "button" },
          operation: onClick,
          completed: { resultSource: "local_commit" },
          failureStage: "timeline_scroll",
        })
      }
    >
      <ArrowDownIcon className="size-4" />
    </Button>
  );
}

interface ConversationScrollMemoryScopeSnapshot {
  key: string;
  state: ChatSessionScrollMemoryState;
}

type PendingScrollMemoryRestoreWait = "rows" | "content";

interface PendingScrollMemoryRestore extends ConversationScrollMemoryScopeSnapshot {
  rowWindowKey: string;
  waitFor: PendingScrollMemoryRestoreWait;
}

function resolvePendingScrollMemoryRestoreWait(
  state: ChatSessionScrollMemoryState | null,
  element: Pick<HTMLElement, "clientHeight" | "scrollHeight"> | null,
  hasRows: boolean,
): PendingScrollMemoryRestoreWait | null {
  if (!state || state.wasPinnedToBottom !== false) return null;
  if (!hasRows || !element) return "rows";

  const restoredTop = resolveChatSessionScrollRestoreTop(state, element);
  return restoredTop + SCROLL_MEMORY_RESTORE_TOLERANCE_PX < state.scrollTop ? "content" : null;
}

function canReleasePendingScrollMemoryRestore(
  pendingRestore: PendingScrollMemoryRestore,
  element: Pick<HTMLElement, "clientHeight" | "scrollHeight"> | null,
  rowCount: number,
  hasOlderRows: boolean,
  rowWindowKey: string,
): boolean {
  if (!element) return false;
  if (pendingRestore.waitFor === "rows" && rowCount === 0) return false;
  const restoredTop = resolveChatSessionScrollRestoreTop(pendingRestore.state, element);
  const targetIsRepresentable =
    restoredTop + SCROLL_MEMORY_RESTORE_TOLERANCE_PX >= pendingRestore.state.scrollTop;
  if (targetIsRepresentable || element.scrollHeight >= pendingRestore.state.scrollHeight) {
    return true;
  }
  // The first frame rows of the new lease may still have a truncated tail window; as long as earlier history can be pulled, the original
  // Restore the intention and avoid using the temporarily clamped scrollTop as the final reading anchor point.
  return rowCount > 0 && !hasOlderRows && pendingRestore.rowWindowKey !== rowWindowKey;
}

interface ConversationScrollMemoryScopeCaptureProps {
  scopeKey: string | null;
  capture: (previousKey: string | null) => ConversationScrollMemoryScopeSnapshot | null;
  commit: (snapshot: ConversationScrollMemoryScopeSnapshot | null) => void;
}

/** React's before-mutation snapshot: normal layout effect has seen the new DOM during scope cleanup. */
class ConversationScrollMemoryScopeCapture extends Component<
  ConversationScrollMemoryScopeCaptureProps,
  unknown,
  ConversationScrollMemoryScopeSnapshot | null
> {
  getSnapshotBeforeUpdate(
    previousProps: ConversationScrollMemoryScopeCaptureProps,
  ): ConversationScrollMemoryScopeSnapshot | null {
    if (previousProps.scopeKey === this.props.scopeKey) return null;
    return this.props.capture(previousProps.scopeKey);
  }

  componentDidUpdate(
    _previousProps: ConversationScrollMemoryScopeCaptureProps,
    _previousState: unknown,
    snapshot: ConversationScrollMemoryScopeSnapshot | null,
  ): void {
    this.props.commit(snapshot);
  }

  render(): null {
    return null;
  }
}

/** Vertical replication of tanstack's default measurement: Prioritize ResizeObserver entry (does not trigger synchronous layout). */
function measureRowHeight(element: Element, entry: ResizeObserverEntry | undefined): number {
  const boxSize = entry?.borderBoxSize?.[0];
  if (boxSize) {
    return Math.round(boxSize.blockSize);
  }
  return Math.round(element.getBoundingClientRect().height);
}

function getUnitHeightCacheKey(unit: ConversationTurnRenderUnit | undefined): string | undefined {
  return unit?.key;
}

export interface ConversationTimelineProps {
  rows: readonly ConversationRow[];
  /** The narrow screen of mobile phone remote control allows the entire session flex chain to shrink according to the width of the drawer; the desktop layout remains the same. */
  compactForRemoteControl?: boolean;
  /** The guide waiting for model-step injection in the CLI authoritative queue; only the renderer position is changed. */
  pendingGuides?: readonly QueueItem[];
  /** The runtime memory state is only handed over to the current live turn and does not enter the historical virtual list. */
  apiRetry?: ApiRetryState | null;
  /** Projected total sequence row count (rows.totalCount; greater than rows.length after window truncation, only used for scrollbar estimation/diagnosis). */
  totalCount: number;
  /**
   * Session identity key (sessionId ?? "draft"). Reset scroll anchor and altimeter cache when switching——
   * The rowId will be repeated between different sessions, and the height measurement cache prohibits cross-session serial numbers.
   */
  sessionKey: string;
  /** renderer-local scrolling memory key; draft is null and does not participate in saving or restoring. */
  scrollMemoryKey?: string | null;
  /** Row rendering context (theme/codePreviewSettings/workspacePath); the host ensures that the reference is stable. */
  rowContext: ConversationRowRenderContext;
  onFork?: (target: ConversationRowTarget) => void;
  onRetry?: (target: ConversationRowTarget) => void;
  onFeedbackChange?: AssistantFeedbackHandler;
  onEdit?: UserInputEditHandler;
  /** There is also earlier history available (top row of window > first row of total order). */
  canLoadOlder?: boolean;
  /** loadOlder is in transit, suppressing repeated triggering. */
  loadingOlder?: boolean;
  /** Pull an earlier window of history (automatically prefetched when near the top). */
  onLoadOlder?: () => Promise<void> | void;
  /** After the widescreen problem directory is mounted, the entire history of the current valid branch is completed at once. */
  onLoadAllOlder?: () => Promise<ConversationTurnNavigatorHydrationResult>;
  /**
   * Issue Navigator Directory invalidation generation (store turnNavigatorDirectoryRevision).
   * real-user query The final state after addition or deletion must be invalid and re-detected; component hydration key
   * Append this revision to avoid permanent interception within the same logEpoch.
   */
  turnNavigatorDirectoryRevision?: number;
  /** Alignment with old ChatView: composer dock belongs to the same scroll viewport, sticky to the bottom of the scroll container. */
  bottomDock?: ReactNode;
  /** Share the shared parent container where the selection panel is located; used to write the real position of the dock into the same coordinate system. */
  selectionPanelLayoutContainerRef?: { current: HTMLElement | null };
  /**
   * Lock background scrolling.
   *
   * The share selection panel only uses scrim to isolate text pointer events, and the scroll container is still overflow-y-auto.
   * Native scroll bar dragging and keyboard PageUp/Down can still change the scrollTop, and the checked target will float away below the panel.
   */
  backgroundScrollLocked?: boolean;
  /** Optional content when rows is empty; pass empty in formal empty session, and pass greeting in draft state. */
  emptyState?: ReactNode;
  /**
   * Resident content inside the scroll container, above the message layer (share imported read-only blocks + dividers).
   *
   * It must be within a container rather than as a fixed banner to scroll with the live conversation; it must also be rendered when rows is empty.
   * So it falls outside the emptyState branch.
   */
  headerSlot?: ReactNode;
  /** In the draft state, emptyState and the same bottomDock are centered as a whole without re-hanging composer. */
  centerEmptyStateWithDock?: boolean;
  /** The narrow screen/thick pointer viewport retains a compact and centered layout and does not reuse the desktop draft safe distance. */
  compactEmptyStateWithDock?: boolean;
  /**
   * Side Pane full view floating window form: no inner margin is left in the bottom input area, and the input box shell is the outermost layer of the floating window;
   * The input area is separated from the scroll flow and attached to the bottom of the timeline, and the scroll container (including the scroll bar) ends above the input box.
   */
  floatingComposerDock?: boolean;
  /** In the floating window mode, the actual measured height of the bottom input area is reported, and the host cuts the collapsed state accordingly. */
  onComposerDockHeightChange?: (heightPx: number) => void;
  /**
   * Report the running status, running time and final answer of the last round in floating window mode (same render unit),
   * It is used for input box occupancy "Working for N seconds" and answer bubble; it will be called back when the value changes.
   */
  onLatestTurnSummaryChange?: (summary: ConversationLatestTurnSummary) => void;
  conversationFindQuery?: string;
  conversationFindActiveIndex?: number;
  conversationFindNavigationRequestId?: number;
  onConversationFindMatchStateChange?: (state: ConversationFindMatchState) => void;
  searchResultHighlightRequest?: ChatSearchResultHighlightRequest | null;
  onSearchResultHighlightDone?: (requestId: number) => void;
  sessionPhase?: SessionPhase;
  /** Host-callable one-time "scroll to bottom" action; does not hold conversation or cross-renderer state. */
  scrollToBottomActionRef?: { current: (() => void) | null };
  /** A one-time query positioning action that can be called by the host; does not change the share panel view. */
  scrollToQueryActionRef?: {
    current: ((target: { unitIndex: number; rowId: number }) => void) | null;
  };
  selectionActions?: {
    enabled: boolean;
    sideActionDisabled?: boolean;
    /** "Comments" are only provided when the CLI for the current session declares conversationQuoteComment. */
    commentEnabled?: boolean;
    /** The workspaceKey of the main composer reference scope; text drawing comment number mark when provided. */
    annotationWorkspaceKey?: string;
    onAddToCurrentTask: (
      reference: ConversationSelectionReference,
    ) => ConversationSelectionAppendResult | undefined;
    /** Don't show "Ask in Assisted Conversation" (the timeline of the Assisted Conversation itself) when not provided. */
    onAskInSideChat?: (reference: ConversationSelectionReference) => void;
  };
  /** During range editing, the left rail is exclusively occupied by the share selection panel. */
  hideTurnNavigator?: boolean;
}

/**
 * Virtual scrolling timeline: dynamic height measurement (ResizeObserver driven remeasure) + bottom anchoring +
 * "Back to the bottom". The scroll position/following state/height measurement cache are all component instance states - multi-pane (same session or
 * Different sessions) are independent and do not interfere with each other; data subscription sharing is handled by sessionDataLayer lease.
 *
 * React performance: rows change frequently (streaming delta), all scrolling-related callbacks read the latest values ​​through ref,
 * Maintain a stable reference; store the ref following the state (no rendering is triggered by changes in each frame), and only "return to the bottom" visibility goes to the state.
 */
function ConversationTimelineImpl({
  rows,
  compactForRemoteControl = false,
  pendingGuides = EMPTY_PENDING_GUIDES,
  apiRetry = null,
  totalCount,
  sessionKey,
  scrollMemoryKey = null,
  rowContext,
  onFork,
  onRetry,
  onFeedbackChange,
  onEdit,
  canLoadOlder = false,
  loadingOlder = false,
  onLoadOlder,
  onLoadAllOlder,
  turnNavigatorDirectoryRevision = 0,
  bottomDock,
  selectionPanelLayoutContainerRef,
  backgroundScrollLocked = false,
  emptyState,
  headerSlot,
  centerEmptyStateWithDock = false,
  compactEmptyStateWithDock = false,
  floatingComposerDock = false,
  onComposerDockHeightChange,
  onLatestTurnSummaryChange,
  conversationFindQuery = "",
  conversationFindActiveIndex = -1,
  conversationFindNavigationRequestId = 0,
  onConversationFindMatchStateChange,
  searchResultHighlightRequest,
  onSearchResultHighlightDone,
  sessionPhase,
  scrollToBottomActionRef,
  scrollToQueryActionRef,
  selectionActions,
  hideTurnNavigator = false,
}: ConversationTimelineProps) {
  const { intl } = usePixCodeIntl();
  const scrollRef = useRef<HTMLDivElement>(null);
  const headerSlotRef = useRef<HTMLDivElement>(null);
  // The headerSlot height participates in the virtual window conversion (scrollMargin) and must be followed in real time as the content and width change.
  // Otherwise, after the read-only block is loaded or the window is widened and the line breaks, the virtual lines will be overall misaligned.
  //
  // The dependency must be "whether there is a slot" rather than headerSlot itself: the latter is ReactNode, and the host passes inline JSX.
  // Each render is a new object, causing the ResizeObserver to be rebuilt every frame during streaming output.
  const hasHeaderSlot = Boolean(headerSlot);
  const [headerSlotHeight, setHeaderSlotHeight] = useState(0);
  useEffect(() => {
    const element = headerSlotRef.current;
    if (!element) {
      setHeaderSlotHeight(0);
      return;
    }
    const sync = () => {
      const next = element.getBoundingClientRect().height;
      setHeaderSlotHeight((current) => (Math.abs(current - next) < 0.5 ? current : next));
    };
    sync();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(sync);
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasHeaderSlot]);
  const [liveNowMs, setLiveNowMs] = useState(() => Date.now());
  // "Freeze History + Tailwheel" partition (spec: docs/ui/chat-virtual-scroll.md "Cost derived per frame"):
  // The following derivation all refers to the cache history segment by history, and streaming frames only count the tail wheel.
  const rowsPartition = getConversationRowsPartition(rows);
  // Plug-in card display model - same resource substitution + automatic expansion of the last three rounds + manual fixation; the derivation results are released to the card for self-reading.
  const selectPluginUiDerivation = useMemo(() => createLogicalUiInstancesSelector(), []);
  const pluginUiDerivation = useMemo(
    () => selectPluginUiDerivation(rows, rowsPartition),
    [rows, rowsPartition, selectPluginUiDerivation],
  );
  useEffect(() => {
    setPluginUiInstanceDerivation(sessionKey, pluginUiDerivation);
  }, [pluginUiDerivation, sessionKey]);
  const pluginUiPins = useSyncExternalStore(
    subscribePluginUiDisclosure,
    () => getPluginUiDisclosureSnapshot(sessionKey),
    () => getPluginUiDisclosureSnapshot(sessionKey),
  );
  const pluginUiPinResolver = useMemo<PluginUiRowPinResolver>(
    () => (toolCallId) => ({
      disposition: pluginUiDerivation.byToolCallId[toolCallId],
      manualPinned: pluginUiPins.get(toolCallId),
    }),
    [pluginUiDerivation, pluginUiPins],
  );
  const selectRenderUnits = useMemo(() => createConversationTurnRenderUnitsSelector(), []);
  const topicPreparations = useBotTopicPreparations();
  const renderUnits = useMemo(
    () =>
      withTopicPreparationUnits(
        selectRenderUnits(rowsPartition, {
          nowMs: liveNowMs,
          sessionPhase,
          pluginUiPinResolver,
        }),
        rows,
        topicPreparations,
      ),
    [
      liveNowMs,
      pluginUiPinResolver,
      rows,
      rowsPartition,
      sessionPhase,
      topicPreparations,
      selectRenderUnits,
    ],
  );
  const renderUnitCount = renderUnits.history.length + renderUnits.tail.length;
  const { virtualizedUnits, liveUnit, liveUnitIndex } = useMemo(
    () => splitConversationTimelineLiveTail(renderUnits),
    [renderUnits],
  );
  const historyHasRunningUnit = useMemo(
    () => renderUnits.history.some((unit) => unit.isRunning),
    [renderUnits.history],
  );
  const hasRunningUnit = historyHasRunningUnit || renderUnits.tail.some((unit) => unit.isRunning);
  const latestTurnSummary = useMemo(
    () =>
      resolveConversationLatestTurnSummary(
        renderUnits.tail.length > 0 ? renderUnits.tail : renderUnits.history,
      ),
    [renderUnits],
  );
  // The callback changes with the session owner; if the callback is changed, it must be reported again and cannot be skipped because the value is the same.
  const reportedLatestTurnSummaryRef = useRef<{
    callback: (summary: ConversationLatestTurnSummary) => void;
    summary: ConversationLatestTurnSummary;
  } | null>(null);
  useEffect(() => {
    if (!onLatestTurnSummaryChange) {
      reportedLatestTurnSummaryRef.current = null;
      return;
    }
    const reported = reportedLatestTurnSummaryRef.current;
    if (
      reported?.callback === onLatestTurnSummaryChange &&
      isSameConversationLatestTurnSummary(reported.summary, latestTurnSummary)
    ) {
      return;
    }
    reportedLatestTurnSummaryRef.current = {
      callback: onLatestTurnSummaryChange,
      summary: latestTurnSummary,
    };
    onLatestTurnSummaryChange(latestTurnSummary);
  }, [latestTurnSummary, onLatestTurnSummaryChange]);
  const nextHighspeedExpiryMs = useMemo(
    () => resolveNextHighspeedExpiryMsInPartition(rowsPartition, liveNowMs),
    [liveNowMs, rowsPartition],
  );
  const selectTurnNavigatorQueryRowIds = useMemo(
    () => createConversationTurnNavigatorQueryRowIdsSelector(),
    [],
  );
  // Collect directory members by partition: Streaming frames only look at the tail wheel, keeping the same Set if the members are unchanged (the anchor registration is invalidated by its identity).
  const turnNavigatorQueryRowIds = useMemo(
    () => selectTurnNavigatorQueryRowIds(renderUnits),
    [renderUnits, selectTurnNavigatorQueryRowIds],
  );
  const turnNavigatorQueryRowIdsRef = useRef(turnNavigatorQueryRowIds);
  turnNavigatorQueryRowIdsRef.current = turnNavigatorQueryRowIds;
  const centeredEmptyLayout = centerEmptyStateWithDock && renderUnitCount === 0;
  const responsiveCenteredEmptyLayout = centeredEmptyLayout && !compactEmptyStateWithDock;
  // High-frequency values ​​are read through ref for stable callbacks (not dependent on arrays).
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const renderUnitCountRef = useRef(renderUnitCount);
  renderUnitCountRef.current = renderUnitCount;
  const virtualizedUnitsRef = useRef(virtualizedUnits);
  virtualizedUnitsRef.current = virtualizedUnits;
  const liveTailRef = useRef<HTMLDivElement>(null);
  const virtualHistoryRef = useRef<HTMLDivElement>(null);
  const stableContentWidthRef = useRef<number | null>(null);
  const contentWidthResizeActiveRef = useRef(false);
  const contentWidthResizeSettleTimerRef = useRef<number | null>(null);
  const committingMeasuredLayoutRef = useRef(false);
  const contentMeasurementPendingRef = useRef(false);
  const isContentWidthChanging = useCallback(() => {
    const currentContentWidth = virtualHistoryRef.current?.clientWidth ?? null;
    const stableContentWidth = stableContentWidthRef.current;
    return (
      committingMeasuredLayoutRef.current ||
      contentWidthResizeActiveRef.current ||
      (currentContentWidth !== null &&
        stableContentWidth !== null &&
        currentContentWidth !== stableContentWidth)
    );
  }, []);
  // The relevant value of loadOlder is read through ref, keeping handleScroll as a stable reference.
  const loadOlderRef = useRef({ canLoadOlder, loadingOlder, onLoadOlder });
  loadOlderRef.current = { canLoadOlder, loadingOlder, onLoadOlder };
  const followingRef = useRef(initialFollowing());
  const programmaticScrollFrameRef = useRef<number | null>(null);
  const userScrollIntentRef = useRef<{
    intent: TimelineUserScrollIntent;
    observedAt: number;
  }>({ intent: "none", observedAt: 0 });
  const touchClientYRef = useRef<number | null>(null);
  const scrollbarPointerIdRef = useRef<number | null>(null);
  const layoutScrollGuardUntilRef = useRef(0);
  const userAdjustedScrollSinceRestoreRef = useRef(false);
  const suppressVirtualizerAdjustmentDuringRestoreRef = useRef(false);
  const latestScrollMemoryStateRef = useRef<{
    key: string;
    state: ChatSessionScrollMemoryState;
  } | null>(null);
  const pendingDetachedScrollRestoreRef = useRef<PendingScrollMemoryRestore | null>(null);
  // The scrollTop of the component "Accounted" - the scroll event reads the value or the component itself
  // The readback value after programmatic writing (bottom/prepend translation). The bottom effect is used to reconcile it without observing the scrolling.
  // (Scrolling has occurred and the scroll event has not been dispatched) to prevent expiration. Following=true drags the user/test's scroll back to the bottom.
  const lastObservedScrollTopRef = useRef(0);
  // prepend anchors the baseline (the first line/total height of the previous commit), see the reconciliation effect below.
  const prependAnchorRef = useRef<{
    firstRowId: number | null;
    totalSize: number;
  }>({ firstRowId: null, totalSize: 0 });
  const pendingPrependVirtualAnchorRef = useRef<PrependVirtualAnchor | null>(null);
  const heightCacheRef = useRef<TimelineRowHeightCache | null>(null);
  if (heightCacheRef.current === null) {
    heightCacheRef.current = new TimelineRowHeightCache();
  }
  const [backToBottomVisible, setBackToBottomVisible] = useState(false);
  const [turnNavigatorActiveQueryRowId, setTurnNavigatorActiveQueryRowId] = useState<number>();
  const [turnNavigatorContainerWide, setTurnNavigatorContainerWide] = useState(false);
  const turnNavigatorEnabled =
    !hideTurnNavigator && turnNavigatorContainerWide && turnNavigatorQueryRowIds.size >= 2;
  const turnNavigatorEnabledRef = useRef(turnNavigatorEnabled);
  turnNavigatorEnabledRef.current = turnNavigatorEnabled;
  const turnNavigatorAnchorsRef = useRef<{
    root: HTMLDivElement;
    mountedKey: string;
    queryIds: ReadonlySet<number>;
    elements: HTMLElement[];
  } | null>(null);
  const turnNavigatorJumpFrameRef = useRef<number | null>(null);
  const turnNavigatorHydrationAttemptRef = useRef<{
    attemptCount: number;
    key: string | null;
    retryTimer: number | null;
    status: "idle" | "in-flight" | "waiting" | "terminal";
  }>({ attemptCount: 0, key: null, retryTimer: null, status: "idle" });
  const [turnNavigatorHydrationRetryRevision, setTurnNavigatorHydrationRetryRevision] = useState(0);
  const timelineRootRef = useRef<HTMLDivElement>(null);
  const composerDockRef = useRef<HTMLDivElement>(null);
  const shareSelectionPanelLayoutRef = useRef<{
    centerYPx: number;
    maxHeightPx: number;
  } | null>(null);
  const contentWidthClassName = getConversationContentWidthClassName({
    centeredEmptyLayout,
  });

  const syncShareSelectionPanelLayout = useCallback(() => {
    if (!backgroundScrollLocked) return;
    const container = selectionPanelLayoutContainerRef?.current;
    const dock = composerDockRef.current;
    if (!container || !dock) return;

    // The selection panel is a sibling node of SessionPane, and CSS variables cannot be written in Timeline.
    // itself, otherwise the panel cannot get the real boundary of the dock; it is uniformly written to the shared parent container for use by both.
    const layout = syncConversationShareSelectionPanelLayout(container, dock);
    const previous = shareSelectionPanelLayoutRef.current;
    if (previous?.centerYPx === layout.centerYPx && previous.maxHeightPx === layout.maxHeightPx) {
      return;
    }
    shareSelectionPanelLayoutRef.current = layout;
  }, [backgroundScrollLocked, selectionPanelLayoutContainerRef]);

  useLayoutEffect(() => {
    if (!backgroundScrollLocked) return;
    const container = selectionPanelLayoutContainerRef?.current;
    const dock = composerDockRef.current;
    if (!container || !dock) return;

    syncShareSelectionPanelLayout();
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(syncShareSelectionPanelLayout);
      resizeObserver.observe(container);
      resizeObserver.observe(timelineRootRef.current ?? container);
      if (scrollRef.current) resizeObserver.observe(scrollRef.current);
      resizeObserver.observe(dock);
    }

    // ResizeObserver may call back later than the window size change in some Electron flex layouts.
    // Therefore, window resize always triggers a geometry synchronization to ensure that the panel expands/shrinks with the window.
    window.addEventListener("resize", syncShareSelectionPanelLayout);
    return () => {
      window.removeEventListener("resize", syncShareSelectionPanelLayout);
      resizeObserver?.disconnect();
    };
  }, [backgroundScrollLocked, selectionPanelLayoutContainerRef, syncShareSelectionPanelLayout]);

  const hasBottomDock = Boolean(bottomDock);
  useLayoutEffect(() => {
    // When the full view floating window is collapsed, only the bottom input area is exposed: the dock itself measures and reports the height (Permissions/Q&A Card
    // The height changes when the input box is replaced), and the host does not guess the internal structure of the SessionPane.
    const dock = composerDockRef.current;
    if (!onComposerDockHeightChange || !dock || !hasBottomDock) return;
    const report = () => onComposerDockHeightChange(dock.getBoundingClientRect().height);
    report();
    if (typeof ResizeObserver === "undefined") return;
    const resizeObserver = new ResizeObserver(report);
    resizeObserver.observe(dock);
    return () => resizeObserver.disconnect();
  }, [hasBottomDock, onComposerDockHeightChange]);

  useEffect(() => {
    if (!hasRunningUnit) {
      return;
    }

    // The status copy of the running assistant work should display "Working for N seconds" and advance with time;
    // The completion time is fixed by the protocol fact, and the builder will refuse to use this UI clock for the completed round.
    setLiveNowMs(Date.now());
    const timer = window.setInterval(() => {
      setLiveNowMs(Date.now());
    }, RUNNING_WORK_DURATION_TICK_MS);

    return () => window.clearInterval(timer);
  }, [hasRunningUnit]);

  useEffect(() => {
    if (nextHighspeedExpiryMs === undefined) return;

    // Bug root cause: The work clock is stopped after the session is completed; if the Highspeed card expires later, the footer will not appear on its own.
    // Subscribe to the nearest card expiration boundary individually to avoid constantly refreshing the entire history list just to wait for the countdown.
    // spec §9.3: Expiration wake-up is based on renderer setTimeout. When the window is hidden/occluded, it will be frozen and stopped by Chromium;
    // The helper additionally monitors the window to be visible/gain focus and immediately catch up with liveNowMs, so that the footer can send again without relying on the user.
    // The message appears. Division of work with SessionPane's highspeedAutoShareClock window wakeup compensation: That piece of refresh sharing
    // The completion status data of the entry/view button, this refreshes the visible and invisible clock of the footer at the end of the group.
    return armHighspeedFooterExpiryClock(nextHighspeedExpiryMs, () => setLiveNowMs(Date.now()));
  }, [nextHighspeedExpiryMs]);

  useLayoutEffect(() => {
    const element = timelineRootRef.current;
    if (!element) return;

    // After the rail was changed to be hidden by CSS container query, the complete history supplement lost the same width.
    // Qualification boundaries, mobile phone remote control and narrow split screen will also request all rows. Only read-only paging qualifications are synchronized here;
    // The visibility, placement, and transition of rails are still entirely determined by CSS and do not restore composer geometry measurements.
    const commitWidth = (width: number) => {
      // This only determines the qualifications and does not propagate each pixel of the window dragged to the directory.
      setTurnNavigatorContainerWide(width >= CONVERSATION_TURN_NAVIGATOR_MIN_WIDTH_PX);
    };
    const readWidth = () => commitWidth(element.clientWidth);
    readWidth();

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver((entries) => {
        const entry = entries[0];
        const borderBox = entry?.borderBoxSize?.[0];
        commitWidth(borderBox?.inlineSize ?? entry?.contentRect.width ?? element.clientWidth);
      });
      observer.observe(element);
      return () => observer.disconnect();
    }

    window.addEventListener("resize", readWidth);
    return () => window.removeEventListener("resize", readWidth);
  }, []);

  useEffect(() => {
    if (
      hideTurnNavigator ||
      !shouldHydrateConversationTurnNavigatorDirectory({
        canLoadOlder,
        containerWidthPx: turnNavigatorContainerWide ? CONVERSATION_TURN_NAVIGATOR_MIN_WIDTH_PX : 0,
        hasLoadHandler: Boolean(onLoadAllOlder),
        loadingOlder,
      })
    ) {
      return;
    }
    // The terminal key must be synchronized with store turnNavigatorDirectoryRevision.
    // When using sessionKey + logEpoch only, real-user query will not change epoch when adding or deleting it.
    // The component layer terminal is permanently intercepted, and the store cannot be re-detected even if the cache is invalidated.
    const hydrationKey = `${sessionKey}:${rowContext.logEpoch ?? "unknown"}:${turnNavigatorDirectoryRevision}`;
    const attempt = turnNavigatorHydrationAttemptRef.current;
    if (attempt.key !== hydrationKey) {
      if (attempt.retryTimer !== null) window.clearTimeout(attempt.retryTimer);
      Object.assign(attempt, {
        attemptCount: 0,
        key: hydrationKey,
        retryTimer: null,
        status: "idle" as const,
      });
    }
    if (attempt.status !== "idle" || !onLoadAllOlder) return;
    attempt.status = "in-flight";
    logger.debug("[v4-turn-navigator] Complete history of directory requests", {
      attempt: attempt.attemptCount + 1,
      loadedRows: rows.length,
      sessionKey,
      totalRows: totalCount,
    });
    void onLoadAllOlder().then((result) => {
      if (attempt.key !== hydrationKey) return;
      if (result.status === "hydrated" || result.status === "not-enough-queries") {
        attempt.status = "terminal";
        return;
      }
      if (result.status === "stale") {
        attempt.status = "idle";
        return;
      }
      attempt.attemptCount += 1;
      const retryDelayMs = resolveConversationTurnNavigatorHydrationRetryDelayMs(
        attempt.attemptCount,
      );
      if (retryDelayMs === null) {
        attempt.status = "terminal";
        return;
      }
      attempt.status = "waiting";
      attempt.retryTimer = window.setTimeout(() => {
        if (attempt.key !== hydrationKey) return;
        attempt.retryTimer = null;
        attempt.status = "idle";
        setTurnNavigatorHydrationRetryRevision((revision) => revision + 1);
      }, retryDelayMs);
    });
  }, [
    canLoadOlder,
    loadingOlder,
    onLoadAllOlder,
    rowContext.logEpoch,
    rows,
    sessionKey,
    totalCount,
    turnNavigatorContainerWide,
    hideTurnNavigator,
    turnNavigatorDirectoryRevision,
    turnNavigatorHydrationRetryRevision,
  ]);

  useEffect(
    () => () => {
      const timer = turnNavigatorHydrationAttemptRef.current.retryTimer;
      if (timer !== null) window.clearTimeout(timer);
    },
    [],
  );

  const getScrollElement = useCallback(() => scrollRef.current, []);
  const getItemKey = useCallback(
    (index: number) => virtualizedUnitsRef.current[index]?.key ?? index,
    [],
  );
  // Altimeter caching: Use the last real measurement instead of a fixed estimate when unloading and remounting (or even rebuilding the virtualizer).
  const estimateSize = useCallback(
    (index: number) =>
      heightCacheRef.current?.estimate(
        getUnitHeightCacheKey(virtualizedUnitsRef.current[index]),
        // A virtual unit is a whole round; an unknown long round of 72px in small rows will mount more than ten rounds of text on the first screen.
        // One screen is used as a conservative budget, and the actual size is still determined by cache and ResizeObserver.
        scrollRef.current?.clientHeight || DEFAULT_ROW_HEIGHT_ESTIMATE_PX,
      ) ?? DEFAULT_ROW_HEIGHT_ESTIMATE_PX,
    [],
  );
  // Dynamic height measurement: The virtualizer attaches ResizeObserver to the elements in the window, and the streaming line height is called back here;
  // At the same time, the real height is written to the stable turnId cache.
  const measureElement = useCallback((element: Element, entry: ResizeObserverEntry | undefined) => {
    const height = measureRowHeight(element, entry);
    const indexAttr = element.getAttribute("data-index");
    const unit = indexAttr === null ? undefined : virtualizedUnitsRef.current[Number(indexAttr)];
    const cacheKey = getUnitHeightCacheKey(unit);
    if (cacheKey !== undefined) {
      heightCacheRef.current?.set(cacheKey, height);
    }
    return height;
  }, []);

  const [measuredLayoutRevision, commitMeasuredLayout] = useState(0);
  const virtualizer = useVirtualizer({
    count: virtualizedUnits.length,
    getScrollElement,
    estimateSize,
    overscan: ROW_OVERSCAN,
    getItemKey,
    measureElement,
    // headerSlot (shares the imported read-only block) and the virtual list are in the same scroll container,
    // And the height is considerable. Without telling this offset, the virtual window will directly index the item according to scrollTop.
    // The entire rendering window is offset by a header height, and the area the user scrolls to will be blank.
    scrollMargin: headerSlotHeight,
  });
  virtualizer.shouldAdjustScrollPositionOnItemSizeChange = (item) => {
    return shouldAdjustVirtualizerForItemSizeChange({
      // The prepend batch is uniformly compensated by the prepend anchor point below; measuring the height line by line and then filling it again will push the reading position to the bottom.
      suppressAdjustment:
        suppressVirtualizerAdjustmentDuringRestoreRef.current ||
        (contentMeasurementPendingRef.current &&
          prependAnchorRef.current.firstRowId !== null &&
          (rowsRef.current[0]?.rowId ?? Infinity) < prependAnchorRef.current.firstRowId),
      following: followingRef.current,
      contentWidthChanging: isContentWidthChanging(),
      itemEnd: item.end,
      // The item coordinates of the same batch of RO have not been recalculated, and the native scrollTop already contains the previous line compensation; mixed use will cause the target to be behind
      // The rows are also judged to be above the viewport. Compare the offsets of the same measurement batch in the virtualizer, and then record them in the native scroll.
      scrollTop: virtualizer.scrollOffset ?? scrollRef.current?.scrollTop ?? 0,
    });
  };
  const virtualRows = virtualizer.getVirtualItems();
  const totalSize = virtualizer.getTotalSize();
  // The virtualizer's cache may be updated before the React DOM; only the most recently committed geometry is used to determine whether a synchronization barrier is needed.
  const committedVirtualLayoutRef = useRef(new Map<number, { start: number; size: number }>());
  useLayoutEffect(() => {
    committedVirtualLayoutRef.current = new Map(
      virtualRows.map((row) => [row.index, { start: row.start, size: row.size }]),
    );
  }, [virtualRows]);
  const turnNavigatorVirtualItems: ConversationTurnNavigatorVirtualItem[] = useMemo(() => {
    const historyItems = virtualRows.map((row) => ({
      index: row.index,
      size: row.size,
      start: row.start,
    }));
    if (liveUnitIndex === null) return historyItems;
    return [
      ...historyItems,
      {
        index: liveUnitIndex,
        start: totalSize,
        // Live tail does not participate in virtualizer height measurement; covering the remaining scroll area can be used by the directory to determine the current round.
        size: Number.MAX_SAFE_INTEGER - totalSize,
      },
    ];
  }, [liveUnitIndex, totalSize, virtualRows]);
  const mountedRowsKey = useMemo(
    () =>
      [
        measuredLayoutRevision,
        ...virtualRows.map((row) => `${row.key}:${row.start}:${row.size}`),
        ...(liveUnit === null ? [] : [String(liveUnit.key)]),
      ].join(":"),
    [liveUnit, measuredLayoutRevision, virtualRows],
  );
  const mountedRowsKeyRef = useRef(mountedRowsKey);
  mountedRowsKeyRef.current = mountedRowsKey;

  const markProgrammaticScroll = useCallback(() => {
    if (programmaticScrollFrameRef.current !== null) {
      window.cancelAnimationFrame(programmaticScrollFrameRef.current);
    }
    programmaticScrollFrameRef.current = window.requestAnimationFrame(() => {
      programmaticScrollFrameRef.current = null;
    });
  }, []);

  const commitFollowing = useCallback((following: boolean) => {
    if (followingRef.current === following) return;
    followingRef.current = following;
    setBackToBottomVisible(shouldShowBackToBottom(following, renderUnitCountRef.current));
  }, []);

  const clearUserScrollIntent = useCallback(() => {
    userScrollIntentRef.current = { intent: "none", observedAt: 0 };
    touchClientYRef.current = null;
    scrollbarPointerIdRef.current = null;
  }, []);

  const getActiveUserScrollIntent = useCallback((): TimelineUserScrollIntent => {
    const current = userScrollIntentRef.current;
    const interactionActive =
      touchClientYRef.current !== null || scrollbarPointerIdRef.current !== null;
    if (interactionActive) {
      return current.intent === "none" ? "unknown" : current.intent;
    }
    return Date.now() - current.observedAt <= USER_SCROLL_INTENT_TTL_MS ? current.intent : "none";
  }, []);

  const markLayoutScrollGuard = useCallback(() => {
    layoutScrollGuardUntilRef.current = Date.now() + LAYOUT_SCROLL_GUARD_MS;
  }, []);

  const markUserScrollIntent = useCallback(
    (intent: TimelineUserScrollIntent) => {
      if (intent === "none") return;
      userScrollIntentRef.current = { intent, observedAt: Date.now() };
      const element = scrollRef.current;
      // running -> terminal will collapse the work history and trigger the height measurement.
      // To scroll upward, the scrolling right must be taken away before the scroll event, otherwise the final state
      // The layout effect will take the expired following=true and drag the user to the bottom again.
      if (intent === "awayFromBottom" && element && element.scrollHeight > element.clientHeight) {
        commitFollowing(false);
      }
    },
    [commitFollowing],
  );

  const handleWheelCapture = useCallback(
    (event: ReactWheelEvent<HTMLDivElement>) => {
      markUserScrollIntent(timelineWheelScrollIntent(event.deltaY));
    },
    [markUserScrollIntent],
  );

  const handleTouchStartCapture = useCallback((event: ReactTouchEvent<HTMLDivElement>) => {
    touchClientYRef.current = event.touches[0]?.clientY ?? null;
  }, []);

  const handleTouchMoveCapture = useCallback(
    (event: ReactTouchEvent<HTMLDivElement>) => {
      const nextClientY = event.touches[0]?.clientY;
      const previousClientY = touchClientYRef.current;
      if (nextClientY === undefined || previousClientY === null) return;
      markUserScrollIntent(timelineTouchScrollIntent(previousClientY, nextClientY));
      touchClientYRef.current = nextClientY;
    },
    [markUserScrollIntent],
  );

  const handleTouchEndCapture = useCallback(() => {
    touchClientYRef.current = null;
  }, []);

  const handleKeyDownCapture = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      markUserScrollIntent(
        timelineKeyboardScrollIntent({
          key: event.key,
          shiftKey: event.shiftKey,
          editableTarget: isEditableScrollTarget(event.target),
        }),
      );
    },
    [markUserScrollIntent],
  );

  const handlePointerDownCapture = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      // Content area clicks (esp. sent by composer) are not scroll intent; only scrollbar/whitespace hits
      // The unknown direction is registered only when the scroll container itself is located, and is then determined by the actual scroll landing point.
      if (event.target !== event.currentTarget) return;
      scrollbarPointerIdRef.current = event.pointerId;
      markUserScrollIntent("unknown");
    },
    [markUserScrollIntent],
  );

  const handlePointerEndCapture = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (scrollbarPointerIdRef.current === event.pointerId) {
      scrollbarPointerIdRef.current = null;
    }
  }, []);

  useLayoutEffect(() => {
    // Reason for repair: The floating window expanded input area used to be the sticky layer within the scroll container, and the scroll bar extended to the back of the input box.
    // In the floating window form, the input area is changed to the bottom relative to the root node of the timeline (same DOM, no remounting), and the bottom edge of the scroll container gives way to the height of the input area.
    const root = timelineRootRef.current;
    const dock = composerDockRef.current;
    if (!floatingComposerDock || !root || !dock) return;
    const sync = () =>
      root.style.setProperty(
        "--v4-floating-composer-dock-height",
        `${dock.getBoundingClientRect().height}px`,
      );
    sync();
    const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(sync);
    resizeObserver?.observe(dock);
    return () => {
      resizeObserver?.disconnect();
      root.style.removeProperty("--v4-floating-composer-dock-height");
    };
  }, [floatingComposerDock, hasBottomDock]);

  const syncTurnNavigatorViewport = useCallback((element: HTMLDivElement) => {
    if (!turnNavigatorEnabledRef.current) {
      turnNavigatorAnchorsRef.current = null;
      return;
    }
    let anchors = turnNavigatorAnchorsRef.current;
    if (
      !anchors ||
      anchors.root !== element ||
      anchors.mountedKey !== mountedRowsKeyRef.current ||
      anchors.queryIds !== turnNavigatorQueryRowIdsRef.current ||
      anchors.elements.some((anchor) => !anchor.isConnected)
    ) {
      anchors = {
        root: element,
        mountedKey: mountedRowsKeyRef.current,
        queryIds: turnNavigatorQueryRowIdsRef.current,
        elements: Array.from(element.querySelectorAll<HTMLElement>("[data-row-id]")).filter((row) =>
          turnNavigatorQueryRowIdsRef.current.has(Number(row.dataset.rowId)),
        ),
      };
      turnNavigatorAnchorsRef.current = anchors;
    }
    const viewportRect = element.getBoundingClientRect();
    const queryPositions: ConversationTurnNavigatorQueryPosition[] = [];
    // Register nodes when virtual window/directory members change, scroll and reuse nodes but read real-time geometry; expansion and streaming height measurement will not expire.
    for (const rowElement of anchors.elements) {
      const rowId = Number(rowElement.dataset.rowId);
      const rowRect = rowElement.getBoundingClientRect();
      const start = element.scrollTop + rowRect.top - viewportRect.top;
      queryPositions.push({ rowId, start, end: start + rowRect.height });
    }
    // Only semantic changes are published. Pixel scrolling is already held by the virtualizer and can no longer drive the entire timeline state.
    const activeQueryRowId = resolveConversationTurnNavigatorActiveQueryRowId({
      positions: queryPositions,
      scrollOffsetPx: element.scrollTop,
      viewportHeightPx: element.clientHeight,
    });
    setTurnNavigatorActiveQueryRowId(activeQueryRowId);
  }, []);

  const buildCurrentScrollMemoryState = useCallback(
    (element: HTMLDivElement): ChatSessionScrollMemoryState => {
      const metrics = {
        scrollTop: element.scrollTop,
        viewportHeight: element.clientHeight,
        contentHeight: element.scrollHeight,
      };
      const wasPinnedToBottom = reconcileFollowingForContentAnchor({
        following: followingRef.current,
        metrics,
        lastObservedScrollTop: lastObservedScrollTopRef.current,
      });
      return {
        scrollTop: element.scrollTop,
        scrollHeight: element.scrollHeight,
        clientHeight: element.clientHeight,
        wasPinnedToBottom,
        updatedAt: Date.now(),
      };
    },
    [],
  );

  const cacheCurrentScrollMemoryState = useCallback(
    (element: HTMLDivElement): ChatSessionScrollMemoryState => {
      const state = buildCurrentScrollMemoryState(element);
      if (scrollMemoryKey) {
        latestScrollMemoryStateRef.current = { key: scrollMemoryKey, state };
      }
      return state;
    },
    [buildCurrentScrollMemoryState, scrollMemoryKey],
  );

  const notifyScrollObserversAfterCommit = useCallback((element: HTMLDivElement) => {
    scheduleMicrotask(() => {
      if (scrollRef.current !== element) return;
      element.dispatchEvent(new Event("scroll"));
    });
  }, []);

  const captureScrollMemoryBeforeScopeMutation = useCallback(
    (previousKey: string | null): ConversationScrollMemoryScopeSnapshot | null => {
      const pendingRestore = pendingDetachedScrollRestoreRef.current;
      if (pendingRestore?.key === previousKey) {
        // When the session data has not yet arrived, the DOM can only read the clamped scrollTop=0; switch at this time
        // The task cannot overwrite the original memory with an empty timeline, and must retain the detached recovery intention that has not yet been implemented.
        return pendingRestore;
      }
      const element = scrollRef.current;
      if (!previousKey || !element) return null;
      return {
        key: previousKey,
        state: buildCurrentScrollMemoryState(element),
      };
    },
    [buildCurrentScrollMemoryState],
  );

  const commitCapturedScrollMemory = useCallback(
    (snapshot: ConversationScrollMemoryScopeSnapshot | null) => {
      if (!snapshot) return;
      latestScrollMemoryStateRef.current = snapshot;
      saveChatSessionScrollMemoryState(snapshot.key, snapshot.state);
    },
    [],
  );

  // The bottom must be instant (scrollTop assignment): the smooth intermediate frame will be misinterpreted as "off the bottom" by scroll judgment.
  const scrollToBottom = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;
    markProgrammaticScroll();
    // Safe centering of drafts allows content to overflow downwards at low heights; if real conversation bottoming is used,
    // The top safety margin will roll away. Drafts always show the top, real sessions continue to show the bottom.
    element.scrollTop = responsiveCenteredEmptyLayout ? 0 : element.scrollHeight;
    // Read back the clamped landing point and record it (the browser will clamp the assignment to the maximum scrollable distance).
    lastObservedScrollTopRef.current = element.scrollTop;
    syncTurnNavigatorViewport(element);
    userAdjustedScrollSinceRestoreRef.current = false;
    cacheCurrentScrollMemoryState(element);
    notifyScrollObserversAfterCommit(element);
  }, [
    cacheCurrentScrollMemoryState,
    responsiveCenteredEmptyLayout,
    markProgrammaticScroll,
    notifyScrollObserversAfterCommit,
    syncTurnNavigatorViewport,
  ]);

  useLayoutEffect(() => {
    const contentColumn = virtualHistoryRef.current;
    if (!contentColumn || typeof ResizeObserver === "undefined") return;

    stableContentWidthRef.current = contentColumn.clientWidth;
    let observedViewportHeight = scrollRef.current?.clientHeight ?? 0;
    let observeContentFrame: number | null = null;
    let disposed = false;
    const observer = new ResizeObserver(() => {
      const nextWidth = contentColumn.clientWidth;
      const element = scrollRef.current;
      if (!element) return;
      const viewportHeightChanged = observedViewportHeight !== element.clientHeight;
      observedViewportHeight = element.clientHeight;
      if (nextWidth === stableContentWidthRef.current && !viewportHeightChanged) return;
      markLayoutScrollGuard();
      commitFollowing(
        reconcileFollowingForContentAnchor({
          following: followingRef.current,
          metrics: {
            scrollTop: element.scrollTop,
            viewportHeight: element.clientHeight,
            contentHeight: element.scrollHeight,
          },
          lastObservedScrollTop: lastObservedScrollTopRef.current,
          userScrollIntent: getActiveUserScrollIntent(),
        }),
      );
      if (followingRef.current) {
        if (contentWidthResizeSettleTimerRef.current !== null) {
          window.clearTimeout(contentWidthResizeSettleTimerRef.current);
          contentWidthResizeSettleTimerRef.current = null;
        }
        // The layout and bottom suction are submitted uniformly in this batch, and other content effects must not be bottom suction based on the middle height.
        observer.unobserve(contentColumn);
        committingMeasuredLayoutRef.current = true;
        try {
          // Virtualizer's ResizeObserver submits React asynchronously by default; absorbing the bottom first will use the old occupancy height.
          // Jump again after the height measurement of the next frame is submitted. Only measure heights in batches within the observer and submit them synchronously to avoid cross-frame catching up.
          const measurements = Array.from(
            contentColumn.querySelectorAll(":scope > [data-index]"),
            (node) => ({
              index: Number(node.getAttribute("data-index")),
              height: measureElement(node, undefined),
            }),
          );
          const committed = committedVirtualLayoutRef.current;
          const changed = measurements.filter(
            (item) => committed.get(item.index)?.size !== item.height,
          );
          const pendingLayout = virtualizer.getVirtualItems().some((item) => {
            const rendered = committed.get(item.index);
            return rendered?.start !== item.start || rendered.size !== item.size;
          });
          // The sidebar animation changes the column width every frame, but the message doesn't necessarily wrap every frame. Only when the height or coordinates to be submitted change
          // flushSync; still compares the committed geometry, and cannot miss the anti-bounce commit barrier just because the RO has updated the cache.
          if (
            changed.length > 0 ||
            pendingLayout ||
            Number.parseFloat(contentColumn.style.height) !== virtualizer.getTotalSize()
          ) {
            flushSync(() => {
              for (const item of measurements) virtualizer.resizeItem(item.index, item.height);
              commitMeasuredLayout((revision) => revision + 1);
            });
          }
        } finally {
          committingMeasuredLayoutRef.current = false;
          // What is paused is that the height of the observation target will be written in this batch, and the height measurement or bottom sucking will not be postponed. Continue next frame
          // Observe the content column width to override the CSS width transition that continues after the viewport is stopped.
          if (observeContentFrame !== null) window.cancelAnimationFrame(observeContentFrame);
          if (!disposed) {
            observeContentFrame = window.requestAnimationFrame(() => {
              observeContentFrame = null;
              observer.observe(contentColumn);
            });
          }
        }
        if (disposed) return;
        stableContentWidthRef.current = contentColumn.clientWidth;
        contentWidthResizeActiveRef.current = false;
        // Synchronous submissions may trigger other layout processing; user scrolling or positioning always takes precedence.
        if (followingRef.current && getActiveUserScrollIntent() !== "awayFromBottom")
          scrollToBottom();
        return;
      }
      if (nextWidth === stableContentWidthRef.current) return;

      // Width changes will cause the virtual rows to be re-measured in batches; either row-by-row compensation or batch-by-batch tracing will result.
      // Continuously rewrite scrollTop. Both are paused during resize, and only executed once for final bottoming after stabilization.
      contentWidthResizeActiveRef.current = true;
      if (contentWidthResizeSettleTimerRef.current !== null) {
        window.clearTimeout(contentWidthResizeSettleTimerRef.current);
      }
      contentWidthResizeSettleTimerRef.current = window.setTimeout(() => {
        stableContentWidthRef.current = contentColumn.clientWidth;
        contentWidthResizeActiveRef.current = false;
        contentWidthResizeSettleTimerRef.current = null;
        // Altitude compensation is disabled during width correction; the end of the existing lifetime is issued so that the search for the pending location takes over at this time.
        // Otherwise, after premature centering, the newly mounted upper buffer row will push the hit away from the viewport.
        commitMeasuredLayout((revision) => revision + 1);
        if (followingRef.current) {
          scrollToBottom();
        }
      }, CONTENT_WIDTH_RESIZE_SETTLE_MS);
    });
    observer.observe(contentColumn);
    if (scrollRef.current) observer.observe(scrollRef.current);

    return () => {
      disposed = true;
      observer.disconnect();
      if (observeContentFrame !== null) window.cancelAnimationFrame(observeContentFrame);
      if (contentWidthResizeSettleTimerRef.current !== null) {
        window.clearTimeout(contentWidthResizeSettleTimerRef.current);
        contentWidthResizeSettleTimerRef.current = null;
      }
      contentWidthResizeActiveRef.current = false;
    };
  }, [
    commitFollowing,
    getActiveUserScrollIntent,
    markLayoutScrollGuard,
    measureElement,
    renderUnitCount === 0,
    scrollToBottom,
    virtualizer,
  ]);

  useLayoutEffect(() => {
    const element = liveTailRef.current;
    const cacheKey = getUnitHeightCacheKey(liveUnit ?? undefined);
    if (!element || cacheKey === undefined) return;

    const cacheHeight = (entry?: ResizeObserverEntry) => {
      const height = measureRowHeight(element, entry);
      heightCacheRef.current?.set(cacheKey, height);
      return height;
    };
    let observedHeight = cacheHeight();
    if (typeof ResizeObserver === "undefined") return;

    // The parent layout effect of the projection revision may be earlier than the final height of the Markdown subtree;
    // The old observer only caches the height. The text will push the loading slot down first, and then the scrollTop will be added in subsequent commits.
    // ResizeObserver gets the real height before drawing, and only absorbs the bottom synchronously when it still has the following scrolling rights;
    // If the user has scrolled up (including the scroll event that has not yet been recorded), it will only be cached and the reading position will not be regained.
    const observer = new ResizeObserver((entries) => {
      const nextHeight = cacheHeight(entries[0]);
      if (nextHeight === observedHeight) return;
      observedHeight = nextHeight;

      const scrollElement = scrollRef.current;
      if (!scrollElement) return;
      markLayoutScrollGuard();
      const following = reconcileFollowingForContentAnchor({
        following: followingRef.current,
        metrics: {
          scrollTop: scrollElement.scrollTop,
          viewportHeight: scrollElement.clientHeight,
          contentHeight: scrollElement.scrollHeight,
        },
        lastObservedScrollTop: lastObservedScrollTopRef.current,
        userScrollIntent: getActiveUserScrollIntent(),
      });
      commitFollowing(following);
      if (anchorActionAfterContentChange(following, isContentWidthChanging()) === "stickToBottom") {
        scrollToBottom();
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [
    commitFollowing,
    getActiveUserScrollIntent,
    isContentWidthChanging,
    liveUnit?.key,
    markLayoutScrollGuard,
    scrollToBottom,
  ]);

  const saveCurrentScrollMemory = useCallback(() => {
    const key = scrollMemoryKey;
    const element = scrollRef.current;
    if (!key) return;
    const pendingRestore = pendingDetachedScrollRestoreRef.current;
    const cached = latestScrollMemoryStateRef.current;
    const cachedState = cached?.key === key ? cached.state : null;
    const state =
      pendingRestore?.key === key
        ? pendingRestore.state
        : element
          ? cacheCurrentScrollMemoryState(element)
          : cachedState;
    if (state) saveChatSessionScrollMemoryState(key, state);
  }, [cacheCurrentScrollMemoryState, scrollMemoryKey]);

  const restoreScrollMemory = useCallback(
    (state: ChatSessionScrollMemoryState) => {
      const element = scrollRef.current;
      if (!element) return;
      clearUserScrollIntent();
      markProgrammaticScroll();
      element.scrollTop = resolveChatSessionScrollRestoreTop(state, element);
      lastObservedScrollTopRef.current = element.scrollTop;
      followingRef.current = false;
      setBackToBottomVisible(shouldShowBackToBottom(false, renderUnitCountRef.current));
      syncTurnNavigatorViewport(element);
      userAdjustedScrollSinceRestoreRef.current = false;
      cacheCurrentScrollMemoryState(element);
    },
    [
      cacheCurrentScrollMemoryState,
      clearUserScrollIntent,
      markProgrammaticScroll,
      syncTurnNavigatorViewport,
    ],
  );

  const handleScroll = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;
    const programmaticScroll =
      programmaticScrollFrameRef.current !== null &&
      Math.abs(element.scrollTop - lastObservedScrollTopRef.current) < 1;
    const userScrollIntent = getActiveUserScrollIntent();
    // User input takes priority; if other scrolls fall within the content/height measurement guard, they will be considered layout compensation, and those outside the guard will be considered as layout compensation.
    // Uncategorized events continue to be handled as real user scrolling, compatible with native scroll bars and assistive technologies.
    const scrollSource =
      userScrollIntent !== "none"
        ? "user"
        : programmaticScroll
          ? "programmatic"
          : Date.now() <= layoutScrollGuardUntilRef.current
            ? "layout"
            : "user";
    // Virtualizer's native offset observer will be credited before React onScroll; you can confirm it here
    // The restored true scrollTop has been seen. User scrolling should also end the protection window immediately and return scrolling rights to the user.
    if (scrollSource !== "layout") {
      suppressVirtualizerAdjustmentDuringRestoreRef.current = false;
    }
    lastObservedScrollTopRef.current = element.scrollTop;
    syncTurnNavigatorViewport(element);
    const following = resolveFollowingAfterScroll({
      following: followingRef.current,
      source: scrollSource,
      metrics: {
        scrollTop: element.scrollTop,
        viewportHeight: element.clientHeight,
        contentHeight: element.scrollHeight,
      },
    });
    commitFollowing(following);
    if (scrollSource === "user") {
      pendingDetachedScrollRestoreRef.current = null;
      userAdjustedScrollSinceRestoreRef.current = true;
      saveCurrentScrollMemory();
    }
    // When the page is added only at the top edge of 64px, the user will hit the window boundary first and then see the content jump in; two
    // Viewport prefetching allows the renderer shared by desktop and mobile web to complete page filling before the user reaches the boundary.
    const loadOlder = loadOlderRef.current;
    const triggerPx = historyPrefetchTriggerPx(element.clientHeight);
    if (
      shouldTriggerLoadOlder({
        scrollTop: element.scrollTop,
        canLoadOlder: loadOlder.canLoadOlder,
        loadingOlder: loadOlder.loadingOlder,
        triggerPx,
      })
    ) {
      // After the forward insertion exceeds the viewport + overscan, the old visible turn will be unloaded, and the DOM cannot be used as a cross-over
      // Commit anchor point; here saves the measurement starting point maintained by the virtualizer according to the stable turn key.
      const anchorMeasurement = virtualizer.getVirtualItemForOffset(element.scrollTop);
      const anchorUnit = anchorMeasurement
        ? virtualizedUnitsRef.current[anchorMeasurement.index]
        : undefined;
      pendingPrependVirtualAnchorRef.current =
        anchorMeasurement && anchorUnit?.key === anchorMeasurement.key
          ? {
              key: anchorUnit.key,
              offsetTop: anchorMeasurement.start - element.scrollTop,
              start: anchorMeasurement.start,
            }
          : null;
      logger.debug(
        "[v4-timeline] Near the top of the history window, automatically prefetch earlier lines",
        {
          scrollTop: element.scrollTop,
          triggerPx,
        },
      );
      loadOlder.onLoadOlder?.();
    }
  }, [
    commitFollowing,
    getActiveUserScrollIntent,
    saveCurrentScrollMemory,
    syncTurnNavigatorViewport,
    virtualizer,
  ]);

  const handleBackToBottom = useCallback(() => {
    pendingDetachedScrollRestoreRef.current = null;
    clearUserScrollIntent();
    commitFollowing(true);
    scrollToBottom();
    // scrollToBottom only updates the ref within the component; if the user clicks and immediately switches to the task, the scope
    // The cleanup/scroll event may not have run yet, and the old Map will bring the next recovery back to the middle or even the top.
    saveCurrentScrollMemory();
  }, [clearUserScrollIntent, commitFollowing, saveCurrentScrollMemory, scrollToBottom]);

  useLayoutEffect(() => {
    if (!scrollToBottomActionRef) return;
    scrollToBottomActionRef.current = handleBackToBottom;
    return () => {
      // Only clean up the actions registered by this instance to prevent the old cleanup from overwriting the new timeline when cutting pane.
      if (scrollToBottomActionRef.current === handleBackToBottom) {
        scrollToBottomActionRef.current = null;
      }
    };
  }, [handleBackToBottom, scrollToBottomActionRef]);

  const scrollToQuery = useCallback(
    (target: { unitIndex: number; rowId: number }, behavior: ScrollBehavior = "auto") => {
      clearUserScrollIntent();
      commitFollowing(false);
      if (turnNavigatorJumpFrameRef.current !== null) {
        window.cancelAnimationFrame(turnNavigatorJumpFrameRef.current);
        turnNavigatorJumpFrameRef.current = null;
      }

      const scrollMountedQuery = (element: HTMLDivElement): boolean => {
        const rowElement = element.querySelector<HTMLElement>(`[data-row-id="${target.rowId}"]`);
        if (!rowElement) return false;
        const targetTop =
          element.scrollTop +
          rowElement.getBoundingClientRect().top -
          element.getBoundingClientRect().top;
        if (behavior === "auto") {
          element.scrollTop = targetTop;
        } else {
          element.scrollTo({ top: targetTop, behavior });
        }
        lastObservedScrollTopRef.current = element.scrollTop;
        syncTurnNavigatorViewport(element);
        logger.debug("[v4-turn-navigator] Locate user query", {
          behavior,
          rowId: target.rowId,
          unitIndex: target.unitIndex,
        });
        return true;
      };

      const element = scrollRef.current;
      if (!element || scrollMountedQuery(element)) return;

      // product turn is the smallest mounting unit of the virtual list, and steward query is the anchor point within the unit. When the target is not mounted
      // First, mount the corresponding turn without animation, and then scroll to the row exactly according to the user's motion preference. You cannot return to the beginning of the turn.
      if (target.unitIndex === liveUnitIndex) {
        const liveTail = liveTailRef.current;
        if (liveTail) {
          element.scrollTop =
            element.scrollTop +
            liveTail.getBoundingClientRect().top -
            element.getBoundingClientRect().top;
        }
      } else {
        virtualizer.scrollToIndex(target.unitIndex, {
          align: "start",
          behavior: "auto",
        });
      }

      let remainingAttempts = 12;
      const alignMountedQuery = () => {
        turnNavigatorJumpFrameRef.current = null;
        const currentElement = scrollRef.current;
        if (currentElement && scrollMountedQuery(currentElement)) return;
        remainingAttempts -= 1;
        if (remainingAttempts <= 0) {
          logger.warn("[v4-turn-navigator] query anchor mount timeout", {
            rowId: target.rowId,
            unitIndex: target.unitIndex,
          });
          return;
        }
        turnNavigatorJumpFrameRef.current = window.requestAnimationFrame(alignMountedQuery);
      };
      turnNavigatorJumpFrameRef.current = window.requestAnimationFrame(alignMountedQuery);
    },
    [clearUserScrollIntent, commitFollowing, liveUnitIndex, syncTurnNavigatorViewport, virtualizer],
  );

  useLayoutEffect(() => {
    if (!scrollToQueryActionRef) return;
    const action = (target: { unitIndex: number; rowId: number }) => {
      scrollToQuery(target);
    };
    scrollToQueryActionRef.current = action;
    return () => {
      if (scrollToQueryActionRef.current === action) {
        scrollToQueryActionRef.current = null;
      }
    };
  }, [scrollToQuery, scrollToQueryActionRef]);

  useEffect(
    () => () => {
      if (turnNavigatorJumpFrameRef.current !== null) {
        window.cancelAnimationFrame(turnNavigatorJumpFrameRef.current);
        turnNavigatorJumpFrameRef.current = null;
      }
    },
    [sessionKey],
  );

  const scrollToUnit = useCallback(
    (unitIndex: number, behavior: ScrollBehavior = "auto") => {
      clearUserScrollIntent();
      commitFollowing(false);
      if (unitIndex === liveUnitIndex) {
        const element = scrollRef.current;
        const liveTail = liveTailRef.current;
        if (!element || !liveTail) return;
        const targetTop =
          element.scrollTop +
          liveTail.getBoundingClientRect().top -
          element.getBoundingClientRect().top;
        if (behavior === "auto") {
          element.scrollTop = targetTop;
        } else {
          element.scrollTo({ top: targetTop, behavior });
        }
        lastObservedScrollTopRef.current = element.scrollTop;
        syncTurnNavigatorViewport(element);
        return;
      }
      // Root cause of the bug: scrollToIndex will continue to correct the starting point of the turn, competing with the center of the subsequent Range for scrolling rights;
      // It will also measure the height line by line in the synchronous submission of scroll, causing the error window to be mounted repeatedly. Only rough positioning is written here,
      // Subsequent corrections are driven by find requests following submitted measurements, ending when a hit is in place.
      const offset = virtualizer.getOffsetForIndex(unitIndex, "start")?.[0];
      if (offset !== undefined) scrollRef.current?.scrollTo({ top: offset, behavior });
    },
    [clearUserScrollIntent, commitFollowing, liveUnitIndex, syncTurnNavigatorViewport, virtualizer],
  );

  const isMountedLayoutMeasured = useCallback(
    () =>
      !isContentWidthChanging() &&
      virtualizer.getVirtualItems().every((row) => {
        const node = virtualizer.elementsCache.get(row.key);
        return node?.isConnected && measureRowHeight(node, undefined) === row.size;
      }),
    [isContentWidthChanging, virtualizer],
  );

  useConversationTimelineFind({
    rootRef: scrollRef,
    renderUnits,
    rows,
    mountedRowsKey,
    canLoadOlder,
    loadingOlder,
    onLoadOlder,
    sessionPhase,
    conversationFindQuery,
    conversationFindActiveIndex,
    conversationFindNavigationRequestId,
    onConversationFindMatchStateChange,
    searchResultHighlightRequest,
    onSearchResultHighlightDone,
    scrollToUnit,
    isMountedLayoutMeasured,
  });

  const saveCurrentScrollMemoryRef = useRef(saveCurrentScrollMemory);
  saveCurrentScrollMemoryRef.current = saveCurrentScrollMemory;

  useLayoutEffect(() => {
    return () => {
      // When it is actually uninstalled, the DOM is still there; when the scope is updated, the old DOM is read by before-mutation capture.
      saveCurrentScrollMemoryRef.current();
    };
  }, []);

  const rowCount = renderUnitCount;
  const rowWindowKey = `${rows.length}:${rows[0]?.rowId ?? "none"}:${rows[rows.length - 1]?.rowId ?? "none"}`;
  const pendingGuideKey = pendingGuides.map((item) => item.queueItemId).join(":");

  // After V4 migration deletes the old ChatView scroll hook, the sessionKey effect is still fixed to scroll to the bottom.
  // As a result, the remaining renderer-local memory module is completely disconnected. Here, after clearing the height measurement and re-measure, press scope
  // Recovery; the first layout is immediately written to prevent flickering, and the asynchronous height measurement is corrected in the next frame, but the scrolling rights must be given to the user.
  useLayoutEffect(() => {
    clearUserScrollIntent();
    heightCacheRef.current?.clear();
    // The prepend anchor baseline is reset together: rowId can be repeated across sessions, and comparison with the first row of the old session is prohibited.
    prependAnchorRef.current = { firstRowId: null, totalSize: 0 };
    pendingPrependVirtualAnchorRef.current = null;
    // By default, draft will leave the old virtualizer.scrollOffset; before resuming writing and dispatching scroll events,
    // If the height measurement continues to be calibrated according to the old offset, the newly restored historical position will be pushed back to the draft landing point.
    suppressVirtualizerAdjustmentDuringRestoreRef.current = true;
    virtualizer.measure();
    userAdjustedScrollSinceRestoreRef.current = false;

    const restoredState = readChatSessionScrollMemoryState(scrollMemoryKey);
    const pendingRestoreWait = resolvePendingScrollMemoryRestoreWait(
      restoredState,
      scrollRef.current,
      renderUnitCountRef.current > 0,
    );
    pendingDetachedScrollRestoreRef.current =
      scrollMemoryKey && restoredState && pendingRestoreWait
        ? {
            key: scrollMemoryKey,
            rowWindowKey,
            state: restoredState,
            waitFor: pendingRestoreWait,
          }
        : null;
    const restore = () => {
      if (!restoredState || restoredState.wasPinnedToBottom === true) {
        suppressVirtualizerAdjustmentDuringRestoreRef.current = false;
        followingRef.current = initialFollowing();
        setBackToBottomVisible(false);
        scrollToBottom();
        return;
      }
      restoreScrollMemory(restoredState);
    };

    restore();
    let releaseGuardFrame: number | null = null;
    const correctionFrame = window.requestAnimationFrame(() => {
      if (!userAdjustedScrollSinceRestoreRef.current) {
        restore();
      }
      releaseGuardFrame = window.requestAnimationFrame(() => {
        suppressVirtualizerAdjustmentDuringRestoreRef.current = false;
      });
    });
    return () => {
      window.cancelAnimationFrame(correctionFrame);
      if (releaseGuardFrame !== null) {
        window.cancelAnimationFrame(releaseGuardFrame);
      }
      suppressVirtualizerAdjustmentDuringRestoreRef.current = false;
    };
  }, [
    clearUserScrollIntent,
    restoreScrollMemory,
    scrollMemoryKey,
    scrollToBottom,
    sessionKey,
    virtualizer,
  ]);

  // Cold recovery first displays the last window, and then completes the text of the same turnId; stable ref will not re-measure the height.
  // Just wait until ResizeObserver will draw the new text and old coordinates first, causing one frame to overlap. Read in batches after submission
  // The round has been mounted, and the existing virtualizer is updated in the layout stage; the anchor point will be reconciled after the next synchronous submission.
  useLayoutEffect(() => {
    const renderedSizes = new Map(virtualRows.map((row) => [row.index, row.size]));
    const measurements = Array.from(
      virtualHistoryRef.current?.querySelectorAll(":scope > [data-index]") ?? [],
      (node) => ({
        index: Number(node.getAttribute("data-index")),
        height: measureElement(node, undefined),
      }),
    ).filter((item) => renderedSizes.get(item.index) !== item.height);
    contentMeasurementPendingRef.current = measurements.length > 0;
    if (measurements.length === 0) return;
    for (const item of measurements) virtualizer.resizeItem(item.index, item.height);
    // RO may have been written to the cache but the DOM has not yet been submitted; at this time, resizeItem has no difference and the coordinates must also be submitted.
    commitMeasuredLayout((revision) => revision + 1);
  }, [measureElement, rowWindowKey, virtualRows, virtualizer]);

  useLayoutEffect(() => {
    if (contentMeasurementPendingRef.current) return;
    const pendingRestore = pendingDetachedScrollRestoreRef.current;
    if (rowCount === 0 || !pendingRestore || pendingRestore.key !== scrollMemoryKey) {
      return;
    }

    // session scope is often completed before rows subscription; only after scope commit and next frame
    // Restoration will clamp the history scrollTop to 0. After the first batch of content arrives, it lands again and waits for another frame to correct the altimetry.
    suppressVirtualizerAdjustmentDuringRestoreRef.current = true;
    restoreScrollMemory(pendingRestore.state);
    let releaseGuardFrame: number | null = null;
    const correctionFrame = window.requestAnimationFrame(() => {
      if (
        pendingDetachedScrollRestoreRef.current === pendingRestore &&
        !userAdjustedScrollSinceRestoreRef.current
      ) {
        restoreScrollMemory(pendingRestore.state);
      }
      releaseGuardFrame = window.requestAnimationFrame(() => {
        if (
          pendingDetachedScrollRestoreRef.current === pendingRestore &&
          canReleasePendingScrollMemoryRestore(
            pendingRestore,
            scrollRef.current,
            rowCount,
            canLoadOlder || totalCount > rows.length,
            rowWindowKey,
          )
        ) {
          pendingDetachedScrollRestoreRef.current = null;
        }
        suppressVirtualizerAdjustmentDuringRestoreRef.current = false;
      });
    });

    return () => {
      window.cancelAnimationFrame(correctionFrame);
      if (releaseGuardFrame !== null) {
        window.cancelAnimationFrame(releaseGuardFrame);
      }
      suppressVirtualizerAdjustmentDuringRestoreRef.current = false;
    };
  }, [
    canLoadOlder,
    restoreScrollMemory,
    rowCount,
    rowWindowKey,
    measuredLayoutRevision,
    scrollMemoryKey,
    totalCount,
    totalSize,
  ]);

  // prepend anchor: loadOlder translates the scrollTop when inserting historical lines, and the reading position does not jump.
  // There is a turn key=turnId and the measurement cache is not invalid → forward insertion only increases the total height by delta, scrollTop += delta
  // That is, the anchor point is restored (completed before drawing, no flickering); this effect is declared after the session switch effect, on the switch commit
  // Reset the baseline first and then reconcile to prevent cross-session rowId from being misjudged as forward insertion.
  useLayoutEffect(() => {
    if (contentMeasurementPendingRef.current) return;
    const prev = prependAnchorRef.current;
    const nextFirstRowId = rowsRef.current[0]?.rowId ?? null;
    const nextTotalSize = virtualizer.getTotalSize();
    const pendingRestore = pendingDetachedScrollRestoreRef.current;
    const pendingRestoreOwnsAnchor = pendingRestore?.key === scrollMemoryKey;
    const didPrepend =
      prev.firstRowId !== null && nextFirstRowId !== null && nextFirstRowId < prev.firstRowId;
    let viewportAdjustment: number | null = null;
    if (didPrepend && !pendingRestoreOwnsAnchor && scrollRef.current) {
      const previousVirtualAnchor = pendingPrependVirtualAnchorRef.current;
      const nextAnchorMeasurement = previousVirtualAnchor
        ? virtualizer.measurementsCache.find(
            (measurement) => measurement.key === previousVirtualAnchor.key,
          )
        : undefined;
      if (previousVirtualAnchor && nextAnchorMeasurement) {
        viewportAdjustment = prependVirtualAnchorAdjustment(
          previousVirtualAnchor,
          {
            key: previousVirtualAnchor.key,
            offsetTop: previousVirtualAnchor.offsetTop,
            start: nextAnchorMeasurement.start,
          },
          scrollRef.current.scrollTop,
        );
      }
    }
    if (didPrepend) pendingPrependVirtualAnchorRef.current = null;
    const adjustment = pendingRestoreOwnsAnchor
      ? null
      : (viewportAdjustment ??
        prependScrollAdjustment({
          prevFirstRowId: prev.firstRowId,
          nextFirstRowId,
          prevTotalSize: prev.totalSize,
          nextTotalSize,
        }));
    if (adjustment !== null && scrollRef.current) {
      const element = scrollRef.current;
      markLayoutScrollGuard();
      element.scrollTop += adjustment;
      // Programmed translation is also recorded in the account to avoid misinterpretation as "unobserved scroll" by the reconciliation below.
      lastObservedScrollTopRef.current = element.scrollTop;
      syncTurnNavigatorViewport(element);
      cacheCurrentScrollMemoryState(element);
      // When inserting thousands of rows at a time, the measurement cache and scrollTop will be in the same commit
      // Update, Chromium may merge the native scroll notification, and the virtualizer will still mount the first screen according to the old offset.
      // This results in "the scroll bar is at the bottom, but the text is blank." After committing, a read-only notification will be reissued according to the final placement point; if the same frame exists
      // For user wheel/pointer intent, handleScroll will still be identified as user first and the scrolling right will not be taken back.
      notifyScrollObserversAfterCommit(element);
    }
    // The off-bottom memory to be restored has the coordinate system of the current commit; prepend cannot be allowed to change the temporary clamp value again.
    // Pan. Restoring the effect will replay the original position at the final content height on the next frame of the same commit.
    prependAnchorRef.current = {
      firstRowId: nextFirstRowId,
      totalSize: nextTotalSize,
    };
  });

  // Bottom anchoring: When the content changes (new line / streaming delta / dynamic height correction → totalSize changes),
  // Follow the middle and stick to the bottom, and release the following to maintain the reading position. useLayoutEffect completes the bottom layer before drawing to avoid flickering.
  // The terminal will automatically collapse the process area and trigger height measurement; these scrollTop fallbacks belong to the layout and must be kept following.
  // If a user scrolls up in the same frame, the capture handler will first register awayFromBottom, and this effect must give way.
  useLayoutEffect(() => {
    if (contentMeasurementPendingRef.current) return;
    const element = scrollRef.current;
    markLayoutScrollGuard();
    if (element) {
      const following = reconcileFollowingForContentAnchor({
        following: followingRef.current,
        metrics: {
          scrollTop: element.scrollTop,
          viewportHeight: element.clientHeight,
          contentHeight: element.scrollHeight,
        },
        lastObservedScrollTop: lastObservedScrollTopRef.current,
        userScrollIntent: getActiveUserScrollIntent(),
      });
      commitFollowing(following);
    }
    if (
      anchorActionAfterContentChange(followingRef.current, isContentWidthChanging()) ===
      "stickToBottom"
    ) {
      scrollToBottom();
    }
  }, [
    getActiveUserScrollIntent,
    isContentWidthChanging,
    markLayoutScrollGuard,
    commitFollowing,
    headerSlotHeight,
    measuredLayoutRevision,
    pendingGuideKey,
    rowCount,
    rows,
    scrollToBottom,
    totalSize,
  ]);

  useLayoutEffect(() => {
    if (scrollRef.current) {
      syncTurnNavigatorViewport(scrollRef.current);
    }
  }, [
    pendingGuideKey,
    rowCount,
    syncTurnNavigatorViewport,
    totalSize,
    mountedRowsKey,
    turnNavigatorEnabled,
    turnNavigatorQueryRowIds,
  ]);

  // Row clearing (such as editUserQuery large-scale rewind): reset to follow and collapse buttons,
  // The anchoring effect on the walking surface that reappears later is attached to the bottom.
  useEffect(() => {
    if (rowCount === 0) {
      if (pendingDetachedScrollRestoreRef.current?.key === scrollMemoryKey) {
        return;
      }
      followingRef.current = initialFollowing();
      if (backToBottomVisible) {
        setBackToBottomVisible(false);
      }
    }
  }, [rowCount, backToBottomVisible, scrollMemoryKey]);

  useEffect(() => {
    return () => {
      if (programmaticScrollFrameRef.current !== null) {
        window.cancelAnimationFrame(programmaticScrollFrameRef.current);
        programmaticScrollFrameRef.current = null;
      }
    };
  }, []);

  // The raw projection row and the render unit merged by turn are not the same unit of measurement;
  // Separate exposure allows recovery/pagination validation to no longer mistake visible units for persistent rows.
  return (
    <div
      ref={timelineRootRef}
      className={cn(
        "relative flex min-h-0 flex-1 flex-col",
        compactForRemoteControl && "min-w-0",
        // The mask of the original message layer relies on the scroll callback to catch up with the synthetic scrolling. Rapid scrolling will flash black and miss characters.
        // Move the bottom margin outside the viewport and crop it by native overflow; the input box is still sticky in the same viewport.
        hasBottomDock && !centeredEmptyLayout && !floatingComposerDock && "pb-4",
      )}
    >
      {selectionActions ? (
        <ConversationSelectionTooltip
          rootRef={scrollRef}
          rows={rows}
          sourceSessionId={sessionKey}
          enabled={selectionActions.enabled}
          sideActionDisabled={selectionActions.sideActionDisabled}
          commentEnabled={selectionActions.commentEnabled === true}
          annotationWorkspaceKey={selectionActions.annotationWorkspaceKey}
          onAddToCurrentTask={selectionActions.onAddToCurrentTask}
          onAskInSideChat={selectionActions.onAskInSideChat}
        />
      ) : null}
      <ConversationScrollMemoryScopeCapture
        scopeKey={scrollMemoryKey}
        capture={captureScrollMemoryBeforeScopeMutation}
        commit={commitCapturedScrollMemory}
      />
      {/* Bugfix: No matter whether the panel is expanded or collapsed in the sharing selection process, the left rail is exclusively occupied by the sharing panel or the reopen button.
          The dialog wheel navigation must be hidden to prevent two absolutely positioned controls from covering each other. Automatically resume after exiting the sharing option. */}
      {hideTurnNavigator ? null : (
        <ConversationTurnNavigator
          enabled={turnNavigatorEnabled}
          renderUnits={renderUnits}
          isHydratingDirectory={loadingOlder}
          scrollOffsetPx={virtualizer.scrollOffset ?? 0}
          viewportHeightPx={virtualizer.scrollRect?.height ?? 0}
          virtualItems={turnNavigatorVirtualItems}
          activeQueryRowId={turnNavigatorActiveQueryRowId}
          onJumpToQuery={scrollToQuery}
        />
      )}
      <div
        ref={scrollRef}
        data-testid={TID_V4_TIMELINE}
        data-v4-timeline-scroll="true"
        data-v4-timeline-scroll-locked={backgroundScrollLocked ? "true" : "false"}
        data-markdown-table-layout-root="true"
        data-row-count={rows.length}
        data-window-row-count={rows.length}
        data-render-unit-count={renderUnitCount}
        data-total-row-count={totalCount}
        data-following={backToBottomVisible ? "false" : "true"}
        data-loading-older={loadingOlder ? "true" : "false"}
        onKeyDownCapture={handleKeyDownCapture}
        onPointerCancelCapture={handlePointerEndCapture}
        onPointerDownCapture={handlePointerDownCapture}
        onPointerUpCapture={handlePointerEndCapture}
        onScroll={handleScroll}
        onTouchCancelCapture={handleTouchEndCapture}
        onTouchEndCapture={handleTouchEndCapture}
        onTouchMoveCapture={handleTouchMoveCapture}
        onTouchStartCapture={handleTouchStartCapture}
        onWheelCapture={handleWheelCapture}
        className={cn(
          // Native scroll bars that appear dynamically based on content height narrow the session viewport, resulting in messages that are inconsistent with the composer
          // Horizontal jump; stable reserve gutter, so that the width of the scroll area shared by the desktop and mobile web remains unchanged.
          // Only declaring overflow-y-auto will cause the browser to calculate the horizontal axis as auto, and wide content will
          // The entire Conversation supports horizontal scrolling; tables and code blocks should be scrolled by their respective inner containers.
          "min-h-0 flex-1 overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable_both-edges] [--markdown-table-layout-left-inset:16px] [--markdown-table-layout-right-inset:16px] max-md:[--markdown-table-layout-left-inset:8px] max-md:[--markdown-table-layout-right-inset:8px]",
          // Change the share selection panel to overflow-hidden when expanded: scrollTop and scrollbar-gutter remain unchanged.
          // However, the native scroll bar, wheel and keyboard page turning can no longer move the background, and the checked target will not float away.
          backgroundScrollLocked && "!overflow-y-hidden",
          compactForRemoteControl && "min-w-0",
          // After the navigation restores the 12px left spacing, the main text is synchronously avoided to prevent its 24px hit area from covering the beginning of the line again.
          !hideTurnNavigator &&
            turnNavigatorQueryRowIds.size >= 2 &&
            "@min-[864px]/conversation:ml-3",
          // Floating window form: The scroll container ends at 12px above the input box, and another 16px is left blank at the bottom of the message.
          floatingComposerDock &&
            "mb-[calc(var(--v4-floating-composer-dock-height,0px)+12px)] pb-4",
          // Reason for repair: Conversation turn map covers 48px on the left side of timeline; table enhanced scrolling if still pressed
          // If the normal 16px margin is borrowed, 32px will fall below the turn map, and the complete occupation must be included in the left border.
          turnNavigatorQueryRowIds.size >= 2 &&
            "@min-[864px]/conversation:[--markdown-table-layout-left-inset:48px]",
        )}
      >
        <div
          className={cn(
            // Fixed height breakpoints will make the greeting and composer group jump when the window crosses the threshold.
            // The top margin expands and contracts according to the height of the viewport, and the position of the input box is no longer affected by the height of the recommendation list below;
            // When there is insufficient space, the top can be shrunk to the bottom line, and the bottom can continue to be naturally arranged with the content.
            responsiveCenteredEmptyLayout
              ? // Bugfix root cause: Dynamically modifying the lower limit of the native window will feedback content wrapping to the window drag, causing damping;
                // The container retains an inherent minimum height, and the outer timeline uniformly accepts overflow content under the limited height.
                "flex min-h-full flex-col items-center px-2 before:block before:min-h-[52px] before:w-full before:shrink before:basis-[29dvh] before:content-[''] after:block after:min-h-4 after:w-full after:flex-1 after:content-['']"
              : centeredEmptyLayout
                ? "flex min-h-full flex-col items-center justify-center gap-4 px-2"
                : "flex min-h-full flex-col",
          )}
          // When the session is switched to draft, the content height drops sharply, and Chrome will
          // Sticky composer selects as native scroll anchor and overrides layout/RAF recovery values ​​after switching back.
          // V4 already takes care of prepend, absorb, and remember anchors; consistent with other virtual lists, anchor candidates should be disabled from the content subtree.
          style={{ overflowAnchor: "none" }}
        >
          {renderUnitCount === 0 && !headerSlot ? (
            <div
              className={cn(
                centeredEmptyLayout
                  ? "flex w-full max-w-2xl shrink-0 items-center justify-center"
                  : "min-h-0 flex-1",
              )}
            >
              {emptyState}
            </div>
          ) : (
            <div
              data-v4-timeline-message-layer="true"
              data-sandbox-page-container="true"
              className="relative w-full flex-1"
            >
              {/*
               * headerSlot shares the content layer and width class with the real-time message column, maintaining the same scrolling and clipping boundaries.
               */}
              {headerSlot ? (
                <div
                  ref={headerSlotRef}
                  data-v4-timeline-header-slot="true"
                  data-v4-timeline-content-column="true"
                  className={cn("relative mx-auto w-full shrink-0", contentWidthClassName)}
                >
                  {headerSlot}
                </div>
              ) : null}
              <div
                ref={virtualHistoryRef}
                data-v4-timeline-virtual-history="true"
                data-v4-timeline-content-column="true"
                className={cn(
                  // The width transition will cause the input box when opening the dialog to expand and contract frame by frame, and trigger message height measurement repeatedly.
                  // The message history, activity wheel and input area directly use the same set of CSS layout, without any animation of size or offset.
                  "relative mx-auto w-full shrink-0",
                  contentWidthClassName,
                )}
                style={{ height: totalSize }}
              >
                {virtualRows.map((virtualRow) => {
                  const unit = virtualizedUnits[virtualRow.index];
                  if (!unit) return null;
                  return (
                    <div
                      key={`${virtualRow.key}:${rowContext.logEpoch ?? ""}`}
                      ref={virtualizer.measureElement}
                      data-index={virtualRow.index}
                      data-v4-turn-unit="true"
                      data-turn-id={unit.turnId}
                      // The children of virtual history are positioned absolutely, and the parent padding will not shrink.
                      // Their containing block; body responsive padding must fall within the turn wrapper itself.
                      className="absolute left-0 top-0 w-full"
                      style={{ transform: `translateY(${virtualRow.start - headerSlotHeight}px)` }}
                    >
                      <ConversationTurnGroup
                        unit={unit}
                        nowMs={unit.isRunning ? liveNowMs : undefined}
                        apiRetry={null}
                        context={rowContext}
                        onFork={onFork}
                        onRetry={onRetry}
                        onFeedbackChange={onFeedbackChange}
                        onEdit={onEdit}
                      />
                    </div>
                  );
                })}
              </div>
              {liveUnit !== null && liveUnitIndex !== null ? (
                <div
                  key={`${liveUnit.key}:${rowContext.logEpoch ?? ""}`}
                  ref={liveTailRef}
                  data-index={liveUnitIndex}
                  data-v4-live-tail="true"
                  data-v4-running-live-tail={liveUnit.isRunning ? "true" : undefined}
                  data-v4-turn-unit="true"
                  data-turn-id={liveUnit.turnId}
                  data-v4-timeline-content-column="true"
                  className={cn("relative mx-auto w-full shrink-0", contentWidthClassName)}
                >
                  <ConversationTurnGroup
                    unit={liveUnit}
                    nowMs={liveUnit.isRunning ? liveNowMs : undefined}
                    apiRetry={apiRetry}
                    context={rowContext}
                    onFork={onFork}
                    onRetry={onRetry}
                    onFeedbackChange={onFeedbackChange}
                    onEdit={onEdit}
                  />
                </div>
              ) : null}
              {pendingGuides.length > 0 ? (
                <div
                  data-v4-timeline-content-column="true"
                  className={cn("relative mx-auto w-full shrink-0", contentWidthClassName)}
                >
                  <ConversationPendingGuideList
                    context={rowContext}
                    items={pendingGuides}
                    turnId={
                      liveUnit?.turnId ??
                      rows.at(-1)?.productTurnId ??
                      rows.at(-1)?.turnId ??
                      "pending-guide"
                    }
                  />
                </div>
              ) : null}
            </div>
          )}
          {bottomDock ? (
            <div
              ref={composerDockRef}
              data-v4-composer-dock="true"
              className={cn(
                // The sticky dock is a full-width transparent layer on the z-20 that used to cover the z-10 rail
                // The button in the blank space to the left of composer. The shell does not receive events and only allows the actual content column to be restored.
                "pointer-events-none z-20 flex w-full justify-center",
                // Floating window form: Neither the scrolling container nor the content layer is positioned. The containing block of absolute is the root node of the timeline.
                // The input area is attached to the bottom of the timeline, does not scroll with the message, and is not clipped by the scroll container.
                floatingComposerDock
                  ? "absolute inset-x-0 bottom-0"
                  : responsiveCenteredEmptyLayout
                    ? "mt-3 shrink-0"
                    : centeredEmptyLayout
                      ? "shrink-0"
                      : "sticky bottom-0",
              )}
            >
              <div
                data-v4-composer-dock-content="true"
                className={cn(
                  // The inner layer of the draft will be immediately narrowed, and the outer layer must be positioned directly to prevent the input box from sliding from the left to the middle.
                  "pointer-events-auto relative z-10 w-full shrink-0",
                  contentWidthClassName,
                  // In the floating window mode, the shell of the input box is the outermost layer of the floating window, leaving no inner margins.
                  !centeredEmptyLayout && !floatingComposerDock && "px-2",
                )}
              >
                <div data-v4-back-to-bottom-anchor="composer-dock" className="relative">
                  {backToBottomVisible ? (
                    <ConversationBackToBottomButton
                      // In split screen, composer belongs to the sticky dock in the scrolling viewport; if the button is hung on
                      // The outer absolute bottom of the timeline will fall below the input relative to the entire pane.
                      //
                      // Circle buttons adopt their own centered positioning; `pointer-events-auto` remains:
                      // It is the only assertable contract that can be reached at the click of a button.
                      className="pointer-events-auto absolute bottom-full left-1/2 z-30 mb-4 -translate-x-1/2"
                      label={intl.formatMessage({ id: "chat.scrollToBottom" })}
                      onClick={handleBackToBottom}
                    />
                  ) : null}
                  {bottomDock}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
      {backToBottomVisible && !bottomDock ? (
        <ConversationBackToBottomButton
          className="absolute bottom-3 left-1/2 -translate-x-1/2"
          label={intl.formatMessage({ id: "chat.scrollToBottom" })}
          onClick={handleBackToBottom}
        />
      ) : null}
    </div>
  );
}

export const ConversationTimeline = memo(ConversationTimelineImpl);
