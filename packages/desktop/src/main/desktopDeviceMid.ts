import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { createUuid } from "@pixcode/shared";
import { getAppConfigDir } from "@pixcode/services/node";

export interface EnsureDesktopDeviceMidSyncOptions {
  /** state The directory where the file is located, default getAppConfigDir()(Right now ~/.pixcode/v2). Test injection only */
  configDir?: string;
  /** UUID generator, default createUuid. Test injection only */
  createId?: () => string;
}

/**
 * Synchronize to ensure that the device identity file (the disk file name follows telemetry-state.json and is shared with the CLI/remote server) contains deviceMid and returns this value.
 *
 * Share the `deviceMid` field of the same file with data warehouse reporting (telemetryCore), so that ARMS and data warehouse have two sets
 * device_mid is unified into the same persistent UUID. The ARMS side needs to synchronize the value before creating the window (via preload
 * `--device-id=` injection), so node:fs is used here to synchronize reading and writing.
 *
 * Race avoidance:
 * - When a valid deviceMid already exists, it returns directly and never writes to the disk (old users/secondary startup will write zero).
 * - Write only if it is missing, and read out the "complete state" and only fill in deviceMid and then write it back to avoid flushing out what is written by telemetryCore
 *   fields such as lastDailyActiveDate / dailyActiveInFlight.
 * - Atomic writing (temporary file + renameSync) to avoid half-read JSON by concurrent readers.
 *
 * Any fs/JSON exception will not be thrown: if the disk writing fails, the UUID generated in the memory will still be returned, and the disk will be tried again at the next startup.
 * Ensure that deviceMid must have a value at the moment the window is created.
 */
export function ensureDesktopDeviceMidSync(options?: EnsureDesktopDeviceMidSyncOptions): string {
  const createId = options?.createId ?? createUuid;
  try {
    const configDir = options?.configDir ?? getAppConfigDir();
    const stateFile = join(configDir, "telemetry-state.json");

    const state = readTelemetryStateSync(stateFile);
    if (typeof state.deviceMid === "string" && state.deviceMid) {
      return state.deviceMid;
    }

    const deviceMid = createId();
    state.deviceMid = deviceMid;
    writeTelemetryStateSync(stateFile, state);
    return deviceMid;
  } catch {
    // fs/JSON Exception Coverage: Ensure there is a return value and window creation is not blocked
    return createId();
  }
}

function readTelemetryStateSync(stateFile: string): Record<string, unknown> {
  try {
    const raw = readFileSync(stateFile, "utf-8");
    const parsed = JSON.parse(raw) as unknown;
    return typeof parsed === "object" && parsed ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function writeTelemetryStateSync(stateFile: string, state: Record<string, unknown>): void {
  const dir = dirname(stateFile);
  mkdirSync(dir, { recursive: true });
  const tempFile = `${stateFile}.${process.pid}.tmp`;
  writeFileSync(tempFile, JSON.stringify(state, null, 2), "utf-8");
  renameSync(tempFile, stateFile);
}
