import type { Stats } from "node:fs";

export type ObserveLockInstance = (lockPath: string, lockStat: Stats, observedAt: number) => number;

export function createLockInstanceObserver(): ObserveLockInstance {
  const observations = new Map<string, { firstObservedAt: number; identity: string }>();

  return (lockPath, lockStat, observedAt) => {
    const identity = [lockStat.dev, lockStat.ino, lockStat.birthtimeMs, lockStat.mtimeMs].join(":");
    const previous = observations.get(lockPath);
    if (previous?.identity === identity) {
      return previous.firstObservedAt;
    }

    // Doubly invalid timestamps can only start the grace period from when the current lock instance is first observed.
    // Must reset when the lock is replaced by a subsequent writer rather than inheriting the waiter's elapsed time on the old lock.
    observations.set(lockPath, { firstObservedAt: observedAt, identity });
    return observedAt;
  };
}
