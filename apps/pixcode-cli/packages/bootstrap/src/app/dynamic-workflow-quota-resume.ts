// ============================================================
// A run that has stopped running will continue automatically when the quota is reached.
// ============================================================
// Specifications: apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md「Resuming after a quota
// reset".
//
// Problem: When the subagent hits 1308/1310 (5 hours, weekly/monthly quota is used up), the entire run stops as stopped(provider),
// The VIP or the main agent manually ResumeWorkflowRun after the quota is restored. Actual measurement (20-day log of a heavy user from 2026-10) 22
// The run hit the limit and stopped, 17 were manually continued afterward, and 5 were shelved.
//
// Method: There is already a reset time in the stop record (`failure.providerStop.resetAt`, adapters
// inspectWorkflowModelFailure (read from Retry-After or original text). This module follows it
// {@link WORKFLOW_QUOTA_RESUME_MARGIN_MS} automatically resumes running.
//
//   - **The only data source is the run line of the journal**. The timer just wakes up: when the line is read again at the end, it still stops at the same quota.
//     (Same as resetAt) before continuing. During this period, the user manually Resume, AmendWorkflow replacement (superseded), or the run stops at
//     For other reasons, the behavior will prevail, and the run will not be continued or the memory and library will be synchronized.
//   - **Two entrances**: App structure of this session (cold start scans the latest run of this session: those that have reached the point will be continued immediately, and those that have not reached the point will be queued
//     timer), and settle with run in this process (subscribeRunSettled). Run will no longer prevent the session from being recycled after it is stopped.
//     The timer in the process may not survive the reset time; the cold start scan is the make-up at that time - it will continue running the next time the session is opened.
//   - **No loop**: The provider still refuses after the reset time, and does not continue running when the same (or earlier) reset time is reported, only leaving a log;
//     Otherwise, the quota will be hit every other margin.
//   - **Multiple continuations to increase the interval**: Each time the same run in this process is automatically continued, the earliest start time of the next time will be pushed back: the distance from the last time
//     Starting from {@link WORKFLOW_QUOTA_RESUME_MIN_SPACING_MS}, doubling and capping
//     {@link WORKFLOW_QUOTA_RESUME_MAX_SPACING_MS}. "No circulation" blocks the reset moment; this block blocks
//     The reset time is moving, but it is wrong (for example, the quota stops and the Retry-After returns for a few seconds). Otherwise, it will continue running every minute and hit the quota.
//     The real quota window is several hours apart, and this interval cannot be touched.
//   - **Transient rejection of bounded make-up**: When resume returns to `already_running` or an error is thrown (execution boundary, closing competition), there is a margin
//     Try again, up to {@link WORKFLOW_QUOTA_RESUME_RETRY_LIMIT} times; each time you retry, read the line first. The remaining rejection instructions run
//     If it cannot be continued as it is, there will be no replacement. If the make-up line is exhausted, the quota will still be exceeded, and the next cold start scan will be tried again.
//   - **Self-healing without slowing down the process**: Journal reads in timers and settlement subscriptions are stopped like cold start scans, and only one record is recorded for read failures.
//     The truncated log will not continue running this time, and the exception will never escape from the timer callback or subscription callback (MR! 3072 review CR-01).
//
// The continuation itself is injected by the caller (create-app: unified execution boundary → port.resume → runtime heavy arm tracking), and is related to the UI
// "Recovery" takes the same path, so final notifications, background task entries, and permanent guardrails are all there.

import type {
  DynamicWorkflowRunResumeErrorReason,
  DynamicWorkflowRunResumeResult,
  Logger,
} from "@pixcode/contracts";
import type { JournalStorePort, RunRecord } from "@pixcode/dynamic-workflow";
import type { DwfRunSessionListItem } from "@pixcode/adapters/storage";
import { defaultSchedule } from "./workflow-driver-helpers.js";

/** Wait one minute after the reset time: the server window is rounded to the nearest second, and the clocks on each end are also biased. If it is too early, the quota will be hit again. */
export const WORKFLOW_QUOTA_RESUME_MARGIN_MS = 60_000;
/** Upper limit for setTimeout (approximately 24.8 days). The monthly quota may be further: wake up once when this upper limit is reached, read the line again, and then arrange. */
const MAX_TIMER_DELAY_MS = 2_147_483_647;
/** The upper limit of the number of cold start scans: the same order of magnitude as the upper limit of the session run list, only the most recent ones are looked at. */
const COLD_START_SCAN_LIMIT = 64;
/** The shortest interval between two automatic continuations of the same run (from the second time onwards), is doubled to {@link WORKFLOW_QUOTA_RESUME_MAX_SPACING_MS} each time. */
export const WORKFLOW_QUOTA_RESUME_MIN_SPACING_MS = 10 * 60_000;
/** The upper limit of the interval: less than the shortest real quota window (5 hours), normal continuation will never be delayed by it. */
export const WORKFLOW_QUOTA_RESUME_MAX_SPACING_MS = 60 * 60_000;
/** Upper bound on the number of make-ups after transient rejection; separated by {@link WORKFLOW_QUOTA_RESUME_MARGIN_MS}. */
export const WORKFLOW_QUOTA_RESUME_RETRY_LIMIT = 2;
/** Rejection that will pass: the same runId is running in this process (for example, the user clicked restore at the same time). The other rejections are because the run itself cannot be continued. */
const TRANSIENT_RESUME_REFUSALS: ReadonlySet<DynamicWorkflowRunResumeErrorReason> = new Set([
  "already_running",
]);
/** The upper bound of the error text in the log: the exception text in the storage layer may contain the entire SQL or path. */
const LOG_ERROR_MESSAGE_MAX_CHARS = 500;

export interface WorkflowQuotaAutoResumeDeps {
  journal: Pick<JournalStorePort, "getRun"> & {
    listRunsByParentSession?: (parentSessionId: string, limit: number) => DwfRunSessionListItem[];
  };
  parentSessionId: string;
  subscribeRunSettled: (listener: (notice: { runId: string }) => void) => () => void;
  /** Continue a run and re-arm tracking (create-app injection). */
  resume: (runId: string) => Promise<DynamicWorkflowRunResumeResult>;
  /** Test injection; default is true clock with unref's setTimeout. */
  clock?: { now(): number; schedule(callback: () => void, delayMs: number): () => void };
  logger?: Logger;
}

export interface WorkflowQuotaAutoResume {
  /** Called when the App is closed: unsubscribe settlement, cancel all timers. Idempotent. */
  dispose(): void;
}

/**
 * If this line is "limit stop with reset time", it returns the time when it should continue; otherwise it is undefined. Pure function, point-to-point review and
 * Scheduled to share it, there is only one criterion.
 */
export function quotaResumeAt(
  row: Pick<RunRecord, "status" | "stopReason" | "failure"> | undefined,
): number | undefined {
  if (row?.status !== "stopped" || row.stopReason !== "provider") return undefined;
  const stop = row.failure?.providerStop;
  if (stop?.kind !== "quota" || typeof stop.resetAt !== "number") return undefined;
  return stop.resetAt + WORKFLOW_QUOTA_RESUME_MARGIN_MS;
}

export function startWorkflowQuotaAutoResume(
  deps: WorkflowQuotaAutoResumeDeps,
): WorkflowQuotaAutoResume {
  const clock = deps.clock ?? { now: () => Date.now(), schedule: defaultSchedule };
  const timers = new Map<string, () => void>();
  /** The time based on the latest automatic continuation of each run in this process: if it does not progress, it will not continue (see the file header "No Loop"). */
  const lastResumedAt = new Map<string, number>();
  /** The start time and cumulative number of the latest automatic continuation of each run in this process: calculate the earliest time of the next time (see the file header "Spread the interval"). */
  const resumeStarts = new Map<string, { at: number; count: number }>();
  let disposed = false;

  const logContext = (runId: string) => ({
    module: "bootstrap.app",
    parentSessionId: deps.parentSessionId,
    runId,
  });

  /** Read one line; if the read fails, log it and treat it as "no continuation line". If there is an exception, this module will not exit (see the file header "Self-healing does not drag down the process"). */
  const readRow = (runId: string): RunRecord | undefined => {
    try {
      return deps.journal.getRun(runId);
    } catch (error) {
      deps.logger?.warn?.("Dynamic workflow quota auto-resume could not read the run", {
        ...logContext(runId),
        errorMessage: clippedErrorMessage(error),
        event: "dynamic_workflow.quota_resume.read_failed",
      });
      return undefined;
    }
  };

  const arm = (runId: string, resumeAt: number): void => {
    const previous = lastResumedAt.get(runId);
    if (previous !== undefined && resumeAt <= previous) {
      deps.logger?.warn?.("Dynamic workflow quota auto-resume skipped: reset time did not move", {
        ...logContext(runId),
        event: "dynamic_workflow.quota_resume.not_advancing",
        previousResumeAt: previous,
        resumeAt,
      });
      // Remove the pending rework at the same time: Resume If the error is actually running and stops in the same window, the rework will hit the quota again.
      timers.get(runId)?.();
      timers.delete(runId);
      return;
    }
    timers.get(runId)?.();
    const startAt = Math.max(resumeAt, earliestNextStart(runId));
    const delayMs = Math.min(Math.max(0, startAt - clock.now()), MAX_TIMER_DELAY_MS);
    timers.set(
      runId,
      clock.schedule(() => fire(runId, resumeAt, WORKFLOW_QUOTA_RESUME_RETRY_LIMIT), delayMs),
    );
    deps.logger?.info?.("Dynamic workflow quota auto-resume scheduled", {
      ...logContext(runId),
      event: "dynamic_workflow.quota_resume.scheduled",
      resumeAt,
      ...(startAt === resumeAt ? {} : { spacedUntil: startAt }),
    });
  };

  /** The earliest time that the next automatic continuation can start; there is no limit when there is no continuation in this process. */
  const earliestNextStart = (runId: string): number => {
    const previous = resumeStarts.get(runId);
    if (previous === undefined) return Number.NEGATIVE_INFINITY;
    const spacing = Math.min(
      WORKFLOW_QUOTA_RESUME_MIN_SPACING_MS * 2 ** (previous.count - 1),
      WORKFLOW_QUOTA_RESUME_MAX_SPACING_MS,
    );
    return previous.at + spacing;
  };

  /** After a transient failure, make up with a margin; without arm, because lastResumedAt has already recorded this moment, arm will be regarded as "not moving forward". */
  const retryLater = (runId: string, resumeAt: number, retriesLeft: number): void => {
    if (disposed) return;
    // The period settlement callback has been scheduled on the timer by the new line: it shall prevail.
    if (timers.has(runId)) return;
    if (retriesLeft <= 0) {
      deps.logger?.warn?.("Dynamic workflow quota auto-resume gave up after retries", {
        ...logContext(runId),
        event: "dynamic_workflow.quota_resume.gave_up",
        resumeAt,
      });
      return;
    }
    timers.set(
      runId,
      clock.schedule(() => fire(runId, resumeAt, retriesLeft - 1), WORKFLOW_QUOTA_RESUME_MARGIN_MS),
    );
    deps.logger?.info?.("Dynamic workflow quota auto-resume retry scheduled", {
      ...logContext(runId),
      event: "dynamic_workflow.quota_resume.retry_scheduled",
      resumeAt,
      retriesLeft,
    });
  };

  const fire = (runId: string, expectedAt: number, retriesLeft: number): void => {
    timers.delete(runId);
    if (disposed) return;
    const resumeAt = quotaResumeAt(readRow(runId));
    if (resumeAt === undefined) return; // The line is no longer a quota stop: it is manually continued, replaced or stopped elsewhere.
    if (resumeAt !== expectedAt || resumeAt > clock.now()) {
      // The row changes to a reset moment, or simply wakes up at the timer cap: Reorder by row.
      arm(runId, resumeAt);
      return;
    }
    lastResumedAt.set(runId, resumeAt);
    resumeStarts.set(runId, {
      at: clock.now(),
      count: (resumeStarts.get(runId)?.count ?? 0) + 1,
    });
    deps.logger?.info?.("Dynamic workflow run auto-resuming after quota reset", {
      ...logContext(runId),
      event: "dynamic_workflow.quota_resume.started",
      resumeAt,
    });
    // Wrap a layer of Promise: Even if the injected resume throws a synchronization error, it will take the failure branch below and not escape from the timer callback.
    void Promise.resolve()
      .then(() => deps.resume(runId))
      .then(
        (result) => {
          if (result.ok) return;
          deps.logger?.warn?.("Dynamic workflow quota auto-resume was refused", {
            ...logContext(runId),
            event: "dynamic_workflow.quota_resume.refused",
            reason: result.reason,
          });
          if (TRANSIENT_RESUME_REFUSALS.has(result.reason)) {
            retryLater(runId, resumeAt, retriesLeft);
          }
        },
        (error: unknown) => {
          deps.logger?.warn?.("Dynamic workflow quota auto-resume failed", {
            ...logContext(runId),
            errorMessage: clippedErrorMessage(error),
            event: "dynamic_workflow.quota_resume.failed",
          });
          retryLater(runId, resumeAt, retriesLeft);
        },
      );
  };

  const consider = (runId: string, row: Parameters<typeof quotaResumeAt>[0]): void => {
    const resumeAt = quotaResumeAt(row);
    if (resumeAt !== undefined) arm(runId, resumeAt);
  };

  const unsubscribe = deps.subscribeRunSettled(({ runId }) => {
    if (disposed) return;
    consider(runId, readRow(runId));
  });

  // Cold start scan: If the quota is stopped in the latest run of this session, the running will continue immediately (timer 0 delay) when the point is reached, and the running will be queued if the point is not reached.
  if (deps.journal.listRunsByParentSession !== undefined) {
    try {
      for (const row of deps.journal.listRunsByParentSession(
        deps.parentSessionId,
        COLD_START_SCAN_LIMIT,
      )) {
        consider(row.runId, row);
      }
    } catch (error) {
      // The self-healing action does not drag down the structure: if it is not detected, it will just not be reworked, and the run can still be continued manually.
      deps.logger?.warn?.("Dynamic workflow quota auto-resume scan failed", {
        errorMessage: clippedErrorMessage(error),
        event: "dynamic_workflow.quota_resume.scan_failed",
        module: "bootstrap.app",
      });
    }
  }

  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      unsubscribe();
      for (const cancel of timers.values()) cancel();
      timers.clear();
    },
  };
}

function clippedErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.length > LOG_ERROR_MESSAGE_MAX_CHARS
    ? `${message.slice(0, LOG_ERROR_MESSAGE_MAX_CHARS)}…`
    : message;
}
