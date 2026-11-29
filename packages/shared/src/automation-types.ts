import type { PixCodeTaskMode } from "./pixcode-task-types-core.js";
import type { PixCodeAutomationBotDeliveryTarget } from "./bots.js";
import type { ModelSelection } from "./model-selection.js";

// ---- Automation Domain Types ----
// automation / automation_runs are stored in tasks-index.sqlite.
// These are camelCase domain types shared across services / cli / desktop / ui; sqlite columns are snake_case.

/** Maximum number of automation definitions allowed in a single local task index; all lifecycle states count. */
export const AUTOMATION_CREATE_LIMIT = 20;
export const AUTOMATION_CREATE_LIMIT_ERROR_CODE = "AUTOMATION_CREATE_LIMIT_REACHED";

export function isAutomationCreateLimitError(error: unknown): boolean {
  const message = typeof error === "string" ? error : error instanceof Error ? error.message : "";
  return message.includes(AUTOMATION_CREATE_LIMIT_ERROR_CODE);
}

/** Lifecycle of the entire automation. */
export type PixCodeAutomationLifecycleStatus = "active" | "completed" | "failed" | "paused";

/** Dispatch state of the current round of a single automation (for UI/diagnostics). */
export type PixCodeAutomationDispatchStatus =
  | "idle"
  | "claimed"
  | "dispatched"
  | "failed_to_dispatch";

/** Workspace location; currently always local, with remote reserved. */
export type PixCodeAutomationLocationKind = "local" | "remote";

/** Trigger source: scheduled or manual run now. */
export type PixCodeAutomationTrigger = "schedule" | "manual";

/** Custom recurrence rule; cronExpr is kept for compatibility display, while scheduling treats this field as authoritative. */
export interface PixCodeAutomationScheduleRule {
  unit: "minute" | "hourly" | "daily" | "weekly" | "monthly" | "yearly";
  interval: number;
  hour: number;
  minute: number;
  anchorAt: number;
  weekdays?: number[];
  monthDays?: number[];
  /** For yearly: 1-12 human month numbers. Defaults to anchorAt's month (backward compatible with legacy records). */
  months?: number[];
  monthlyMode?: "date" | "weekday";
}

/**
 * Unit enum for session-side long-interval recurrence carrier. Matches scheduleRule.unit,
 * but the carrier is a constrained input (models cannot write full scheduleRule directly)
 * and is normalized by the service layer into the authoritative scheduleRule.
 */
export type PixCodeAutomationIntervalUnit = PixCodeAutomationScheduleRule["unit"];

/** Dispatch result of a single run (scheduler-authoritative, drives retries). skipped = missed trigger window. */
export type PixCodeAutomationRunDispatchStatus =
  | "claimed"
  | "dispatched"
  | "failed_to_dispatch"
  | "skipped";

/** Execution outcome after a single run spawns a session (written back by session runtime, display only). */
export type PixCodeAutomationRunOutcome = "running" | "succeeded" | "failed" | "stopped";

/** An automation definition plus scheduling state. */
export interface PixCodeAutomation {
  projectId?: string | null;
  hostId?: string;
  /** Fixed at definition creation time; does not track subsequent edits to virtual project roots. */
  additionalDirectories?: string[];
  automationId: string;
  title: string;
  /** 5-field cron expression in local timezone. */
  cronExpr: string;
  prompt: string;
  /** When absent, the Select stage continues following Workspace preference; when present, pins structured model intent. */
  modelSelection?: ModelSelection;
  /** Permission mode; passed through to createTask on dispatch, defaulting to workspace default. */
  mode?: PixCodeTaskMode;
  /** workspaceIdentity?.trim() || workspacePath */
  workspaceKey: string;
  workspacePath: string;
  workspaceIdentity?: string;
  /** Session-created cron binds to the current task; subsequent triggers deliver back to that task without creating new sessions. */
  targetTaskId?: string;
  locationKind: PixCodeAutomationLocationKind;
  /** true = infinite recurrence; false = finite runs (paired with maxRuns). */
  recurring: boolean;
  maxRuns?: number;
  /** Cutoff timestamp for custom recurrence (end of selected local date, in ms). */
  endAt?: number;
  scheduleRule?: PixCodeAutomationScheduleRule;
  /** Whether a session-originated read-only schedule was explicitly deleted and reset by the user on the management page. */
  scheduleEditedByUser?: boolean;
  runCount: number;
  enabled: boolean;
  lifecycleStatus: PixCodeAutomationLifecycleStatus;
  nextRunAt?: number;
  lastRunAt?: number;
  dispatchStatus: PixCodeAutomationDispatchStatus;
  dispatchAttempts: number;
  retryAt?: number;
  lastError?: string;
  createdAt: number;
  updatedAt: number;
}

/** Parsed result of parseAutomationRunId; scheduledAt is present only for schedule triggers. */
export interface PixCodeAutomationRunIdParts {
  automationId: string;
  trigger: PixCodeAutomationTrigger;
  /** Theoretical trigger timestamp embedded in runId (Unix ms). */
  scheduledAt?: number;
}

/**
 * Single parser entrypoint for the runId contract (see PixCodeAutomationRun.runId);
 * desktop host/scheduler and CLI telemetry must not guess formats separately.
 * Any input not matching the two declared formats returns null.
 */
export function parseAutomationRunId(runId: string): PixCodeAutomationRunIdParts | null {
  const separatorIndex = runId.indexOf(":");
  if (separatorIndex <= 0) return null;
  const automationId = runId.slice(0, separatorIndex);
  const rest = runId.slice(separatorIndex + 1);
  if (rest.startsWith("manual:")) {
    return rest.length > "manual:".length ? { automationId, trigger: "manual" } : null;
  }
  const scheduledAt = Number(rest);
  if (!Number.isSafeInteger(scheduledAt) || scheduledAt <= 0) return null;
  return { automationId, trigger: "schedule", scheduledAt };
}

/** Run history / idempotency ledger for a single trigger. */
export interface PixCodeAutomationRun {
  /** automationId:scheduledAt / automationId:manual:uuid */
  runId: string;
  automationId: string;
  workspaceKey: string;
  scheduledAt?: number;
  trigger: PixCodeAutomationTrigger;
  /** Fixed after Select becomes Submission; dispatch retries for the same run must not re-read Workspace preference. */
  modelSelection?: ModelSelection;
  dispatchStatus: PixCodeAutomationRunDispatchStatus;
  outcome?: PixCodeAutomationRunOutcome;
  /** Backfilled after dispatched succeeds for history navigation. */
  sessionId?: string;
  error?: string;
  attempts: number;
  createdAt: number;
  updatedAt: number;
}

/** Parameters for creating an automation (workspace is injected by caller from session context). */
export interface PixCodeAutomationCreateParams {
  projectId?: string | null;
  hostId?: string;
  /** Fixed at definition creation time; does not track subsequent edits to virtual project roots. */
  additionalDirectories?: string[];
  title: string;
  cronExpr: string;
  /** Creation-time only: converted to cronExpr by the service layer using real current time, never persisted to DB. */
  relativeDelayMinutes?: number;
  prompt: string;
  modelSelection?: ModelSelection;
  mode?: PixCodeTaskMode;
  workspacePath: string;
  workspaceIdentity?: string;
  /** Injected by runtime when created inside a session; not controllable by the model. */
  targetTaskId?: string;
  /** Injected by Host when created in a Bot session; used only by scheduler for terminal pushback, excluded from UI view models. */
  botDeliveryTarget?: PixCodeAutomationBotDeliveryTarget;
  recurring: boolean;
  maxRuns?: number;
  endAt?: number;
  scheduleRule?: PixCodeAutomationScheduleRule;
  /**
   * Session-side custom recurrence carrier. Submit `intervalUnit + interval` in pairs for every N minutes/hours/days/weeks/months/years;
   * the service layer normalizes the real interval into authoritative `scheduleRule`, while `cronExpr` is only for valid compatible display.
   * Mutually exclusive with `scheduleRule` and `relativeDelayMinutes`. `undefined` = carrier not used.
   */
  intervalUnit?: PixCodeAutomationIntervalUnit;
  /** Integer interval from 1 to 200; must be paired with intervalUnit. */
  interval?: number;
}

/** Mutable fields when editing an automation. */
export interface PixCodeAutomationUpdateParams {
  title?: string;
  cronExpr?: string;
  prompt?: string;
  /** undefined = unchanged; null = clear and fall back to Workspace preference. */
  modelSelection?: ModelSelection | null;
  /** undefined = unchanged; null = clear and fall back to workspace default permission mode. */
  mode?: PixCodeTaskMode | null;
  recurring?: boolean;
  /** undefined = usually unchanged; when recurring=true the domain layer clears any old limit automatically; explicit null requires recurring=true. */
  maxRuns?: number | null;
  /** undefined = unchanged; null = never end. */
  endAt?: number | null;
  /** undefined = unchanged; null = revert to plain cron. */
  scheduleRule?: PixCodeAutomationScheduleRule | null;
  /**
   * Session-side custom recurrence carrier (same as create). Submit `intervalUnit + interval` in pairs;
   * service layer normalizes into authoritative `scheduleRule` (resetting `anchorAt` to update time). `undefined` = unchanged.
   */
  intervalUnit?: PixCodeAutomationIntervalUnit;
  /** Integer interval from 1 to 200; must be paired with intervalUnit. */
  interval?: number;
  /** Written by the management page only when the user actually edits the schedule; undefined = preserve existing source state. */
  scheduleEditedByUser?: boolean;
}

/** Execution directories resolved by Host when creating a definition; dispatch reads this snapshot only without re-resolving project roots. */
export interface ProjectExecutionSnapshot {
  projectId: string | null;
  hostId: string;
  workspacePath: string;
  workspaceIdentity?: string;
  additionalDirectories: string[];
}
