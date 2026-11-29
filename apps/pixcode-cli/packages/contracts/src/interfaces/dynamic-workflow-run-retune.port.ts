// ============================================================
// Dynamic Workflow Run Port: Change the concurrency upper bound of a running run in place
// ============================================================
// docs/dynamic-workflow/concurrency.md "Retuning a live run". cross section with situation
// (dynamic-workflow-run-roster.port.ts) The same reason for splitting: dynamic-workflow-run.port.ts Upvoted
// oxlint max-lines (400 lines), and these three types are in a group of their own. The public side remains unchanged - export it as it is.
// The import path of `@pixcode/contracts` remains unchanged.

/**
 * {@link import("./dynamic-workflow-run.port.js").DynamicWorkflowRunPort.retuneConcurrency}
 * request.
 */
export interface DynamicWorkflowRunRetuneRequest {
  runId: string;
  /**
   * New concurrency upper bound. `null` = ceiling = lift this run’s own limit (the same as `AmendWorkflow`’s
   * `max_concurrency: null` synonymous). Give the number and clamp it `[1, ceiling]`——Clamping uses the port's own implementation.
   * The tool layer does not need to, and should not, be clamped again to get a second answer.
   */
  maxConcurrency: number | null;
}

/**
 * retune Structured reason for rejection. The two are **two different next steps** to the caller, so they must be distinguishable:
 *
 *   - `not_live`: This service does not have this running (it has never been in this process and has been settled), or it happens to
 *     It is settled between the survival determination and this call. The caller falls back to a real revision (the existing path of `AmendWorkflow`).
 *   - `unchanged`: The value is the same as the upper bound in effect at the moment. Nothing is written, nothing is stopped - `current` is that value,
 *     The caller writes "already n" based on it.
 */
export type DynamicWorkflowRunRetuneRefusalReason = "not_live" | "unchanged";

/**
 * Structured results of retune. If failure occurs, use reason instead of throw, which is the same as
 * {@link import("./dynamic-workflow-run.port.js").DynamicWorkflowRunAmendResult} The same argument:
 * Both reasons are branches of the caller's expected business.
 *
 * `defaultConcurrency` and `previous` are not icing on the cake: the model-side reply says "at most n subagents are running simultaneously", while
 * When n is equal to the default concurrency, "(default)" must be marked (the same criterion as the response of `CreateWorkflow`); the event log must be marked with "8 → 2",
 * The previous value cannot be deduced from a single new value. Both are known only on the port side, leaving the caller to recalculate the second default concurrency implementation.
 */
export type DynamicWorkflowRunRetuneResult =
  | { ok: true; maxConcurrency: number; previous: number; defaultConcurrency: number }
  | {
      ok: false;
      reason: DynamicWorkflowRunRetuneRefusalReason;
      /** The upper bound that is in effect at the moment; `unchanged` is always present, `not_live` is only present while it is still readable. */
      current?: number;
    };
