// ── Legacy protocol compatibility surface (transitional) ──────────────────────────────
// Remaining 1 export: derivePixCodeTaskStatusFromSessionSnapshot.
// Consumers: pixcodeTaskServiceAdapter/pixcodeTaskIndexSyncer/pixcodeSessionProjection (legacy projection stack).
import type { PixCodeSessionStateSnapshot } from "./pixcode-protocol/index.js";
import { getPixCodeUserVisibleMessages } from "./pixcode-session-visible-content.js";
import type { PixCodeTaskMeta } from "./pixcode-task-types-core.js";
type PixCodeTaskStatus = PixCodeTaskMeta["status"];

function statusFromPixCodeSession(
  status: PixCodeSessionStateSnapshot["session"]["status"],
): PixCodeTaskStatus {
  if (status === "running" || status === "waiting" || status === "paused") {
    return "running";
  }
  if (status === "error") return "error";
  if (status === "completed") return "completed";
  return undefined;
}

function hasBlockingActiveSnapshotRuntime(snapshot: PixCodeSessionStateSnapshot): boolean {
  if (snapshot.runtime.activeTurnId || snapshot.runtime.activeTurnKind) {
    return true;
  }
  // projection.currentTurnId is the last projected turn boundary and is retained after completion;
  // only runtime active fields, pending permissions, or active tool calls prove there is still a real blocking runtime state.
  if ((snapshot.projection.pendingPermissions ?? []).length > 0) {
    return true;
  }
  return (snapshot.projection.activeToolCalls ?? []).some(
    (toolCall) => toolCall.status === "pending" || toolCall.status === "running",
  );
}

function hasActiveSnapshotRuntime(snapshot: PixCodeSessionStateSnapshot): boolean {
  return hasBlockingActiveSnapshotRuntime(snapshot);
}

function isToolCallContinuationFinish(finish: string | undefined): boolean {
  const normalized = finish?.trim().toLowerCase().replace(/_/g, "-");
  return normalized === "tool-calls";
}

function hasCompletedVisibleAssistantTurn(snapshot: PixCodeSessionStateSnapshot): boolean {
  const visibleMessages = getPixCodeUserVisibleMessages(snapshot.messages, {
    target: snapshot.projection.target,
  });
  const latestVisibleMessage = visibleMessages.at(-1);
  if (latestVisibleMessage?.info.role !== "assistant") {
    return false;
  }
  if (isToolCallContinuationFinish(latestVisibleMessage.info.finish)) {
    return false;
  }
  return typeof latestVisibleMessage.info.time.completed === "number";
}

export function derivePixCodeTaskStatusFromSessionSnapshot(
  snapshot: PixCodeSessionStateSnapshot,
): PixCodeTaskStatus {
  if (snapshot.projection.lastError) {
    return "error";
  }

  const status = statusFromPixCodeSession(snapshot.session.status);
  if (status === "error" || status === "completed") {
    return status;
  }
  if (hasCompletedVisibleAssistantTurn(snapshot) && !hasBlockingActiveSnapshotRuntime(snapshot)) {
    // desktop-continuous session/read relies on runtime projection.
    // The legacy projection may only replay up to model_streaming finish and miss turn_complete, leaving currentTurnId
    // lingering temporarily or permanently. In this case, the persisted assistant already has a completed timestamp, which is more authoritative than a stale currentTurnId.
    return "completed";
  }
  if (hasActiveSnapshotRuntime(snapshot)) {
    return status ?? "running";
  }
  return status;
}
