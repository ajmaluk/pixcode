import type { SessionLifecycleSnapshot } from "@pixcode/shared";
import { getLocalTtftObserver } from "@/v4/telemetry/local-ttft/contract.js";
/* eslint-disable max-lines -- projection/base/recovery/optimistic must share an atomic store state machine, splitting will reintroduce cross-object race conditions. */
// Per-session projection store (read-only projection store).
// The only writer is the subscriber push; the UI is read-only. Clients obey three rules:
//   1. snapshot → overall replacement, never merge;
//   2. The delta frame is only applied when the interval is connected (frame.fromSeq === snapshot.seq), and there is no guessing or caching compensation when there is a break;
//   3. The base and the state live and die together - the state is not polluted when the file is interrupted, resubscribe with the current water level, and the server determines resume/snapshot.
// This store does not generate any conversation facts except optimistic overlay (shown by the pending command).
import {
  applyConversationDeltas,
  isDeterministicContentFault,
  parseConversationTopic,
  PROTOCOL_V4_LIMITS,
  type ConversationDelta,
  SUBSCRIPTION_CONTENT_REJECTED,
  type ConversationRow,
  type ConversationRowsPartition,
  type ConversationSnapshot,
  type ConversationOpenTiming,
  type ConversationTopicFrame,
  type SessionModelTransition,
  type ToolCallRow,
  type TopicFrameDeliveryKind,
} from "@pixcode/shared/pixcode-protocol-v4";
import { logger } from "@/logger.js";
import type { ConversationTurnNavigatorHydrationResult } from "@/v4/conversationTurnNavigatorHelpers.js";
import type { ConversationTransport } from "@/v4/transport.js";
import { ConversationRowPool } from "@/v4/conversationRowSharing.js";
import { uiMemoryDiagnosticsRegistry } from "@/lib/memoryDiagnostics.js";

/**
 * Runtime replacement interrupts the backoff rhythm after subscribe.
 *
 * CUA Helper cold start readiness recycleUntilStable → disposeWorkspace recycling agent
 * runtime, subscribe is interrupted by rejectAll on the way. If this transient failure is framed as status="error",
 * The agent that is lazily started may not be started after dispose, and onRuntimeRestart will not arrive. The panel can only rely on the user.
 * Click "Reconnect". subscribeConversationV4 uses start-if-needed, and resubscribing itself will bring up the runtime.
 * So here we do bounded backoff according to the established mode of sessionsIndexStore.
 */
const RUNTIME_RECYCLE_RETRY_DELAYS_MS = [250, 1_000, 3_000] as const;

/**
 * Grace period to wait for authoritative input projections after accepted ACK.
 *
 * Core admission's ACK does not wait for TurnStarted/QueueItem/userInput projection; under normal circumstances these two
 * The paths only differ by one renderer/network round-trip. Set the window to 2s to cover normal desktop/mobile
 * Delay, and can self-heal from the half-open channel of "CLI continues to work, subscription is completely silent" as soon as possible. After timeout, only the subscription is restored and the command is not replayed.
 */
export const ACCEPTED_INPUT_PROJECTION_GRACE_MS = 2_000;
const ACCEPTED_INPUT_COMMAND_TYPES = new Set(["sendText", "editUserQuery"]);

export function requiresAcceptedInputProjection(type: string): boolean {
  return ACCEPTED_INPUT_COMMAND_TYPES.has(type);
}

/** The lastError displayed to the user when backoff is exhausted (no replacement path that the underlying error object can reference). */
const RUNTIME_RECYCLED_ERROR = "The PixCode agent runtime was recycled and did not reconnect";

/** Cause of recovery flight. It is only given explicitly by the call point, and is not deduced from the status, otherwise the log will mix the two reasons into one. */
type RecoveryReason =
  | "staleAuthority"
  | "deltasWithoutBase"
  | "applyGap"
  | "contentFault"
  | "assemblyFault"
  | "acceptedInputSilent";

function monotonicNow(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function roundedDuration(startedAt: number, endedAt: number): number {
  return Math.max(0, Math.round(endedAt - startedAt));
}

/**
 * Whether the transient subscribe failure is caused by runtime replacement/recycling.
 *
 * It is known that the copywriting comes from the same recycling: PixCodeProtocolClient.rejectAll interrupts the request in transit when the transport is closed.
 * (transport closed), assertNotDisposed retires early (client disposed) when reusing the recycled client.
 * And fail-fast (runtime is not running) when the runtime has not been restarted.
 */
function isRuntimeRecycleError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return (
    // Cold subscription may start a new runtime by itself; restart requires bounded re-subscription after the ACK in transit expires, and cannot stop at error.
    message.includes("fault.subscription.runtimeRestarted") ||
    message.includes("PixCode agent transport closed") ||
    message.includes("PixCode Protocol client disposed") ||
    message.includes("PixCode Protocol client is disposed") ||
    message.includes("PixCode Agent runtime is not running")
  );
}

function hasAcceptedInputProjection(
  snapshot: ConversationSnapshot | null,
  commandId: string,
): boolean {
  if (!snapshot) return false;
  if (snapshot.queue.items.some((item) => item.sourceCommandId === commandId)) return true;
  return snapshot.rows.window.some(
    (row) =>
      row.kind === "userInput" && row.origin === "realUser" && row.sourceCommandId === commandId,
  );
}

export type ConversationStoreStatus =
  // The subscribe is in progress (first connection or re-subscription after interruption).
  | "connecting"
  // Subscribed and frames are continuous.
  | "live"
  // Subscribe failed, waiting for retry().
  | "error"
  // Released (after SessionDataLayer unsubscribes) and no longer accepts any operations.
  | "closed";

/** Optimistic overlay entry: The command has been executed, but the server has not confirmed it in the projection. */
export interface OptimisticCommand {
  commandId: string;
  type: string;
  issuedAt: number;
}

export interface ConversationStoreState {
  status: ConversationStoreStatus;
  lifecycle?: SessionLifecycleSnapshot;
  projectionReady?: boolean;
  snapshot: ConversationSnapshot | null;
  subscriptionId: string | null;
  lastError: string | null;
  /** Low-frequency Host/CLI timing for first conversation subscribe; does not enter snapshot fact. */
  openTiming?: ConversationOpenTiming;
  /** Renderer first frame timing; notified together with the snapshot to prevent the UI from reading half-updated diagnostic status. */
  rendererTiming?: SessionOpenRendererTiming;
  optimisticCommands: readonly OptimisticCommand[];
  /** Edit old rows for display only during resend; does not participate in authoritative snapshot, command, or restore adjudication. */
  editPresentation: {
    commandId: string;
    logEpoch: string;
    rows: ConversationSnapshot["rows"];
    errorAt: number | null;
  } | null;
  /** loadOlder in-transit mark (automatic prefetching to prevent reentrancy). */
  loadingOlder: boolean;
  /** The final plan directory returned by CLI's complete and valid projection. */
  sessionPlans: readonly ToolCallRow[];
  /** Only used to trigger read-only queries in the plan directory, not part of the conversation protocol fact. */
  planDirectoryRevision: number;
  plansLoading: boolean;
  /**
   * The expiry generation of the issue navigation directory (turn navigator).
   * The not-enough-queries final state was only valid based on logEpoch in the past, but
   * "Whether there are already ≥2 navigable queries" is a derived condition that changes with increment, logEpoch represents log generation rather than
   * Content is static. real-user query addition and deletion (row.appended/row.upserted hits realUser userInput,
   * Or row.removed truncates the branch) and increments this revision when replacing the entire snapshot, invalidating the final state cache.
   */
  turnNavigatorDirectoryRevision: number;
}

export interface SessionOpenRendererTiming {
  rendererPrepareMs?: number;
  initialFrameTransportMs?: number;
  rendererSnapshotApplyMs?: number;
  snapshotAppliedAt?: number;
}

const INITIAL_STATE: ConversationStoreState = {
  status: "connecting",
  snapshot: null,
  subscriptionId: null,
  lastError: null,
  rendererTiming: undefined,
  optimisticCommands: [],
  editPresentation: null,
  loadingOlder: false,
  sessionPlans: [],
  planDirectoryRevision: 0,
  plansLoading: false,
  turnNavigatorDirectoryRevision: 0,
};

const TERMINAL_PLAN_STATUSES: ReadonlySet<ToolCallRow["status"]> = new Set([
  "success",
  "error",
  "cancelled",
]);

function shouldInvalidatePlanDirectory(frame: ConversationTopicFrame): boolean {
  if (frame.payload.kind === "snapshot") return true;
  return frame.payload.deltas.some((delta) => {
    if (delta.op === "row.removed") return true;
    if (delta.op !== "row.appended" && delta.op !== "row.upserted") return false;
    const row = delta.row;
    return (
      row.kind === "toolCall" &&
      row.toolName === "ExitPlanMode" &&
      TERMINAL_PLAN_STATUSES.has(row.status)
    );
  });
}

/**
 * Question whether the navigation directory needs to be invalidated.
 * not-enough-queries The final state was only judged by logEpoch, resulting in the same epoch
 * After appending real-user query, the cache will be hit permanently. Judgment conditions:
 * - snapshot overall replacement → true (new state, final state invalid);
 * - row.removed → true (rewind/branch pruning changes the navigable query collection);
 * - row.appended/row.upserted hits realUser userInput → true (new/change user issues);
 * - The remaining deltas (assistant text, tool, reasoning flow) → false, do not trigger re-detection.
 */
function shouldInvalidateTurnNavigatorDirectory(frame: ConversationTopicFrame): boolean {
  if (frame.payload.kind === "snapshot") return true;
  return frame.payload.deltas.some((delta) => {
    if (delta.op === "row.removed") return true;
    if (delta.op !== "row.appended" && delta.op !== "row.upserted") return false;
    const row = delta.row;
    return row.kind === "userInput" && row.origin === "realUser";
  });
}

function logSubagentProjectionTransition(
  topic: string,
  previous: ConversationSnapshot | null,
  next: ConversationSnapshot,
  delivery: "snapshot" | "deltas",
): void {
  const previousIds = previous?.subagents?.running.map((item) => item.childSessionId) ?? [];
  const nextIds = next.subagents?.running.map((item) => item.childSessionId) ?? [];
  if (
    previousIds.length === nextIds.length &&
    previousIds.every((childSessionId, index) => childSessionId === nextIds[index])
  ) {
    return;
  }
  // The root cause of the interaction bug lies in the subscription snapshot handover, not in the React DOM; only when the Agent run set changes
  // Recording lightweight identities and water levels enables local reproducibility to differentiate between legitimate final states and late snapshot overrides.
  logger.info("[v4-store] running subagent projection changed", {
    delivery,
    nextBackgroundWorkIds: next.backgroundWorks
      .filter((work) => work.kind === "subagent" && work.status === "running")
      .map((work) => work.childSessionId ?? work.workId),
    nextIds,
    nextSeq: next.seq,
    previousIds,
    previousSeq: previous?.seq ?? null,
    topic,
  });
}

/**
 * There is also earlier history to pull ⇔ The first row of the window is not the first row in total order (firstRowId judgment).
 * Pure functions are shared by stores/components; snapshot missing/empty window/unknown firstRowId will always be false.
 */
export function hasOlderRows(snapshot: ConversationSnapshot | null): boolean {
  if (!snapshot) return false;
  const first = snapshot.rows.window[0];
  if (!first || snapshot.rows.firstRowId === null) return false;
  return first.rowId > snapshot.rows.firstRowId;
}

/**
 * Whether the cold snapshot tail window is truncated from the middle of a turn. turnHeader is the authoritative starting point for a complete turn; the first line allowed is
 * lightBoundary, so you cannot just judge the first line kind, you must check whether the first turn already has a header in the current window.
 */
export function shouldAutoLoadIncompleteLeadingTurn(
  snapshot: ConversationSnapshot | null,
  loadingOlder: boolean,
): boolean {
  if (loadingOlder || !hasOlderRows(snapshot) || !snapshot) return false;
  const leadingTurnId = snapshot.rows.window[0]?.turnId;
  if (!leadingTurnId) return false;
  return !snapshot.rows.window.some(
    (row) => row.turnId === leadingTurnId && row.kind === "turnHeader",
  );
}

/**
 * rows/range results are merged into the local window (merge specification): keyed by rowId, only
 * Rows before the first row of the window are inserted forward after deduplication; sequence key = rowId in ascending order (total order guaranteed).
 * Returning null means that there is no mergeable row (the window does not change, and the caller does not change the reference).
 */
export function mergeOlderRows(
  window: readonly ConversationRow[],
  fetched: readonly ConversationRow[],
): ConversationRow[] | null {
  const firstRowId = window[0]?.rowId ?? Number.POSITIVE_INFINITY;
  const older = fetched.filter((row) => row.rowId < firstRowId);
  if (older.length === 0) return null;
  return [...older, ...window];
}

/**
 * "Freeze History + Tailwheel" partition cache of rows.window (see ConversationRowsPartition for type,
 * spec: docs/ui/chat-virtual-scroll.md "Cost derived per frame").
 *
 * Why is it needed: The streaming frame only changes the last round, but rows is a new array every frame. The consumer can only know that the history has not changed by comparing it row by row.
 * The cost per frame grows linearly with history length. Partitioning allows the history segment to maintain the same array reference between frames where only the tail wheel is modified,
 * The consumer is derived based on the reference cache history, and only the tail wheel is counted for each frame.
 *
 * The partition is a pure derived cache of rows, with the window array identity as the key: the reader always gets the partition corresponding to the current rows.
 * Not the second message status.
 */
const EMPTY_ROWS_PARTITION: ConversationRowsPartition = { history: [], tail: [] };
const rowsPartitions = new WeakMap<readonly ConversationRow[], ConversationRowsPartition>();

export function getConversationRowsPartition(
  rows: readonly ConversationRow[],
): ConversationRowsPartition {
  let partition = rowsPartitions.get(rows);
  if (!partition) {
    partition = splitConversationRows(rows);
    rowsPartitions.set(rows, partition);
  }
  return partition;
}

/**
 * Line-scanned generic cache derived on partitions (spec: docs/ui/chat-virtual-scroll.md "Cost derived per frame").
 *
 * Why it is needed: In order to achieve the constant overhead of streaming frames, the derivation of row scanning must cache the history segment results by reference to the history array.
 * Only the last segment of each frame is counted, and the consumer merges the two segments. Only the get/compute/set templates of "row array caching" are collected here;
 * The merging methods (OR, latest, sort by two, index building) are different and remain on the respective consumer side.
 * It is only used for deduplication and cannot prevent new derivation from directly traversing the entire window and returning O(N).
 *
 * `fn` must only depend on the passed line (protocol lines are immutable), results are cached by array reference: history references are immutable between streaming frames,
 * Therefore, it is only recalculated when the history changes; reading the same tail segment multiple times in the same frame is only counted once. WeakMap does not extend array lifetime.
 */
export function memoizeByRows<T>(
  fn: (rows: readonly ConversationRow[]) => T,
): (rows: readonly ConversationRow[]) => T {
  const results = new WeakMap<readonly ConversationRow[], T>();
  return (rows) => {
    if (!results.has(rows)) results.set(rows, fn(rows));
    return results.get(rows) as T;
  };
}

/**
 * Called after applying delta frames. When only the tail wheel is changed in the frame, the previous history array is used, and the cost is O (delta + tail wheel);
 * The rest of the cases (starting a new round, updating old rows, rewinding to history) are not registered, and the entire window is reconstructed when reading for the first time.
 * Determine whether the window depends on rowId in ascending order: rowId ≥ the first row of the tailwheel is within the tailwheel.
 */
export function advanceConversationRowsPartition(
  previousRows: readonly ConversationRow[],
  nextRows: readonly ConversationRow[],
  deltas: readonly ConversationDelta[],
): void {
  if (nextRows === previousRows) return;
  const previous = rowsPartitions.get(previousRows);
  const tailStartRowId = previous?.tail[0]?.rowId;
  if (!previous || tailStartRowId === undefined) return;
  const isTailTurn = (turnId: string) => previous.tail.some((row) => row.turnId === turnId);
  for (const delta of deltas) {
    switch (delta.op) {
      case "row.appended":
        if (!isTailTurn(delta.row.turnId)) return;
        break;
      case "row.upserted":
        if (delta.row.rowId < tailStartRowId || !isTailTurn(delta.row.turnId)) return;
        break;
      case "row.delta":
        if (delta.rowId < tailStartRowId) return;
        break;
      case "row.removed":
        if (delta.fromRowId <= tailStartRowId) return;
        break;
      default:
        // state / pluginUi / workflowRun delta does not change rows.
        break;
    }
  }
  rowsPartitions.set(nextRows, {
    history: previous.history,
    tail: nextRows.slice(previous.history.length),
  });
}

/**
 * Tail wheel starting point = first row of the wheel where the last row is. If a certain round in the tail section has also appeared at an earlier position, the starting point will be moved forward there,
 * Until the two segments of rounds do not intersect; the derivation grouped by rounds can therefore be calculated in segments and then spliced. O(N), only executed when history changes.
 */
function splitConversationRows(rows: readonly ConversationRow[]): ConversationRowsPartition {
  const last = rows.at(-1);
  if (!last) return EMPTY_ROWS_PARTITION;
  const firstIndexByTurnId = new Map<string, number>();
  rows.forEach((row, index) => {
    if (!firstIndexByTurnId.has(row.turnId)) firstIndexByTurnId.set(row.turnId, index);
  });
  let start = firstIndexByTurnId.get(last.turnId)!;
  let checkedFrom = rows.length;
  while (start < checkedFrom) {
    let nextStart = start;
    for (let index = start; index < checkedFrom; index += 1) {
      nextStart = Math.min(nextStart, firstIndexByTurnId.get(rows[index]!.turnId)!);
    }
    checkedFrom = start;
    start = nextStart;
  }
  return { history: rows.slice(0, start), tail: rows.slice(start) };
}

/**
 * External store (useSyncExternalStore compatible: subscribe + getState returns stable reference).
 * The life cycle is managed by SessionDataLayer (reference counting + keep-warm), and the component is not directly new.
 */
// Memory diagnostic counter: counts the sum of the number of surviving stores and the number of rows.window rows,
// Memory growth for observation window data. Added during construction and removed during close().
const liveProjectionStores = new Set<ConversationProjectionStore>();
uiMemoryDiagnosticsRegistry.register("projection", () => {
  let rows = 0;
  for (const store of liveProjectionStores) {
    rows += store.countProjectionRows();
  }
  return { stores: liveProjectionStores.size, rows };
});

export class ConversationProjectionStore {
  private state: ConversationStoreState = INITIAL_STATE;
  private readonly listeners = new Set<() => void>();
  private readonly modelTransitionListeners = new Set<
    (transition: SessionModelTransition) => void
  >();
  /** live-only Bypass listening for incremental (plugin resource notification); only in delta Triggered after the frame is applied, not triggered by the snapshot frame. */
  private readonly liveDeltaListeners = new Set<(deltas: readonly ConversationDelta[]) => void>();
  private observedModelTransitionEventId: string | null = null;
  // Subscription generation: Concurrent connect only recognizes the latest generation, and the expired result will be unsubscribed immediately to prevent the server from hanging.
  private generation = 0;
  // When the first subscription has not received ACK, runtime available is just a normal completion signal of the current startup process;
  // Record the number in transit to avoid life cycle notifications to start connect again and create a subscription replacement race for the same topic.
  private connectInFlight = 0;
  /**
   * The subscribe ACK mode persists to the first logical frame of the generation; it cannot rely solely on the synchronized activate stack.
   * Because notification can arrive asynchronously after ACK Promise resolves.
   */
  private awaitingInitial: { subscriptionId: string; mode: "snapshot" | "resume" } | null = null;
  /** Whether the current subscription has been proved to be valid by the old applied base or the current generation logical frame. */
  private subscriptionHasAppliedBase = false;
  private recovery: {
    subscriptionId: string;
    requestInFlight: boolean;
    ackReceived: boolean;
    validFrameSeen: boolean;
    upgradePending: boolean;
    ackMode: "snapshot" | "resume" | null;
    forceSnapshot: boolean;
    postRecoveryGapPending: boolean;
    frameDeadline: ReturnType<typeof setTimeout> | null;
    /** This flight is initiated for content deterministic failure: the final state is contentRejected, and transient statistics are not mixed into it. */
    contentFault: boolean;
  } | null = null;
  private readonly offSessionLifecycle: (() => void) | undefined;
  private readonly offAssemblyFault: () => void;
  private readonly offRuntimeRestart: (() => void) | null = null;
  private readonly offRuntimeLifecycle: (() => void) | null = null;
  private runtimeRecycleRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private runtimeRecycleRetryAttempt = 0;
  private sessionOpenRendererTiming: SessionOpenRendererTiming = {};
  private initialSubscribeAckAt: number | null = null;
  private planQueryInFlight = false;
  private planQueryPending = false;
  /** Projection confirmation watchdog for accepted input; does not carry commands and does not generate local facts. */
  private readonly acceptedInputProjectionTimers = new Map<string, ReturnType<typeof setTimeout>>();
  // hydrated/not-enough-queries final cache. In the past, only
  // The logEpoch judgment is valid, and the real-user query is still hit permanently after appending it in the same epoch. Add now
  // directoryRevision——Addition and deletion of real-user query will increment the revision, causing the final state to be invalid and re-detected.
  private turnNavigatorHydrationTerminal:
    | (Extract<
        ConversationTurnNavigatorHydrationResult,
        { status: "hydrated" | "not-enough-queries" }
      > & { directoryRevision: number })
    | null = null;
  private closed = false;

  constructor(
    readonly topic: string,
    private readonly transport: ConversationTransport,
    // Row structure sharing pool (docs/performance/conversation-row-structural-sharing.md);
    // SessionDataLayer is injected into a cross-store shared pool, which degenerates into intra-store sharing when constructed independently.
    private readonly rowPool: ConversationRowPool = new ConversationRowPool(),
  ) {
    liveProjectionStores.add(this);
    this.offSessionLifecycle = transport.onSessionLifecycle?.((snapshot) =>
      this.handleSessionLifecycle(snapshot),
    );
    this.offAssemblyFault = transport.onAssemblyFault((fault) => {
      if (fault.topic === this.topic) {
        this.handleAssemblyFault(fault.subscriptionId, fault.deliveryKind, fault.reasonCode);
      }
    });
    // Runtime replacement (CLI process replacement) takes priority according to the agreement of sessionsIndexStore lifecycle: dispose
    // There is only unavailable observable on the spot, and onRuntimeRestart has to wait for the new process to spawn - it may never arrive under lazy start.
    if (transport.onRuntimeLifecycle) {
      this.offRuntimeLifecycle = transport.onRuntimeLifecycle((state) => {
        if (state === "available") this.handleRuntimeAvailable();
        else this.handleRuntimeUnavailable();
      });
      // Proxy handoff is not a runtime replacement, only the restart channel carries this semantic——
      // ReplaceableConversationTransport.replace() only broadcasts runtimeRestartListeners and does not send any
      // lifecycle events. If the restart channel is completely abandoned due to "choose one of two", the proxy of the remote workspace will be replaced.
      // No one will receive it: replace() has best-effort unsubscribed from the old proxy, but the store stops at live + old
      // subscriptionId, the frame stream is silently interrupted and does not heal itself.
      // Only recognize transportReplaced so that the two do not overlap: the underlying runtime restart is passed through bindRuntimeRestartListener
      // When forwarding, listener() is called (reason is undefined), which has been taken over by available in lifecycle.
      this.offRuntimeRestart = transport.onRuntimeRestart((reason) => {
        if (reason !== "transportReplaced") return;
        this.handleRuntimeRestart(reason);
      });
    } else {
      this.offRuntimeRestart = transport.onRuntimeRestart((reason) =>
        this.handleRuntimeRestart(reason),
      );
    }
  }

  getState(): ConversationStoreState {
    return this.state;
  }

  getSessionOpenRendererTiming(): SessionOpenRendererTiming {
    return { ...this.sessionOpenRendererTiming };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Subscribe to the list of increments applied after each frame. Used for live-only `pluginUi.*` increments (they do not change lines or enter snapshots),
   * Regular row status is still subject to subscribe + getState.
   */
  onLiveDeltas(listener: (deltas: readonly ConversationDelta[]) => void): () => void {
    this.liveDeltaListeners.add(listener);
    return () => this.liveDeltaListeners.delete(listener);
  }

  onOnlineModelTransition(listener: (transition: SessionModelTransition) => void): () => void {
    this.modelTransitionListeners.add(listener);
    return () => this.modelTransitionListeners.delete(listener);
  }

  private setState(patch: Partial<ConversationStoreState>): void {
    const next = { ...this.state, ...patch };
    const edit = next.editPresentation;
    if (
      edit &&
      (next.status === "error" ||
        next.status === "closed" ||
        next.snapshot?.logEpoch !== edit.logEpoch ||
        !next.optimisticCommands.some((command) => command.commandId === edit.commandId) ||
        hasAcceptedInputProjection(next.snapshot, edit.commandId) ||
        (next.snapshot.control.lastError !== null &&
          next.snapshot.control.lastError.at !== edit.errorAt))
    ) {
      // Root cause of the bug: When branch cut and replacement frames arrive, the truncation will be displayed immediately and will be shrunk and then stretched.
      // The authoritative snapshot is still promoted in real time; it is only displayed when the same commandId is entered or failed/updated.
      // And release the old rows in the same notification. You cannot rely on ACK or timer to guess that replacement has arrived.
      next.editPresentation = null;
    }
    this.state = next;
    for (const listener of this.listeners) listener();
  }

  /**
   * Initiate/resend subscription. base is taken from the current snapshot water level (water level invariant: only if it is really held at that moment
   * It is carried only when the frame is consistent); forceSnapshot is used to recover the frame that is still out of frame, and the entire amount of base must be lost.
   */
  private handleSessionLifecycle(snapshot: SessionLifecycleSnapshot, queried = false): void {
    if (this.closed || snapshot.sessionId !== parseConversationTopic(this.topic)) return;
    const previous = this.state.lifecycle;
    if (previous && snapshot.revision <= previous.revision) return;
    this.setState({ lifecycle: snapshot });
    if (snapshot.state === "stopping" || snapshot.state === "faulted") {
      this.generation += 1;
      this.clearRuntimeRecycleRetry();
      this.discardRecovery();
      this.awaitingInitial = null;
      this.subscriptionHasAppliedBase = false;
      this.setState({
        subscriptionId: null,
        editPresentation: null,
        projectionReady: false,
        status: snapshot.state === "faulted" ? "error" : "connecting",
        lastError: snapshot.lastError?.message ?? null,
      });
      return;
    }
    if (snapshot.state === "unloaded" && snapshot.lastError) {
      this.setState({ status: "error", lastError: snapshot.lastError.message });
      return;
    }
    if (
      !queried &&
      (snapshot.state === "starting" || snapshot.state === "ready") &&
      !this.state.subscriptionId &&
      this.connectInFlight === 0
    ) {
      void this.connect({ forceSnapshot: true });
    }
  }

  async connect(
    options: {
      forceSnapshot?: boolean;
      retryInitialization?: string;
      initialOverflowRetry?: boolean;
      rendererPrepareStartedAt?: number;
    } = {},
  ): Promise<void> {
    if (this.closed) return;
    const generation = ++this.generation;
    this.discardRecovery();
    const snapshot = options.forceSnapshot ? null : this.state.snapshot;
    const connectStartedAt = options.rendererPrepareStartedAt ?? monotonicNow();
    const subscribeStartedAt = monotonicNow();
    logger.lifecycle.info("v4 conversation store connect started", {
      event: "v4.conversation.store.connect.started",
      generation,
      hasBase: Boolean(snapshot),
      module: "ui.v4.conversation_projection_store",
      status: "started",
      topic: this.topic,
    });
    this.sessionOpenRendererTiming = {
      rendererPrepareMs: roundedDuration(connectStartedAt, subscribeStartedAt),
    };
    this.initialSubscribeAckAt = null;
    this.connectInFlight += 1;
    this.setState({
      status: "connecting",
      projectionReady: false,
      rendererTiming: this.sessionOpenRendererTiming,
    });
    try {
      const sessionId = parseConversationTopic(this.topic);
      if (sessionId && this.transport.getSessionLifecycle) {
        const lifecycle = await this.transport.getSessionLifecycle(sessionId);
        if (generation !== this.generation || this.closed) return;
        if (lifecycle) this.handleSessionLifecycle(lifecycle, true);
        if (this.state.lifecycle?.state === "stopping" || this.state.lifecycle?.state === "faulted")
          return;
      }
      const result = await this.transport.subscribe({
        topic: this.topic,
        base: snapshot ? { logEpoch: snapshot.logEpoch, seq: snapshot.seq } : undefined,
        ...(options.retryInitialization
          ? { retryInitialization: options.retryInitialization }
          : {}),
      });
      if (generation !== this.generation || this.closed) {
        // Expired generation: This subscription has no one to consume, please unsubscribe immediately.
        logger.lifecycle.warn("v4 conversation store connect ACK became stale", {
          event: "v4.conversation.store.connect.stale_ack",
          generation,
          currentGeneration: this.generation,
          module: "ui.v4.conversation_projection_store",
          status: "failed",
          subscriptionId: result.ack.subscriptionId,
          topic: this.topic,
        });
        void this.transport.unsubscribe(result.ack.subscriptionId);
        return;
      }
      // The root cause of online fault.subscription.notOwned stuck: connect() only when initiated
      // discardRecovery, old subscriptions within the await window of subscribe ACK may still create same-sub recovery;
      // The host scope has silently evicted the old subscription according to the ownershipKey when the new ACK remember() is recovered.
      // The in-transit resync is destined to be rejected by notOwned . If the generation change is successful, the old recovery - the initial of the new subscription will be discarded.
      // The entire projection will be replaced atomically, and the old recovery stream will be meaningless; otherwise its late failure will mark live's new subscription as an error.
      this.discardRecovery();
      this.runtimeRecycleRetryAttempt = 0;
      this.initialSubscribeAckAt = monotonicNow();
      this.setState({
        status: "live",
        subscriptionId: result.ack.subscriptionId,
        lastError: null,
        openTiming: result.ack.openTiming,
      });
      this.subscriptionHasAppliedBase = Boolean(
        snapshot && result.ack.mode === "resume" && result.ack.logEpoch === snapshot.logEpoch,
      );
      if (this.subscriptionHasAppliedBase) this.setState({ projectionReady: true });
      // The public result is already ACK-only; initial and online use unified notification.
      // The subscriptionId must be entered into the store before activate can synchronously release the own initial temporarily stored in the same read.
      this.awaitingInitial = {
        subscriptionId: result.ack.subscriptionId,
        mode: result.ack.mode,
      };
      this.transport.activate(result.ack.subscriptionId);
      logger.lifecycle.info("v4 conversation store connect completed", {
        durationMs: roundedDuration(subscribeStartedAt, monotonicNow()),
        event: "v4.conversation.store.connect.completed",
        generation,
        logEpoch: result.ack.logEpoch,
        mode: result.ack.mode,
        module: "ui.v4.conversation_projection_store",
        status: "completed",
        subscriptionId: result.ack.subscriptionId,
        topic: this.topic,
      });
    } catch (error) {
      if (generation !== this.generation || this.closed) return;
      const message = error instanceof Error ? error.message : String(error);
      this.awaitingInitial = null;
      this.subscriptionHasAppliedBase = false;
      if (
        message.includes("fault.subscription.initialFrameStagingOverflow") &&
        !options.initialOverflowRetry
      ) {
        // The physical batch before ACK is incomplete, and the active same-sub does not exist yet; it can only be fresh
        // subscribe forces snapshot. Automatically at most once to avoid retry storms caused by abnormal peers.
        await this.connect({ forceSnapshot: true, initialOverflowRetry: true });
        return;
      }
      if (this.scheduleRuntimeRecycleRetry(error, generation)) {
        logger.lifecycle.warn("v4 conversation store connect retry scheduled", {
          durationMs: roundedDuration(subscribeStartedAt, monotonicNow()),
          errorMessage: message,
          event: "v4.conversation.store.connect.retry_scheduled",
          generation,
          module: "ui.v4.conversation_projection_store",
          status: "retrying",
          topic: this.topic,
        });
        logger.warn(
          `[v4-store] subscribe ${this.topic} was interrupted by runtime replacement, retreated and reconnected: ${message}`,
        );
        return;
      }
      logger.lifecycle.warn("v4 conversation store connect failed", {
        durationMs: roundedDuration(subscribeStartedAt, monotonicNow()),
        errorMessage: message,
        event: "v4.conversation.store.connect.failed",
        generation,
        module: "ui.v4.conversation_projection_store",
        status: "failed",
        topic: this.topic,
      });
      logger.warn(`[v4-store] subscribe ${this.topic} failed: ${message}`);
      this.setState({ status: "error", lastError: message });
    } finally {
      this.connectInFlight -= 1;
      // The old subscribe may be late after stopping; a new subscription will be continued when starting/ready has arrived.
      if (
        generation !== this.generation &&
        !this.closed &&
        this.connectInFlight === 0 &&
        !this.state.subscriptionId &&
        (this.state.lifecycle?.state === "starting" || this.state.lifecycle?.state === "ready")
      ) {
        void this.connect({ forceSnapshot: true });
      }
    }
  }

  private clearRuntimeRecycleRetry(): void {
    if (this.runtimeRecycleRetryTimer === null) return;
    clearTimeout(this.runtimeRecycleRetryTimer);
    this.runtimeRecycleRetryTimer = null;
  }

  /**
   * Subscribe failure caused by runtime replacement: keep connecting and reconnect with bounded backoff.
   * Returning true indicates that this failure has been taken over and the caller should not get an error again.
   */
  private scheduleRuntimeRecycleRetry(error: unknown, generation: number): boolean {
    if (!isRuntimeRecycleError(error)) return false;
    return this.scheduleRuntimeRecycleReconnect(generation);
  }

  /**
   * Bounded retreat and reconnection. To resubscribe, go to start-if-needed (pixcodeAgentService.subscribeConversationV4),
   * It can pull up the lazy-started runtime by itself - this is the only self-healing path when available never arrives.
   * Returning true indicates that the call has been taken over and the caller should no longer receive an error.
   */
  private scheduleRuntimeRecycleReconnect(generation: number): boolean {
    if (this.closed) return false;
    const delayMs = RUNTIME_RECYCLE_RETRY_DELAYS_MS[this.runtimeRecycleRetryAttempt];
    if (delayMs === undefined) return false;
    this.runtimeRecycleRetryAttempt += 1;
    this.clearRuntimeRecycleRetry();
    // Keep the old snapshot: the projection is not contaminated during generation replacement, and will be replaced atomically if the reconnection is successful.
    this.setState({ status: "connecting" });
    this.runtimeRecycleRetryTimer = setTimeout(() => {
      this.runtimeRecycleRetryTimer = null;
      if (this.closed || generation !== this.generation) return;
      void this.connect();
    }, delayMs);
    return true;
  }

  /** workspace-dispose spot: old runtime is dead, new one does not exist yet, cannot be resubscribed. */
  private handleRuntimeUnavailable(): void {
    if (this.closed) return;
    this.clearRuntimeRecycleRetry();
    this.discardRecovery();
    this.awaitingInitial = null;
    this.subscriptionHasAppliedBase = false;
    this.generation += 1;
    // The old subscriptionId belongs to the dead runtime and cannot be unsubscribed (the owner on the host side has expired).
    this.setState({
      status: "connecting",
      subscriptionId: null,
      editPresentation: null,
      lifecycle: undefined,
      projectionReady: false,
    });
    // You can't just dormant and wait for available: the agent is started lazily, and the signal will never arrive if no one pulls it up after dispose.
    // The panel will spin permanently. Backing off and reconnecting itself will start the runtime; if available comes first, the count will be reset and the connection will be reconnected immediately.
    if (this.scheduleRuntimeRecycleReconnect(this.generation)) return;
    // The backoff quota is exhausted (runtime is repeatedly recycled): error must be dropped to expose the "reconnection" entrance.
    // Otherwise, connecting without timer means permanent circles without even manual retries.
    this.setState({ status: "error", lastError: RUNTIME_RECYCLED_ERROR });
  }

  /** New runtime ready: synonymous with onRuntimeRestart, resubscribe with the original water level. */
  private handleRuntimeAvailable(): void {
    if (this.closed) return;
    this.clearRuntimeRecycleRetry();
    this.runtimeRecycleRetryAttempt = 0;
    if (this.connectInFlight > 0) {
      // Cold start spawn will subscribe ACK for the first time
      // Broadcast available before returning. If you connect again here immediately, the server will press the same connection/topic
      // Replace the old subscription; the old ACK is immediately unsubscribed by the local generation protection, there is a race condition in the first frame handover, and the panel may never have a snapshot.
      // The currently in-transit connect has been responsible for completing this startup, and there is no need to repeat the subscription.
      return;
    }
    this.handleRuntimeRestart("runtimeRestart");
  }

  /** Manual retry entry after subscription failure (pane layer "Reconnect" button placement point). */
  retry(): Promise<void> {
    this.clearRuntimeRecycleRetry();
    this.runtimeRecycleRetryAttempt = 0;
    const initialization = this.state.snapshot?.runtimeInitialization;
    return this.connect(
      initialization?.status === "failed" ? { retryInitialization: initialization.attemptId } : {},
    );
  }

  /** The epoch/entity authority of row command/query is invalid, and the reuse of same-sub recovery converges. */
  recoverFromStaleAuthority(): void {
    this.requestRecovery(false, { reason: "staleAuthority" });
  }

  /** SessionDataLayer frame routing entry. */
  handleFrame(
    frame: ConversationTopicFrame,
    delivery?: { deliveryKind: TopicFrameDeliveryKind },
  ): void {
    if (this.closed) return;
    // Intergenerational protection: late frames from old subscriptions are discarded directly.
    if (frame.subscriptionId !== this.state.subscriptionId) return;
    const awaitingInitial =
      this.awaitingInitial?.subscriptionId === frame.subscriptionId ? this.awaitingInitial : null;
    const deliveryKind = delivery?.deliveryKind ?? "online";
    const frameReceivedAt = monotonicNow();
    // RPC timings cannot prove frame usage. Only initial marked by publisher is consumed
    // awaitingInitial; recovery must first clear this status to avoid recovery gap being misjudged as
    // original subscribe gap and replace with new subId. Late online duplicates may not consume any gates.
    const initial = deliveryKind === "initial" ? awaitingInitial : null;
    if (initial || (deliveryKind === "recovery" && awaitingInitial)) {
      this.awaitingInitial = null;
    }
    if (deliveryKind === "online" && this.recovery && frame.payload.kind === "snapshot") {
      // The online overflow snapshot itself is a complete authoritative state and can establish an applied base; but it does not pretend to be
      // Recovery delivery, flight is still waiting for its own recovery frame/ACK to close.
      this.applyFrame(frame, { subscribeMode: null, recovery: false, online: true });
      return;
    }
    if (deliveryKind === "online" && this.recovery) {
      // Online after recovery reservation may arrive with ACK at the same time as read; after recovery
      // After the logical frame has been applied and you see non-duplicate online, you must start the successor flight again when the ACK is closed.
      if (frame.toSeq > (this.state.snapshot?.seq ?? 0)) {
        this.recovery.postRecoveryGapPending ||= this.recovery.validFrameSeen;
      }
      return;
    }
    if (frame.payload.kind === "deltas" && !this.subscriptionHasAppliedBase) {
      // ACK (snapshot) does not constitute applied base; even if the initial value is lost, the value fromSeq will be exactly
      // For the old projection, the new epoch delta cannot be restored to the old state.
      this.requestRecovery(deliveryKind === "recovery", { reason: "deltasWithoutBase" });
      return;
    }
    this.applyFrame(frame, {
      subscribeMode: initial?.mode ?? null,
      recovery: deliveryKind === "recovery",
      online: deliveryKind === "online",
      frameReceivedAt,
    });
  }

  private applyFrame(
    frame: ConversationTopicFrame,
    context: {
      subscribeMode: "snapshot" | "resume" | null;
      recovery: boolean;
      online: boolean;
      frameReceivedAt?: number;
    },
  ): void {
    if (frame.payload.kind === "snapshot") {
      const hadAppliedBase = this.subscriptionHasAppliedBase;
      const snapshot = this.shareSnapshotRows(frame.payload.snapshot);
      logSubagentProjectionTransition(this.topic, this.state.snapshot, snapshot, "snapshot");
      // Rule 1: Whole replacement, throw away the one in hand and switch to the new one (the row object reuses the old reference by value, the semantics is still the whole replacement).
      this.setState({
        snapshot,
        projectionReady: true,
        planDirectoryRevision: this.state.planDirectoryRevision + 1,
        // After the snapshot is replaced as a whole, the real-user query set may have changed, and the final state cache must be invalidated.
        turnNavigatorDirectoryRevision: this.state.turnNavigatorDirectoryRevision + 1,
      });
      this.subscriptionHasAppliedBase = true;
      this.reconcileOptimistic(snapshot);
      this.reconcileAcceptedInputProjection(snapshot);
      // Bug reason: When initial is lost, publisher allows complete online snapshot to create the first
      // applied base; the persistent transition in it may be earlier than this subscription and cannot be considered as a new event.
      // In the first frame, only the observation baseline is seeded, and the pane is notified only in subsequent online transitions.
      this.observeModelTransition(snapshot, context.online && hadAppliedBase);
      if (context.subscribeMode !== null && context.frameReceivedAt !== undefined) {
        const snapshotAppliedAt = monotonicNow();
        this.sessionOpenRendererTiming = {
          ...this.sessionOpenRendererTiming,
          ...(this.initialSubscribeAckAt === null
            ? {}
            : {
                initialFrameTransportMs: roundedDuration(
                  this.initialSubscribeAckAt,
                  context.frameReceivedAt,
                ),
              }),
          rendererSnapshotApplyMs: roundedDuration(context.frameReceivedAt, snapshotAppliedAt),
          snapshotAppliedAt,
        };
        this.setState({ rendererTiming: this.sessionOpenRendererTiming });
      }
      if (context.recovery) this.markRecoveryFrameSeen();
      return;
    }
    const current = this.state.snapshot;
    // Rule 2a: Late/duplicate logical frames are always silently discarded. If it is aligned after ACK
    // recovery `(N,N]`, then only flight will be closed and apply will not be repeated.
    if (current && frame.toSeq <= current.seq) {
      if (context.recovery) this.markRecoveryFrameSeen();
      return;
    }
    if (!current || frame.fromSeq !== current.seq) {
      // Rule 2: Don’t guess during breaks. The state itself is still a consistent projection of the moment seq=current.seq (it was not touched this frame),
      // Therefore, base is still legal - re-subscribe and let the server decide whether to continue the transmission or the full amount; if the interruption occurs in the subscribe
      // On the resume resume frame (the server has ruled once but still not connected), the base is lost to force the snapshot to prevent loops.
      logger.warn(
        `[v4-store] ${this.topic} frame is broken fromSeq=${frame.fromSeq} local=${current?.seq ?? "none"}, resubscribe`,
      );
      if (context.subscribeMode !== null) {
        // The resume initial of fresh subscribe is still out of stock, and the replacement subscription is forced to take a snapshot; active
        // The subscription's online/recovery gap remains same-sub.
        void this.connect({ forceSnapshot: true });
      } else {
        this.requestRecovery(context.recovery, { reason: "applyGap" });
      }
      return;
    }
    const applied = applyConversationDeltas(current, frame.payload.deltas);
    // seq is the snapshot alignment water level (R-03), and the delta frame is advanced to the right endpoint of the frame after application.
    const next = this.shareDeltaRows({ ...applied, seq: frame.toSeq }, frame.payload.deltas);
    // Register partitions before setState: when the subscriber reads new rows in the same notification, the partition is ready.
    advanceConversationRowsPartition(current.rows.window, next.rows.window, frame.payload.deltas);
    logSubagentProjectionTransition(this.topic, current, next, "deltas");
    const removedFromRowId = frame.payload.deltas.reduce<number | null>(
      (earliest, delta) =>
        delta.op === "row.removed"
          ? Math.min(earliest ?? delta.fromRowId, delta.fromRowId)
          : earliest,
      null,
    );
    this.setState({
      snapshot: next,
      // row.removed has given the authoritative pruning boundary and can simultaneously delete the old branch plan in the cache directory;
      // The full query continues to be responsible for patching back earlier plans that are outside the wire tail but still belong to the current branch.
      ...(removedFromRowId === null
        ? {}
        : {
            sessionPlans: this.state.sessionPlans.filter((row) => row.rowId < removedFromRowId),
          }),
      ...(shouldInvalidatePlanDirectory(frame)
        ? { planDirectoryRevision: this.state.planDirectoryRevision + 1 }
        : {}),
      // real-user query addition and deletion (row.appended/row.upserted hits realUser userInput,
      // or row.removed to truncate the branch) increment the navigation directory revision, invalidating the final state cache to allow reprobing.
      ...(shouldInvalidateTurnNavigatorDirectory(frame)
        ? {
            turnNavigatorDirectoryRevision: this.state.turnNavigatorDirectoryRevision + 1,
          }
        : {}),
    });
    this.subscriptionHasAppliedBase = true;
    this.reconcileOptimistic(next);
    this.reconcileAcceptedInputProjection(next);
    this.observeModelTransition(next, context.online);
    if (context.online && !context.recovery) getLocalTtftObserver()?.projected(frame);
    if (context.recovery) this.markRecoveryFrameSeen();
    for (const listener of this.liveDeltaListeners) listener(frame.payload.deltas);
  }

  /**
   * Reason for the bug: The entire snapshot rows are all new deserialized objects. When the historical snapshot is retained by the closure chain, each copy holds its own
   * A large set of strings (hundreds of copies of the same inputText). Here, rows/subvalues ​​with equal values ​​are exchanged back to the old references in the pool.
   */
  /** The historical rows of rows/range are shared with the old rows that are still alive in the pool (common when scrolling up after cold opening). */
  private shareRows(rows: readonly ConversationRow[]): ConversationRow[] {
    return rows.map((row) => this.rowPool.shareRow(this.topic, row));
  }

  private shareSnapshotRows(snapshot: ConversationSnapshot): ConversationSnapshot {
    const window = this.rowPool.shareWindow(
      this.topic,
      snapshot.rows.window,
      this.state.snapshot?.rows.window,
    );
    return window === snapshot.rows.window
      ? snapshot
      : { ...snapshot, rows: { ...snapshot.rows, window } };
  }

  /** New rows of row.upserted / row.appended are shared; row.delta is only registered to avoid streaming frame-by-frame deep comparison. */
  private shareDeltaRows(
    snapshot: ConversationSnapshot,
    deltas: readonly ConversationDelta[],
  ): ConversationSnapshot {
    const shareIds = new Set<number>();
    const rememberIds = new Set<number>();
    for (const delta of deltas) {
      if (delta.op === "row.upserted" || delta.op === "row.appended") shareIds.add(delta.row.rowId);
      else if (delta.op === "row.delta") rememberIds.add(delta.rowId);
    }
    if (shareIds.size === 0 && rememberIds.size === 0) return snapshot;
    // When the same rowId is upsert and delta at the same time, it will be shared (consistent with the priority of the original if / else if).
    for (const rowId of shareIds) rememberIds.delete(rowId);
    // Root cause of the bug: Originally, each frame had to forEach the entire window to find the rows hit by delta. In a long session, the entire history had to be scanned for each frame.
    // Sharing between rows does not affect each other (the pool is keyed by topic + rowId), and the rowId is unique within the window, so scan once from the end,
    // Stop when all targets are found; almost all rows hit by streaming are at the end. When the target is not in the window, it degenerates into full window scanning, which is the same as before.
    const rows = snapshot.rows.window;
    let window: ConversationRow[] | null = null;
    let remaining = shareIds.size + rememberIds.size;
    for (let index = rows.length - 1; index >= 0 && remaining > 0; index -= 1) {
      const row = rows[index]!;
      if (shareIds.has(row.rowId)) {
        remaining -= 1;
        const shared = this.rowPool.shareRow(this.topic, row);
        if (shared !== row) {
          window ??= [...rows];
          window[index] = shared;
        }
      } else if (rememberIds.has(row.rowId)) {
        remaining -= 1;
        this.rowPool.remember(this.topic, row);
      }
    }
    return window === null ? snapshot : { ...snapshot, rows: { ...snapshot.rows, window } };
  }

  private observeModelTransition(snapshot: ConversationSnapshot, online: boolean): void {
    const transition = snapshot.modelTransition;
    const eventId = transition?.eventId ?? null;
    if (eventId === this.observedModelTransitionEventId) return;
    // The persistent transition will be replayed with the initial/recovery snapshot; if the ID is only remembered during the toast,
    // Subsequent normal online snapshots will mistake the old fallback for the new event. All legal frames update the observation baseline,
    // Only the first live online transition is notified to the current client.
    this.observedModelTransitionEventId = eventId;
    if (!online || !transition) return;
    for (const listener of this.modelTransitionListeners) listener(transition);
  }

  /** physical assembly fault: old projection remains visible, single-flight on active sub restored. */
  handleAssemblyFault(
    subscriptionId: string,
    deliveryKind?: TopicFrameDeliveryKind,
    reasonCode?: string,
  ): void {
    if (this.closed || subscriptionId !== this.state.subscriptionId) return;
    if (
      this.awaitingInitial?.subscriptionId === subscriptionId &&
      (deliveryKind === "initial" || deliveryKind === "recovery" || deliveryKind === undefined)
    ) {
      this.awaitingInitial = null;
    }
    // Content deterministic failure will not enter the transient ladder (04-sync closure rule 11): resume will only invest the same batch of delta again,
    // It will inevitably be rejected again; deliveryKind will not change the conclusion - I cannot understand this content. The only thing that might produce different bytes is
    // Force snapshot, so jump directly to it and stop if it is rejected by the content, so as not to burn the subscription on retries that will inevitably fail.
    if (isDeterministicContentFault(reasonCode)) {
      this.requestRecovery(true, { contentFault: true, reason: "contentFault" });
      return;
    }
    // Missing/fake deliveryKind will arrive with undefined typed fault; if recovery is already on the way,
    // It must fail closed/upgrade, and bad recovery cannot be treated as a normal burst and wait forever.
    const recoveryFault =
      deliveryKind === "recovery" || (deliveryKind === undefined && this.recovery !== null);
    if (deliveryKind === "online" && this.recovery) {
      this.recovery.postRecoveryGapPending ||= this.recovery.validFrameSeen;
      return;
    }
    this.requestRecovery(recoveryFault, { reason: "assemblyFault" });
  }

  private requestRecovery(
    recoveryEvent = false,
    options: { contentFault?: boolean; reason?: RecoveryReason } = {},
  ): void {
    if (this.closed) return;
    const subscriptionId = this.state.subscriptionId;
    if (!subscriptionId) {
      void this.connect({ forceSnapshot: true });
      return;
    }
    const contentFault = options.contentFault === true;
    const existing = this.recovery;
    if (existing) {
      // Once a content failure occurs in this flight, the final state is content failure: subsequent transient faults should not whitewash it.
      if (contentFault) existing.contentFault = true;
      if (!recoveryEvent) return;
      if (existing.forceSnapshot) {
        this.failRecovery("fault.subscription.recoveryFailed");
        return;
      }
      // recovery logical/fault can precede ACK Promise continuation; remember upgrade intent,
      // Force snapshot immediately after ACK=resume. Normal burst gap does not set this flag.
      if (existing.requestInFlight || !existing.ackReceived) {
        existing.upgradePending = true;
        return;
      }
      if (existing.ackMode === "resume") this.issueRecovery(existing, true);
      else this.failRecovery("fault.subscription.recoveryFailed");
      return;
    }
    const recovery = {
      subscriptionId,
      requestInFlight: false,
      ackReceived: false,
      validFrameSeen: false,
      upgradePending: false,
      ackMode: null,
      forceSnapshot: false,
      postRecoveryGapPending: false,
      frameDeadline: null,
      contentFault,
    };
    this.recovery = recovery;
    // The cause of every recovery flight must be attributable. The previous six entrances are not recorded and can only be seen once during investigation.
    // resync, I can’t tell whether it’s content rejection, authority failure, or apply outage——2026-11-03 Check
    // contentRejected is stuck at this step. reason comes from the call point and is not deduced from the state.
    logger.lifecycle.warn("v4 conversation store recovery started", {
      contentFault,
      event: "v4.conversation.store.recovery.started",
      generation: this.generation,
      module: "ui.v4.conversation_projection_store",
      reason: options.reason ?? "unspecified",
      status: "recovering",
      topic: this.topic,
    });
    // If the content fails, skip the resume file and directly force the snapshot; if the transient fails, try the resume first according to the original step.
    this.issueRecovery(recovery, contentFault);
  }

  private issueRecovery(
    recovery: NonNullable<ConversationProjectionStore["recovery"]>,
    forceSnapshot: boolean,
  ): void {
    this.clearRecoveryDeadline(recovery);
    const snapshot = this.state.snapshot;
    const effectiveForceSnapshot = forceSnapshot || !this.subscriptionHasAppliedBase;
    recovery.requestInFlight = true;
    recovery.ackReceived = false;
    recovery.ackMode = null;
    recovery.upgradePending = false;
    recovery.validFrameSeen = false;
    recovery.forceSnapshot = effectiveForceSnapshot;
    recovery.postRecoveryGapPending = false;
    void this.transport
      .resync({
        subscriptionId: recovery.subscriptionId,
        base:
          this.subscriptionHasAppliedBase && snapshot
            ? { logEpoch: snapshot.logEpoch, seq: snapshot.seq }
            : null,
        ...(effectiveForceSnapshot ? { forceSnapshot: true } : {}),
      })
      .then((result) => {
        if (this.closed || this.recovery !== recovery) return;
        if (result.ack.subscriptionId !== recovery.subscriptionId) {
          throw new Error("fault.subscription.resyncGenerationMismatch");
        }
        recovery.requestInFlight = false;
        recovery.ackReceived = true;
        recovery.ackMode = result.ack.mode;
        this.settleRecovery(recovery);
      })
      .catch((error) => {
        if (this.closed || this.recovery !== recovery) return;
        this.clearRecoveryDeadline(recovery);
        this.recovery = null;
        const message = error instanceof Error ? error.message : String(error);
        logger.warn(`[v4-store] resync ${this.topic} failed: ${message}`);
        if (message.includes("fault.subscription.notOwned")) {
          // Online event: notOwned means that a certain layer no longer recognizes this subscription
          // ownership (scope replacement, silent expulsion, misaligned unsubscribe and other status differences), is a deterministic failure
          // It is not a transient failure; manual reconnection such as stopping at error will cause the session to be permanently stuck. The local snapshot is still consistent
          // Projection, with the current water level fresh subscribe is determined by the server resume/snapshot (04-sync rule 3),
          // Complete self-healing. Only special judgment is given for notOwned to avoid transient errors causing reconnection storms.
          void this.connect();
          return;
        }
        this.setState({ status: "error", lastError: message });
      });
  }

  private markRecoveryFrameSeen(): void {
    const recovery = this.recovery;
    if (!recovery) return;
    recovery.validFrameSeen = true;
    this.settleRecovery(recovery);
  }

  private settleRecovery(recovery: NonNullable<ConversationProjectionStore["recovery"]>): void {
    if (this.recovery !== recovery || !recovery.ackReceived || recovery.requestInFlight) return;
    if (recovery.upgradePending) {
      this.clearRecoveryDeadline(recovery);
      if (!recovery.forceSnapshot && recovery.ackMode === "resume") {
        this.issueRecovery(recovery, true);
      } else {
        this.failRecovery("fault.subscription.recoveryFailed");
      }
      return;
    }
    if (recovery.validFrameSeen) {
      this.clearRecoveryDeadline(recovery);
      if (recovery.postRecoveryGapPending) {
        this.issueRecovery(recovery, false);
      } else {
        this.recovery = null;
      }
      return;
    }
    if (recovery.frameDeadline) return;
    recovery.frameDeadline = setTimeout(() => {
      recovery.frameDeadline = null;
      if (this.closed || this.recovery !== recovery || recovery.validFrameSeen) return;
      if (!recovery.forceSnapshot) this.issueRecovery(recovery, true);
      else
        this.failRecovery("fault.subscription.recoveryFrameTimedOut", { contentEligible: false });
    }, PROTOCOL_V4_LIMITS.logicalFrameAssemblyTimeoutMs);
  }

  private clearRecoveryDeadline(
    recovery: NonNullable<ConversationProjectionStore["recovery"]>,
  ): void {
    if (!recovery.frameDeadline) return;
    clearTimeout(recovery.frameDeadline);
    recovery.frameDeadline = null;
  }

  private discardRecovery(): void {
    if (this.recovery) this.clearRecoveryDeadline(this.recovery);
    this.recovery = null;
  }

  /**
   * `contentEligible: false` is used for the **timeout** final state: deadline. Not waiting for the recovery frame is a transmission symptom, even if this time
   * The cause of flight is content failure and should not be remarked as contentRejected - that will cancel a still meaningful retry.
   */
  private failRecovery(reasonCode: string, options: { contentEligible?: boolean } = {}): void {
    if (!this.recovery) return;
    // Content deterministic failures must be distinguishable from transmission failures: reconnections will not improve the former, and telemetry should not be aggregated once when aggregating by code
    // Version mismatch is read as network jitter (see wire-fault.ts for reasonCode vocabulary).
    const contentFault = this.recovery.contentFault && options.contentEligible !== false;
    const code = contentFault ? SUBSCRIPTION_CONTENT_REJECTED : reasonCode;
    this.discardRecovery();
    // This is the only record that the subscription has reached the final state. At this time, the user sees the entire error panel instead of the text. Originally used
    // logger.warn is no-op in the production build, so when something goes wrong with the packaged version, there is neither rejection nor final status in the log.
    // Use the lifecycle channel to retain it; the fields are isomorphic with other lifecycle logs in the same file, making it easy to aggregate by event.
    logger.lifecycle.warn("v4 conversation store recovery fail-closed", {
      contentFault,
      event: "v4.conversation.store.recovery.fail_closed",
      generation: this.generation,
      module: "ui.v4.conversation_projection_store",
      reasonCode: code,
      status: "error",
      topic: this.topic,
    });
    this.setState({ status: "error", lastError: code });
  }

  private handleRuntimeRestart(reason?: "runtimeRestart" | "transportReplaced"): void {
    if (this.closed) return;
    // The transport has expired the old ownership/assembler first; the old transport/runtime subId must no longer be unsubscribed.
    // Directly fresh subscribe, retaining the old snapshot until the new snapshot is atomically replaced.
    this.generation += 1;
    this.discardRecovery();
    this.awaitingInitial = null;
    this.subscriptionHasAppliedBase = false;
    this.setState({
      status: "connecting",
      subscriptionId: null,
      lifecycle: undefined,
      projectionReady: false,
    });
    // Proxy handoff is not equal to CLI runtime restart; forcing snapshot will remove the user's loaded
    // Replace older rows back with tail window. handoff retains the consistent projection water level, which is determined by the server
    // logEpoch/seq rules resume or snapshot; real runtime restart remains full subscribe.
    if (reason === "transportReplaced") void this.connect();
    else void this.connect({ forceSnapshot: true });
  }

  /**
   * loadOlder: Use the first row of the window to pull up a window of history rows with the cursor and insert it forward.
   * - Solo flight: repeatedly call no-op (loadingOlder to prevent re-entry) while in transit;
   * - Stale read protection: atLogEpoch ≠ The results of the current snapshot epoch are discarded as a whole (across CLI restarts);
   * - The merge uses rowId as the key: naturally consistent with row.upserted/removed of the subscription stream,
   *   Delta frames arriving in transit are unaffected (they only move rows ≥ the top row of the window).
   */
  async loadOlder(limit: number = PROTOCOL_V4_LIMITS.snapshotTailWindowRows): Promise<void> {
    if (this.closed || this.state.loadingOlder) return;
    const snapshot = this.state.snapshot;
    if (!hasOlderRows(snapshot) || !snapshot) return;
    const sessionId = parseConversationTopic(this.topic);
    if (!sessionId) return;
    const beforeRowId = snapshot.rows.window[0]?.rowId;
    if (beforeRowId === undefined) return;
    this.setState({ loadingOlder: true });
    try {
      const result = await this.transport.rowsRange({
        sessionId,
        beforeRowId,
        limit,
      });
      if (this.closed) return;
      const current = this.state.snapshot;
      if (!current || result.atLogEpoch !== current.logEpoch) {
        logger.warn(
          `[v4-store] ${this.topic} rows/range epoch does not match (${result.atLogEpoch}), discarded as a whole`,
        );
        return;
      }
      // The cursor becomes invalid while in transit (row.removed truncates/snapshot resync replaces the whole) → the result is invalidated,
      // Prevent historical rows that have been removed from the authoritative side from being resurrected; press the new window to pull them again next time it is triggered.
      if (current.rows.window[0]?.rowId !== beforeRowId) return;
      const window = mergeOlderRows(current.rows.window, this.shareRows(result.rows));
      if (window === null) return;
      this.setState({
        snapshot: { ...current, rows: { ...current.rows, window } },
      });
    } catch (error) {
      // query is read-only and can be resent: it will not enter the error state if it fails, leaving it to be retried next time it is triggered.
      logger.warn(
        `[v4-store] rowsRange ${this.topic} failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      if (!this.closed) this.setState({ loadingOlder: false });
    }
  }

  /**
   * Complete problem directory: Complete the currently valid branches along the existing rows/range cursor at once.
   *
   * The problem navigation used to scan the renderer's tail window directly, so the 1000 round session only showed
   * Dozens of rounds loaded. Here, the page is read according to the upper limit of the protocol, but the snapshot is only changed once after all pages are successful.
   * Avoid rebuilding timeline render units with two virtualizers every 200 rows.
   */
  async loadAllOlder(): Promise<ConversationTurnNavigatorHydrationResult> {
    const stale = (logEpoch = this.state.snapshot?.logEpoch ?? "unknown") => ({
      status: "stale" as const,
      logEpoch,
    });
    if (this.closed || this.state.loadingOlder) return stale();
    const snapshot = this.state.snapshot;
    if (!snapshot) return stale();
    // The final state must match both logEpoch and directoryRevision. logEpoch represents log generation,
    // It does not mean that the content is static - real-user query additions and deletions will increment the revision, invalidating the final state and allowing re-exploration.
    const directoryRevision = this.state.turnNavigatorDirectoryRevision;
    if (
      this.turnNavigatorHydrationTerminal?.logEpoch === snapshot.logEpoch &&
      this.turnNavigatorHydrationTerminal.directoryRevision === directoryRevision
    ) {
      return this.turnNavigatorHydrationTerminal;
    }
    if (!hasOlderRows(snapshot)) return stale(snapshot.logEpoch);
    const sessionId = parseConversationTopic(this.topic);
    const initialBeforeRowId = snapshot.rows.window[0]?.rowId;
    if (!sessionId || initialBeforeRowId === undefined) return stale(snapshot.logEpoch);

    const initialLogEpoch = snapshot.logEpoch;
    const preserveIncompleteLeadingTurn = shouldAutoLoadIncompleteLeadingTurn(snapshot, false);
    const pages: ConversationRow[][] = [];
    let beforeRowId = initialBeforeRowId;
    let committed = false;
    this.setState({ loadingOlder: true });
    logger.debug("[v4-store] Complete problem directory starts to add history rows", {
      beforeRowId,
      loadedRows: snapshot.rows.window.length,
      sessionId,
      totalRows: snapshot.rows.totalCount,
    });

    try {
      while (true) {
        const result = await this.transport.rowsRange({
          sessionId,
          beforeRowId,
          limit: PROTOCOL_V4_LIMITS.rowsRangeMaxLimit,
        });
        if (this.closed) return stale(initialLogEpoch);
        const current = this.state.snapshot;
        if (
          !current ||
          result.atLogEpoch !== initialLogEpoch ||
          current.logEpoch !== initialLogEpoch ||
          current.rows.window[0]?.rowId !== initialBeforeRowId
        ) {
          logger.warn(
            "[v4-store] The projection cursor failed during the re-pull of the complete problem directory, and the entire batch was discarded.",
            {
              currentBeforeRowId: current?.rows.window[0]?.rowId,
              expectedBeforeRowId: initialBeforeRowId,
              resultLogEpoch: result.atLogEpoch,
              sessionId,
            },
          );
          return stale(initialLogEpoch);
        }

        const older = result.rows.filter((row) => row.rowId < beforeRowId);
        const nextBeforeRowId = older[0]?.rowId;
        if (nextBeforeRowId === undefined || nextBeforeRowId >= beforeRowId) {
          logger.warn(
            "[v4-store] The complete problem directory rows/range did not advance the cursor and stopped pulling.",
            {
              beforeRowId,
              hasMore: result.hasMore,
              sessionId,
            },
          );
          return { status: "retryable-failure", logEpoch: initialLogEpoch };
        }
        pages.push(older);
        beforeRowId = nextBeforeRowId;
        if (!result.hasMore) break;
      }

      const current = this.state.snapshot;
      if (
        !current ||
        current.logEpoch !== initialLogEpoch ||
        current.rows.window[0]?.rowId !== initialBeforeRowId
      ) {
        return stale(initialLogEpoch);
      }
      const olderRows = [...pages].reverse().flat();
      const realUserQueryCount = [...olderRows, ...current.rows.window].reduce(
        (count, row) => (row.kind === "userInput" && row.origin === "realUser" ? count + 1 : count),
        0,
      );
      if (realUserQueryCount < 2) {
        if (preserveIncompleteLeadingTurn) {
          const window = mergeOlderRows(current.rows.window, this.shareRows(olderRows));
          if (window === null) return stale(initialLogEpoch);
          committed = true;
          this.setState({
            loadingOlder: false,
            snapshot: { ...current, rows: { ...current.rows, window } },
          });
          // The navigator has obtained the authoritative rows needed to complete the first round and must submit them before hiding the rail.
          logger.debug(
            "[v4-store] The complete question directory contains less than two queries, so the first round of completed rows is retained.",
            {
              loadedRows: window.length,
              pages: pages.length,
              sessionId,
            },
          );
        }
        // The wire snapshot only retains the last 60 rows, and 0/1 query in the tail cannot be proved.
        // The complete branch is also a single query. The wide screen must detect the starting point of the branch; after confirming that there are less than two branches, the detection page will not be merged.
        // Avoid having the full history of a resident renderer projection for a rail that won't be displayed.
        logger.debug(
          "[v4-store] There are less than two queries after detecting the complete problem directory",
          {
            pages: pages.length,
            preservedIncompleteLeadingTurn: preserveIncompleteLeadingTurn,
            realUserQueryCount,
            sessionId,
          },
        );
        const result = {
          status: "not-enough-queries" as const,
          logEpoch: initialLogEpoch,
          directoryRevision,
        };
        this.turnNavigatorHydrationTerminal = result;
        return result;
      }
      const window = mergeOlderRows(current.rows.window, this.shareRows(olderRows));
      if (window === null) return stale(initialLogEpoch);
      committed = true;
      this.setState({
        loadingOlder: false,
        snapshot: { ...current, rows: { ...current.rows, window } },
      });
      logger.debug("[v4-store] Complete problem directory history rows completed", {
        loadedRows: window.length,
        pages: pages.length,
        sessionId,
      });
      const result = {
        status: "hydrated" as const,
        logEpoch: initialLogEpoch,
        directoryRevision,
      };
      this.turnNavigatorHydrationTerminal = result;
      return result;
    } catch (error) {
      logger.warn(
        `[v4-store] Full list of questions rowsRange ${this.topic} fail: ${error instanceof Error ? error.message : String(error)}`,
      );
      return { status: "retryable-failure", logEpoch: initialLogEpoch };
    } finally {
      if (!this.closed && !committed) this.setState({ loadingOlder: false });
    }
  }

  /**
   * Merge concurrent planned catalog queries by local invalid revision.
   * The old plan may be older than the snapshot tail; at the same time, row.removed of edit/retry will make the
   * The query expires immediately and must be double-checked with revision + epoch. The old branch plan cannot be written back to the UI.
   */
  async refreshPlans(): Promise<void> {
    if (this.closed) return;
    if (this.planQueryInFlight) {
      this.planQueryPending = true;
      return;
    }
    const snapshot = this.state.snapshot;
    const sessionId = parseConversationTopic(this.topic);
    if (!snapshot || !sessionId) return;
    const requestedGeneration = this.generation;
    const requestedRevision = this.state.planDirectoryRevision;
    this.planQueryInFlight = true;
    this.setState({ plansLoading: true });
    try {
      const result = await this.transport.plans({ sessionId });
      if (this.closed) return;
      if (this.generation !== requestedGeneration) return;
      const current = this.state.snapshot;
      if (!current || current.logEpoch !== result.atLogEpoch) {
        return;
      }
      if (this.state.planDirectoryRevision !== requestedRevision) {
        this.planQueryPending = true;
        return;
      }
      this.setState({ sessionPlans: result.plans });
    } catch (error) {
      if (!this.closed) {
        logger.warn(
          `[v4-store] plans ${this.topic} failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    } finally {
      this.planQueryInFlight = false;
      if (!this.closed) this.setState({ plansLoading: false });
      if (this.planQueryPending && !this.closed) {
        this.planQueryPending = false;
        void this.refreshPlans();
      }
    }
  }

  /** Register overlay before running the command (for pending/stopping display). */
  markCommandPending(command: OptimisticCommand): void {
    if (this.closed) return;
    const snapshot = this.state.snapshot;
    this.setState({
      optimisticCommands: [...this.state.optimisticCommands, command],
      ...(command.type === "editUserQuery" && snapshot
        ? {
            editPresentation: {
              commandId: command.commandId,
              logEpoch: snapshot.logEpoch,
              rows: snapshot.rows,
              errorAt: snapshot.control.lastError?.at ?? null,
            },
          }
        : {}),
    });
  }

  /** ACK does not end the inline commit state; it is woken up by authoritative input handover, failure or store closure, and there is no time to find out. */
  waitForEditPresentation(commandId: string): Promise<void> {
    if (this.state.editPresentation?.commandId !== commandId) return Promise.resolve();
    return new Promise((resolve) => {
      const unsubscribe = this.subscribe(() => {
        if (this.state.editPresentation?.commandId === commandId) return;
        unsubscribe();
        resolve();
      });
    });
  }

  /**
   * After ACK accepted/duplicate, register the input command "must be visible in the authoritative projection".
   *
   * command RPC and conversation topic are two independent paths; only after receiving the follow-up
   * Only delta can be used to discover the gap. If the topic is completely silent after ACK, the CLI continues to work but the UI will never wait for the user row.
   * No messages are forged here, only the existing same-sub recovery is reused after a limited window; once the authoritative projection appears
   * queue/user row, watchdog closes immediately.
   */
  expectAcceptedInputProjection(commandId: string): void {
    if (this.closed || this.acceptedInputProjectionTimers.has(commandId)) return;
    const command = this.state.optimisticCommands.find((item) => item.commandId === commandId);
    if (!command || !requiresAcceptedInputProjection(command.type)) return;
    if (hasAcceptedInputProjection(this.state.snapshot, commandId)) {
      this.settleCommand(commandId);
      return;
    }
    const timer = setTimeout(() => {
      this.acceptedInputProjectionTimers.delete(commandId);
      if (
        this.closed ||
        !this.state.optimisticCommands.some((item) => item.commandId === commandId)
      ) {
        return;
      }
      if (hasAcceptedInputProjection(this.state.snapshot, commandId)) {
        this.settleCommand(commandId);
        return;
      }
      // Also originally a no-op logger.warn under the production build: this is the only clue that "accepted input is not projected".
      logger.lifecycle.warn("v4 conversation store accepted input projection silent", {
        commandId,
        event: "v4.conversation.store.accepted_input.silent",
        module: "ui.v4.conversation_projection_store",
        topic: this.topic,
      });
      this.requestRecovery(false, { reason: "acceptedInputSilent" });
    }, ACCEPTED_INPUT_PROJECTION_GRACE_MS);
    this.acceptedInputProjectionTimers.set(commandId, timer);
  }

  private clearAcceptedInputProjectionWatch(commandId: string): void {
    const timer = this.acceptedInputProjectionTimers.get(commandId);
    if (timer !== undefined) clearTimeout(timer);
    this.acceptedInputProjectionTimers.delete(commandId);
  }

  /** Remove the overlay when the command is rejected/failed, etc. when the local port is closed. */
  settleCommand(commandId: string): void {
    this.clearAcceptedInputProjectionWatch(commandId);
    const remaining = this.state.optimisticCommands.filter(
      (command) => command.commandId !== commandId,
    );
    if (remaining.length !== this.state.optimisticCommands.length) {
      this.setState({ optimisticCommands: remaining });
    }
  }

  // If the server-side projection appears with the same commandId (pendingCommands / userInput.sourceCommandId anchor), it means that the authoritative side has taken over the display, and the overlay entry has exited.
  private reconcileOptimistic(snapshot: ConversationSnapshot): void {
    if (this.state.optimisticCommands.length === 0) return;
    const acknowledged = new Set<string>(
      snapshot.pendingCommands.map((command) => command.commandId),
    );
    const inputProjectionIds = new Set<string>();
    for (const item of snapshot.queue.items) {
      inputProjectionIds.add(item.sourceCommandId);
    }
    for (const row of snapshot.rows.window) {
      if (row.kind === "userInput" && row.sourceCommandId) {
        acknowledged.add(row.sourceCommandId);
        if (row.origin === "realUser") inputProjectionIds.add(row.sourceCommandId);
      }
    }
    const remaining = this.state.optimisticCommands.filter((command) =>
      requiresAcceptedInputProjection(command.type)
        ? !inputProjectionIds.has(command.commandId)
        : !acknowledged.has(command.commandId),
    );
    if (remaining.length !== this.state.optimisticCommands.length) {
      this.setState({ optimisticCommands: remaining });
    }
  }

  private reconcileAcceptedInputProjection(snapshot: ConversationSnapshot): void {
    for (const commandId of this.acceptedInputProjectionTimers.keys()) {
      if (!hasAcceptedInputProjection(snapshot, commandId)) continue;
      this.clearAcceptedInputProjectionWatch(commandId);
      this.settleCommand(commandId);
    }
  }

  /** Memory diagnostics: current number of rows.window rows; read-only. */
  countProjectionRows(): number {
    return this.state.snapshot?.rows.window.length ?? 0;
  }

  /** Unsubscribe and terminate this store (only called by SessionDataLayer). */
  async close(options?: { forget?: boolean }): Promise<void> {
    if (this.closed) return;
    liveProjectionStores.delete(this);
    const closeStartedAt = monotonicNow();
    logger.lifecycle.info("v4 conversation store close started", {
      event: "v4.conversation.store.close.started",
      generation: this.generation,
      module: "ui.v4.conversation_projection_store",
      status: "started",
      subscriptionId: this.state.subscriptionId,
      topic: this.topic,
    });
    this.closed = true;
    this.offSessionLifecycle?.();
    this.offAssemblyFault();
    this.offRuntimeRestart?.();
    this.offRuntimeLifecycle?.();
    this.clearRuntimeRecycleRetry();
    for (const timer of this.acceptedInputProjectionTimers.values()) clearTimeout(timer);
    this.acceptedInputProjectionTimers.clear();
    this.modelTransitionListeners.clear();
    this.discardRecovery();
    this.awaitingInitial = null;
    this.subscriptionHasAppliedBase = false;
    this.generation++;
    const { subscriptionId } = this.state;
    this.setState({
      ...(options?.forget ? INITIAL_STATE : {}),
      status: "closed",
      subscriptionId: null,
    });
    if (subscriptionId) {
      try {
        await this.transport.unsubscribe(subscriptionId);
      } catch (error) {
        logger.lifecycle.warn("v4 conversation store close unsubscribe failed", {
          durationMs: roundedDuration(closeStartedAt, monotonicNow()),
          errorMessage: error instanceof Error ? error.message : String(error),
          event: "v4.conversation.store.close.unsubscribe_failed",
          module: "ui.v4.conversation_projection_store",
          status: "failed",
          subscriptionId,
          topic: this.topic,
        });
        logger.warn(`[v4-store] unsubscribe ${this.topic} failed (ignored): ${String(error)}`);
      }
    }
    logger.lifecycle.info("v4 conversation store close completed", {
      durationMs: roundedDuration(closeStartedAt, monotonicNow()),
      event: "v4.conversation.store.close.completed",
      module: "ui.v4.conversation_projection_store",
      status: "completed",
      topic: this.topic,
    });
  }
}
