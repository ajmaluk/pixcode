import {
  ARMS_CUSTOM_EVENT_PROPERTY_LIMIT,
  PROCESS_RESOURCE_EVENT_NAMES,
  checkProcessResourceEventProperties,
} from "@pixcode/shared";
import { clearAppData, waitForDefaultWorkspaceReady } from "#e2e/helpers/desktop-app";

/**
 * PRT-023: After the development/E2E 1-minute trend window,
 * The main side must have combined `perf_process_window` for each process role and `perf_system_window` for each device
 * Sent to ARMS exit, and old events are stopped.
 * spec: docs/monitoring/process-resource-telemetry.md; continue to verify the real Electron export after reviewing and fixing it.
 */

interface FinalArmsEntry {
  payload: { name: string; group: string; value: number; properties: Record<string, string> };
}

interface FinalArmsBridgeWindow extends Window {
  __pixcodeFinalArmsCustomEventsE2E?: {
    read(): Promise<FinalArmsEntry[]>;
    clear(): Promise<void>;
    configure(request: { suppressedEventNames: string[] }): Promise<void>;
  };
}

const PROCESS_WINDOW_EVENT = PROCESS_RESOURCE_EVENT_NAMES.processWindow;
const SYSTEM_WINDOW_EVENT = PROCESS_RESOURCE_EVENT_NAMES.systemWindow;
const REQUIRED_ROLES = ["main", "renderer_main", "host"] as const;
/** Only the Node role and renderer_main can get the heap (self-collection or preload bridge). */
const HEAP_CAPABLE_ROLES = ["main", "host", "scheduler", "renderer_main", "cli_chat", "cli_aux"];
/** Development/E2E window 60 seconds; leave enough window + scheduling jitter. */
const WINDOW_WAIT_MS = 100_000;

describe("Process Resource Telemetry ARMS Role Events", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("PRT-023: Read perf_process_window and perf_system_window of main/renderer_main/host after 1 minute window, the number of attributes does not exceed 20", async function () {
    this.timeout(WINDOW_WAIT_MS + 60_000);

    await waitForDefaultWorkspaceReady(30_000);

    const bridgeReady = await browser.execute(
      async (suppressed: string[]) => {
        const bridge = (window as FinalArmsBridgeWindow).__pixcodeFinalArmsCustomEventsE2E;
        if (!bridge) return false;
        // Suppress real reporting and only check the final payload in the main memory loop to prevent E2E from going to the production ARMS for management.
        await bridge.configure({ suppressedEventNames: suppressed });
        return true;
      },
      [PROCESS_WINDOW_EVENT, SYSTEM_WINDOW_EVENT],
    );
    if (!bridgeReady) {
      throw new Error("The current E2E session did not enable the final ARMS custom-event bridge");
    }

    let entries: FinalArmsEntry[] = [];
    await browser.waitUntil(
      async () => {
        entries = await browser.execute(async () => {
          const bridge = (window as FinalArmsBridgeWindow).__pixcodeFinalArmsCustomEventsE2E;
          return bridge ? await bridge.read() : [];
        });
        const roles = new Set(
          entries
            .filter((entry) => entry.payload.name === PROCESS_WINDOW_EVENT)
            .map((entry) => entry.payload.properties.process_role),
        );
        const hasSystemWindow = entries.some((entry) => entry.payload.name === SYSTEM_WINDOW_EVENT);
        return REQUIRED_ROLES.every((role) => roles.has(role)) && hasSystemWindow;
      },
      {
        timeout: WINDOW_WAIT_MS,
        interval: 2_000,
        timeoutMsg: `After the 1-minute trend window, still did not read ${REQUIRED_ROLES.join(" / ")} for ${PROCESS_WINDOW_EVENT} and ${SYSTEM_WINDOW_EVENT}`,
      },
    );

    const processWindowEvents = entries.filter(
      (entry) => entry.payload.name === PROCESS_WINDOW_EVENT,
    );
    for (const entry of processWindowEvents) {
      expect(entry.payload.group).toBe("resource");
      expect(
        checkProcessResourceEventProperties(PROCESS_WINDOW_EVENT, entry.payload.properties).ok,
      ).toBe(true);
      expect(Object.keys(entry.payload.properties).length).toBeLessThanOrEqual(
        ARMS_CUSTOM_EVENT_PROPERTY_LIMIT,
      );
      expect(Number(entry.payload.properties.sample_count)).toBeGreaterThan(0);
      expect(entry.payload.properties.runtime_surface).toBe("local");
      // Environment isolation and complete deduplication only use memory identification, and the final ARMS event must not carry these new internal fields.
      expect(entry.payload.properties).not.toHaveProperty("environmentKey");
      expect(entry.payload.properties).not.toHaveProperty("completionToken");
      // Heap only belongs to the Node role and renderer_main, and the two items come in and out at the same time (03's host/scheduler self-collected,
      // 04 renderer bridge). If a certain window does not happen to catch up with the 60 seconds of self-collection, the entire heap will be absent, and it is not forced to appear here.
      if (entry.payload.properties.heap_used_kb_mean !== undefined) {
        expect(HEAP_CAPABLE_ROLES).toContain(entry.payload.properties.process_role);
        expect(Number(entry.payload.properties.heap_used_kb_mean)).toBeGreaterThan(0);
        expect(Number(entry.payload.properties.heap_used_kb_peak)).toBeGreaterThanOrEqual(
          Number(entry.payload.properties.heap_used_kb_mean),
        );
      }
    }

    const systemWindowEvents = entries.filter(
      (entry) => entry.payload.name === SYSTEM_WINDOW_EVENT,
    );
    for (const entry of systemWindowEvents) {
      expect(entry.payload.group).toBe("resource");
      expect(
        checkProcessResourceEventProperties(SYSTEM_WINDOW_EVENT, entry.payload.properties).ok,
      ).toBe(true);
      // Device level events fixed 17 properties.
      expect(Object.keys(entry.payload.properties)).toHaveLength(17);
      expect(Number(entry.payload.properties.sample_count)).toBeGreaterThan(0);
      // The total number of applications covers at least the Chromium system itself, and the telemetry overhead must be observable.
      expect(Number(entry.payload.properties.app_rss_kb_total_peak)).toBeGreaterThan(0);
      expect(Number(entry.payload.properties.telemetry_self_ms)).toBeGreaterThanOrEqual(0);
    }

    // The three old resource events must be stopped, otherwise the kanban caliber will be doubled.
    const eventNames = entries.map((entry) => entry.payload.name);
    expect(eventNames).not.toContain("perf_resource_window");
    expect(eventNames).not.toContain("perf_resource_agent");
    expect(eventNames).not.toContain("perf_mcp_memory");
  });
});
