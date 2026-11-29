import type { AccountProviderUnavailableReason } from "@pixcode/shared/account-provider-state";

/**
 * Account unavailability reasons — answers only "why is it unavailable?".
 *
 * After provider-refactor, UI only sees availability=unavailable + entitled=false,
 * which flattens "not logged in", "disconnected", "credential fetch/validation failed",
 * and "server explicitly lacks plan entitlement" into one state, causing a logged-in
 * user without a plan to be shown as "disconnected". The reason must accompany State
 * so the UI does not need a secondary request to guess (unavailable providers do not
 * initiate entitlement queries).
 */
export type { AccountProviderUnavailableReason } from "@pixcode/shared/account-provider-state";

/**
 * Real-time account fact, not a config overlay and not written to user settings.
 * `current` indicates matching the current account access context: Start may be true
 * alongside the current paid plan; Off-Peak is undefined.
 */
export interface AccountProviderState {
  readonly availability: "available" | "pending" | "unavailable" | "unknown";
  readonly entitled: boolean;
  /** Meaningful only when availability === "unavailable"; unknown means the reason cannot be determined this round. */
  readonly unavailableReason?: AccountProviderUnavailableReason;
  readonly current?: boolean;
  /** Account/connection identity for the same snapshot, used only to isolate state changes; never persisted or containing credentials. */
  readonly connectionKey?: string;
  /** Unix seconds; matches the unit of billing effective_at. */
  readonly effectiveAt?: number;
}

export type AccountProviderStates = Readonly<Record<string, AccountProviderState>>;
