/**
 * Observe the value/time formatting of workflow tool cards (shared by GetWorkflowRun and ListWorkflowRuns).
 * Pure function, no i18n dependency: numbers and time go to Intl default locale, only copywriting goes to message table.
 */

export function formatWorkflowTokenCount(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  if (Math.abs(value) < 1_000) return String(Math.round(value));
  if (Math.abs(value) < 1_000_000) {
    return `${trimTrailingZero((value / 1_000).toFixed(1))}k`;
  }
  return `${trimTrailingZero((value / 1_000_000).toFixed(1))}M`;
}

function trimTrailingZero(value: string): string {
  return value.endsWith(".0") ? value.slice(0, -2) : value;
}

// Format according to the interface language; reuse the formatter in the same language (previously, the system language was fixed).
const SHORT_TIMESTAMP_OPTIONS: Intl.DateTimeFormatOptions = {
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
};
const shortTimestampFormats = new Map<string, Intl.DateTimeFormat>();

export function formatWorkflowTimestamp(epochMs: number, locale?: string): string {
  const key = locale ?? "";
  let format = shortTimestampFormats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, SHORT_TIMESTAMP_OPTIONS);
    shortTimestampFormats.set(key, format);
  }
  if (!Number.isFinite(epochMs)) return String(epochMs);
  return format.format(new Date(epochMs));
}

const DURATION_MS = {
  second: 1_000,
  minute: 60_000,
  hour: 3_600_000,
  day: 86_400_000,
} as const;

function padTwo(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * `40s` / `5m 10s` / `2h 15m` / `3d 2h`: How to write the duration and age of each period in the situation section.
 *
 * `formatWorkflowRunDuration` deliberately related to the GetWorkflowRun model
 * (apps/pixcode-cli/packages/core/src/tool/handlers/workflow-run-introspection.ts) The same paragraph verbatim:
 * For the same number in the same snapshot, what the model reads and what is drawn on the card cannot be different.
 */
export function formatWorkflowDuration(ms: number): string {
  const total = Number.isFinite(ms) && ms > 0 ? ms : 0;
  if (total < DURATION_MS.minute) return `${Math.floor(total / DURATION_MS.second)}s`;
  if (total < DURATION_MS.hour) {
    const minutes = Math.floor(total / DURATION_MS.minute);
    return `${minutes}m ${padTwo(Math.floor((total % DURATION_MS.minute) / DURATION_MS.second))}s`;
  }
  if (total < DURATION_MS.day) {
    const hours = Math.floor(total / DURATION_MS.hour);
    return `${hours}h ${padTwo(Math.floor((total % DURATION_MS.hour) / DURATION_MS.minute))}m`;
  }
  const days = Math.floor(total / DURATION_MS.day);
  return `${days}d ${Math.floor((total % DURATION_MS.day) / DURATION_MS.hour)}h`;
}

/**
 * The naked duration of "how long ago" ("before" in the copy is spelled out by message).
 *
 * The benchmark is the snapshot time `generatedAt`, **not** `Date.now()`: when a transcript three days ago is reopened,
 * The age on the card should still be the same age at that time, otherwise the same card will drift every time it is re-rendered. Go back without a baseline or that moment
 * `undefined`——Readers should omit the age in the entire paragraph accordingly, and never replace an unknown thing with 0 or "unknown".
 */
export function formatWorkflowAge(
  generatedAt: number | undefined,
  at: number | undefined,
): string | undefined {
  if (generatedAt === undefined || at === undefined) return undefined;
  if (!Number.isFinite(generatedAt) || !Number.isFinite(at)) return undefined;
  return formatWorkflowDuration(generatedAt - at);
}
