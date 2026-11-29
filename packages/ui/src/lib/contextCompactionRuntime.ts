import type { PixCodeContextCompactionTimelineMeta } from "@pixcode/shared";

const RUNNING_CONTEXT_COMPACTION_STATUSES = new Set(["started", "retrying"]);

export function isRunningContextCompactionTimeline(
  timeline: PixCodeContextCompactionTimelineMeta,
): boolean {
  return RUNNING_CONTEXT_COMPACTION_STATUSES.has(timeline.status);
}

export function shouldContextCompactionTimelineCompleteTask(
  timeline: PixCodeContextCompactionTimelineMeta,
): boolean {
  if (isRunningContextCompactionTimeline(timeline)) {
    return false;
  }

  if (timeline.phase === "standalone_turn") {
    return true;
  }

  // Reason for fix: The local `/compact` failure event may be earlier than the agent backfill phase.
  // This type of manual command itself is an independent turn, and the final state should still close the task.
  return timeline.trigger === "manual" && timeline.phase === undefined;
}
