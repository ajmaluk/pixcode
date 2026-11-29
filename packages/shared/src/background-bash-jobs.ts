import {
  collectVisiblePixCodeBackgroundTaskControlItems,
  getPixCodeBackgroundTaskControlItemElapsedMs,
  isActivePixCodeBackgroundTaskControlItem,
  parsePixCodeBackgroundTaskControlItems,
  type PixCodeBackgroundTaskControlItem,
  type PixCodeBackgroundTaskControlStatus,
} from "./background-task-controls.js";

export type PixCodeBackgroundBashJobStatus = PixCodeBackgroundTaskControlStatus;
export type PixCodeBackgroundBashJob = PixCodeBackgroundTaskControlItem & {
  taskKind: "bash";
};

export function parsePixCodeBackgroundBashJobs(value: unknown): PixCodeBackgroundBashJob[] {
  return parsePixCodeBackgroundTaskControlItems(value).filter(isBackgroundBashJob);
}

export function isActivePixCodeBackgroundBashJob(job: PixCodeBackgroundBashJob): boolean {
  return isActivePixCodeBackgroundTaskControlItem(job);
}

export function getPixCodeBackgroundBashJobElapsedMs(
  job: PixCodeBackgroundBashJob,
  now = Date.now(),
): number {
  return getPixCodeBackgroundTaskControlItemElapsedMs(job, now);
}

export function collectVisiblePixCodeBackgroundBashJobs(
  jobs: readonly PixCodeBackgroundBashJob[],
  now = Date.now(),
  thresholdMs = 30_000,
): Array<PixCodeBackgroundBashJob & { elapsedMs: number }> {
  return collectVisiblePixCodeBackgroundTaskControlItems(jobs, now, thresholdMs) as Array<
    PixCodeBackgroundBashJob & { elapsedMs: number }
  >;
}

function isBackgroundBashJob(
  job: PixCodeBackgroundTaskControlItem,
): job is PixCodeBackgroundBashJob {
  return job.taskKind === "bash";
}
