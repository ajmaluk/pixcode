/**
 * Pure display rules for open questions (upgraded Q&A).
 *
 * Detached from workflowRunPanel.ts (eslint max-lines 400 lines gate, with WorkflowRunSidePaneSections.tsx
 * Same precedent): That file carries the existing four sets of rules on the details page (budget math, Cancel availability, result determination, event row
 * Abstract), upgraded question and answer is a new vocabulary, and adding it just pushed it through the door.
 */

const WAITED_MINUTE_MS = 60_000;
const WAITED_HOUR_MS = 60 * WAITED_MINUTE_MS;
const WAITED_DAY_MS = 24 * WAITED_HOUR_MS;

/**
 * The intl capabilities required by this module are declared in place rather than borrowed from workflowRunPanel.
 *
 * It is a structural type, and writing one copy on each side will not drift (the shape is determined by formatMessage of react-intl), while import
 * A type is exchanged for an unnecessary module dependency - the purpose of splitting the file is to eliminate that dependency.
 */
type FormatMessage = (descriptor: { id: string }, values?: Record<string, string>) => string;

/**
 * “How long have you been waiting for this question?” – the first thing readers ask when they see a question to be answered.
 *
 * Pure function, `now` is injected by the caller (the component feeds new times at fixed intervals): the waiting run **exactly does not send an event**,
 * Therefore, we cannot rely on "recalculating the next projection update" - that will cause a problem that has been stuck for half an hour to be displayed as "just now".
 *
 * Copywriting reuses the existing `sidePane.time.*` family (existing in both languages) and does not create a new set of keys for the same meaning.
 *
 * Three boundaries are worth remembering:
 *   - `askedAt` is absent (events replayed by old journals do not have this field) → returns undefined, and the entire tag is not rendered.
 *     Instead of showing a made-up "just now".
 *   - Clock skew causes `askedAt` to fall in the future (asked time is cast by the CLI process, and the remote session has nothing to do with the rendering process)
 *     Not the same machine) → Clamp to "just". Negative duration is worse than no display at all.
 *   - The ladder ends at "sky": The parking problem is designed to wait indefinitely (no timeout), so there must be an upper bound.
 */
export function workflowRunQuestionWaitedLabel(
  askedAt: number | undefined,
  now: number,
  formatMessage: FormatMessage,
): string | undefined {
  if (askedAt === undefined || !Number.isFinite(askedAt)) return undefined;
  const elapsed = now - askedAt;
  if (elapsed < WAITED_MINUTE_MS) return formatMessage({ id: "sidePane.time.justNow" });
  if (elapsed < WAITED_HOUR_MS) {
    return formatMessage(
      { id: "sidePane.time.minutesAgo" },
      { count: String(Math.floor(elapsed / WAITED_MINUTE_MS)) },
    );
  }
  if (elapsed < WAITED_DAY_MS) {
    return formatMessage(
      { id: "sidePane.time.hoursAgo" },
      { count: String(Math.floor(elapsed / WAITED_HOUR_MS)) },
    );
  }
  return formatMessage(
    { id: "sidePane.time.daysAgo" },
    { count: String(Math.floor(elapsed / WAITED_DAY_MS)) },
  );
}
