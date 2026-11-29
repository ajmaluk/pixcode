/**
 * Review Monotonic single ruling function.
 *
 * background:`reviewFlowId/generation only in single Runtime controller Internal monotonicity` If this rule is
 * product projection (event playback), prompt-turn observer (live monitor), renderer
 * The review store (binding display) has been implemented independently in three places and has been mechanically forked. It is fragile only by the same comments verbatim.
 * synchronous. This module converges "judgment" into a pure function; "application strategy" (drop/defer/accept new flow) still belongs to each
 * consumer side. New image consumers must consume this function, and no more handwritten comparisons are allowed.
 */

/** review triple identity: only these three fields are compared, the remaining payload fields do not participate in monotonicity. */
export interface WorkspaceHookReviewIdentity {
  reviewFlowId: string;
  generation: number;
  interactionId: string;
}

/**
 * - no_current: No current authority, candidate takes over;
 * - same_flow_advance: Same flow as higher generation, accepted (supersede);
 * - same_flow_replay: same flow, same generation and same interactionId, idempotent replay, ignored;
 * - same_flow_conflict: same flow and same generation but different interactionId, violation of controller
 *   Monotonicity, ignored;
 * - same_flow_stale: same flow lower generation, late events, ignored;
 * - cross_flow: different flows (Runtime replacement), generations are not comparable across flows; the caller presses own
 *   epoch evidence adjudication (projection drop / prompt-turn defer / store acceptance of new authority).
 */
export type WorkspaceHookReviewMonotonicityVerdict =
  | "no_current"
  | "same_flow_advance"
  | "same_flow_replay"
  | "same_flow_conflict"
  | "same_flow_stale"
  | "cross_flow";

export function verdictWorkspaceHookReviewRequest(
  current: WorkspaceHookReviewIdentity | undefined,
  candidate: WorkspaceHookReviewIdentity,
): WorkspaceHookReviewMonotonicityVerdict {
  if (!current) return "no_current";
  if (candidate.reviewFlowId !== current.reviewFlowId) return "cross_flow";
  if (candidate.generation > current.generation) return "same_flow_advance";
  if (candidate.generation < current.generation) return "same_flow_stale";
  return candidate.interactionId === current.interactionId
    ? "same_flow_replay"
    : "same_flow_conflict";
}
