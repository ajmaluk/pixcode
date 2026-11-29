import type { ConversationDelta, ConversationSnapshot } from "@pixcode/shared/pixcode-protocol-v4";

type Pending = ConversationSnapshot["pendingInteractions"];

// The old client strictly parses the interaction kind; only cuts the payload of the connection, retaining the original sequence number and other interactions.
function visibleInteractions(all: Pending, supported: boolean): Pending {
  return supported || !all.some((item) => item.kind === "pluginInstall")
    ? all
    : all.filter((item) => item.kind !== "pluginInstall");
}
export function pluginInstallSnapshotForConnection(
  snapshot: ConversationSnapshot,
  supported: boolean,
): ConversationSnapshot {
  const pendingInteractions = visibleInteractions(snapshot.pendingInteractions, supported);
  return pendingInteractions === snapshot.pendingInteractions
    ? snapshot
    : { ...snapshot, pendingInteractions };
}
export function pluginInstallDeltasForConnection(
  deltas: readonly ConversationDelta[],
  supported: boolean,
): readonly ConversationDelta[] {
  if (supported) return deltas;
  return deltas.map((delta) => {
    if (delta.op !== "state.updated" || !delta.patch.pendingInteractions) return delta;
    const pendingInteractions = visibleInteractions(delta.patch.pendingInteractions, false);
    return pendingInteractions === delta.patch.pendingInteractions
      ? delta
      : { ...delta, patch: { ...delta.patch, pendingInteractions } };
  });
}
