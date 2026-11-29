import type { GoalStatus } from "@pixcode/contracts";

/**
 * The only automatic raising gate for ordinary queues. fail-open does not open a bypass here: verifier still first
 * The target is persisted to complete, and then shares this judgment with the explicit pass.
 */
export function shouldAutoDrainV4QueueHead(input: {
  autoDrain: boolean;
  dispatchState: "queued" | "reserved" | "promoting";
  /** The head of the queue is being frozen in the composer editing state: the continuation stops here, and subsequent items remain in order and wait. */
  editLocked?: boolean;
  sessionBusy: boolean;
  targetStatus: GoalStatus | null;
}): boolean {
  return (
    input.autoDrain &&
    input.dispatchState === "queued" &&
    input.editLocked !== true &&
    !input.sessionBusy &&
    (input.targetStatus === null || input.targetStatus === "complete")
  );
}
