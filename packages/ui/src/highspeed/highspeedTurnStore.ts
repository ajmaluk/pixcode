import type { HighspeedCardSnapshot, HighspeedMessageMeta } from "@pixcode/shared";
import { planHighspeedTranscriptHydration } from "@/highspeed/highspeedTurnHydration.js";
import { calculateHighspeedSavedDurationMs } from "@/highspeed/highspeedSavedTime.js";
import { isHighspeedShareEligible } from "@/highspeed/highspeedShare.js";

export interface HighspeedTranscriptRow {
  sourceCommandId?: string;
  createdAt: number;
  highspeed?: HighspeedMessageMeta;
}

export interface HighspeedTurnMetrics {
  outputTokens: number;
  durationMs: number;
  modelDurationMs?: number;
  toolDurationMs?: number;
  otherDurationMs?: number;
  regularTps: number;
  highspeedTps?: number;
  savedDurationMs?: number;
}

export interface HighspeedShareMetrics extends HighspeedTurnMetrics {
  highspeedTps: number;
}

export interface HighspeedTurnRecord {
  sessionId: string;
  sourceCommandId: string;
  card: HighspeedCardSnapshot;
  createdAt: number;
  completedAt?: number;
  metrics?: HighspeedTurnMetrics;
  metricsPersistedAt?: number;
  autoShareAttemptedAt?: number;
  autoSharedAt?: number;
}

export interface HighspeedCardAutoShareCandidate {
  cardId: string;
  expiresAt: number;
  metrics: HighspeedShareMetrics;
}

const MAX_RECORDS = 300;

let records: HighspeedTurnRecord[] = [];
const highspeedTpsByCardId = new Map<string, number>();
let healthyAttemptSequence = 0;
const healthyAttemptsByCardId = new Map<string, { expiry?: number; completion?: number }>();
export interface HighspeedHealthyAttempt {
  cardId: string;
  phase: "expiry" | "completion";
  id: number;
}
const listeners = new Set<() => void>();

function publishChange(): void {
  for (const listener of listeners) listener();
}

export function recordHighspeedTurn(record: HighspeedTurnRecord): void {
  records = [
    record,
    ...records.filter((candidate) => candidate.sourceCommandId !== record.sourceCommandId),
  ].slice(0, MAX_RECORDS);
  publishChange();
}

/**
 * Cold start recovery and cross-end matching: the renderer may not be present when it expires, and the memory store has no chance to register/close the card;
 * The remote control Renderer may also register the running row first, and then persist the completion state into transcript on the desktop.
 * For the merging caliber, see planHighspeedTranscriptHydration; here it is only responsible for sequentially dropping the library and sending notification once.
 * Returns the number of changed rows; no notification will be sent if there is no change, and repeated hydration will not cause rendering jitter.
 */
export function hydrateHighspeedTurnsFromTranscript(
  sessionId: string,
  rows: readonly HighspeedTranscriptRow[],
): number {
  const plan = planHighspeedTranscriptHydration(rows, {
    sessionId,
    now: Date.now(),
    findRecord: getHighspeedTurnByCommandId,
    getCardTps: getHighspeedCardTps,
  });
  for (const [cardId, highspeedTps] of plan.cardTps) {
    highspeedTpsByCardId.set(cardId, highspeedTps);
  }
  for (const { record, existed } of plan.records) {
    records = existed
      ? records.map((candidate) =>
          candidate.sourceCommandId === record.sourceCommandId ? record : candidate,
        )
      : [record, ...records].slice(0, MAX_RECORDS);
  }
  if (plan.changedRows > 0) publishChange();
  return plan.changedRows;
}

export function discardHighspeedTurn(sourceCommandId: string): boolean {
  const nextRecords = records.filter((record) => record.sourceCommandId !== sourceCommandId);
  if (nextRecords.length === records.length) return false;
  records = nextRecords;
  publishChange();
  return true;
}

export function completeHighspeedTurn(params: {
  sourceCommandId: string;
  outputTokens: number;
  durationMs: number;
  modelDurationMs?: number;
  toolDurationMs?: number;
  otherDurationMs?: number;
  completedAt?: number;
}): HighspeedTurnRecord | null {
  const current = getHighspeedTurnByCommandId(params.sourceCommandId);
  if (!current) return null;
  if (current.metrics) return current;
  const completed: HighspeedTurnRecord = {
    ...current,
    completedAt: params.completedAt ?? Date.now(),
    metrics: {
      outputTokens: Math.max(0, Math.floor(params.outputTokens)),
      durationMs: Math.max(0, params.durationMs),
      ...(params.modelDurationMs !== undefined
        ? { modelDurationMs: Math.max(0, params.modelDurationMs) }
        : {}),
      ...(params.toolDurationMs !== undefined
        ? { toolDurationMs: Math.max(0, params.toolDurationMs) }
        : {}),
      ...(params.otherDurationMs !== undefined
        ? { otherDurationMs: Math.max(0, params.otherDurationMs) }
        : {}),
      regularTps: current.card.regularTps ?? 0,
    },
  };
  records = records.map((record) =>
    record.sourceCommandId === params.sourceCommandId ? completed : record,
  );
  publishChange();
  return completed;
}

export function setHighspeedCardTps(cardId: string, highspeedTps: number): void {
  if (!Number.isFinite(highspeedTps) || highspeedTps <= 0) return;
  if (highspeedTpsByCardId.get(cardId) === highspeedTps) return;
  highspeedTpsByCardId.set(cardId, highspeedTps);
  publishChange();
}

export function getHighspeedCardTps(cardId: string): number | undefined {
  return highspeedTpsByCardId.get(cardId);
}

/**
 * Card-level healthy query anti-duplication must exist across the SessionPane life cycle; the component ref will be cleared after remounting.
 * This causes continuous requests for the same expired card and amplifies the server-side current limit. Each card is allowed a maximum of one expiry inquiry.
 * If there is still a Turn running at that time, a make-up check is allowed after the last round.
 */
export function claimHighspeedHealthyAttempt(
  cardId: string,
  allTurnsCompleted: boolean,
): HighspeedHealthyAttempt | null {
  const attempts = healthyAttemptsByCardId.get(cardId) ?? {};
  const phase = allTurnsCompleted ? "completion" : "expiry";
  if (attempts[phase] !== undefined) return null;
  const id = ++healthyAttemptSequence;
  attempts[phase] = id;
  healthyAttemptsByCardId.set(cardId, attempts);
  return { cardId, phase, id };
}

/** Skip requests with unknown ownership and do not consume opportunities; old Promise can only release its own placeholders and do not broadcast idling and retry. */
export function releaseHighspeedHealthyAttempt(attempt: HighspeedHealthyAttempt): void {
  const current = healthyAttemptsByCardId.get(attempt.cardId);
  if (current?.[attempt.phase] === attempt.id) delete current[attempt.phase];
}

/** Cards that have not obtained TPS can be re-verified by logging in again; saved TPS and sharing results will not be cleared. */
export function resetHighspeedHealthyAttempts(): void {
  healthyAttemptsByCardId.clear();
}

export function markHighspeedTurnMetricsPersisted(
  sourceCommandId: string,
  savedDurationMs: number,
  persistedAt = Date.now(),
): void {
  let changed = false;
  records = records.map((record) => {
    if (
      record.sourceCommandId !== sourceCommandId ||
      !record.metrics ||
      record.metricsPersistedAt !== undefined
    ) {
      return record;
    }
    const highspeedTps = getHighspeedCardTps(record.card.cardId);
    if (!highspeedTps) return record;
    changed = true;
    return {
      ...record,
      metricsPersistedAt: persistedAt,
      metrics: {
        ...record.metrics,
        highspeedTps,
        savedDurationMs: Math.max(0, savedDurationMs),
      },
    };
  });
  if (changed) publishChange();
}

export function markHighspeedCardAutoShared(cardId: string, autoSharedAt = Date.now()): void {
  let changed = false;
  records = records.map((record) => {
    if (record.card.cardId !== cardId || record.autoSharedAt !== undefined) return record;
    changed = true;
    return { ...record, autoSharedAt };
  });
  if (changed) publishChange();
}

export function claimHighspeedCardAutoShare(
  cardId: string,
  attemptedAt = Date.now(),
): HighspeedTurnRecord[] | null {
  const cardRecords = listHighspeedTurnsByCard(cardId);
  const metrics = aggregateHighspeedCardMetrics(cardId);
  if (
    cardRecords.length === 0 ||
    metrics.outputTokens <= 0 ||
    cardRecords.some(
      (record) =>
        !record.metrics ||
        record.metrics.regularTps <= 0 ||
        record.metricsPersistedAt === undefined ||
        record.autoShareAttemptedAt !== undefined ||
        record.autoSharedAt !== undefined ||
        record.card.expiresAt > attemptedAt,
    )
  ) {
    return null;
  }
  const claimed = cardRecords.map((record) => ({ ...record, autoShareAttemptedAt: attemptedAt }));
  const claimedByCommandId = new Map(
    claimed.map((record) => [record.sourceCommandId, record] as const),
  );
  records = records.map((record) => claimedByCommandId.get(record.sourceCommandId) ?? record);
  publishChange();
  return claimed;
}

export function getHighspeedTurnByCommandId(
  sourceCommandId: string | undefined,
): HighspeedTurnRecord | null {
  if (!sourceCommandId) return null;
  return records.find((record) => record.sourceCommandId === sourceCommandId) ?? null;
}

export function listHighspeedTurnsByCard(cardId: string): HighspeedTurnRecord[] {
  return records.filter((record) => record.card.cardId === cardId);
}

export function listHighspeedTurnsBySession(sessionId: string): HighspeedTurnRecord[] {
  return records.filter((record) => record.sessionId === sessionId);
}

export function listPendingHighspeedTurns(sessionId: string): HighspeedTurnRecord[] {
  return listHighspeedTurnsBySession(sessionId).filter((record) => record.metrics === undefined);
}

export function listExpiredHighspeedCardsAwaitingTps(
  sessionId: string,
  now: number,
): Array<{ cardId: string; ownerKey: string; allTurnsCompleted: boolean }> {
  const sessionRecords = listHighspeedTurnsBySession(sessionId);
  const cardIds = [...new Set(sessionRecords.map((record) => record.card.cardId))];
  return cardIds.flatMap((cardId) => {
    const cardRecords = sessionRecords.filter((record) => record.card.cardId === cardId);
    if (
      highspeedTpsByCardId.has(cardId) ||
      cardRecords.every((record) => record.card.expiresAt > now)
    ) {
      return [];
    }
    const owners = new Set(cardRecords.map((record) => record.card.ownerKey));
    const ownerKey = cardRecords[0]?.card.ownerKey;
    // The old card cannot be claimed by the current account; if the ownership of the same card conflicts, the JWT of any user cannot be used for re-checking.
    if (!ownerKey || owners.size !== 1) return [];
    return [{ cardId, ownerKey, allTurnsCompleted: cardRecords.every((record) => record.metrics) }];
  });
}

export function listHighspeedTurnsAwaitingMetricsPersistence(
  sessionId: string,
): HighspeedTurnRecord[] {
  return listHighspeedTurnsBySession(sessionId).filter(
    (record) =>
      record.metrics !== undefined &&
      record.metricsPersistedAt === undefined &&
      getHighspeedCardTps(record.card.cardId) !== undefined,
  );
}

export function listHighspeedCardAutoShareCandidates(
  sessionId: string,
): HighspeedCardAutoShareCandidate[] {
  const sessionRecords = listHighspeedTurnsBySession(sessionId);
  const cardIds = [...new Set(sessionRecords.map((record) => record.card.cardId))];
  return cardIds.flatMap((cardId) => {
    const cardRecords = sessionRecords.filter((record) => record.card.cardId === cardId);
    if (
      cardRecords.some(
        (record) =>
          !record.metrics ||
          record.metrics.regularTps <= 0 ||
          record.metricsPersistedAt === undefined ||
          record.autoShareAttemptedAt !== undefined ||
          record.autoSharedAt !== undefined,
      )
    ) {
      return [];
    }
    const metrics = aggregateHighspeedCardMetrics(cardId);
    // Bug reason: Zero output card still entered automatic sharing in the past, and the build request forced token_usage to 1.
    // It not only violates the product semantics of "no display/sharing without generating content", but also writes false usage to the backend.
    if (metrics.outputTokens <= 0) return [];
    // Not meeting the standard (overall acceleration rate ≤1.2x) does not publish the sharing card in the lower left corner: the publishing access control is of the same caliber as the "View" button access control.
    // Otherwise, there will be a semi-dead state of "the card pops up but there is no view button" (spec §9). Diagnosis blocker below-min-speedup
    // Stay consistent with this to avoid drifting in reaching the standard or silently losing cards.
    if (!isHighspeedShareEligible(metrics)) return [];
    return [
      {
        cardId,
        expiresAt: Math.max(...cardRecords.map((record) => record.card.expiresAt)),
        metrics,
      },
    ];
  });
}

export function resolveNextHighspeedAutoShareAt(sessionId: string): number | null {
  const sessionRecords = listHighspeedTurnsBySession(sessionId).filter(
    (record) => record.autoShareAttemptedAt === undefined && record.autoSharedAt === undefined,
  );
  if (sessionRecords.length === 0) return null;
  return Math.min(...sessionRecords.map((record) => record.card.expiresAt));
}

export function subscribeHighspeedTurns(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// The records themselves are immutable snapshots. Consumers shallowly compare these dependencies and cannot subscribe to the global version so that unrelated sessions are updated together.
// Card-level aggregation spans sessions and must include all records and TPS of the same card, and cannot only intercept the records of the current session.
function highspeedCardDependencies(
  cardIds: ReadonlySet<string>,
): readonly (HighspeedTurnRecord | number | undefined)[] {
  return [
    ...records.filter((record) => cardIds.has(record.card.cardId)),
    ...Array.from(cardIds, getHighspeedCardTps),
  ];
}

export function getHighspeedSessionDependencies(
  sessionId: string | null,
): readonly (HighspeedTurnRecord | number | undefined)[] {
  return highspeedCardDependencies(
    new Set(
      records
        .filter((record) => record.sessionId === sessionId)
        .map((record) => record.card.cardId),
    ),
  );
}

export function getHighspeedTurnDependencies(
  sourceCommandId: string | undefined,
): readonly (HighspeedTurnRecord | number | undefined)[] {
  const record = getHighspeedTurnByCommandId(sourceCommandId);
  return highspeedCardDependencies(new Set(record ? [record.card.cardId] : []));
}

export function aggregateHighspeedCardMetrics(cardId: string): HighspeedShareMetrics {
  const records = listHighspeedTurnsByCard(cardId).filter(
    (record): record is HighspeedTurnRecord & { metrics: HighspeedTurnMetrics } =>
      record.metrics !== undefined,
  );
  const outputTokens = records.reduce((total, record) => total + record.metrics.outputTokens, 0);
  const highspeedTps =
    getHighspeedCardTps(cardId) ??
    records.find((record) => record.metrics.highspeedTps)?.metrics.highspeedTps ??
    0;
  const savedDurationMs = records.reduce(
    (total, record) =>
      total +
      (record.metrics.savedDurationMs ??
        calculateHighspeedSavedDurationMs({
          outputTokens: record.metrics.outputTokens,
          regularTps: record.metrics.regularTps,
          highspeedTps,
          durationMs: record.metrics.durationMs,
          modelDurationMs: record.metrics.modelDurationMs,
          toolDurationMs: record.metrics.toolDurationMs,
          otherDurationMs: record.metrics.otherDurationMs,
        })),
    0,
  );
  const regularDurationSeconds = records.reduce(
    (total, record) =>
      total +
      (record.metrics.regularTps > 0 ? record.metrics.outputTokens / record.metrics.regularTps : 0),
    0,
  );
  const hasRealTiming =
    records.length > 0 &&
    records.every(
      (record) =>
        record.metrics.modelDurationMs !== undefined && record.metrics.toolDurationMs !== undefined,
    );
  return {
    outputTokens,
    durationMs: records.reduce((total, record) => total + record.metrics.durationMs, 0),
    ...(hasRealTiming
      ? {
          modelDurationMs: records.reduce(
            (total, record) => total + (record.metrics.modelDurationMs ?? 0),
            0,
          ),
          toolDurationMs: records.reduce(
            (total, record) => total + (record.metrics.toolDurationMs ?? 0),
            0,
          ),
          otherDurationMs: records.reduce(
            (total, record) =>
              total +
              (record.metrics.otherDurationMs ??
                Math.max(
                  0,
                  record.metrics.durationMs -
                    (record.metrics.modelDurationMs ?? 0) -
                    (record.metrics.toolDurationMs ?? 0),
                )),
            0,
          ),
        }
      : {}),
    savedDurationMs,
    regularTps:
      regularDurationSeconds > 0 ? Number((outputTokens / regularDurationSeconds).toFixed(3)) : 0,
    highspeedTps,
  };
}
