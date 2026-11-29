import { readFile } from "node:fs/promises";
import type { DeviceSyncResult, DeviceSyncState } from "@pixcode/shared";
import { updateJsonObjectFile } from "#src/fs/atomicFileUtils.js";
import type { IDeviceSyncStateService } from "./contract.js";

const STATE_FILE_VERSION = 1;
const RESULTS = new Set<DeviceSyncResult>(["success", "partial", "failed"]);

function parseStates(value: unknown): Record<string, DeviceSyncState> {
  const devices =
    value && typeof value === "object" ? (value as Record<string, unknown>).devices : undefined;
  if (!devices || typeof devices !== "object") return {};
  const states: Record<string, DeviceSyncState> = {};
  for (const [sourceServerId, raw] of Object.entries(devices as Record<string, unknown>)) {
    const state = raw as Partial<DeviceSyncState> | null;
    if (
      state &&
      typeof state.lastSyncAt === "number" &&
      RESULTS.has(state.lastResult as DeviceSyncResult)
    ) {
      states[sourceServerId] = { lastSyncAt: state.lastSyncAt, lastResult: state.lastResult! };
    }
  }
  return states;
}

/**
 * Device synchronization status: a small file of the local Host, recording the time and result of the last push according to sourceServerId.
 * It is the only data source for the "last synchronization" of the device row; it does not write setting.json, does not change the Source device record, and does not synchronize to the remote end.
 * Serial writing within the same Host; multi-window Hosts each have "reread before writing + atomic replacement" without cross-process locks.
 */
export function createDeviceSyncStateService(options: {
  filePath: string;
  now?: () => number;
}): IDeviceSyncStateService {
  const now = options.now ?? Date.now;
  let writeQueue: Promise<unknown> = Promise.resolve();

  return {
    async getDeviceSyncStates() {
      try {
        return parseStates(JSON.parse(await readFile(options.filePath, "utf-8")));
      } catch {
        // Read-only display: Click "Not yet synchronized" to display when the file is missing or damaged.
        return {};
      }
    },

    async recordDeviceSyncResult(params) {
      const state: DeviceSyncState = { lastSyncAt: now(), lastResult: params.result };
      const run = () =>
        updateJsonObjectFile(options.filePath, (current) => ({
          version: STATE_FILE_VERSION,
          devices: { ...parseStates(current), [params.sourceServerId]: state },
        }));
      const queued = writeQueue.then(run, run);
      writeQueue = queued.catch(() => undefined);
      await queued;
      return state;
    },
  };
}
