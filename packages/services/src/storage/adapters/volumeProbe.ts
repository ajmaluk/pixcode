/**
 * Volume detection: Use stat().dev to identify the physical volume, traverse upward to find the mount point, and then use statfs to get the capacity.
 * If any step fails, null will be returned (the UI only displays the occupancy, not the capacity), and no error will be thrown.
 */
import { stat, statfs } from "node:fs/promises";
import { dirname } from "node:path";
import type { StorageVolume } from "@pixcode/shared";
import type { VolumeProbePort } from "../app/ports.js";

export async function probeStorageVolume(path: string): Promise<StorageVolume | null> {
  try {
    const deviceId = (await stat(path)).dev;
    let mountPoint = path;
    // Step by step upward: continue as long as the parent directory is still on the same dev; the change to the root or dev is the mount point (Windows will stop at the root of the drive letter).
    for (;;) {
      const parent = dirname(mountPoint);
      if (parent === mountPoint) break;
      let parentDev: number | bigint;
      try {
        parentDev = (await stat(parent)).dev;
      } catch {
        break;
      }
      if (parentDev !== deviceId) break;
      mountPoint = parent;
    }
    const fs = await statfs(mountPoint);
    return {
      deviceId: String(deviceId),
      mountPoint,
      totalBytes: Number(fs.blocks) * Number(fs.bsize),
      freeBytes: Number(fs.bavail) * Number(fs.bsize),
    };
  } catch {
    return null;
  }
}

export function createFsVolumeProbe(): VolumeProbePort {
  return { probe: probeStorageVolume };
}
