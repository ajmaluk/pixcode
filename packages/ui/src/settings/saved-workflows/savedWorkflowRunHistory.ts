// Grouping and presentation of running history.
// Attribution only press `dwf_run.name === Workflow name`;The model is renamed run Don't fall into any workflow and take the guesswork out of it.
import type { PixCodeSavedWorkflowRun, PixCodeSavedWorkflowRunStatus } from "@pixcode/shared";

/** The latest row of `updatedAt` under each name (the server is in reverse order of time_updated, only the first one is taken here). */
export function lastRunByWorkflowName(
  runs: readonly PixCodeSavedWorkflowRun[],
): Map<string, PixCodeSavedWorkflowRun> {
  const byName = new Map<string, PixCodeSavedWorkflowRun>();
  const sorted = [...runs].sort((left, right) => right.updatedAt - left.updatedAt);
  for (const run of sorted) {
    if (run.name === undefined || byName.has(run.name)) continue;
    byName.set(run.name, run);
  }
  return byName;
}

type SavedWorkflowRunBadgeKind = "completed" | "errored" | "running" | "stopped" | "never";

/**
 * The four states of the card's "last run" logo + "not yet run". Pending and running are both drawn as active states.
 * The final state vocabulary is errored / stopped; the old CLI may still issue
 * `failed` / `cancelled`, folded in according to the same semantics instead of leaving the logo absent.
 */
export function savedWorkflowRunBadgeKind(
  status:
    | PixCodeSavedWorkflowRunStatus
    | "errored"
    | "stopped"
    | "failed"
    | "cancelled"
    | undefined,
): SavedWorkflowRunBadgeKind {
  switch (status) {
    case undefined:
      return "never";
    case "pending":
    case "running":
      return "running";
    case "completed":
      return "completed";
    case "errored":
    case "failed":
      return "errored";
    case "stopped":
    case "cancelled":
      return "stopped";
  }
}

/** The actual parameter chip of the running history line: `key=value`, the value is compressed by JSON. */
export function formatSavedWorkflowRunArgs(args: Record<string, unknown> | undefined): string[] {
  if (!args) return [];
  return Object.entries(args).map(
    ([key, value]) => `${key}=${typeof value === "string" ? value : JSON.stringify(value)}`,
  );
}

/** The duration of a run (milliseconds); non-final states are calculated as now. */
export function savedWorkflowRunDurationMs(run: PixCodeSavedWorkflowRun, now: number): number {
  const end = run.status === "pending" || run.status === "running" ? now : run.updatedAt;
  return Math.max(0, end - run.createdAt);
}

export function formatSavedWorkflowTokens(spent: number): string {
  if (!Number.isFinite(spent)) return "—";
  if (spent >= 1_000_000) return `${(spent / 1_000_000).toFixed(1)}M`;
  if (spent >= 1_000) return `${(spent / 1_000).toFixed(1)}k`;
  return String(Math.round(spent));
}
