import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  TID_LOGIN_API_KEY_SKIP_BUTTON,
  TID_LOGIN_USE_API_KEY_BUTTON,
  TID_TASK_ITEM,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  waitForDefaultWorkspaceReady,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import {
  PROVIDER_READINESS_HISTORY_SESSION_ID,
  PROVIDER_READINESS_HISTORY_TITLE,
} from "#e2e/helpers/provider-readiness-history-fixture";

const AGENT_METRIC_PROBE_SKIPPED_MARKER =
  "agent_metric_probe action=skipped reason=main_process_external_probe_disabled";
const AGENT_METRIC_PROBE_SPAWN_MARKER = "agent_metric_probe action=spawn";
/**
 * Performance redline (docs/monitoring/process-resource-telemetry.md): Disable PowerShell / WMI / CIM across all links.
 * PRT-024 Add a runtime evidence to the original assertion of PERF-RES-01 - in the worker-specific runtime log
 * PowerShell cannot appear. Any process that actually starts PowerShell will leave traces in the log.
 */
const POWERSHELL_MARKER = "powershell";
// Only Windows has the PowerShell regression path, macOS and Linux explicitly skip it.
const windowsDescribe = process.platform === "win32" ? describe : describe.skip;

windowsDescribe("Windows Agent metric collection main-process gate", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("PERF-RES-01: The resource sampling log after the real Agent is registered only records skipped and does not start the external probe.", async function () {
    this.timeout(90000);

    await waitForTestIdByDom(TID_LOGIN_USE_API_KEY_BUTTON, {
      timeout: 30000,
      timeoutMsg:
        "Cold start with empty auth/provider did not show the API key configuration entry",
    });
    await clickTestIdByDom(TID_LOGIN_USE_API_KEY_BUTTON);
    await clickTestIdByDom(TID_LOGIN_API_KEY_SKIP_BUTTON, {
      timeout: 15000,
      timeoutMsg: "The API key login page has no usable skip-for-now entry",
    });
    await waitForDefaultWorkspaceReady(30000);
    await waitForSeededHistory();

    const runtimeLogDir = process.env.PIXCODE_E2E_RUNTIME_LOG_DIR?.trim();
    if (!runtimeLogDir) {
      throw new Error("The current E2E worker has no configured desktop runtime log directory");
    }

    let desktopLogs = "";
    await browser.waitUntil(
      async () => {
        desktopLogs = await readDesktopRuntimeLogs(runtimeLogDir);
        return desktopLogs.includes(AGENT_METRIC_PROBE_SKIPPED_MARKER);
      },
      {
        timeout: 45000,
        interval: 250,
        timeoutMsg:
          "After a real Agent registered and a resource sampling cycle passed, the main log still did not record the skipped audit for the disabled external probe",
      },
    );

    // Bug root cause: After Agent PID is connected to resource sampling, the old implementation will be in the Electron main process
    // Start PowerShell synchronously every 10 seconds. E2E only accepts explicit skipped, any spawn audit will fail.
    await browser.pause(500);
    desktopLogs = await readDesktopRuntimeLogs(runtimeLogDir);
    expect(desktopLogs).toContain(AGENT_METRIC_PROBE_SKIPPED_MARKER);
    expect(desktopLogs).not.toContain(AGENT_METRIC_PROBE_SPAWN_MARKER);
    // PRT-024: The runtime log after crossing the sampling period does not contain powershell. Assert that the click is in the test body,
    // Before the App is closed - the process tree when exiting recycles the Host's windowsProcessListAsync (on-demand CIM,
    // Already in the red line exemption list), it does not belong to the telemetry link, and its closing log cannot be counted.
    expect(desktopLogs.toLowerCase()).not.toContain(POWERSHELL_MARKER);
  });
});

async function waitForSeededHistory(): Promise<void> {
  const itemTestId = testId(TID_TASK_ITEM, PROVIDER_READINESS_HISTORY_SESSION_ID);
  await waitForTestIdByDom(itemTestId, {
    timeout: 30000,
    timeoutMsg:
      "The seeded history row did not appear in the sidebar while the provider was not ready",
  });
  const title = await browser.execute((targetTestId) => {
    return document
      .querySelector<HTMLElement>(`[data-testid="${targetTestId}"]`)
      ?.innerText.replace(/\s+/g, " ")
      .trim();
  }, itemTestId);
  expect(title).toContain(PROVIDER_READINESS_HISTORY_TITLE);
}

async function readDesktopRuntimeLogs(runtimeLogDir: string): Promise<string> {
  try {
    const entries = await readdir(runtimeLogDir, { withFileTypes: true });
    const logFiles = entries
      .filter((entry) => entry.isFile() && entry.name.endsWith(".log"))
      .map((entry) => entry.name)
      .sort();
    const contents = await Promise.all(
      logFiles.map((fileName) => readFile(join(runtimeLogDir, fileName), "utf8")),
    );
    return contents.join("\n");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return "";
    }
    throw error;
  }
}
