/**
 * The whole machine caliber of Electron `percentCPUUsage` is normalized.
 *
 * The CPU caliber of the entire machine displayed in the resource manager UI adopts this normalized implementation:
 * Chromium on darwin/win32 has been normalized according to the entire machine; on Linux, it is a single-core caliber, which needs to be divided by the number of logical cores.
 */

import os from "node:os";

export function normalizeElectronCpuToMachinePercent(
  cpu: number | null | undefined,
  options: { platform?: NodeJS.Platform; logicalCpuCount?: number } = {},
): number {
  const normalizedCpu = typeof cpu === "number" && Number.isFinite(cpu) ? cpu : 0;
  const platform = options.platform ?? process.platform;
  if (platform !== "linux") {
    return normalizedCpu;
  }
  const logicalCpuCount = options.logicalCpuCount ?? os.cpus().length;
  const scale = Number.isFinite(logicalCpuCount) && logicalCpuCount > 0 ? logicalCpuCount : 1;
  return normalizedCpu / scale;
}
