import type { AgentRuntimeInternal } from "../internal.js";
import { getOffPeakExecution } from "../off-peak/runtime.js";

/**
 * Registration will bypass runtime-owned work in the current synchronization call stack.
 *
 * In the past, the session resident pool only observed active turn and task registry; title, MCP startup,
 * Detached Promises such as ledger write are not among the two and may be closed as idle while still reading and writing the runtime.
 * The count must be incremented in the same synchronization slice that the Promise was initiated in, and only released in the finally.
 */
export function trackResidencyBlockingWork<T>(
  this: AgentRuntimeInternal,
  work: Promise<T>,
): Promise<T> {
  this.residencyBlockingWork.add(work);
  this.residencyBlockingWorkCount = this.residencyBlockingWork.size;
  return work.finally(() => {
    this.residencyBlockingWork.delete(work);
    this.residencyBlockingWorkCount = this.residencyBlockingWork.size;
    for (const notify of this.workChanged) notify();
  });
}

/** The Session resident pool only consumes this item, and the bootstrap guess list will no longer be modified when adding a sidecar. */
export function hasResidencyBlockingWork(this: AgentRuntimeInternal): boolean {
  return (
    getOffPeakExecution(this)?.lifecycle.terminal === false ||
    this.hasActiveOrQueuedTurnWork() ||
    this.hasRunningBackgroundTasks() ||
    this.residencyBlockingWorkCount > 0 ||
    (this.memoryExtractionScheduler?.hasPendingWork() ?? false) ||
    (this.memoryRecallPrefetch !== undefined && !this.memoryRecallPrefetch.settled)
  );
}
