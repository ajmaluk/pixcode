import { useEffect, useState } from "react";
import type { ConversationSnapshot } from "@pixcode/shared/pixcode-protocol-v4";
import { logger } from "@/logger.js";
import { pendingCommandRegistry, type PendingCommandEntry } from "@/v4/pendingCommandRegistry.js";
import { isPendingCommandForWorkspace } from "@/v4/pendingCommandWorkspace.js";
import type { SessionDataLayer } from "@/v4/sessionDataLayer.js";

export interface UsePendingCommandRecoveryOptions {
  layer: SessionDataLayer;
  sessionId: string | null;
  snapshot: ConversationSnapshot | null;
  status: "connecting" | "live" | "error" | "closed";
  subscriptionId: string | null;
  workspacePath: string;
  workspaceIdentity?: string;
}

/**
 * React seam of pending registry: projection is closed with queue/guided/transcript anchor; remote query
 * It is only executed when the subscription generation enters live, and does not follow the streaming snapshot to rerun frequently.
 */
export function usePendingCommandRecovery({
  layer,
  sessionId,
  snapshot,
  status,
  subscriptionId,
  workspacePath,
  workspaceIdentity,
}: UsePendingCommandRecoveryOptions): readonly PendingCommandEntry[] {
  const [version, setVersion] = useState(0);

  useEffect(() => pendingCommandRegistry.subscribe(() => setVersion((current) => current + 1)), []);

  useEffect(() => {
    if (snapshot) pendingCommandRegistry.reconcileSnapshot(snapshot);
  }, [snapshot]);

  useEffect(() => {
    if (status !== "live" || subscriptionId === null) return;
    // The current session and createSession(null bucket) can be queried in parallel; each has a single-flight inside the registry.
    const targets: Array<string | null> = sessionId === null ? [null] : [sessionId, null];
    void Promise.all(
      targets.map((target) =>
        pendingCommandRegistry.reconcileSession(
          target,
          (params) => layer.queryCommands(params),
          workspaceIdentity?.trim() || workspacePath,
        ),
      ),
    ).catch((error) => {
      logger.warn(
        "[v4-pending-command] Failed to reconnect and reconcile, keep the ledger and wait for the next connection",
        error,
      );
    });
  }, [layer, sessionId, status, subscriptionId, workspacePath, workspaceIdentity]);

  // version is a narrow subscription signal for the registry; the entire ledger is not copied into React state.
  void version;
  const scoped = pendingCommandRegistry.listRecoverable(sessionId);
  const recoverableCreates = pendingCommandRegistry
    .listRecoverable(null)
    .filter((entry) => isPendingCommandForWorkspace(entry, workspacePath, workspaceIdentity));
  // A null bucket only means that createSession has not been bound to a session, but it does not mean that it does not have a workspace.
  // Each pane subscribes to the same registry and therefore must be isolated by workspace identity before presentation/consumption.
  return sessionId === null ? recoverableCreates : [...scoped, ...recoverableCreates];
}
