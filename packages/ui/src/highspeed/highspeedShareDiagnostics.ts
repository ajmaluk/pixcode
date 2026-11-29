import {
  aggregateHighspeedCardMetrics,
  listHighspeedTurnsByCard,
  listHighspeedTurnsBySession,
} from "@/highspeed/highspeedTurnStore.js";
import { isHighspeedShareEligible } from "@/highspeed/highspeedShare.js";

/**
 * Diagnosis: Why is this card not a candidate for automatic sharing? An empty array indicates that it is ready.
 * Access control conditions are consistent with turnStore.listHighspeedCardAutoShareCandidates,
 * The single test cross asserts that the two conclusions do not drift; this module only serves debug logs and does not participate in business decisions.
 */
export function collectHighspeedCardShareBlockers(cardId: string): string[] {
  const cardRecords = listHighspeedTurnsByCard(cardId);
  const blockers: string[] = [];
  if (cardRecords.length === 0) {
    return ["no-records"];
  }
  for (const record of cardRecords) {
    if (!record.metrics) {
      blockers.push(`turn-metrics-missing:${record.sourceCommandId}`);
      continue;
    }
    if (record.metrics.regularTps <= 0) {
      blockers.push(`turn-regular-tps-zero:${record.sourceCommandId}`);
    }
    if (record.metricsPersistedAt === undefined) {
      blockers.push(`turn-metrics-not-persisted:${record.sourceCommandId}`);
    }
    if (record.autoShareAttemptedAt !== undefined || record.autoSharedAt !== undefined) {
      blockers.push("auto-share-attempted");
    }
  }
  if (blockers.length === 0) {
    const metrics = aggregateHighspeedCardMetrics(cardId);
    if (metrics.outputTokens <= 0) {
      // The same caliber as the candidate judgment: cards that do not generate content are not allowed to be shared, and token_usage is not allowed to be forced to 1.
      blockers.push("zero-output");
    } else if (!isHighspeedShareEligible(metrics)) {
      // The same caliber as the candidate judgment: the overall acceleration rate is ≤1.2x. The lower left corner card is not released (spec §9). The reason is mentioned here for debugging.
      blockers.push("below-min-speedup");
    }
  }
  return blockers;
}

/**
 * Diagnosis: Cards that have expired within the session but have not yet attempted automatic sharing.
 * Used for debug logs to answer "Why is the sharing card in the lower left corner not updated?"; does not change the sharing behavior.
 */
export function listHighspeedCardsAwaitingAutoShare(sessionId: string, now: number): string[] {
  const pendingRecords = listHighspeedTurnsBySession(sessionId).filter(
    (record) => record.autoShareAttemptedAt === undefined && record.autoSharedAt === undefined,
  );
  const cardsById = new Map<string, typeof pendingRecords>();
  for (const record of pendingRecords) {
    const list = cardsById.get(record.card.cardId) ?? [];
    list.push(record);
    cardsById.set(record.card.cardId, list);
  }
  return [...cardsById.entries()]
    .filter(([, records]) => records.every((record) => record.card.expiresAt <= now))
    .map(([cardId]) => cardId);
}
