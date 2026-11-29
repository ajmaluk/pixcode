import { useCallback, useLayoutEffect, useRef } from "react";

/**
 * Turn Root's reconnectingRemoteWorkspaceKeys into a waitable door: the key is released as soon as it leaves the set.
 * The collection is maintained by a reconnection helper (finally removed) and Source recoverable disconnection (removed when it is replaced, terminated or closed the tab);
 * Only this fact is observed here, no new status or timeout is added.
 */
export function useRemoteWorkspaceConnectionGate(pendingKeys: readonly string[]) {
  const keys = useRef(pendingKeys);
  const waiters = useRef(new Set<() => void>());
  useLayoutEffect(() => {
    keys.current = pendingKeys;
    for (const wake of waiters.current) wake();
  }, [pendingKeys]);
  return useCallback(
    (workspaceKey: string) =>
      new Promise<void>((resolve) => {
        const wake = () => {
          if (keys.current.includes(workspaceKey)) return;
          waiters.current.delete(wake);
          resolve();
        };
        waiters.current.add(wake);
        wake();
      }),
    [],
  );
}
