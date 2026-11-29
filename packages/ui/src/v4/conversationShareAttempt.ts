import type { ConversationShareAttempt } from "@/store/conversationShareSelectionStore.js";

export type { ConversationShareAttempt } from "@/store/conversationShareSelectionStore.js";

export interface ConversationShareAttemptIdFactory {
  now?: () => number;
  randomUUID?: () => string | undefined;
}

export function ensureConversationShareAttempt(
  current: ConversationShareAttempt | null,
  attemptKey: string,
  sessionId: string,
  factory: ConversationShareAttemptIdFactory = {},
): ConversationShareAttempt {
  if (current?.key === attemptKey) return current;

  const now = factory.now ?? Date.now;
  const disclosureAcceptedAt = now();
  const requestSuffix = factory.randomUUID?.() ?? `${sessionId}-${disclosureAcceptedAt}`;

  // The same idempotent request body must be reused when retrying. Previously, only clientRequestId was reused.
  // However, disclosureAcceptedAt is regenerated every time the SessionPane is clicked, causing payload_sha256 to change.
  // The server identifies the same idempotent key as a request body conflict and returns 409.
  return {
    key: attemptKey,
    clientRequestId: `share-${requestSuffix}`,
    disclosureAcceptedAt,
  };
}

/** Only when the server explicitly confirms that the record is invalid can the idempotent key be changed; timeout and audit waiting cannot be used to judge publication failure. */
export function retainConversationShareAttemptAfterFailure(
  attempt: ConversationShareAttempt,
  code?: number,
  rejectionRule?: string,
): ConversationShareAttempt | null {
  // 3218: The share has been revoked by the owner, and the old idempotent key will only continue to return revocation errors.
  if (code === 3211 || code === 3212 || code === 3218) return null;
  // 3210 + preparation_state_invalid: preparation is no longer in the uploadable state, or the request corresponding to the same idempotent key has changed.
  // Using the old idempotent key will only continue to hit the same invalid record. Other 3210 (file changes, missing upload) can still be retried as they are.
  return code === 3210 && rejectionRule === "preparation_state_invalid" ? null : attempt;
}
