const fallbackToastClaimsByCommandId = new Set<string>();
const cardInvalidationClaims = new Set<string>();

/**
 * Downgrade events may be observed multiple times due to snapshot replay or SessionPane remount; module-level claim ensures that Toast only prompts once.
 */
export function claimHighspeedFallbackToast(sourceCommandId: string): boolean {
  if (fallbackToastClaimsByCommandId.has(sourceCommandId)) return false;
  fallbackToastClaimsByCommandId.add(sourceCommandId);
  return true;
}

/** Highspeed return or error final state will be replayed with the snapshot; the same failure fact will only send an invalidation instruction to the card owner once. */
export function claimHighspeedCardInvalidation(sourceCommandId: string): boolean {
  if (cardInvalidationClaims.has(sourceCommandId)) return false;
  cardInvalidationClaims.add(sourceCommandId);
  return true;
}

/** Release the claim when the local service call is abnormal, so that the next snapshot can be retried. */
export function releaseHighspeedCardInvalidation(sourceCommandId: string): void {
  cardInvalidationClaims.delete(sourceCommandId);
}
