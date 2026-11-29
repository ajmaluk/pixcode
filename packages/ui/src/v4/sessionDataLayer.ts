// SessionDataLayer (pure data layer).
// Map<topic, SessionStore>, does not know about "display"; life cycle = reference count:
// There is a pane reference → subscription; zeroing → delayed unsubscription (keep-warm, anti-drag/cut pane jitter).
// One instance corresponds to one host connection; cross-workspace split screen is done at the shell layer
// Map<workspaceKey, SessionDataLayer>, this layer is not aware of workspace.
import { ConversationProjectionStore } from "@/v4/conversationProjectionStore.js";
import { ConversationRowPool } from "@/v4/conversationRowSharing.js";
import { shouldExposeE2EStoreBridge } from "@/lib/e2eStoreBridge.js";
import type { SessionOpenKind } from "@/lib/sessionOpenArmsTelemetry.js";
import { conversationTopic, type ConversationTransport } from "@/v4/transport.js";
import { logger } from "@/logger.js";
import type { CommandsQueryParams, CommandsQueryResult } from "@pixcode/shared/pixcode-protocol-v4";

/** The lease held by pane; release is idempotent. */
export interface SessionLease {
  readonly sessionId: string;
  readonly store: ConversationProjectionStore;
  /** Determined by the data layer according to the projection life cycle to prevent the snapshot from being empty when the pane is rendered for the first time. */
  readonly openKind: SessionOpenKind;
  /** Renderer monotonic clock starting point for pane acquire. */
  readonly startedAt: number;
  release(): void;
}

export interface SessionDataLayerOptions {
  transport: ConversationTransport;
  /** Delayed unsubscription window after reference zeroing (ms), default 30s. */
  keepWarmMs?: number;
}

export const SESSION_DATA_LAYER_KEEP_WARM_MS = 30_000;
export const E2E_SESSION_DATA_LAYER_KEEP_WARM_MS = 1_000;

export function resolveSessionDataLayerKeepWarmMs(
  e2eStoreBridgeEnabled = shouldExposeE2EStoreBridge(),
): number {
  return e2eStoreBridgeEnabled
    ? E2E_SESSION_DATA_LAYER_KEEP_WARM_MS
    : SESSION_DATA_LAYER_KEEP_WARM_MS;
}

interface SessionEntry {
  store: ConversationProjectionStore;
  refCount: number;
  keepWarmTimer: ReturnType<typeof setTimeout> | null;
}

function monotonicNow(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

export class SessionDataLayer {
  private readonly transport: ConversationTransport;
  private readonly keepWarmMs: number;
  private readonly entries = new Map<string, SessionEntry>();
  // The row structure shared pool spans the store life cycle: the new store that is cold-opened after keep-warm expires can still reuse the retained old rows.
  // (docs/performance/conversation-row-structural-sharing.md).
  private readonly rowPool = new ConversationRowPool();
  private readonly offFrame: () => void;
  private disposed = false;

  constructor(options: SessionDataLayerOptions) {
    this.transport = options.transport;
    this.keepWarmMs = options.keepWarmMs ?? resolveSessionDataLayerKeepWarmMs();
    // Connection-level single monitoring: fan in to each store by topic (it is this connection that is shared between panes).
    this.offFrame = this.transport.onFrame((frame, context) => {
      this.entries.get(frame.topic)?.store.handleFrame(frame, context);
    });
  }

  /**
   * Get the session's projection store. The first reference triggers subscribe (a new pane is opened once
   * subscribe, same path as refresh and new device); repeated acquire shares the same store (readonly,
   * Same as session multi-pane = multi-view).
   */
  acquire(sessionId: string): SessionLease {
    if (this.disposed) {
      throw new Error("SessionDataLayer is released and cannot be acquired again");
    }
    const topic = conversationTopic(sessionId);
    const startedAt = monotonicNow();
    let entry = this.entries.get(topic);
    let openKind: SessionOpenKind;
    if (entry) {
      openKind = entry.keepWarmTimer !== null ? "keep_warm" : "warm";
      entry.refCount++;
      if (entry.keepWarmTimer !== null) {
        clearTimeout(entry.keepWarmTimer);
        entry.keepWarmTimer = null;
      }
    } else {
      const store = new ConversationProjectionStore(topic, this.transport, this.rowPool);
      entry = { store, refCount: 1, keepWarmTimer: null };
      this.entries.set(topic, entry);
      openKind = "cold";
      // Subscription failure falls in store.state (status=error + retry()) and is not thrown here.
      void store.connect({ rendererPrepareStartedAt: startedAt });
    }
    logger.lifecycle.info("v4 session data lease acquired", {
      event: "v4.session_data.acquire",
      keepWarm: entry.keepWarmTimer !== null,
      module: "ui.v4.session_data_layer",
      openKind,
      refCount: entry.refCount,
      sessionId,
      status: "completed",
      topic,
    });

    let released = false;
    return {
      sessionId,
      store: entry.store,
      openKind,
      startedAt,
      release: () => {
        if (released) return;
        released = true;
        this.releaseEntry(topic);
      },
    };
  }

  /** The number of currently active sessions (including in keep-warm), testing and debugging observation points. */
  get size(): number {
    return this.entries.size;
  }

  /** Read-only reconciliation entry for renderer pending-command registry; still reuses the same host connection of this layer. */
  queryCommands(params: CommandsQueryParams): Promise<CommandsQueryResult> {
    return this.transport.queryCommands(params);
  }

  private releaseEntry(topic: string): void {
    const entry = this.entries.get(topic);
    if (!entry) return;
    entry.refCount--;
    if (entry.refCount > 0 || this.disposed) {
      logger.lifecycle.info("v4 session data lease released", {
        event: "v4.session_data.release",
        module: "ui.v4.session_data_layer",
        refCount: entry.refCount,
        status: "completed",
        topic,
      });
      return;
    }
    // Close pane ≠ Stop session: This is just to unsubscribe from the view, and the session will still run in the CLI.
    entry.keepWarmTimer = setTimeout(() => {
      this.entries.delete(topic);
      logger.lifecycle.info("v4 session data keep-warm expired", {
        event: "v4.session_data.keep_warm_expired",
        module: "ui.v4.session_data_layer",
        refCount: 0,
        status: "completed",
        topic,
      });
      void entry.store.close();
    }, this.keepWarmMs);
    logger.lifecycle.info("v4 session data lease released", {
      event: "v4.session_data.release",
      keepWarmMs: this.keepWarmMs,
      module: "ui.v4.session_data_layer",
      refCount: 0,
      status: "keep_warm",
      topic,
    });
  }

  /** The projection is discarded immediately after the permanent deletion is completed, and late frames cannot fall into this entry again. */
  forget(sessionId: string): void {
    const topic = conversationTopic(sessionId);
    const entry = this.entries.get(topic);
    if (entry?.keepWarmTimer) clearTimeout(entry.keepWarmTimer);
    this.entries.delete(topic);
    if (entry) void entry.store.close({ forget: true });
  }

  /** Clear the site when the connection is destroyed (window/workspace uninstallation). */
  dispose(): void {
    if (this.disposed) return;
    logger.lifecycle.info("v4 session data layer dispose started", {
      entryCount: this.entries.size,
      event: "v4.session_data.dispose.started",
      module: "ui.v4.session_data_layer",
      status: "started",
    });
    this.disposed = true;
    this.offFrame();
    for (const entry of this.entries.values()) {
      if (entry.keepWarmTimer !== null) {
        clearTimeout(entry.keepWarmTimer);
      }
      void entry.store.close();
    }
    this.entries.clear();
    logger.lifecycle.info("v4 session data layer dispose completed", {
      event: "v4.session_data.dispose.completed",
      module: "ui.v4.session_data_layer",
      status: "completed",
    });
  }
}
