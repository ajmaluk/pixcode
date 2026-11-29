import type { PixCodeBackgroundTaskControlItem } from "./background-task-controls.js";

export function mergePixCodeBackgroundTaskControlItems(
  current: readonly PixCodeBackgroundTaskControlItem[],
  updates: readonly PixCodeBackgroundTaskControlItem[],
): PixCodeBackgroundTaskControlItem[] {
  const jobsById = new Map(current.map((job) => [job.jobId, job] as const));
  for (const job of updates) {
    jobsById.set(job.jobId, job);
  }
  return Array.from(jobsById.values());
}
