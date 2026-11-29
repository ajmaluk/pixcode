// ============================================================
// workflow default concurrency: the only implementation of CPU derived values
// ============================================================
// docs/dynamic-workflow/concurrency.md「Two bounds on a run」：`max(4, min(16, availableParallelism() − 2))`
// Is the **default concurrency** D - the upper bound of the run without setting `max_concurrency`, the starting point and the starting point of each provider bucket of the process-level manager
// Idle reset placement, legacy `Workflow` tool and snippet concurrency. It is the starting point, not the upper limit: given by the user
// `max_concurrency` will be used regardless of whether it is higher than or lower than `max_concurrency`, and the bucket will automatically grow until it reaches 2D (further upwards will only follow the upper bound of the run).
//
// Previously, this number was called the "ceiling", and the upper bound of run itself was clamped below it; users reported that only two sub-agents were given to small machines/small remote ends.
// The subagent waits for the remote provider instead of the local core - so the upper limit semantics are removed and the floor is raised from 1 to 4.
// The formula will drift in multiple places and converge into this function.

import { availableParallelism as osAvailableParallelism } from "node:os";

/** Default concurrency hard cap (inherit legacy concurrency). Only the default value is used, regardless of the upper bound given by the user. */
export const WORKFLOW_DEFAULT_CONCURRENCY_MAX = 16;
/** Floor: On machines with few cores and small remotes, there are only one or two `cores − 2` left, and the bottleneck of the subagent is not in the local core. */
const WORKFLOW_DEFAULT_CONCURRENCY_FLOOR = 4;
/** The number of cores set aside for the main agent and host processes. */
const RESERVED_PARALLELISM = 2;
/**
 * The automatic growth multiple of the manager bucket: when there is no running request for more, the cap can climb up to `2 × D` by detection.
 * (docs/dynamic-workflow/concurrency.md "The governor").
 */
export const WORKFLOW_CONCURRENCY_AUTO_GROWTH_FACTOR = 2;

/**
 * CPU-derived default concurrency. `availableParallelism` can be injected for testing a fixed number of cores (floor/hardtop two use cases).
 */
export function resolveWorkflowDefaultConcurrency(
  availableParallelism: () => number = osAvailableParallelism,
): number {
  return Math.max(
    WORKFLOW_DEFAULT_CONCURRENCY_FLOOR,
    Math.min(WORKFLOW_DEFAULT_CONCURRENCY_MAX, availableParallelism() - RESERVED_PARALLELISM),
  );
}

/**
 * The requested concurrency upper bound → the actual upper bound of this run (docs/dynamic-workflow/concurrency.md "Two bounds on a run").
 *
 * **No upper limit**: Above the default and below the default, the same applies - if the user wants 40, give 40, the provider's capacity is the manager
 * thing. Absent/non-finite numbers are read as "do not set their own bounds" = default concurrency; non-integer numbers are rounded down (require "3.7 flying ask" no
 * meaning, while rounding up would sneak past the number the user said); floor 1.
 *
 * The upper bound when submitting and retune in the middle must follow the same rule (otherwise the same `max_concurrency` will pass through two paths.
 * Completed with two numbers), and those two paths are separated into two modules: run service and retune, so it lives here.
 */
export function normalizeRunConcurrency(
  requested: number | undefined,
  defaultConcurrency: number,
): number {
  if (requested === undefined || !Number.isFinite(requested)) return defaultConcurrency;
  return Math.max(1, Math.floor(requested));
}
