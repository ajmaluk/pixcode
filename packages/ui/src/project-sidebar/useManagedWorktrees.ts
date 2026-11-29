// Managed worktree manages pop-up data hooks (docs/git/worktree.md §3.6).
// The only source of truth is Host's listWorktrees; only the display projection of the latest read result is saved here, without caching or merging.
import { useCallback, useEffect, useRef, useState } from "react";
import type { IManagedWorktreeService, ManagedWorktreeGroup } from "@/project-sidebar/contract.js";
import { useOptionalBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { logger } from "@/logger.js";

/**
 * worktree only exists on the local Host: when the current tab is remote, useServices() points to the remote end.
 * Therefore, it is fixed to read from base services; mobile phones and old hosts return undefined by default, and the entrance is not displayed.
 */
export function useManagedWorktreeService(): IManagedWorktreeService | undefined {
  return useOptionalBaseWorkspaceServices()?.managedWorktreeService;
}

export interface ManagedWorktreeListState {
  /** null = has not been read successfully. Keep the last result during re-reading to avoid the list flashing. */
  groups: ManagedWorktreeGroup[] | null;
  loading: boolean;
  /** Diagnostic information of the latest read failure; cleared after successful read. */
  error: string | null;
}

export function useManagedWorktreeList(service: IManagedWorktreeService, projectId: string) {
  const [state, setState] = useState<ManagedWorktreeListState>({
    groups: null,
    loading: true,
    error: null,
  });
  // After deleting or removing a record, it will be re-read; only the result of the last request will be adopted, and the late and old results will be discarded.
  const sequence = useRef(0);
  const reload = useCallback(async () => {
    const current = ++sequence.current;
    setState((previous) => ({ ...previous, loading: true, error: null }));
    try {
      const { groups } = await service.listWorktrees({ projectId });
      if (current !== sequence.current) return;
      setState({ groups, loading: false, error: null });
    } catch (cause) {
      if (current !== sequence.current) return;
      const message = cause instanceof Error ? cause.message : String(cause);
      logger.warn("[managed-worktree] Failed to read worktree list", { projectId, error: message });
      setState((previous) => ({ ...previous, loading: false, error: message }));
    }
  }, [service, projectId]);

  useEffect(() => {
    void reload();
    return () => {
      // The status of the uninstalled component is no longer written after the pop-up window is closed.
      sequence.current += 1;
    };
  }, [reload]);

  return { ...state, reload };
}
