/**
 * Sample source of main window renderer heap (registry line 4).
 *
 * The renderer reads `performance.memory` every 60 seconds, passing through the preload bridge in the same reading that writes the local diagnostic log
 * One-way send to main; store the latest reading here and merge it into `renderer_main` in the next 10 seconds tick
 * The full sample of roles becomes `heap_used_kb_mean` / `heap_used_kb_peak`.
 *
 * Only take heap: the only source of renderer’s CPU and RSS is main’s `getAppMetrics()`,
 * Mixing 60-second readings into the 10-second sequence will contaminate `sample_count` and statistics.
 * Each reading only contributes one heap sample (emptied upon delivery), and no old values ​​are used as current facts.
 *
 * Attribution only recognizes the sender webContents: the main window webContents is `renderer_main`,
 * Explorer/about/DevTools/`<webview>` guest samples are discarded (they are
 * `chromium_other` and `renderer_guest`, by role definition table without heap).
 */

import { ipcMain } from "electron";
import { PlatformChannels, rendererHeapSampleSchema } from "@pixcode/shared";
import type { ProcessResourceSampleSource } from "./processResourceSampleSources.js";
import { isMainApplicationWindowWebContents } from "./resourceManagerWindow.js";

/** Sender webContents id → Not yet delivered heap reads (KB). */
const pendingHeapUsedKb = new Map<number, number>();

/**
 * Trust boundary on the main side: payload comes from renderer and is verified according to `strict` schema.
 * Illegal messages (missing fields, wrong types, entrained paths and other redundant fields) are directly discarded without throwing errors.
 */
export function ingestRendererHeapSample(webContentsId: number, raw: unknown): void {
  if (!isMainApplicationWindowWebContents(webContentsId)) {
    return;
  }
  const parsed = rendererHeapSampleSchema.safeParse(raw);
  if (!parsed.success) {
    return;
  }
  pendingHeapUsedKb.set(webContentsId, parsed.data.heapUsedKb);
}

/** The main side of the preload bridge: only listens to one-way send and does not provide invoke. */
export function registerRendererHeapSampleIpc(): void {
  // This channel only allows one listener: repeated registrations do not overlap, preventing the same sample from being ingested multiple times.
  ipcMain.removeAllListeners(PlatformChannels.ReportRendererHeapSample);
  ipcMain.on(PlatformChannels.ReportRendererHeapSample, (event, payload: unknown) => {
    ingestRendererHeapSample(event.sender.id, payload);
  });
}

export const rendererHeapProcessResourceSampleSource: ProcessResourceSampleSource = {
  id: "renderer_heap",
  sample(context) {
    // Take it away first and then deliver it: a delivery error will not leave the old reading to the next tick.
    const arrivedHeapUsedKb = [...pendingHeapUsedKb.values()];
    pendingHeapUsedKb.clear();
    if (arrivedHeapUsedKb.length === 0) {
      return;
    }
    /**
     * In the case of multiple windows, the current tick has reached the maximum value in the reading. This is not the "maximum of all processes in the same tick" of RSS:
     * The 60-second timer of each window has its own phase, and the same 10-second tick usually only receives readings from part of the window.
     * Therefore `heap_used_kb_peak` is the largest single window and `heap_used_kb_mean` is the mixed average of readings from each window.
     * The heap is just an additional dimension to the 60 second caliber, no old readings are retained for it (the flip side of delivery being empty).
     */
    context.addRoleHeapSample("renderer_main", Math.max(...arrivedHeapUsedKb));
  },
  reset() {
    pendingHeapUsedKb.clear();
  },
};
