import type { Locale } from "@/project-sidebar/contract.js";

interface TimelineDateHeading {
  key: string;
  id: string;
  values?: { days: string };
}

// The date period is calculated according to the local calendar; a day in daylight saving time may be 23/25 hours, and the millisecond difference cannot be rounded directly.
function calendarDay(timestamp: number): number {
  const date = new Date(timestamp);
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
}

/** Only insert titles into existing sequences; paging, row collection and time sorting still belong to the list owner. */
export function timelineDateHeadings(
  timestamps: readonly number[],
  now: number,
  locale: Locale,
): Array<TimelineDateHeading | null> {
  const today = calendarDay(now);
  const date = new Date(now);
  // The starting point of "this week" is based on regional customs: the United States/Japan/Korea starts on Sunday, China/Russia starts on Monday.
  const weekStartsOnSunday = locale === "en-US" || locale === "ja-JP" || locale === "ko-KR";
  const weekStart = today - ((date.getDay() + (weekStartsOnSunday ? 0 : 6)) % 7);
  const monthStart = calendarDay(new Date(date.getFullYear(), date.getMonth(), 1).getTime());
  const lastMonthStart = calendarDay(
    new Date(date.getFullYear(), date.getMonth() - 1, 1).getTime(),
  );
  let previousKey: string | undefined;
  return timestamps.map((timestamp) => {
    const day = calendarDay(timestamp);
    const daysAgo = today - day;
    const kind =
      daysAgo <= 0
        ? "today"
        : daysAgo === 1
          ? "yesterday"
          : daysAgo <= 3
            ? "daysAgo"
            : day >= weekStart
              ? "thisWeek"
              : day >= weekStart - 7
                ? "lastWeek"
                : day >= monthStart
                  ? "thisMonth"
                  : day >= lastMonthStart
                    ? "lastMonth"
                    : "older";
    const key = kind === "daysAgo" ? `${kind}:${daysAgo}` : kind;
    if (key === previousKey) return null;
    previousKey = key;
    return {
      key,
      id: `taskTimeline.${kind}`,
      ...(kind === "daysAgo" ? { values: { days: String(daysAgo) } } : {}),
    };
  });
}
