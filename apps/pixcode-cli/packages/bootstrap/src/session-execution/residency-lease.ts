import type { SessionResidencyFinalizationOwner } from "./contract.js";
export type { SessionResidencyFinalizationOwner } from "./contract.js";

const finalizationWaiters = new WeakMap<SessionResidencyFinalizationOwner, Set<() => void>>();

/** Only wait for the execution of the original record to end; the caller must first close the new execution access. */
export function waitForSessionResidencyFinalization(
  record: SessionResidencyFinalizationOwner,
): Promise<void> {
  if (!record.residencyFinalizationCount) return Promise.resolve();
  return new Promise((resolve) => {
    let waiters = finalizationWaiters.get(record);
    if (!waiters) finalizationWaiters.set(record, (waiters = new Set()));
    waiters.add(resolve);
  });
}

/**
 * The residency lease only covers the final window of the Bootstrap detached runner, preventing the pool from recycling the still-used
 * record. Prompt admission's busy/idle authority has been relegated to Core; activeAbortController is legacy command only
 * The path's compatible cancellation handle can no longer be used as a prompt dispatch lock.
 */
export function acquireSessionResidencyFinalization(
  record: SessionResidencyFinalizationOwner,
): () => void {
  record.residencyFinalizationCount = (record.residencyFinalizationCount ?? 0) + 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    record.residencyFinalizationCount = Math.max(0, (record.residencyFinalizationCount ?? 1) - 1);
    if (record.residencyFinalizationCount === 0) {
      const waiters = finalizationWaiters.get(record);
      finalizationWaiters.delete(record);
      for (const resolve of waiters ?? []) resolve();
    }
  };
}

/** Register the lease synchronously and then start the detached runner; synchronous error throws and asynchronous final states are guaranteed to be released. */
export function runWithSessionResidencyFinalization<T>(
  record: SessionResidencyFinalizationOwner,
  run: () => Promise<T>,
): Promise<T> {
  const release = acquireSessionResidencyFinalization(record);
  try {
    return run().finally(release);
  } catch (error) {
    release();
    return Promise.reject(error);
  }
}
