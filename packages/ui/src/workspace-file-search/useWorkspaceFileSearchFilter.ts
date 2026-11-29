import { useEffect, useRef, useState } from "react";
import type { WorkspaceFileEntry } from "@pixcode/shared";
import {
  createWorkerWorkspaceFileSearchFilterBackend,
  type WorkspaceFileSearchFilterBackend,
} from "./workspaceFileSearchFilterBackend.js";

interface UseWorkspaceFileSearchFilterOptions {
  requireQuery?: boolean;
  limit?: number;
}

interface WorkspaceFileSearchFilterState {
  /** Original list of entries filtered by query and mapped back (ordered). */
  items: WorkspaceFileEntry[];
  /**
   * Whether the filtering of the current query is still in progress (Worker asynchronous). The caller is in miss determination and other scenarios
   * The in-transit state should be regarded as "result unknown" to avoid triggering false actions with a short empty list.
   */
  filtering: boolean;
}

/**
 * Shared entry for workspace file search filtering: candidate scoring is executed in Web Worker (downgraded to main thread synchronization),
 * Returns the mapped entry list. @File candidates share the same semantics as file tree searches.
 *
 * Timing contract:
 * - When entries change (index reconstruction), items should be cleared first and then filtered asynchronously, so that old results will not be leaked to the new index;
 * - Expired results triggered by query changes are discarded by the seq mechanism of backend (resolve null);
 * - The main thread does not do full Map/candidate construction (it was measured ~630ms synchronous blocking under 370,000 entries,
 *   All have been moved into the worker), the component is uninstalled by dispose worker.
 */
export function useWorkspaceFileSearchFilterEntries(
  packed: string,
  query: string,
  options: UseWorkspaceFileSearchFilterOptions,
  rootPath: string,
): WorkspaceFileSearchFilterState {
  const backendRef = useRef<WorkspaceFileSearchFilterBackend | null>(null);
  if (backendRef.current === null) {
    backendRef.current = createWorkerWorkspaceFileSearchFilterBackend();
  }
  const [items, setItems] = useState<WorkspaceFileEntry[]>([]);
  const [filtering, setFiltering] = useState(false);

  useEffect(() => {
    const backend = backendRef.current;
    if (!backend) {
      return;
    }
    // Index reconstruction: clear old results (filtering of the new index has not yet occurred), and then push all candidates (packed through).
    setItems([]);
    backend.setPacked(packed, rootPath);
  }, [backendRef, packed, rootPath]);

  useEffect(() => {
    const backend = backendRef.current;
    if (!backend) {
      return;
    }
    let cancelled = false;
    setFiltering(true);
    void backend.filter(query, options).then((result) => {
      if (cancelled) {
        return;
      }
      setFiltering(false);
      if (result === null) {
        // Expired results (after an index rebuild or updated filter), leaving the current items unchanged.
        return;
      }
      setItems(result);
    });
    return () => {
      cancelled = true;
    };
    // entries must be in dependencies: filtering must be reinitiated after index reconstruction (setEntries), otherwise the result
    // Staying at the empty list of the old index (this trigger chain was accidentally deleted when deleting the entryMap).
    // options are new object literals for each rendering; expanded by fields as dependencies to avoid refiltering every frame.
  }, [backendRef, options.limit, options.requireQuery, packed, query, rootPath]);

  useEffect(() => {
    return () => {
      backendRef.current?.dispose();
      backendRef.current = null;
    };
  }, [backendRef]);

  return { items, filtering };
}
