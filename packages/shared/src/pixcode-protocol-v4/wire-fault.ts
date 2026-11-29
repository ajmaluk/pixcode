// Classification of V4 physical assembly faults: **Content deterministic failure** vs transient failure.
// spec: docs/v4-refactor/04-sync-and-recovery.md closure rules 11.
// docs/v4-refactor/05-transport-and-backpressure.md "Client Rules".
//
// The recovery ladder treats faults as transient by default: first same-sub resync (the server may return to resume), and then upgrade if the file is interrupted.
// If forceSnapshot still fails, fail closed. This set of upgrades is correct for missing pieces, timeouts, and checksum discrepancies - a reroll is likely
// Just fine. It is wrong to reject **schema**: the bytes have passed the four levels of length/checksum/UTF-8/JSON. Rejection instructions
// The client cannot read the **content** sent by the peer, and the resume file will only submit the same batch of deltas again, which will inevitably be rejected.
//
// The accident on 2026-09-21 (sess_4142de31) is this: a tool card payload has two extra keys, and the recovery ladder is on the same content
// After burning three frames, it fails closed. The user manually "reconnects" twice and burns three more frames each time. The session can no longer be opened.
//
// This module only answers "Is this reason code a deterministic content failure?" and does not decide how to deal with it - it is dealt with in two stores.
// (conversationProjectionStore/sessionsIndexStore).

/**
 * Frame content passes checksum/JSON, but does not pass the reason code of zod schema.
 *
 * Constantization instead of writing literals everywhere: determination side and output side (wire-assembler, wire-reassembly) must always
 * It’s the same word – the symptoms of two bifurcations are exactly the kind of silent mismatch this module is about to work on.
 */
export const WIRE_FAULT_INVALID_PAYLOAD = "proto.frameAssemblyInvalidPayload";

/**
 * Is this fault a deterministic failure that "submits the same content again and it will be rejected again?"
 *
 * Currently only schema rejects one. Deliberately**No**Bundle `proto.frameAssemblyInvalidJson` Also included: JSON is not valid
 * It may also come from the assembly path itself (slice splicing, encoding boundaries), and the re-cast may indeed be different; misjudging transients as deterministic will make what should be
 * The self-healing gap stops in place, which is a worse failure than one more useless retry. Add evidence one by one, do not expand based on speculation.
 */
export function isDeterministicContentFault(reasonCode: string | undefined): boolean {
  return reasonCode === WIRE_FAULT_INVALID_PAYLOAD;
}

/**
 * Content deterministic failure to the end of the client terminal code (`fault.subscription.*` Yes 04-sync vocabulary).
 *
 * and `fault.subscription.recoveryFailed` Separation is a useful distinction, not a nomenclature: the latter is "the link is not restored."
 * Come here", reconnecting makes sense; this code means "the local end cannot read the content sent by the other end", reconnecting will inevitably get the same result. telemetry button
 * code aggregation, the two mixed together will read a version mismatch into a network jitter.
 */
export const SUBSCRIPTION_CONTENT_REJECTED = "fault.subscription.contentRejected";
