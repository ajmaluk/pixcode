import type {
  CodingPlanResetStatusSnapshot,
  CodingPlanResetType,
  UsageQuotaLimit,
} from "@pixcode/shared";

// The progress bar returns from its current occupancy to 100% animation duration, using the existing 500ms ease-out.
export const CODING_PLAN_QUOTA_RESET_PROGRESS_DURATION_MS = 500;
// The length of time the "Limit has been reset" prompt will stay after completion, and then the prompt will be automatically closed (the limit bar remains at 100%).
export const CODING_PLAN_QUOTA_RESET_DONE_DISPLAY_MS = 2_600;
// Automatic/operational resets synthesize a short "Resetting" duration on the Composer trigger, then switch to "Reset".
// There is no processing signal in the backend, so the look and feel of "Processing→Reset" is only restored once on the client side.
export const CODING_PLAN_QUOTA_RESET_AUTOMATIC_PROCESSING_MS = 1_000;
const FIVE_HOURS_MS = 5 * 60 * 60 * 1_000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1_000;

// After completion, optimistically rewrite the "next reset time" cycle: five hours for the five-hour quota, and seven days for the weekly quota.
export function resolveCodingPlanQuotaResetDurationMs(resetType: CodingPlanResetType): number {
  return resetType === "WEEK" ? WEEK_MS : FIVE_HOURS_MS;
}

// available: The server has issued an available five-hour reset opportunity.
// processing: The user has initiated manual write-off and is waiting for use + status reconciliation.
// completed: status has been returned to the server used_at; automatic/operational reset will not be processed.
export type CodingPlanQuotaResetUiStatus = "available" | "processing" | "completed";

export interface CodingPlanQuotaResetUiEntry {
  status: CodingPlanQuotaResetUiStatus;
  /** Number of remaining reset opportunities; completed carries the remaining valid opportunities for the same status snapshot, and processing retains the snapshot before clicking. */
  opportunityCount: number;
  /** The expiration time of the earliest reset opportunity; null if there are no remaining opportunities. */
  opportunityExpiresAt: number | null;
  /** Local manual write-off start time; automatic/operational reset to null. */
  startedAt: number | null;
  /** Server latest_{five_hour,week}_reset_history.used_at. */
  completedAt: number | null;
  /** The time when the client first observed the current completedAt, only used for short prompts and animations. */
  observedAt: number | null;
  /** Entitlement allows the quota to be temporarily covered to 100% before the refresh is successful. */
  quotaOverridePending: boolean;
  nextResetAt: number | null;
  /** An idempotent key that must be reused for the same failed retry; cleared after successful reconciliation. */
  idempotencyKey: string | null;
  error: string | null;
}

export interface CodingPlanQuotaResetCelebrationState {
  sourceKey: string | null;
  /** This used_at has been cast from the trigger; the same completion must not be replayed on repeated renders/polls. */
  celebratedCompletedAt: number | null;
}

/** The five-hour and weekly quotas have independent reset states under the same source. */
export interface CodingPlanQuotaResetUiEntries {
  fiveHour: CodingPlanQuotaResetUiEntry | null;
  week: CodingPlanQuotaResetUiEntry | null;
}

/** The five hours/weeks share the same reset state machine, and are only distinguished by type when reading opportunity/history fields. */
export const CODING_PLAN_QUOTA_RESET_TYPES = [
  "FIVE_HOUR",
  "WEEK",
] as const satisfies readonly CodingPlanResetType[];

export function advanceCodingPlanQuotaResetCelebration(
  previous: CodingPlanQuotaResetCelebrationState | null,
  input: {
    sourceKey: string | null;
    completedAt: number | null;
    /** Short prompt window for automatic/operation completion (startedAt is empty); manual reset is triggered by the button itself, and the trigger does not participate. */
    automaticCompletion: boolean;
  },
): {
  state: CodingPlanQuotaResetCelebrationState;
  shouldCelebrate: boolean;
} {
  // Manual write-off will also go through processing, and "seen processing" can no longer be used as a basis for triggers.
  // Otherwise, manual reset will superimpose the button and trigger animations. The trigger only recognizes the new used_at that is autocompleted,
  // Clear the track when switching sources to avoid repeating flowers or missing automatic reset animations between Team/personal packages.
  const sourceChanged = previous?.sourceKey !== input.sourceKey;
  const celebratedCompletedAt = sourceChanged ? null : (previous?.celebratedCompletedAt ?? null);
  const shouldCelebrate = Boolean(
    input.sourceKey &&
    input.automaticCompletion &&
    input.completedAt !== null &&
    input.completedAt !== celebratedCompletedAt,
  );

  return {
    state: {
      sourceKey: input.sourceKey,
      celebratedCompletedAt: shouldCelebrate ? input.completedAt : celebratedCompletedAt,
    },
    shouldCelebrate,
  };
}

function createAvailableEntry(
  opportunityCount: number,
  opportunityExpiresAt: number,
  idempotencyKey: string | null,
): CodingPlanQuotaResetUiEntry {
  return {
    status: "available",
    opportunityCount,
    opportunityExpiresAt,
    startedAt: null,
    completedAt: null,
    observedAt: null,
    quotaOverridePending: false,
    nextResetAt: null,
    idempotencyKey,
    error: null,
  };
}

function createCompletedEntry(
  previous: CodingPlanQuotaResetUiEntry | null,
  completedAt: number,
  observedAt: number,
  manualStartedAt: number | null,
  nextResetMs: number,
  remainingOpportunities: ReadonlyArray<{ expireAt: number }>,
): CodingPlanQuotaResetUiEntry {
  const isSameCompletion = previous?.status === "completed" && previous.completedAt === completedAt;
  return {
    status: "completed",
    // Bugfix: The completion state once cleared the number of opportunities/expiry to zero. When you hold multiple cards of the same type, the remaining cards after canceling one will have to wait.
    // The next time status returns to available, it will be restored: during the pop-up line, the empty expiration will be rendered as "expires in 0 minutes and 0 seconds".
    // Clicking again is silently ignored by reset(), and the pop-up box can only be reopened to trigger immediate correction. Completion and opportunity balance are the same
    // status Two orthogonal dimensions of the snapshot, where the remaining valid opportunities are faithfully retained (the caller has been sorted by expiry in ascending order),
    // Whether it can be written off again is determined by hasUsableCodingPlanQuotaResetOpportunity.
    opportunityCount: remainingOpportunities.length,
    opportunityExpiresAt: remainingOpportunities[0]?.expireAt ?? null,
    // Bugfix: Manual click and completion history may be observed by different portals. Only relies on the processing of the current source
    // This will cause Composer to misjudge the manual reset initiated on the settings page as an automatic reset, and display the Tooltip and fireworks repeatedly.
    // When the same completion history is reconciled repeatedly, the original classification must be retained and cannot be degraded to automatic completion in the next poll.
    startedAt: isSameCompletion
      ? previous.startedAt
      : previous?.status === "processing"
        ? previous.startedAt
        : manualStartedAt,
    completedAt,
    // Automatic/operational resets may not be discovered by polling until up to 60 seconds after used_at.
    // Short reminders must be counted from the time of first observation; repeated polling of the same used_at cannot be renewed.
    observedAt: isSameCompletion ? (previous.observedAt ?? observedAt) : observedAt,
    quotaOverridePending: isSameCompletion ? previous.quotaOverridePending : true,
    nextResetAt: completedAt + nextResetMs,
    idempotencyKey: null,
    error: null,
  };
}

/**
 * Apply server-side status to shared UI status within the window.
 *
 * Old history and has_unread_history=false cannot be completed on first mount,
 * Otherwise, the client will overwrite the historical reset error a few hours ago to the current 100% remaining balance.
 *
 * resetType determines whether to read five-hour or weekly opportunities/history. has_unread_history is two kinds of reset
 * A single cursor shared by types, so only the one with the latest used_at "owns" this unread mark: otherwise once
 * The weekly reset will misjudge the expired five-hour history as just completed, and vice versa.
 */
export function applyCodingPlanQuotaResetStatus(
  previous: CodingPlanQuotaResetUiEntry | null,
  status: CodingPlanResetStatusSnapshot,
  now: number,
  manualStartedAt: number | null = null,
  resetType: CodingPlanResetType = "FIVE_HOUR",
): CodingPlanQuotaResetUiEntry | null {
  const availableResets =
    resetType === "WEEK" ? status.availableWeekResets : status.availableFiveHourResets;
  const latestUsedAt =
    (resetType === "WEEK"
      ? status.latestWeekResetHistory?.usedAt
      : status.latestFiveHourResetHistory?.usedAt) ?? null;
  const otherUsedAt =
    (resetType === "WEEK"
      ? status.latestFiveHourResetHistory?.usedAt
      : status.latestWeekResetHistory?.usedAt) ?? null;
  // Shared has_unread_history only belongs to the latest category of used_at; when equal, it belongs to the current type.
  // It is guaranteed that at least one type can enter the completion state when there is new history, and two types will not be preempted at the same time.
  const ownsUnread =
    status.hasUnreadHistory &&
    latestUsedAt !== null &&
    (otherUsedAt === null || latestUsedAt >= otherUsedAt);
  const validOpportunities = availableResets
    .filter((item) => Number.isFinite(item.expireAt) && item.expireAt > now)
    .sort((left, right) => left.expireAt - right.expireAt);
  // Sticky completion status and shared manual track attribution of the same used_at only take effect when there are "no new opportunities".
  // The backend may issue opportunities again during the same reset cycle (used_at remains unchanged); if the completion status continues to take priority, new opportunities
  // It will be permanently swallowed by the UI, and the user must log in again (clear the window memory state) to see the entrance. When a valid opportunity arrives, it is deemed
  // Enter a new cycle and return to AVAILABLE. ownsUnread (newly discovered unread completion) is not affected: completion prompt
  // The balance correction is broadcast first, and then gives way in the next round after history/read; processing reconciliation is also not affected: opportunity
  // Manual /use confirmation loop must still see completed when balance >0.
  const hasValidOpportunity = validOpportunities.length > 0;
  // Bugfix: processing once confirmed success with "used_at is not empty". When written off again from COMPLETED (remaining N pieces),
  // The baseline before clicking is the previous used_at; after /use, the status reading lags behind (it is still the previous used_at, unread is also possible
  // (Uncleared) will be regarded as the second success: the pop-up box will play back successfully in advance, the balance will still show the old value, and the shared track will stop at
  // completedAt=null, the next click is silently blocked by cross-entry anti-double verification. processing only recognizes the manual trajectory given
  // manualStartedAt (hook only returns when used_at is different from the baseline before clicking), and continues to wait after reading the baseline.
  // No new used_at was found after 4 reconciliations. It was recovered from hook failure.
  const shouldComplete = Boolean(
    latestUsedAt !== null &&
    (previous?.status === "processing"
      ? manualStartedAt !== null
      : ownsUnread ||
        ((manualStartedAt !== null ||
          (previous?.status === "completed" && previous.completedAt === latestUsedAt)) &&
          !hasValidOpportunity)),
  );
  if (shouldComplete && latestUsedAt !== null) {
    return createCompletedEntry(
      previous,
      latestUsedAt,
      now,
      manualStartedAt,
      resolveCodingPlanQuotaResetDurationMs(resetType),
      validOpportunities,
    );
  }

  // Status polling during manual use may still read the pre-consumption snapshot (used_at is empty or is still the pre-click baseline). Keep at this time
  // processing, only the new used_at that is different from the baseline can be confirmed successfully, and cannot be rolled back to clickable again by the old opportunity.
  if (previous?.status === "processing") {
    return previous;
  }

  const earliest = validOpportunities[0];
  if (earliest) {
    return createAvailableEntry(
      validOpportunities.length,
      earliest.expireAt,
      previous?.status === "available" ? previous.idempotencyKey : null,
    );
  }

  return null;
}

/**
 * The only determination of "whether it can still be written off" is: non-processing, number of sheets > 0, and the earliest opportunity to expire is later than now.
 * The same applies to available and completed with remaining opportunities; logo, title next to "reset", pop-up line and
 * The release of reset() will be based on this, and will no longer be judged by status === "available".
 */
export function hasUsableCodingPlanQuotaResetOpportunity(
  entry: CodingPlanQuotaResetUiEntry | null,
  now: number,
): boolean {
  return Boolean(
    entry &&
    entry.status !== "processing" &&
    entry.opportunityCount > 0 &&
    entry.opportunityExpiresAt !== null &&
    entry.opportunityExpiresAt > now,
  );
}

/**
 * The completion time of the operation next to the quota title: returns null if there is still a chance to be written off (you can click "Reset" to open the pop-up box),
 * Otherwise return completedAt (completed displays "reset").
 * Bugfix: After completed carries the remaining opportunities, if entry.completedAt is still passed directly, the title will be displayed if there is a jam of the same type.
 * "Reset" will also be displayed, and the user cannot open the pop-up box again from the title to write off the remaining cards.
 */
export function resolveCodingPlanQuotaResetActionCompletedAt(controller: {
  entry: CodingPlanQuotaResetUiEntry | null;
  opportunityVisible: boolean;
}): number | null {
  return controller.opportunityVisible ? null : (controller.entry?.completedAt ?? null);
}

export function startCodingPlanQuotaResetManualUse(
  entry: CodingPlanQuotaResetUiEntry | null,
  idempotencyKey: string,
  now: number,
): CodingPlanQuotaResetUiEntry | null {
  // The remaining opportunities carried by completed can also be written off directly (completed → processing); its idempotencyKey
  // It has been cleared when completed. The new key will be used below, and the previous key will not be reused.
  if (!entry || !hasUsableCodingPlanQuotaResetOpportunity(entry, now)) {
    return entry;
  }

  return {
    ...entry,
    status: "processing",
    // During processing, the opportunity snapshot before the click is retained. After failure, the idempotent key can be recovered and reused without loss.
    opportunityCount: entry.opportunityCount,
    opportunityExpiresAt: entry.opportunityExpiresAt,
    startedAt: now,
    completedAt: null,
    observedAt: null,
    quotaOverridePending: false,
    nextResetAt: null,
    idempotencyKey: entry.idempotencyKey ?? idempotencyKey,
    error: null,
  };
}

export function failCodingPlanQuotaResetManualUse(
  entry: CodingPlanQuotaResetUiEntry | null,
  error: string,
): CodingPlanQuotaResetUiEntry | null {
  if (!entry || entry.status !== "processing") {
    return entry;
  }

  return {
    ...entry,
    status: "available",
    // Failure recovery must retain the number of opportunities and expiration time before clicking, otherwise the entrance will disappear.
    // Users also cannot retry the same write-off using the original idempotent key.
    opportunityCount: entry.opportunityCount,
    opportunityExpiresAt: entry.opportunityExpiresAt,
    startedAt: null,
    completedAt: null,
    observedAt: null,
    quotaOverridePending: false,
    nextResetAt: null,
    error,
  };
}

export function resolveCodingPlanQuotaResetRemainingPercentage(
  remainingPercentage: number | null,
  entry: CodingPlanQuotaResetUiEntry | null,
): number | null {
  return entry?.status === "completed" && entry.quotaOverridePending ? 100 : remainingPercentage;
}

/**
 * Combined five-hour and weekly quota opportunity logo display: one gift logo, times accumulated,
 * The countdown will take the earliest expiry level among the visible opportunities; after a certain level expires/is hidden, it will automatically fall back to the remaining levels.
 * Only affects logo display, reset buttons remain independent by type.
 */
export function mergeCodingPlanQuotaResetOpportunityBadges(
  items: ReadonlyArray<{
    count: number;
    expiresAt: number | null;
    visible: boolean;
  }>,
): { count: number; expiresAt: number | null; visible: boolean } {
  const visibleItems = items.filter((item) => item.visible && item.count > 0);
  return {
    count: visibleItems.reduce((sum, item) => sum + item.count, 0),
    expiresAt:
      visibleItems
        .map((item) => item.expiresAt)
        .filter((value): value is number => value !== null)
        .sort((left, right) => left - right)[0] ?? null,
    visible: visibleItems.length > 0,
  };
}

export function completeCodingPlanQuotaResetEntitlementRefresh(
  entry: CodingPlanQuotaResetUiEntry | null,
  completedAt: number,
): CodingPlanQuotaResetUiEntry | null {
  if (
    entry?.status !== "completed" ||
    entry.completedAt !== completedAt ||
    !entry.quotaOverridePending
  ) {
    return entry;
  }
  return { ...entry, quotaOverridePending: false };
}

export function resolveCodingPlanQuotaResetLimit(
  limit: UsageQuotaLimit | null | undefined,
  entry: CodingPlanQuotaResetUiEntry | null,
): UsageQuotaLimit | null {
  if (!limit) {
    return null;
  }
  if (entry?.status !== "completed") {
    return limit;
  }
  if (!entry.quotaOverridePending) {
    // After the reset, the quota pool has no active window (the new window will start from the next prompt), and the real value will be refreshed.
    // The quota may be missing nextResetTime. The entitlement refresh is almost the same tick as the completion, and the optimistic rewrite only survives for a few hundred
    // milliseconds, the "reset time" will flash and then disappear. During the completion state, continue to use completedAt + cycle to show the details;
    // Once the server gives the real window (the user has sent a new message), it immediately gives way. The percentage will no longer be overwritten and will be subject to refresh.
    return limit.nextResetTime == null && entry.nextResetAt !== null
      ? { ...limit, nextResetTime: entry.nextResetAt }
      : limit;
  }

  return {
    ...limit,
    // The percentage of the quota interface indicates the used proportion; the UI completion state coverage is 0% used, that is, 100% remaining.
    percentage: 0,
    nextResetTime: entry.nextResetAt ?? limit.nextResetTime,
  };
}

// available is carried by the gift logo + "Reset" button, so the toolbar Tooltip is not opened.
// Manual reset is already displayed by the button itself loading and plays fireworks after success; if displayed again here
// processing/completed Tooltip, will form repeated feedback. Only automatic/operational completions (startedAt is empty) retain short prompts.
export function resolveCodingPlanQuotaResetStatusVisible(
  entry: CodingPlanQuotaResetUiEntry | null,
  now: number,
  doneDisplayMs: number = CODING_PLAN_QUOTA_RESET_DONE_DISPLAY_MS,
): boolean {
  if (entry?.status !== "completed" || entry.startedAt !== null || entry.observedAt === null) {
    return false;
  }
  return now - entry.observedAt < doneDisplayMs;
}

// Composition phase for automatic/operational reset prompts on Composer triggers:
// - Processing: "Resetting" is displayed about 1 second after the first observation, restoring the look and feel of server-side processing (no processing signal in the backend).
// - completed: It is then switched to "reset" and remains until the user hovers the trigger to view the balance panel and is closed by the component.
// Returns null if dismissed=true (discarded by hover) or not automatically completed (manually startedAt is not empty / not completed / not observed).
export type CodingPlanQuotaResetAutomaticPhase = "processing" | "completed";

export function resolveCodingPlanQuotaResetAutomaticPhase(
  entry: CodingPlanQuotaResetUiEntry | null,
  now: number,
  dismissed: boolean,
  processingMs: number = CODING_PLAN_QUOTA_RESET_AUTOMATIC_PROCESSING_MS,
): CodingPlanQuotaResetAutomaticPhase | null {
  if (dismissed) {
    return null;
  }
  if (entry?.status !== "completed" || entry.startedAt !== null || entry.observedAt === null) {
    return null;
  }
  return now - entry.observedAt < processingMs ? "processing" : "completed";
}

/**
 * Clear expired reseeding arm: used_at of armed is no longer the currently active autocomplete
 * arm must be cleared when (observedAt is nulled by cross-window suppression, or replaced by an updated used_at),
 * Otherwise, when other windows hover the panel, the flowers will still be broadcast from the "reset" position, which violates "multi-window only broadcast once".
 */
export function pruneCodingPlanQuotaResetConfettiArms(
  arms: Record<CodingPlanResetType, number | null>,
  automaticCompletedAtByType: Record<CodingPlanResetType, number | null>,
): Record<CodingPlanResetType, number | null> {
  let changed = false;
  const next = { ...arms };
  for (const resetType of CODING_PLAN_QUOTA_RESET_TYPES) {
    const armed = next[resetType];
    if (armed !== null && automaticCompletedAtByType[resetType] !== armed) {
      next[resetType] = null;
      changed = true;
    }
  }
  return changed ? next : arms;
}
