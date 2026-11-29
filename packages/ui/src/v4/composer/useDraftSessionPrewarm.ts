/* oxlint-disable eslint(max-lines) -- The creation, reuse, recycling and first frame ModelSelection of draft prewarm must share the same owner state machine; splitting into multiple files will make the StrictMode/transport replacement cleanup timing more difficult to audit. */
// Draft v4 draft session warm-up.
//
// Background: When there is no session registered in the draft state, the configuration interface is forced to use the workspace-default old RPC.
// It returns buildWorkspaceState to build a complete app every time (140-798ms/time); the first launch must also be done on site
// createSession. The v4 protocol originally retains the phase=draft session entity ("pane binds draft"
// session, the server already has a session entity") - This module creates one in the background when pane is not bound to a session.
// Draft session is used as a preheating carrier: configure write v4 CAS command directly to the session, first sendText multiplexing,
// Clean if not used. Pure memory will not be dropped to the disk, and will disappear when the CLI is restarted; gateway isDraftSession filtering guarantee
// It doesn't leak into the sessions-index sidebar as "new tasks".
//
// Structure: The life cycle converges to the pure controller startDraftSessionPrewarm (can be single tested, no React dependency),
// useDraftSessionPrewarm only exposes effect wiring with owner-scoped binding.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import type {
  CommandAck,
  CommandType,
  SessionConfigState,
} from "@pixcode/shared/pixcode-protocol-v4";
import { logger } from "@/logger.js";

type DispatchCommand = (
  type: CommandType,
  payload: Record<string, unknown>,
  targetSessionId: string | null,
) => Promise<CommandAck>;

export interface DraftPrewarmController {
  /** The first admission command has been issued and the ACK has not been received; dispose shall not delete the session with unknown result. */
  markPromotionPending(): void;
  /** Mark after successful launch (dispose no longer deletes elevated sessions). */
  markPromoted(): void;
  /** Mark after session invalidation (subscription error/sendText rejected) (dispose does not send deleteSession - the session probably no longer exists). */
  markDiscarded(): void;
  /**
   * End of life cycle (effect cleanup/cut workspace/bind real session):
   * Created and not promoted and not invalidated → deleteSession cleanup; creation is still on the fly → deleted in place when ack arrives.
   */
  dispose(): void;
}

/** Preheating life cycle pure controller: create → throw onReady → dispose decision cleanup. */
export function startDraftSessionPrewarm(params: {
  workspaceKey: string;
  dispatchCommand: DispatchCommand;
  onReady: (sessionId: string) => void;
  /** single-flight owner is used to wait for the non-cancelable createSession to close; it will only be called once regardless of success or failure. */
  onSettled?: () => void;
  /** Preheat session initial config (global "last selection", synchronous analysis); let the first frame of projection be global and flicker-free. */
  resolveInitialConfig?: () => Partial<SessionConfigState> | undefined;
}): DraftPrewarmController {
  const { workspaceKey, dispatchCommand, onReady, onSettled, resolveInitialConfig } = params;
  let disposed = false;
  let promotionState: "draft" | "pending" | "promoted" | "discarded" = "draft";
  let createdSessionId: string | null = null;

  const deleteCreatedSession = (sessionId: string) => {
    void dispatchCommand("deleteSession", {}, sessionId)
      .then((ack) => {
        if (ack.status !== "accepted" && ack.status !== "noop") {
          logger.warn("[v4-draft-prewarm] Cleanup prewarm session rejected", {
            sessionId,
            status: ack.status,
            reasonCode: ack.reasonCode ?? null,
          });
        }
      })
      .catch(() => {
        // Cleanup failures are harmless: the memory session disappears when the CLI exits.
      });
  };

  const createPayload = () => {
    const createPayload: Record<string, unknown> = { workspaceId: workspaceKey };
    const initialConfig = resolveInitialConfig?.();
    if (initialConfig && Object.keys(initialConfig).length > 0) {
      // The global model is used in the first frame of the warm-up session (CLI merged with createSession.config), and the workspace is not flashed by default.
      createPayload.config = initialConfig;
    }
    return createPayload;
  };
  const dispatchCreateSession = () => {
    const createSessionPayload = createPayload();
    if (disposed) {
      return Promise.resolve(null);
    }
    return dispatchCommand("createSession", createSessionPayload, null);
  };
  const createSessionAck = dispatchCreateSession();
  void createSessionAck
    .then((ack) => {
      if (!ack) {
        return;
      }
      if (ack.status !== "accepted" || ack.result?.type !== "createSession") {
        logger.warn("[v4-draft-prewarm] createSession rejected", {
          status: ack.status,
          reasonCode: ack.reasonCode ?? null,
          workspaceKey,
        });
        return;
      }
      createdSessionId = ack.result.sessionId;
      if (disposed) {
        // The creation cannot be canceled when switching away extremely fast: delete it in place when the ACK arrives, to avoid leaving behind memory sessions.
        deleteCreatedSession(createdSessionId);
        return;
      }
      logger.info("[v4-draft-prewarm] draft session is ready to be warmed up", {
        sessionId: createdSessionId,
        workspaceKey,
      });
      onReady(createdSessionId);
    })
    .catch((error) => {
      logger.warn("[v4-draft-prewarm] createSession failed", {
        error: error instanceof Error ? error.message : String(error),
        workspaceKey,
      });
    })
    .finally(() => {
      onSettled?.();
    });

  return {
    markPromotionPending() {
      if (promotionState === "draft") {
        promotionState = "pending";
      }
    },
    markPromoted() {
      promotionState = "promoted";
    },
    markDiscarded() {
      if (promotionState !== "promoted") {
        promotionState = "discarded";
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      // Agent can be admitted first during MCP initialization, while renderer is still waiting for ACK;
      // At this time, if the owner cleanup is deleted according to the ordinary draft, the already running execution adapter will be closed.
      // Only drafts that have never started promotion can be safely and automatically recycled. Pending must wait for the original command to close.
      if (createdSessionId && promotionState === "draft") {
        deleteCreatedSession(createdSessionId);
      }
    },
  };
}

export interface DraftSessionPrewarm {
  /** Warmup bindings that are ready for the current workspace/transport generation. */
  binding: DraftPrewarmBinding | null;
  /** The initial launch waits for the task currently created by this owner; it will be rejected if it fails or is replaced, and no new session will be created in the sending path. */
  waitForSession(): Promise<DraftPrewarmBinding>;
}

export interface DraftPrewarmBinding {
  workspaceKey: string;
  sessionId: string;
  /** Page keep-alive is independent of display subscription; page revocation will be notified when it is updated, and initial promotion will not be revoked. */
  retain(onInvalidated: () => void): () => void;
  /** The life cycle is occupied synchronously before the first admission command is issued; false means that the binding is no longer the current owner. */
  beginPromotion(): boolean;
  /** Flag after initial success (prevents cleanup path deleteSession for sessions that have been elevated). */
  promote(): void;
  /** Subscription error / sendText is discarded after being rejected; only affects the controller that created this binding. */
  discard(): void;
}

interface DraftPrewarmSubscriber {
  generation: object;
  invalidationVersion: number;
  onBinding: (binding: DraftPrewarmBinding | null) => void;
}

interface DraftPrewarmCurrent {
  retainers: Set<() => void>;
  invalidationVersion: number;
  controller: DraftPrewarmController;
  binding: DraftPrewarmBinding | null;
  settled: boolean;
  completion: Promise<void>;
  retiring: boolean;
  /** This generation is the product of several backoff retries; 0 indicates the first launch. */
  retryAttempt: number;
}

/**
 * Backoff retry rhythm after createSession failure.
 *
 * CUA Helper ready will trigger workspace-dispose recycling, and the flying createSession will be
 * Client disposed interrupt; only warn once will permanently "fall back to the non-preheating path", and the draft state will no longer be available.
 * sessionId, the pasted image always stops at waitingSession (progress 0%). Recycling is transient, just try again after a while
 * Success, so here we do bounded retreat instead of giving up.
 */
const PREWARM_RETRY_DELAYS_MS = [500, 1000, 2000];

/**
 * Warmup coordinator for the same logical draft pane.
 *
 * createSession cannot be tied directly to a React effect instance. Effect cleanup cannot be canceled
 * If the protocol request is issued, the new effect will immediately send another createSession; the Agent's global FIFO will therefore be changed by the same draft.
 * Multiple slow creations are filling up. The coordinator retains owner across sync rehangs and prevents next-generation creations from being enqueued until old creations are ACKed.
 */
class DraftSessionPrewarmCoordinator {
  private readonly subscribers = new Map<symbol, DraftPrewarmSubscriber>();
  private current: DraftPrewarmCurrent | null = null;
  private blockedInvalidationVersion: number | null = null;
  private cleanupTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private dispatchCommand: DispatchCommand;
  private resolveInitialConfig: (() => Partial<SessionConfigState> | undefined) | undefined;

  constructor(
    private readonly workspaceKey: string,
    dispatchCommand: DispatchCommand,
    resolveInitialConfig: (() => Partial<SessionConfigState> | undefined) | undefined,
    private readonly onEmpty: () => void,
  ) {
    this.dispatchCommand = dispatchCommand;
    this.resolveInitialConfig = resolveInitialConfig;
  }

  update(
    dispatchCommand: DispatchCommand,
    resolveInitialConfig: (() => Partial<SessionConfigState> | undefined) | undefined,
  ): void {
    this.dispatchCommand = dispatchCommand;
    this.resolveInitialConfig = resolveInitialConfig;
  }

  async waitForSession(
    invalidationVersion: number,
    generation: object,
  ): Promise<DraftPrewarmBinding> {
    const assertCurrentSubscriber = () => {
      if (
        this.requestedInvalidationVersion() !== invalidationVersion ||
        !Array.from(this.subscribers.values()).some(
          (subscriber) => subscriber.generation === generation,
        )
      )
        throw new Error("Draft session changed. Please send again.");
    };
    assertCurrentSubscriber();
    // Old creations may still be recycling when a new draft has taken over; this is the waiting window, not the user switching again.
    // The qualification is bound to this subscription to prevent the same version from leaving/re-entering and allowing old submissions to continue to be sent with new drafts.
    if (this.current?.retiring) {
      await this.current.completion;
      assertCurrentSubscriber();
    }
    // After the failure/invalidity is determined, the user can click again to try again; concurrent waiters are still created and merged by the owner,
    // The current draft cannot be permanently unsent due to exhaustion of background retries.
    if (this.current?.settled && !this.current.binding) {
      this.clearRetryTimer();
      this.blockedInvalidationVersion = null;
      this.current = null;
      this.startCurrent(invalidationVersion);
    }
    const current = this.current;
    if (!current) throw new Error("Draft session has not started yet.");
    // The root cause of the bug: binding=null means that the creation is in progress and failed at the same time. The first time the first session is created based on this, it will be concurrent with the warm-up.
    // Creation only belongs to this owner; the generation waiting to be captured cannot be quietly changed to another session after await.
    await current.completion;
    assertCurrentSubscriber();
    if (
      this.current !== current ||
      current.retiring ||
      current.invalidationVersion !== invalidationVersion ||
      this.requestedInvalidationVersion() !== invalidationVersion
    )
      throw new Error("Draft session changed. Please send again.");
    if (!current.binding) throw new Error("Failed to create draft session. Please try again.");
    return current.binding;
  }

  acquire(params: {
    generation: object;
    invalidationVersion: number;
    onBinding: (binding: DraftPrewarmBinding | null) => void;
  }): () => void {
    if (this.cleanupTimer !== null) {
      clearTimeout(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    const token = Symbol("draft-prewarm-subscriber");
    this.subscribers.set(token, params);
    this.reconcile();
    this.emitBindingTo(params);

    return () => {
      if (!this.subscribers.delete(token) || this.subscribers.size > 0) {
        return;
      }
      // React StrictMode and synchronous rehang with the same key will cleanup first and then re-execute the effect. Delay until next task confirmation
      // Whether to really leave, avoid the "create → cleanup delete → create" protocol churn.
      this.cleanupTimer = setTimeout(() => {
        this.cleanupTimer = null;
        if (this.subscribers.size > 0 || this.current?.retainers.size) {
          return;
        }
        this.retireCurrent();
        if (!this.current) {
          this.onEmpty();
        }
      }, 0);
    };
  }

  private requestedInvalidationVersion(): number | null {
    let latest: number | null = null;
    for (const subscriber of this.subscribers.values()) {
      latest =
        latest === null
          ? subscriber.invalidationVersion
          : Math.max(latest, subscriber.invalidationVersion);
    }
    return latest;
  }

  private reconcile(): void {
    const requestedVersion = this.requestedInvalidationVersion();
    if (requestedVersion === null) {
      return;
    }
    if (
      this.blockedInvalidationVersion !== null &&
      this.blockedInvalidationVersion !== requestedVersion
    ) {
      this.blockedInvalidationVersion = null;
    }
    if (this.current) {
      if (!this.current.retiring && this.current.invalidationVersion === requestedVersion) {
        return;
      }
      this.retireCurrent();
      // CreateSession cannot be canceled when it has been sent; onSettled will delete first after ACK, and then only start the latest generation.
      if (this.current) {
        return;
      }
    }
    if (this.blockedInvalidationVersion === requestedVersion) {
      return;
    }
    this.startCurrent(requestedVersion);
  }

  private clearRetryTimer(): void {
    if (this.retryTimer === null) return;
    clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }

  /**
   * createSession closed but did not get binding = failed (rejected or exception). The client disposed caused by recycling is
   * Transient, it is created once according to the back-off arrangement; it retains the failed state after exhaustion and is re-created by the next life cycle failure.
   */
  private scheduleRetryAfterFailure(failed: DraftPrewarmCurrent): void {
    const delay = PREWARM_RETRY_DELAYS_MS[failed.retryAttempt];
    if (delay === undefined) return;
    this.clearRetryTimer();
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.current !== failed || failed.retiring || failed.binding !== null) return;
      if (this.subscribers.size === 0) return;
      const requestedVersion = this.requestedInvalidationVersion();
      if (requestedVersion === null || this.blockedInvalidationVersion === requestedVersion) return;
      // Release the failed generation so that the next generation can pass the single flying gate of reconcile.
      this.current = null;
      this.startCurrent(requestedVersion, failed.retryAttempt + 1);
    }, delay);
  }

  private startCurrent(invalidationVersion: number, retryAttempt = 0): void {
    let current!: DraftPrewarmCurrent;
    let complete!: () => void;
    const completion = new Promise<void>((resolve) => {
      complete = resolve;
    });
    const controller = startDraftSessionPrewarm({
      workspaceKey: this.workspaceKey,
      dispatchCommand: (type, payload, targetSessionId) =>
        this.dispatchCommand(type, payload, targetSessionId),
      resolveInitialConfig: () => this.resolveInitialConfig?.(),
      onReady: (sessionId) => {
        if (this.current !== current || current.retiring) {
          return;
        }
        let binding!: DraftPrewarmBinding;
        binding = {
          workspaceKey: this.workspaceKey,
          sessionId,
          retain: (onInvalidated) => {
            if (this.current !== current || current.retiring || current.binding !== binding)
              throw new Error("Draft session has expired.");
            const invalidate = () => onInvalidated();
            current.retainers.add(invalidate);
            return () => {
              if (!current.retainers.delete(invalidate)) return;
              if (
                this.current === current &&
                !current.retiring &&
                !current.retainers.size &&
                !this.subscribers.size
              ) {
                this.retireCurrent();
                if (!this.current) this.onEmpty();
              }
            };
          },
          beginPromotion: () => {
            if (this.current !== current || current.binding !== binding) {
              return false;
            }
            current.controller.markPromotionPending();
            return true;
          },
          promote: () => {
            if (this.current !== current || current.binding !== binding) {
              return;
            }
            current.controller.markPromoted();
            // The page can continue to hold the original session; the draft slot must be detached immediately and cannot wait for the page reference to be released.
            current.binding = null;
            current.retiring = true;
            this.current = null;
            // Reason for repair: null was originally pushed to subscribers here, and the preheating session ID of pane was cleared immediately; the official sessionId had to wait.
            // Arrives after Shell submits new task (task tree refresh + navigation). The E2E log actually measured that there was no valid session for about 260ms between the two:
            // The session lease is rolled back to keep-warm and retrieved again, and the plugin UI and extended on-screen session reporting disappear during this time.
            // Correction: The current subscriber is no longer notified when promoting, it retains the promoted binding until the pane is bound to the formal session
            // (sessionId is not empty → preheating is disabled → generation is replaced, and binding becomes invalid accordingly).
            // The "draft promotion reuse warm-up lease" of useSessionPaneLease is thus established, and the valid session remains unchanged during the handover.
          },
          discard: () => {
            if (this.current !== current || current.binding !== binding) {
              return;
            }
            current.controller.markDiscarded();
            current.binding = null;
            this.blockedInvalidationVersion = current.invalidationVersion;
            const retainers = [...current.retainers];
            current.retainers.clear();
            for (const invalidate of retainers) invalidate();
            this.emitBindings();
          },
        };
        current.binding = binding;
        this.emitBindings();
      },
      onSettled: () => {
        current.settled = true;
        complete();
        if (this.current !== current || !current.retiring) {
          // Binding = createSession failed without being retired; transient recycling can back off and retry.
          if (this.current === current && !current.retiring && current.binding === null) {
            this.scheduleRetryAfterFailure(current);
          }
          return;
        }
        this.current = null;
        if (this.subscribers.size > 0) {
          this.reconcile();
        } else {
          this.onEmpty();
        }
      },
    });
    current = {
      retainers: new Set(),
      invalidationVersion,
      controller,
      binding: null,
      settled: false,
      completion,
      retiring: false,
      retryAttempt,
    };
    this.current = current;
  }

  private retireCurrent(): void {
    const current = this.current;
    if (!current || current.retiring) {
      return;
    }
    this.clearRetryTimer();
    current.retiring = true;
    current.binding = null;
    for (const invalidate of [...current.retainers]) invalidate();
    current.retainers.clear();
    current.controller.dispose();
    this.emitBindings();
    if (current.settled) {
      this.current = null;
    }
  }

  private emitBindings(): void {
    for (const subscriber of this.subscribers.values()) {
      this.emitBindingTo(subscriber);
    }
  }

  private emitBindingTo(subscriber: DraftPrewarmSubscriber): void {
    const current = this.current;
    subscriber.onBinding(
      current && !current.retiring && current.invalidationVersion === subscriber.invalidationVersion
        ? current.binding
        : null,
    );
  }
}

const draftPrewarmCoordinatorsByTransport = new Map<
  unknown,
  Map<string, DraftSessionPrewarmCoordinator>
>();

function logicalDraftOwnerKey(workspaceKey: string, paneId: string): string {
  return JSON.stringify([workspaceKey, paneId]);
}

function getDraftSessionPrewarmCoordinator(params: {
  workspaceKey: string;
  paneId: string;
  transportIdentity: unknown;
  dispatchCommand: DispatchCommand;
  resolveInitialConfig: (() => Partial<SessionConfigState> | undefined) | undefined;
}): DraftSessionPrewarmCoordinator {
  let transportCoordinators = draftPrewarmCoordinatorsByTransport.get(params.transportIdentity);
  if (!transportCoordinators) {
    transportCoordinators = new Map();
    draftPrewarmCoordinatorsByTransport.set(params.transportIdentity, transportCoordinators);
  }
  const ownerKey = logicalDraftOwnerKey(params.workspaceKey, params.paneId);
  let coordinator = transportCoordinators.get(ownerKey);
  if (!coordinator) {
    coordinator = new DraftSessionPrewarmCoordinator(
      params.workspaceKey,
      params.dispatchCommand,
      params.resolveInitialConfig,
      () => {
        if (transportCoordinators?.get(ownerKey) !== coordinator) {
          return;
        }
        transportCoordinators.delete(ownerKey);
        if (transportCoordinators.size === 0) {
          draftPrewarmCoordinatorsByTransport.delete(params.transportIdentity);
        }
      },
    );
    transportCoordinators.set(ownerKey, coordinator);
  }
  return coordinator;
}

interface AcquiredDraftPrewarm {
  generation: object;
  coordinator: DraftSessionPrewarmCoordinator;
}

// Reason for the bug: The wait callback shares the scope with the subscription effect, implicitly captures the old dispatch, and then strings together previous drafts through the pane callback.
// The factory only holds the ref/generation required for waiting; expired calls are still rejected according to the original generation, and old requests are not redirected to the new owner.
function createWaitForDraftSession(
  acquired: RefObject<AcquiredDraftPrewarm | null>,
  enabled: boolean,
  generation: object,
  invalidationVersion: number,
): DraftSessionPrewarm["waitForSession"] {
  return async () => {
    if (!enabled) throw new Error("Draft session is not enabled yet.");
    const current = acquired.current;
    if (current?.generation !== generation)
      throw new Error("Draft session changed. Please send again.");
    return current.coordinator.waitForSession(invalidationVersion, generation);
  };
}

export function useDraftSessionPrewarm(params: {
  /** pane is enabled when the session is not bound (sessionId===null). */
  enabled: boolean;
  workspaceKey: string;
  /** Logical pane identity within the same workspace; synchronization rehang must remain stable. */
  paneId: string;
  /** Incremented when external capabilities change; only used to recycle and rebuild draft warm-up sessions that have not yet been promoted. */
  invalidationVersion?: number;
  /** The transport identity of the conversation provider; remains unchanged when the workspace lease changes. */
  transportIdentity: unknown;
  dispatchCommand: DispatchCommand;
  /** Preheat session initial config (global "last selection", synchronous analysis); let the first frame of projection be global and flicker-free. */
  resolveInitialConfig?: () => Partial<SessionConfigState> | undefined;
}): DraftSessionPrewarm {
  const {
    enabled,
    workspaceKey,
    paneId,
    transportIdentity,
    invalidationVersion = 0,
    dispatchCommand,
    resolveInitialConfig,
  } = params;
  // workspace/pane/transport jointly define the logical owner: the same owner can reuse single-flight and transport
  // A new coordinator will still be generated during generation change to ensure that the cleanup of the old session will not accidentally use the new transport.
  const owner = useMemo(
    () => ({ workspaceKey, paneId, transportIdentity }),
    [paneId, transportIdentity, workspaceKey],
  );
  const generation = useMemo(() => ({ owner }), [enabled, invalidationVersion, owner]);
  const acquired = useRef<AcquiredDraftPrewarm | null>(null);
  useLayoutEffect(() => {
    if (acquired.current?.generation === generation) {
      acquired.current.coordinator.update(dispatchCommand, resolveInitialConfig);
    }
  }, [dispatchCommand, generation, resolveInitialConfig]);
  const [ready, setReady] = useState<{
    generation: typeof generation;
    binding: DraftPrewarmBinding;
  } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    // Originally registered in render, the history page without preheating has no acquire/release, and the Map will permanently retain the information in the closure.
    // Store and history are closed. Registration and subscription must both belong to the submitted effect, and the owner cannot be left when rendering is terminated.
    const coordinator = getDraftSessionPrewarmCoordinator({
      ...owner,
      dispatchCommand,
      resolveInitialConfig,
    });
    coordinator.update(dispatchCommand, resolveInitialConfig);
    acquired.current = { generation, coordinator };
    const release = coordinator.acquire({
      generation,
      invalidationVersion,
      onBinding: (binding) => {
        setReady((current) => {
          if (!binding) {
            return current?.generation === generation ? null : current;
          }
          return { generation, binding };
        });
      },
    });
    return () => {
      acquired.current = null;
      release();
    };
  }, [enabled, generation, invalidationVersion, owner]);

  const waitForSession = useMemo(
    () => createWaitForDraftSession(acquired, enabled, generation, invalidationVersion),
    [enabled, generation, invalidationVersion],
  );

  return { binding: ready?.generation === generation ? ready.binding : null, waitForSession };
}
