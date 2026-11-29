import type { SessionEvent } from "@pixcode/contracts";
import type { ConversationSnapshot } from "@pixcode/shared/pixcode-protocol-v4";
import type { ProductProjection } from "../product-projection.js";

export interface CandidateHydrationInput {
  /** Only candidates that have not yet been published can be passed, and the current authoritative projection of the publisher cannot be passed. */
  projection: ProductProjection;
  events: readonly SessionEvent[];
  initialBytesUpperBound: number;
  measureWireSnapshot(snapshot: ConversationSnapshot): number;
}

/** null indicates that the candidate does not satisfy the upper bound; the caller must discard the candidate and replay strictly again. */
export type CandidateHydrationResult = number | null;

export interface ConversationWireIdentity {
  topic: string;
  logEpoch: string;
}

export interface ConversationInputAdmission {
  admissionSeq: number;
  admittedAt: number;
  queueItemId: string;
}
