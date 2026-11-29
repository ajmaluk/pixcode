/* Automations list status filtering: Both scheduled and idle tasks share the same set of filtering items.
   The grouping caliber is based on the status badge actually displayed on the card. The user will fall into which group according to which color badge they see on the list. */
import type { PixCodeOffPeakTask } from "@pixcode/shared";
import {
  hasAutomationFailureState,
  resolveAutomationStatusKind,
} from "@/settings/automationFormat.js";

export type AutomationStatusFilter = "all" | "inProgress" | "completed" | "failed";
export type AutomationStatusFilterKind = Exclude<AutomationStatusFilter, "all">;

/**Default filtering: no filtering. AutomationsSection uses this constant reference to prevent naked "all" from triggering the All tab regression assertion in the source code. */
export const DEFAULT_AUTOMATION_STATUS_FILTER: AutomationStatusFilter = "all";

export const AUTOMATION_STATUS_FILTERS: readonly AutomationStatusFilter[] = [
  "all",
  "inProgress",
  "completed",
  "failed",
];

/** Six idle states → Three groups: Queuing/pausing/running will still be advanced, and the calculation is in progress; cancellation and failure both end abnormally, and the merge fails. */
export function resolveOffPeakStatusFilterKind(
  task: Pick<PixCodeOffPeakTask, "status">,
): AutomationStatusFilterKind {
  switch (task.status) {
    case "completed":
      return "completed";
    case "failed":
    case "cancelled":
      return "failed";
    default:
      return "inProgress";
  }
}

type AutomationFilterLike = Parameters<typeof resolveAutomationStatusKind>[0] &
  Parameters<typeof hasAutomationFailureState>[0];

/** Scheduled tasks: first look at the failure badge (including the latest failed run of the cycle task), then look at the final state of the lifecycle, and the rest is in progress. */
export function resolveAutomationStatusFilterKind(
  automation: AutomationFilterLike,
): AutomationStatusFilterKind {
  if (hasAutomationFailureState(automation)) return "failed";
  return resolveAutomationStatusKind(automation) === "completed" ? "completed" : "inProgress";
}

export function filterOffPeakTasksByStatus<T extends Pick<PixCodeOffPeakTask, "status">>(
  tasks: readonly T[],
  filter: AutomationStatusFilter,
): readonly T[] {
  if (filter === "all") return tasks;
  return tasks.filter((task) => resolveOffPeakStatusFilterKind(task) === filter);
}

export function filterAutomationsByStatus<T extends AutomationFilterLike>(
  automations: readonly T[],
  filter: AutomationStatusFilter,
): readonly T[] {
  if (filter === "all") return automations;
  return automations.filter(
    (automation) => resolveAutomationStatusFilterKind(automation) === filter,
  );
}

/**
 * The filter was recorded by `{ tab, filter }` and derived when rendering. When switching away and then switching back to the original tab
 * The old filter will be restored, violating the "switching the top bar tab to return to all". Change tab to live in the same state object as filter,
 * Any tab changes are reduced by this function: if the tab does not change, the original object is retained (to avoid unnecessary re-rendering), and if the tab changes, the filter is reset.
 */
export interface AutomationTabState<Tab extends string> {
  tab: Tab;
  filter: AutomationStatusFilter;
}

export function resolveAutomationTabState<Tab extends string>(
  previous: AutomationTabState<Tab>,
  nextTab: Tab,
): AutomationTabState<Tab> {
  if (nextTab === previous.tab) return previous;
  return { tab: nextTab, filter: DEFAULT_AUTOMATION_STATUS_FILTER };
}
