// Delivery profile filters pure functions.
// The first step of the channel layer flush pipeline: filter → coalesce → frame. Resume playback and use the same function
// ("First pass the subscriber's profile filter and then coalesce") to ensure deterministic re-delivery after disconnection and reconnection.
//
// Closing invariant (entering the golden test): Events filtered by profile must eventually be closed by an unfilterable event——
// After row.delta(inputText) is filtered out, row.upserted when the tool input is finalized must carry the complete inputText.
// Otherwise, the replayable subscriber's final state lacks data. Any reducer changes that break this invariant will hit
// "The final states of the two profiles are consistent byte by byte" test.
import type { DeliveryProfile } from "./core.js";
import type { ConversationDelta } from "./delta.js";
import type { ConversationRow } from "./rows.js";

export function filterConversationRowsForProfile(
  rows: readonly ConversationRow[],
  _profile: DeliveryProfile,
): ConversationRow[] {
  // HookInvocationRow has converged to a client-safe summary common to desktop/mobile; currently there is no
  // profile-specific full row, still retaining purely functional boundaries for future controlled row use.
  return [...rows];
}

/**
 * Filter delta sequences by profile's streamPaths switch.
 * row.delta filters by streaming capability; structurally complete rows maintain the same product fact in both profiles.
 * Pure function, input parameters are not modified; output remains in authoritative log order.
 */
export function filterConversationDeltasForProfile(
  deltas: readonly ConversationDelta[],
  profile: DeliveryProfile,
): ConversationDelta[] {
  return deltas.filter((delta) => {
    if (delta.op === "row.delta") return profile.streamPaths[delta.path];
    return true;
  });
}
