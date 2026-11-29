import { createMemoryDiagnosticsRegistry, type MemoryDiagnosticsRegistry } from "@pixcode/shared";

/**
 * main process memory diagnostic counter registry.
 * `index.ts` registers provider after instantiating TaskRealtimeBus / BroadcastHub / BrowserGuestManager;
 * `desktopResourceTelemetry.ts` collects and writes to the main log every 60 seconds.
 */
export const mainMemoryDiagnosticsRegistry: MemoryDiagnosticsRegistry =
  createMemoryDiagnosticsRegistry();
