import type { ArmsCustomEventPayload } from "@pixcode/shared";
import { shouldExposeE2EStoreBridge } from "@/lib/e2eStoreBridge.js";

export interface ArmsCustomEventE2EEntry extends ArmsCustomEventPayload {
  recordedAt: number;
}

const MAX_ARMS_CUSTOM_EVENT_ENTRIES = 200;

type ArmsCustomEventDebugWindow = Window & {
  __pixcodeArmsCustomEventsE2E?: ArmsCustomEventE2EEntry[];
};

/**
 * Only E2E builds record the ARMS payload that the renderer actually submitted to the desktop bridge.
 * The buffer remains bounded, and the production build does not create a window field, avoiding the formation of a second set of persistence or playback channels.
 */
export function recordArmsCustomEventForE2E(
  payload: ArmsCustomEventPayload,
  options: {
    enabled?: boolean;
    host?: ArmsCustomEventDebugWindow;
    now?: () => number;
  } = {},
): void {
  const enabled = options.enabled ?? shouldExposeE2EStoreBridge();
  if (!enabled || (typeof window === "undefined" && !options.host)) return;

  const host = options.host ?? (window as ArmsCustomEventDebugWindow);
  const buffer = (host.__pixcodeArmsCustomEventsE2E ??= []);
  buffer.push({
    ...payload,
    ...(payload.properties ? { properties: { ...payload.properties } } : {}),
    recordedAt: (options.now ?? Date.now)(),
  });
  if (buffer.length > MAX_ARMS_CUSTOM_EVENT_ENTRIES) {
    buffer.splice(0, buffer.length - MAX_ARMS_CUSTOM_EVENT_ENTRIES);
  }
}
