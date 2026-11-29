// worktree creates a subscription to records (docs/git/worktree.md §6.2). The record is only in the Host memory and is in the creation phase.
// Only data source: This only mirrors the complete list pushed by the Host, and does not calculate the stage or progress of the renderer.
import { useEffect, useState } from "react";
import type { ManagedWorktreeCreation, ManagedWorktreeCreationSettlement } from "@pixcode/shared";
import { useOptionalBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { logger } from "@/logger.js";

const EMPTY: readonly ManagedWorktreeCreation[] = [];

export function useManagedWorktreeCreations(): readonly ManagedWorktreeCreation[] {
  // Created records only belong to the local Host; the current project's remote service will send subscriptions to the non-existent managed-worktrees channel.
  const managedWorktreeService = useOptionalBaseWorkspaceServices()?.managedWorktreeService;
  const [creations, setCreations] = useState<readonly ManagedWorktreeCreation[]>(EMPTY);
  useEffect(() => {
    if (!managedWorktreeService) return;
    let disposed = false;
    // Subscribe first and then read: read push updates that arrive before returning, and the read results are only used when the push has not been received.
    let pushed = false;
    const subscription = managedWorktreeService.onDidChangeCreations((next) => {
      pushed = true;
      if (!disposed) setCreations(next);
    });
    void managedWorktreeService.listCreations().then(
      (initial) => {
        if (!disposed && !pushed) setCreations(initial);
      },
      (error: unknown) => logger.warn("[worktree] Failed to read create record", { error }),
    );
    return () => {
      disposed = true;
      subscription.dispose();
    };
  }, [managedWorktreeService]);
  return managedWorktreeService ? creations : EMPTY;
}

/** Subscription creation end event; handler is provided by caller memo. */
export function useManagedWorktreeSettlements(
  handler: (settlement: ManagedWorktreeCreationSettlement) => void,
): void {
  const managedWorktreeService = useOptionalBaseWorkspaceServices()?.managedWorktreeService;
  useEffect(() => {
    if (!managedWorktreeService) return;
    const subscription = managedWorktreeService.onDidSettleCreation(handler);
    return () => subscription.dispose();
  }, [handler, managedWorktreeService]);
}
