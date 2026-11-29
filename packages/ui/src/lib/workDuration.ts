/**
 * The duration of "worked for 1 minute and 42 seconds" (`chat.history.workedFor`), extracted from `ConversationTurnGroup`,
 * So that the "time" grid of the workflow completion card and the collapse label of the wheel head
 * Verbatim: The same period of time must be written in the same way in two places.
 *
 * Rules: Round seconds to the nearest integer, at least 1 second; only write non-zero values ​​in day/hour/minute/second, **maximum of two paragraphs** (`1h 3m`,
 * Do not write seconds); English/Japanese/Korean units follow the numbers, leaving a space before the Chinese and Russian units.
 */
type FormatMessage = (descriptor: { id: string }) => string;

interface WorkDurationPart {
  value: number;
  /** Localized unit word (`m` / `min`). */
  unit: string;
}

const UNIT_IDS = {
  day: "chat.history.duration.day",
  hour: "chat.history.duration.hour",
  minute: "chat.history.duration.minute",
  second: "chat.history.duration.second",
} as const;

/** Split into `[{value, unit}]` and give a place to separate numbers and units (complete the big number of the card). */
export function workDurationParts(
  durationMs: number,
  formatMessage: FormatMessage,
): WorkDurationPart[] {
  const totalSeconds = Math.max(1, Math.round(durationMs / 1000));
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  const parts: WorkDurationPart[] = [];
  if (days > 0) parts.push({ value: days, unit: formatMessage({ id: UNIT_IDS.day }) });
  if (hours > 0) parts.push({ value: hours, unit: formatMessage({ id: UNIT_IDS.hour }) });
  if (minutes > 0) parts.push({ value: minutes, unit: formatMessage({ id: UNIT_IDS.minute }) });
  if (seconds > 0 || parts.length === 0) {
    parts.push({ value: seconds, unit: formatMessage({ id: UNIT_IDS.second }) });
  }
  return parts.slice(0, 2);
}

/**
 * Leave a space between Chinese and Russian duration units and numbers; English abbreviation units and Japanese/Korean units follow the numbers.
 * Russian writes "10 с" according to the standard: other durations in the language table (countdown, thinking time, etc.) are "{seconds} с".
 * In the past, only spaces were left for Chinese characters, while "10с" and "9с" appeared on the same screen for Russian.
 */
const SPACED_DURATION_UNIT_LOCALES: ReadonlySet<string> = new Set(["zh-CN", "ru-RU"]);

export function workDurationUnitSeparator(locale: string): string {
  return SPACED_DURATION_UNIT_LOCALES.has(locale) ? " " : "";
}

export function formatWorkDuration(
  durationMs: number | undefined,
  formatMessage: FormatMessage,
  locale: string,
): string | null {
  if (durationMs === undefined) return null;
  const separator = workDurationUnitSeparator(locale);
  return workDurationParts(durationMs, formatMessage)
    .map((part) => `${part.value}${separator}${part.unit}`)
    .join(" ");
}

/** Split by seconds that have passed completely, without displaying decimals; the completion time remains in the original format. */
export function formatRunningWorkDuration(
  durationMs: number,
  formatMessage: FormatMessage,
  locale: string,
): string {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const separator = workDurationUnitSeparator(locale);
  const parts: string[] = [];
  if (hours) parts.push(`${hours}${separator}${formatMessage({ id: UNIT_IDS.hour })}`);
  if (hours || minutes)
    parts.push(`${minutes}${separator}${formatMessage({ id: UNIT_IDS.minute })}`);
  parts.push(`${seconds}${separator}${formatMessage({ id: UNIT_IDS.second })}`);
  return parts.join(" ");
}
