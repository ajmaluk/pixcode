// ============================================================
// "Run still needs a decision, the main agent is idle" reminder clock
// ============================================================
// docs/dynamic-workflow/transcript-and-notifications.md "Reminding an idle main agent".
//
// Upgrade questions and blank spaces each only send one notification and activate one round. That round may be in vain: the request fails, the application exits, the model ends without an answer,
// Or a round takes a few but misses one - these leave no trace on the run side, and the parked branch does not time out. So I won’t see it here
// "Whether the notification has been delivered or not?", just look at the status: **The session is idle, and a certain run in which it is flying is still open for decision**. At that point, the main agent will be informed again.
//
// Three disciplines:
//   - What is measured is the **idle time** (calculated from the time the command queue is emptied, and will be reset to zero at the beginning of any round). It does not determine how long the round is running - when a round is running,
//     The original notification is either already in front of the model, or it is queued later in the round, and adding another one next to it is just a repetition.
//   - What is open **read now** (the host's `readOpen`, that is, the pendingQuestions and waiting holes of the run snapshot).
//     There is no copy of the open set here, the only thing remembered is how many times each run has been reminded; the open set event is only used to forget this number.
//   - Each run can be run at most {@link WORKFLOW_BLOCKED_REMINDER_DELAYS_MS} times, **counted after joining the queue**: provider
//     The price of continuous failure is two rounds of reminders and then silence, rather than a retry ring.
//
// This file is a pure state machine: clock, timer, "who is flying/what is on/how to send" are all passed in by the host
// (The host on the runtime side is in runtime/methods/dynamic-workflow-blocked-reminder.ts).

import type { DynamicWorkflowRunHole, DynamicWorkflowRunPendingQuestion } from "@pixcode/contracts";

const MINUTE_MS = 60_000;

/**
 * The two reminders each require a required amount of idle time: the first is 15 minutes; the second is an additional 30 minutes of idle time after the end of the first evoked round.
 * Subscript = the number of times this run has been reminded. If it exceeds the limit, it means "no more reminders".
 */
export const WORKFLOW_BLOCKED_REMINDER_DELAYS_MS: readonly [number, number] = [
  15 * MINUTE_MS,
  30 * MINUTE_MS,
];

/** A run decision to be open at the moment. `holes` only contains `waiting`. */
export interface WorkflowOpenDecisions {
  questions: readonly DynamicWorkflowRunPendingQuestion[];
  holes: readonly DynamicWorkflowRunHole[];
  /** run's draft file (snapshot's `scriptPath`); reminds the copywriter according to the context it tells the model where to read the whitespace. */
  draftPath?: string;
}

/** A reminder that should be sent. `ordinal` starts from 1, `total` is the upper limit; `now` is the end time (the same clock is used to calculate the waiting time). */
export interface WorkflowBlockedReminder {
  runId: string;
  open: WorkflowOpenDecisions;
  ordinal: number;
  total: number;
  now: number;
}

export interface WorkflowBlockedReminderHost {
  /** This session is running workflow run at the moment (read every evaluation now, no caching). */
  liveRunIds(): readonly string[];
  /** Whether the session is idle at the moment (no running, queued, or reserved rounds). The final check at the end of the day. */
  isIdle(): boolean;
  /** Read whether this run is enabled at the moment; if it is not enabled, it is `undefined`. You can throw --clock to skip this run. */
  readOpen(runId: string): Promise<WorkflowOpenDecisions | undefined>;
  /** Send a reminder. Synchronous, no throwing. */
  remind(reminder: WorkflowBlockedReminder): void;
  /** Where to go when reading snapshot fails (absent means silent). */
  onReadError?(runId: string, error: unknown): void;
  now?(): number;
  /** Schedule a timer and return the cancellation function. Defaults to `setTimeout`, and does not drag the process to exit. */
  setTimer?(callback: () => void, delayMs: number): () => void;
}

function defaultSetTimer(callback: () => void, delayMs: number): () => void {
  const timer = setTimeout(callback, delayMs);
  // A 15-minute reminder clock should not be the reason why the headless process is delayed in exiting.
  timer.unref?.();
  return () => clearTimeout(timer);
}

export class WorkflowBlockedReminderClock {
  /** The number of times each run has been reminded (0 means absent). This is the only state of this class that is persisted across free segments. */
  private readonly sent = new Map<string, number>();
  /** The starting point of the current idle segment; `undefined` = the session is not in the idle segment (it is running for one round, or has never been idle). */
  private idleSince: number | undefined;
  private cancelTimer: (() => void) | undefined;
  /** Each time the clock is stopped/rearranged, it is incremented; the point callback and the continuation of reading the snapshot will judge whether it has been invalidated. */
  private epoch = 0;
  private stopped = false;

  constructor(
    private readonly host: WorkflowBlockedReminderHost,
    private readonly delays: readonly number[] = WORKFLOW_BLOCKED_REMINDER_DELAYS_MS,
  ) {}

  /** Beginning of a round (any source): clock stops and idle time is lost. */
  sessionBusy(): void {
    this.idleSince = undefined;
    this.disarm();
  }

  /**
   * The command queue is drained. It is no-op when it is already in the idle segment: queuing once is not a round, and the idle time cannot be rushed back to zero.
   */
  sessionIdle(): void {
    if (this.stopped || this.idleSince !== undefined) return;
    this.idleSince = this.now();
    this.arm(0);
  }

  /** User sends a message (prompt, or steer into a running round): Each run gets a new pair of reminders. */
  userSpoke(): void {
    this.sent.clear();
  }

  /**
   * The open set of this run changes (raised / resolved / reached / filled): it gets a new pair of reminders. Conversation is idle
   * If so, the idle clock will also restart from this moment - otherwise on a conversation that has been idle for three hours, the new pair will be because "15 minutes have passed"
   * And it will never be ranked.
   */
  openSetChanged(runId: string): void {
    this.sent.delete(runId);
    if (this.stopped || this.idleSince === undefined) return;
    this.idleSince = this.now();
    this.arm(0);
  }

  /** Session closed: After this, any entrance will no longer be clocked or sent. */
  stop(): void {
    this.stopped = true;
    this.idleSince = undefined;
    this.disarm();
  }

  private now(): number {
    return this.host.now?.() ?? Date.now();
  }

  private disarm(): void {
    this.epoch += 1;
    this.cancelTimer?.();
    this.cancelTimer = undefined;
  }

  /** The idle time required for the next reminder of this run; it will be `undefined` when the number of runs is exhausted. */
  private delayFor(runId: string): number | undefined {
    return this.delays[this.sent.get(runId) ?? 0];
  }

  /**
   * The run that is flying at the moment; conveniently forget the number of runs that are no longer flying - the same id is resumed in a new life.
   * Counting from the 1st time.
   */
  private liveRuns(): readonly string[] {
    const live = this.host.liveRunIds();
    if (this.sent.size > 0) {
      const alive = new Set(live);
      for (const runId of [...this.sent.keys()]) {
        if (!alive.has(runId)) this.sent.delete(runId);
      }
    }
    return live;
  }

  /** Queue the next arrival point: the minimum delay greater than `reached` in the flying run. If not, nothing will be arranged. */
  private arm(reached: number): void {
    this.disarm();
    if (this.idleSince === undefined) return;
    let next: number | undefined;
    for (const runId of this.liveRuns()) {
      const delay = this.delayFor(runId);
      if (delay === undefined || delay <= reached) continue;
      if (next === undefined || delay < next) next = delay;
    }
    if (next === undefined) return;
    const epoch = this.epoch;
    const target = next;
    const wait = Math.max(0, this.idleSince + target - this.now());
    const setTimer = this.host.setTimer ?? defaultSetTimer;
    this.cancelTimer = setTimer(() => {
      void this.expire(epoch, target);
    }, wait);
  }

  /** The idle time has reached `reached`: Now read the open set of each expired run, and send one each if it is still open. */
  private async expire(epoch: number, reached: number): Promise<void> {
    if (epoch !== this.epoch || this.stopped) return;
    this.cancelTimer = undefined;
    // One last check: the clock should have been stopped by the start of that round, there is just one missing link in the wiring.
    if (!this.host.isIdle()) return;

    const due: { runId: string; open: WorkflowOpenDecisions }[] = [];
    for (const runId of this.liveRuns()) {
      const delay = this.delayFor(runId);
      if (delay === undefined || delay > reached) continue;
      try {
        const open = await this.host.readOpen(runId);
        if (open !== undefined && open.questions.length + open.holes.length > 0) {
          due.push({ runId, open });
        }
      } catch (error) {
        this.host.onReadError?.(runId, error);
      }
    }
    // A round came during the snapshot reading period (or the session was closed): this time it will be invalidated. That round either carries the notification itself, or starts the clock again after it ends.
    if (epoch !== this.epoch) return;

    const now = this.now();
    for (const { runId, open } of due) {
      const ordinal = (this.sent.get(runId) ?? 0) + 1;
      // Count immediately after joining the queue, remember first and send later: `remind` will wake up one round synchronously and stop the clock after sessionBusy.
      this.sent.set(runId, ordinal);
      this.host.remind({ runId, open, ordinal, total: this.delays.length, now });
    }
    // No round is thus started (no one expires and is still open, or the notification is lost by the portal): the one that queues later is delayed, if any.
    if (epoch === this.epoch) this.arm(reached);
  }
}
