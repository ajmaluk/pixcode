// transcript → Hydration merge of memory records into pure logic. Detached from highspeedTurnStore: store only does state owner
// With query, the merge caliber converges here, making it easy to understand and test separately. This module does not touch the store state, and all reads pass.
// context injection, so it does not form a runtime circular dependency with the store (only type imports that are erased at compile time are retained).
import type { HighspeedMessageMeta } from "@pixcode/shared";
import type {
  HighspeedTranscriptRow,
  HighspeedTurnMetrics,
  HighspeedTurnRecord,
} from "@/highspeed/highspeedTurnStore.js";

const METRIC_KEYS = [
  "outputTokens",
  "durationMs",
  "modelDurationMs",
  "toolDurationMs",
  "otherDurationMs",
  "regularTps",
  "highspeedTps",
  "savedDurationMs",
] as const satisfies readonly (keyof HighspeedTurnMetrics)[];

/** Hydrate the results of a batch of transcript rows; store only sends notification once after applying them in sequence. */
export interface HighspeedHydrationPlan {
  /** Records that need to be added to the library are in transcript order; `existed` distinguishes between replacing existing records and new registration. */
  records: Array<{ record: HighspeedTurnRecord; existed: boolean }>;
  /** Card-level TPS that needs to be written. */
  cardTps: Array<[cardId: string, highspeedTps: number]>;
  /** The number of changed rows; 0 means there is no change in the entire batch, and the caller does not need to notify subscribers. */
  changedRows: number;
}

export interface HighspeedHydrationContext {
  sessionId: string;
  now: number;
  findRecord(sourceCommandId: string): HighspeedTurnRecord | null;
  getCardTps(cardId: string): number | undefined;
}

type HydratableRow = HighspeedTranscriptRow & {
  sourceCommandId: string;
  highspeed: HighspeedMessageMeta;
};

function sameMetrics(a: HighspeedTurnMetrics | undefined, b: HighspeedTurnMetrics | undefined) {
  if (!a || !b) return a === b;
  return METRIC_KEYS.every((key) => a[key] === b[key]);
}

/**
 * Bundle transcript authority meta Merge into (potentially existing) records.transcript/CLI Persistence is restored across terminals
 * Authoritative fact: completion fields overwrite runtime temporary values; completed fields are never cleared while meta is still running.
 * Return null when no fields have changed, allowing the caller to skip the notification.
 */
function mergeTranscriptRow(
  existing: HighspeedTurnRecord | null,
  sessionId: string,
  row: HydratableRow,
  now: number,
  highspeedTpsOfCard: number | undefined,
): HighspeedTurnRecord | null {
  const meta = row.highspeed;
  const base: HighspeedTurnRecord = existing ?? {
    sessionId,
    sourceCommandId: row.sourceCommandId,
    card: {
      cardId: meta.cardId,
      ...(meta.ownerKey ? { ownerKey: meta.ownerKey } : {}),
      taskId: meta.taskId,
      provider: meta.provider,
      model: meta.model,
      issuedAt: meta.issuedAt,
      expiresAt: meta.expiresAt,
      ...(meta.regularTps !== undefined ? { regularTps: meta.regularTps } : {}),
    },
    createdAt: row.createdAt,
  };
  let next = base;
  if (next.card.ownerKey !== meta.ownerKey)
    next = { ...next, card: { ...next.card, ownerKey: meta.ownerKey } };
  // The regularTps sampled when sending are persistent facts; memory records are filled in when missing.
  if (meta.regularTps !== undefined && next.card.regularTps !== meta.regularTps) {
    next = { ...next, card: { ...next.card, regularTps: meta.regularTps } };
  }
  if (meta.outputTokens !== undefined && meta.durationMs !== undefined) {
    const metrics: HighspeedTurnMetrics = {
      ...next.metrics,
      outputTokens: Math.max(0, Math.floor(meta.outputTokens)),
      durationMs: Math.max(0, meta.durationMs),
      ...(meta.modelDurationMs !== undefined
        ? { modelDurationMs: Math.max(0, meta.modelDurationMs) }
        : {}),
      ...(meta.toolDurationMs !== undefined
        ? { toolDurationMs: Math.max(0, meta.toolDurationMs) }
        : {}),
      ...(meta.otherDurationMs !== undefined
        ? { otherDurationMs: Math.max(0, meta.otherDurationMs) }
        : {}),
      regularTps: meta.regularTps ?? next.metrics?.regularTps ?? next.card.regularTps ?? 0,
    };
    if (!sameMetrics(next.metrics, metrics)) {
      next = { ...next, completedAt: next.completedAt ?? now, metrics };
    }
  }
  // Same caliber as markHighspeedTurnMetricsPersisted: savedDurationMs can only be saved if you get card-level TPS; it has been marked and will not be repeated.
  const highspeedTps = meta.highspeedTps ?? highspeedTpsOfCard;
  if (
    meta.savedDurationMs !== undefined &&
    next.metrics &&
    highspeedTps &&
    next.metricsPersistedAt === undefined
  ) {
    next = {
      ...next,
      metricsPersistedAt: now,
      metrics: {
        ...next.metrics,
        highspeedTps,
        savedDurationMs: Math.max(0, meta.savedDurationMs),
      },
    };
  }
  return existing && next === base ? null : next;
}

/**
 * Cold start recovery and cross-end matching: the renderer may not be present when it expires, and the memory store has no chance to register/close the card;
 * The remote control Renderer may also register the running row first, and then persist the completion state into transcript on the desktop.
 * userInput.highspeed in transcript is a persistent fact, merged idempotently by sourceCommandId (spec §8).
 * Bug root cause: The old implementation directly continues the existing sourceCommandId, and the late outputTokens/durationMs/
 * highspeedTps/savedDurationMs can never be absorbed, and the remote card-level TPS, time-saving and automatic sharing candidates cannot be closed.
 */
export function planHighspeedTranscriptHydration(
  rows: readonly HighspeedTranscriptRow[],
  context: HighspeedHydrationContext,
): HighspeedHydrationPlan {
  const plan: HighspeedHydrationPlan = { records: [], cardTps: [], changedRows: 0 };
  // Subsequent rows in the same batch must see the records just generated by the previous row and the card-level TPS, and the caliber is consistent with the old implementation of item-by-item storage.
  const stagedByCommandId = new Map<string, number>();
  const stagedCardTps = new Map<string, number>();
  for (const row of rows) {
    const meta = row.highspeed;
    if (!meta || !row.sourceCommandId) continue;
    const sourceCommandId = row.sourceCommandId;
    const stagedIndex = stagedByCommandId.get(sourceCommandId);
    const staged = stagedIndex === undefined ? undefined : plan.records[stagedIndex];
    const existing = staged?.record ?? context.findRecord(sourceCommandId);
    let changed = false;
    let cardTps = stagedCardTps.get(meta.cardId) ?? context.getCardTps(meta.cardId);
    // The guard has the same caliber as setHighspeedCardTps: non-positive or non-limited values ​​do not fall into the library and are not counted as changes.
    if (
      meta.highspeedTps !== undefined &&
      Number.isFinite(meta.highspeedTps) &&
      meta.highspeedTps > 0 &&
      cardTps !== meta.highspeedTps
    ) {
      stagedCardTps.set(meta.cardId, meta.highspeedTps);
      plan.cardTps.push([meta.cardId, meta.highspeedTps]);
      cardTps = meta.highspeedTps;
      changed = true;
    }
    const merged = mergeTranscriptRow(
      existing,
      context.sessionId,
      { ...row, sourceCommandId, highspeed: meta },
      context.now,
      cardTps,
    );
    if (merged) {
      if (stagedIndex !== undefined && staged) {
        plan.records[stagedIndex] = { record: merged, existed: staged.existed };
      } else {
        stagedByCommandId.set(sourceCommandId, plan.records.length);
        plan.records.push({ record: merged, existed: existing !== null });
      }
      changed = true;
    }
    if (changed) plan.changedRows += 1;
  }
  return plan;
}
