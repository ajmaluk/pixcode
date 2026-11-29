// High-frequency event throttling for sessions-index fan-out (docs/v4-refactor/14-sessions-index.md "Event fan-out rhythm").
// Pure scheduling: window status and timer here, publish is injected by the caller, and the gateway only retains the call point.
//
// Root cause memo: The engine events of a workflow run are returned to the parent session as DynamicWorkflowRunProgress. 4000 events were actually measured within 8 seconds.
// Each record is bumped record.updatedAt, so the summary changes in the record → old implementation bar flush one frame sessions-index increment
// → Host recomputes task rows → renderer repulses task list by event frequency. ModelStreaming has long since been ruled out for the same reason.

/** Workflow progress events fan-out Window: The progress in the window is merged into one release at the end of the window (sidebar running line ≤4Hz). */
export const WORKFLOW_PROGRESS_INDEX_FANOUT_MS = 250;

/** The timer handle is opaque to the scheduling logic: setTimeout is used for production, and any implementation can be injected for testing. */
export type FanoutTimerHandle = unknown;

export interface SessionsIndexFanoutThrottleOptions {
  /** Publish the current summary of a session to sessions-index (gateway's publishCurrentSummaryToIndex). */
  publish: (sessionId: string) => void;
  windowMs?: number;
  setTimer?: (callback: () => void, delayMs: number) => FanoutTimerHandle;
  clearTimer?: (handle: FanoutTimerHandle) => void;
}

interface WindowState {
  /** Whether there is any unreleased progress in the window; it will fall back to false after being satisfied by any immediate release. */
  pending: boolean;
  handle: FanoutTimerHandle;
}

function defaultSetTimer(callback: () => void, delayMs: number): FanoutTimerHandle {
  const timer = setTimeout(callback, delayMs);
  // CLI process exit will not be hung by the throttling window (same attitude as scheduleFlush).
  timer.unref?.();
  return timer;
}

function defaultClearTimer(handle: FanoutTimerHandle): void {
  clearTimeout(handle as ReturnType<typeof setTimeout>);
}

/**
 * Leading + trailing window throttling, window counting independently by session:
 * The first request after silence is published immediately and the window is opened; subsequent requests within the window are only placed pending and merged into one publication at the end of the window.
 * If there is indeed pending at the end of the window, the window will be released and renewed to ensure that each window is at most one frame during the burst; if there is no pending at the end of the window, the window will be closed.
 * The next request goes through the leading edge again.
 */
export class SessionsIndexFanoutThrottle {
  private readonly windows = new Map<string, WindowState>();
  private readonly publish: (sessionId: string) => void;
  private readonly windowMs: number;
  private readonly setTimer: (callback: () => void, delayMs: number) => FanoutTimerHandle;
  private readonly clearTimer: (handle: FanoutTimerHandle) => void;

  constructor(options: SessionsIndexFanoutThrottleOptions) {
    this.publish = options.publish;
    this.windowMs = options.windowMs ?? WORKFLOW_PROGRESS_INDEX_FANOUT_MS;
    this.setTimer = options.setTimer ?? defaultSetTimer;
    this.clearTimer = options.clearTimer ?? defaultClearTimer;
  }

  /** Release requests for high-frequency events: immediate release (leading) or merged into a release at the end of the window (trailing). */
  request(sessionId: string): void {
    const open = this.windows.get(sessionId);
    if (open) {
      open.pending = true;
      return;
    }
    this.openWindow(sessionId);
    this.publish(sessionId);
  }

  /**
   * Any immediate release (non-progress events, hydration reissue, etc.) has already brought the progress of the in-window merge.
   * The pending trailing is therefore satisfied by it: only the pending is cleared, the window continues to limit the flow, and a frame of empty increments is no longer added.
   */
  notePublished(sessionId: string): void {
    const open = this.windows.get(sessionId);
    if (open) open.pending = false;
  }

  /** Session running state cleaning: the window timer must disappear accordingly (cleanupSessionRuntime). */
  clearSession(sessionId: string): void {
    const open = this.windows.get(sessionId);
    if (!open) return;
    this.clearTimer(open.handle);
    this.windows.delete(sessionId);
  }

  /** Gateway dispose: Clear all window timers. */
  clear(): void {
    for (const open of this.windows.values()) this.clearTimer(open.handle);
    this.windows.clear();
  }

  private openWindow(sessionId: string): void {
    this.windows.set(sessionId, {
      pending: false,
      handle: this.setTimer(() => this.onWindowElapsed(sessionId), this.windowMs),
    });
  }

  private onWindowElapsed(sessionId: string): void {
    const open = this.windows.get(sessionId);
    if (!open) return;
    if (!open.pending) {
      // There is no new progress in the window → Close the window; the next progress will be posted again immediately.
      this.windows.delete(sessionId);
      return;
    }
    // Extend the window first and then publish: publish will call back notePublished, and the status must be a new window.
    open.pending = false;
    open.handle = this.setTimer(() => this.onWindowElapsed(sessionId), this.windowMs);
    this.publish(sessionId);
  }
}
