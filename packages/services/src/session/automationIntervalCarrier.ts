import type {
  PixCodeAutomationIntervalUnit,
  PixCodeAutomationScheduleRule,
  PixCodeAutomationUpdateParams,
} from "@pixcode/shared";

/** Customize the controlled upper limit of duplicate carriers on the session side; do not tighten the upper limit of the management page history scheduleRule. */
const MAX_SESSION_AUTOMATION_INTERVAL = 200;

/** The session-side custom repeated carrier pairing, range or mutual exclusion verification failed. */
export class InvalidAutomationIntervalCarrierError extends Error {
  constructor(message: string) {
    super(`Invalid custom recurrence arguments: ${message}`);
    this.name = "InvalidAutomationIntervalCarrierError";
  }
}

/**
 * Validation session interval carrier shared by cron tools and UI.
 *
 * intervalUnit + interval is a controlled input, and the service layer must verify it again to avoid bypassing old clients or internal calls.
 * The interval beyond the UI semantics is written after the contract/protocol. `scheduleRule: null` is an explicit clear of update
 * Semantics cannot be mixed with carrier, otherwise it will not be possible to determine whether to create a new rule or clear a rule.
 */
export function assertValidAutomationIntervalCarrier(input: {
  intervalUnit?: PixCodeAutomationIntervalUnit;
  interval?: number;
  scheduleRule?: PixCodeAutomationScheduleRule | null;
  relativeDelayMinutes?: number;
  recurring?: boolean;
  maxRuns?: number | null;
}): void {
  const { intervalUnit, interval, scheduleRule, relativeDelayMinutes, recurring, maxRuns } = input;
  if ((intervalUnit === undefined) !== (interval === undefined)) {
    throw new InvalidAutomationIntervalCarrierError(
      "intervalUnit and interval must be submitted together or omitted together",
    );
  }
  if (
    interval !== undefined &&
    (!Number.isInteger(interval) || interval < 1 || interval > MAX_SESSION_AUTOMATION_INTERVAL)
  ) {
    throw new InvalidAutomationIntervalCarrierError(
      "interval must be an integer between 1 and 200",
    );
  }
  if (intervalUnit !== undefined && relativeDelayMinutes !== undefined) {
    throw new InvalidAutomationIntervalCarrierError(
      "intervalUnit is a recurrence carrier and cannot be combined with one-shot relativeDelayMinutes",
    );
  }
  if (intervalUnit !== undefined && scheduleRule !== undefined) {
    throw new InvalidAutomationIntervalCarrierError(
      "intervalUnit carrier cannot be combined with a direct scheduleRule",
    );
  }
  // The true semantics of carrier is an infinite loop; if recurring=false or maxRuns is enabled, the repository will
  // Ending as a one-time/limited task after first dispatch, leaving scheduleRule with conflicting data in lifecycle mode.
  if (intervalUnit !== undefined && recurring === false) {
    throw new InvalidAutomationIntervalCarrierError("intervalUnit carrier requires recurring=true");
  }
  if (intervalUnit !== undefined && typeof maxRuns === "number") {
    throw new InvalidAutomationIntervalCarrierError(
      "intervalUnit carrier cannot be combined with a finite maxRuns",
    );
  }
}

/** Carrier updates must atomically switch infinite loops to avoid scheduleRule being disconnected from the life cycle mode. */
export function forceIntervalCarrierRecurring(
  params: PixCodeAutomationUpdateParams,
): PixCodeAutomationUpdateParams {
  return { ...params, recurring: true, maxRuns: null };
}
