// ============================================================
// The adaptive concurrency part of workflowRuns reduction
// ============================================================
// Detached from workflow-runs-reducer.ts (max-lines gate): the main reduction only leaves the dispatch of switch.
// The rules of `concurrency-changed` live here. The same discipline as main reduction: pure functions, no clocks - events
// `cooldownMs` is a relative quantity, and the deadline is calculated by the UI according to the time when the status is received.

import {
  WORKFLOW_RUNS_LIMITS,
  type WorkflowRunConcurrency,
  type WorkflowRunState,
} from "./workflow-runs.js";

/** The `reason` value in the event: Bucket idle resets back to default concurrency - it is not a cooldown, and the old cooldown is cleared upon receipt. */
const CONCURRENCY_IDLE_RESET_REASON = "idle_reset";

/**
 * `concurrency-changed` → `run.concurrency`.
 *
 * `ceiling` is the default concurrency D (docs/dynamic-workflow/concurrency.md "Protocol state"): `run-started` has it
 * When recorded in `run.concurrencyCeiling`, always use that one. The automatic growth of the shared bucket can reach 2D, and the raised run can be even higher.
 * So "the largest previous / next I've ever seen" is no longer D - it's just the old CLI (without `concurrencyCeiling`)
 * The escape route: At that time, the bucket starts from the ceiling and only goes down but not up. The maximum value happens to be the ceiling. `cooldownMs` is only available with Retry-After
 * Throttling is present; `idle_reset` clears it. When `next` cannot be read (absent/non-positive integer), the whole bar only raises the water level: without cap, there is no
 * Something to display.
 *
 * `limit` is copied: it is the own limit of this run (brought by `run-started`) and has nothing to do with the fluctuation of the shared bucket - the manager suppresses
 * Or releasing a provider key will not change the upper limit set by the user for this run.
 */
export function reduceConcurrencyChanged(
  run: WorkflowRunState,
  payload: Record<string, unknown>,
): WorkflowRunState {
  const next = positiveInteger(payload.next);
  if (next === undefined) return run;
  const previous = positiveInteger(payload.previous) ?? next;
  const ceiling = run.concurrencyCeiling ?? Math.max(run.concurrency?.ceiling ?? 0, previous, next);
  const key = nonEmptyString(payload.key);
  const limit = run.concurrency?.limit;
  const cooldownMs =
    payload.reason === CONCURRENCY_IDLE_RESET_REASON
      ? undefined
      : nonNegativeInteger(payload.cooldownMs);
  const concurrency: WorkflowRunConcurrency = {
    ...(key === undefined || key.length > WORKFLOW_RUNS_LIMITS.maxConcurrencyKeyLength
      ? {}
      : { key }),
    cap: next,
    ceiling,
    ...(limit === undefined ? {} : { limit }),
    ...(cooldownMs === undefined ? {} : { cooldownMs }),
  };
  return { ...run, concurrency };
}

/**
 * `run-started` → `run.concurrency.limit`: This run’s ** own ** boundary
 * (docs/dynamic-workflow/concurrency.md "Two bounds on a run"). Load with engine
 * `caps.maxConcurrency` and `concurrencyCeiling` calculated by the CLI at the moment the load is cast - the default concurrency D (online key name
 * Earlier than the concept of "default concurrency", reserved for compatibility with the old end). D is a process fact, not an engine fact, so it is spelled in by the CLI
 * Payload, same precedent as `resumedFrom`.
 *
 * Only record when `maxConcurrency ≠ D` - **higher or lower than** will be recorded: D is the starting point, not the upper limit, the user can adjust a run
 * More parallel than default. The run on default is the same byte-for-byte as before, with not a single key more. The old CLI does not issue `concurrencyCeiling`,
 * If you can't read D, you can't tell whether this run has its own bounds - nothing is changed.
 *
 * Leave the shared bucket side (`cap` / `key` / `cooldownMs`) as is: resume will send another one for the same runId
 * `run-started`, and at that time, the process may have learned a cap that is suppressed by current limiting. Using D to cover it is to change the reading
 * Return a false value.
 */
export function reduceRunStartedConcurrency(
  run: WorkflowRunState,
  payload: Record<string, unknown>,
): WorkflowRunState {
  const limit = positiveInteger(plainRecord(payload.caps)?.maxConcurrency);
  const readCeiling = positiveInteger(payload.concurrencyCeiling);
  const ceiling =
    readCeiling !== undefined && readCeiling <= WORKFLOW_RUNS_LIMITS.maxConcurrencyCeiling
      ? readCeiling
      : undefined;
  // D itself is recorded separately (`run.concurrencyCeiling`): "Configuration" pop-up layer should write "Default N", and "equal to default = not set"
  // own bounds", and the run running on the default has no `concurrency` to hang. If it cannot be read, use the known value - with subagentModel
  // Same degeneracy rule.
  const withCeiling =
    ceiling === undefined || run.concurrencyCeiling === ceiling
      ? run
      : { ...run, concurrencyCeiling: ceiling };
  if (limit === undefined || ceiling === undefined || limit === ceiling) return withCeiling;
  const existing = withCeiling.concurrency;
  const concurrency: WorkflowRunConcurrency = {
    // Without a shared bucket reading, the cap starts at D - where the bucket would have started.
    ...(existing ?? { cap: ceiling }),
    ceiling,
    limit,
  };
  return { ...withCeiling, concurrency };
}

/**
 * `run-caps-changed` → `run.concurrency.limit`: run **while flying** its own boundary has been changed
 * (docs/dynamic-workflow/concurrency.md). Only changes to `max_concurrency` will take effect locally - do not stop this run,
 * Do not start again - the engine will send this event after changing caps. The load is the same as `run-started` (the engine's `caps.maxConcurrency`
 * Add the `concurrencyCeiling` spelled in by the CLI, which is the default concurrency D). So here with `reduceRunStartedConcurrency`
 * Read the same two fields and keep the same rule "only when ≠ D": the same number coming in through two ways cannot produce two readings.
 *
 * D Press "Load → Known value of this run" to get it. It is a process fact, constant throughout the run, and `run-started` has recorded it in
 * `run.concurrencyCeiling` is on, so this event has one more retreat than `run-started`; it is impossible to judge if both are not available
 * This number is the default and nothing should be changed. The same goes for `caps` which cannot be read.
 *
 * To switch back to D, you need to remove `limit` instead of writing it as D: the run running on the default does not have its own bounds according to the protocol. After picking, it will be like sharing the bucket
 * There's nothing to say about that side either (cap no lower than D, not on cooldown - caps above D have nothing to say about a default run either,
 * The reading is `min(cap, D)`), with the entire `concurrency` key missing - byte-for-byte the same as a run that never moved out of bounds.
 * There is no `limit` when a word does not move (idempotent pivot).
 */
export function reduceRunCapsChanged(
  run: WorkflowRunState,
  payload: Record<string, unknown>,
): WorkflowRunState {
  const maxConcurrency = positiveInteger(plainRecord(payload.caps)?.maxConcurrency);
  const readCeiling = positiveInteger(payload.concurrencyCeiling);
  const payloadCeiling =
    readCeiling !== undefined && readCeiling <= WORKFLOW_RUNS_LIMITS.maxConcurrencyCeiling
      ? readCeiling
      : undefined;
  const withCeiling =
    payloadCeiling === undefined || run.concurrencyCeiling === payloadCeiling
      ? run
      : { ...run, concurrencyCeiling: payloadCeiling };
  const ceiling = payloadCeiling ?? withCeiling.concurrencyCeiling;
  if (maxConcurrency === undefined || ceiling === undefined) return withCeiling;
  const existing = withCeiling.concurrency;
  if (maxConcurrency !== ceiling) {
    const concurrency: WorkflowRunConcurrency = {
      // Cap starts from D when there are no shared bucket readings - the same basis as reduceRunStartedConcurrency.
      ...(existing ?? { cap: ceiling }),
      ceiling,
      limit: maxConcurrency,
    };
    return { ...withCeiling, concurrency };
  }
  if (existing?.limit === undefined) return withCeiling;
  const { limit: _lifted, ...rest } = existing;
  const shared: WorkflowRunConcurrency = { ...rest, ceiling };
  return shared.cooldownMs === undefined && shared.cap >= shared.ceiling
    ? withoutConcurrency(withCeiling)
    : { ...withCeiling, concurrency: shared };
}

/** Remove the entire `concurrency` key (not leave an empty object): the protocol "runs on the default and has nothing to say" means that this key is not there. */
function withoutConcurrency(run: WorkflowRunState): WorkflowRunState {
  const { concurrency: _cleared, ...rest } = run;
  return rest;
}

/**
 * Remove `concurrency.cooldownMs` (run final state: no longer dispatch anything, no object for cooling). If there is nothing to pick off
 * Return as is - the fulcrum of idempotent replay, the same as withoutPendingQuestions of main reduction. cap / ceiling stay:
 * They are historical facts about what concurrency this run ran under.
 */
export function withoutCooldown(run: WorkflowRunState): WorkflowRunState {
  if (run.concurrency?.cooldownMs === undefined) return run;
  const { cooldownMs: _expired, ...rest } = run.concurrency;
  return { ...run, concurrency: rest };
}

function positiveInteger(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined;
}

function nonNegativeInteger(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : undefined;
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function plainRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
