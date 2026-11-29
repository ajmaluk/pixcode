import type { AcknowledgedWebRemoteControlRelayProtocolAdapter } from "@pixcode/client";
import {
  isWebRemoteControlBridgeableWorkspaceTarget,
  remoteHostIdFromWorkspaceIdentity,
  resolveWebRemoteControlInitialWorkspaceSelection,
  resolveWebRemoteControlWorkspaceKey,
  type WebRemoteControlWindowBootstrapResult,
} from "@pixcode/shared";

const WEB_REMOTE_CONTROL_BRIDGE_RECOVERY_RETRY_DELAYS_MS = [1_000, 2_000, 5_000] as const;

/** Invalidation notices may be re-sent with heartbeats; only the raw adapter's first state transition starts recovery. */
export function acceptWebRemoteControlBridgeInvalidation(
  protocol: AcknowledgedWebRemoteControlRelayProtocolAdapter | undefined,
  bridgeSessionId: string | undefined,
  reason: string,
): void {
  if (!protocol || protocol.getBridgeSessionId() !== bridgeSessionId || protocol.isDegraded())
    return;
  protocol.markDegraded(reason);
}

export function resolveWebRemoteControlRecoveryTarget(
  snapshot: WebRemoteControlWindowBootstrapResult,
  preferred?: { preferredWorkspaceKey?: string; preferredTaskId?: string },
):
  | (NonNullable<ReturnType<typeof resolveWebRemoteControlInitialWorkspaceSelection>> & {
      taskHostId?: string;
    })
  | null {
  // Cold start previously misused hard recovery rules, allowing stale navigation to block loading available workspaces.
  // Preserve the original target only when explicitly recovering the current page; initial load and full-page refresh reuse initial selection rules.
  if (!preferred?.preferredWorkspaceKey)
    return resolveWebRemoteControlInitialWorkspaceSelection(snapshot);
  const view = {
    activeWorkspaceKey: preferred.preferredWorkspaceKey,
    activeTaskId: preferred.preferredTaskId,
  };
  const workspace = snapshot.workspaces.find(
    (target) => resolveWebRemoteControlWorkspaceKey(target) === view.activeWorkspaceKey,
  );
  if (workspace) {
    return {
      workspaceKey: view.activeWorkspaceKey,
      ...(view.activeTaskId ? { taskId: view.activeTaskId } : {}),
      canBridge: isWebRemoteControlBridgeableWorkspaceTarget(workspace),
    };
  }
  if (view.activeTaskId) {
    // Projects opened independently on mobile are only injected as candidates by the old bridge; releasing an attachment does not mean the task disappeared.
    // Re-validate directory and session via existing Host task navigation without caching old remoteSessionId or jumping to default.
    return {
      workspaceKey: view.activeWorkspaceKey,
      taskId: view.activeTaskId,
      taskHostId: remoteHostIdFromWorkspaceIdentity(view.activeWorkspaceKey) ?? "local",
      canBridge: true,
    };
  }
  return resolveWebRemoteControlInitialWorkspaceSelection(snapshot);
}

export function getWebRemoteControlBridgeRecoveryRetryDelay(attempt: number): number | null {
  return WEB_REMOTE_CONTROL_BRIDGE_RECOVERY_RETRY_DELAYS_MS[attempt] ?? null;
}

/** Same recovery owner rebuilds the bridge serially; after reconnect succeeds, wait for the stale offline snapshot to settle before checking target and recovering. */
export function createWebRemoteControlBridgeRecoveryRunner(
  recover: (reason: string) => Promise<void>,
) {
  let flight: Promise<void> | undefined;
  return async (reason: string, shouldRecoverAfterCurrent?: () => boolean): Promise<void> => {
    if (flight) {
      await flight;
      if (!shouldRecoverAfterCurrent) return;
    }
    if (shouldRecoverAfterCurrent && !shouldRecoverAfterCurrent()) return;
    if (!flight) {
      // Register flight before calling recover so synchronous markDegraded callbacks do not re-enter recovery.
      const next = Promise.resolve()
        .then(() => recover(reason))
        .finally(() => {
          if (flight === next) flight = undefined;
        });
      flight = next;
    }
    await flight;
  };
}
