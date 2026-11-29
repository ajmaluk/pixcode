import { DEFAULT_WORKSPACE } from "#e2e/helpers/desktop-app";
import { openWorkspaceDraftFromSidebar } from "#e2e/helpers/workspace-agent-warmup";
// NSE01-NSE04/NSE09: Enhanced Find/Grep to only read global settings when the root Session runtime is materialized.
import {
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_NATIVE_SEARCH_SWITCH,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  TID_TOOL_SUMMARY_TRIGGER,
  testId,
} from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom, readSettings } from "#e2e/helpers/desktop-app";
import {
  expandAssistantHistoriesWithContent,
  expandVisibleSummaryGroups,
  getToolCallDiagnostics,
} from "#e2e/helpers/conversation-session-tool-diagnostics";
import { restartIntoWorkspace } from "#e2e/helpers/model-provider-restart";
import {
  approveV4Permission,
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const INITIAL_TOOL_CALL_ID = "toolu_e2e_nse_enabled_initial";
const ACTIVE_TOOL_CALL_ID = "toolu_e2e_nse_enabled_active";
const DISABLED_TOOL_CALL_ID = "toolu_e2e_nse_disabled_new";
const ENABLED_COLD_RESUME_TOOL_CALL_ID = "toolu_e2e_nse_enabled_cold_resume";
const DISABLED_COLD_RESUME_TOOL_CALL_ID = "toolu_e2e_nse_disabled_cold_resume";

describe("Enhance Find and Grep Session life cycle", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Enabled by default, active Session retains the original value, new and cold recovery Sessions read the latest settings", async () => {
    await prepareV4ConversationE2E();

    await openNativeSearchSettings();
    expect(await readNativeSearchSwitch()).toBe(true);
    await closeSettings();

    await sendV4Prompt("E2E_NSE_ENABLED_INITIAL run the enhanced-search version check");
    expect(await approveV4Permission()).toBe(true);
    await waitForV4TimelineContaining("E2E_NSE_ENABLED_INITIAL_DONE", 60_000);
    const initialSessionId = await requireActiveSessionId();
    const initialOutput = await waitForBashOutput(INITIAL_TOOL_CALL_ID);
    assertEnabledOutput(initialOutput);
    const expectedRgVersion = readRgVersion(initialOutput);

    await setNativeSearchEnhancementsEnabled(false, initialSessionId);
    await openNativeSearchSettings();
    expect(await readNativeSearchSwitch()).toBe(false);
    await closeSettings(initialSessionId);

    await sendV4Prompt(
      "E2E_NSE_ENABLED_ACTIVE check the current session after toggling the setting",
    );
    expect(await approveV4Permission()).toBe(true);
    await waitForV4TimelineContaining("E2E_NSE_ENABLED_ACTIVE_DONE", 60_000);
    expect(await requireActiveSessionId()).toBe(initialSessionId);
    const activeOutput = await waitForBashOutput(ACTIVE_TOOL_CALL_ID);
    assertEnabledOutput(activeOutput);
    expect(readRgVersion(activeOutput)).toBe(expectedRgVersion);

    // The cold recovery fixture is fixed in the project directory; global new creation will create an independent cwd, and the recorder in this directory cannot be reused.
    await openWorkspaceDraftFromSidebar(DEFAULT_WORKSPACE);
    await sendV4Prompt("E2E_NSE_DISABLED_NEW check a new session after disabling enhanced search");
    expect(await approveV4Permission()).toBe(true);
    await waitForV4TimelineContaining("E2E_NSE_DISABLED_NEW_DONE", 60_000);
    const disabledSessionId = await requireActiveSessionId();
    expect(disabledSessionId).not.toBe(initialSessionId);
    const disabledOutput = await waitForBashOutput(DISABLED_TOOL_CALL_ID);
    assertDisabledOutput(disabledOutput);
    expect(readRgVersion(disabledOutput)).toBe(expectedRgVersion);

    await setNativeSearchEnhancementsEnabled(true, disabledSessionId);
    await restartIntoWorkspace();
    await openNativeSearchSettings();
    expect(await readNativeSearchSwitch()).toBe(true);
    await closeSettings();

    await selectV4TaskById(disabledSessionId);
    await sendV4Prompt("E2E_NSE_ENABLED_COLD_RESUME check the latest setting after cold resume");
    expect(await approveV4Permission()).toBe(true);
    await waitForV4TimelineContaining("E2E_NSE_ENABLED_COLD_RESUME_DONE", 60_000);
    const enabledColdResumeOutput = await waitForBashOutput(ENABLED_COLD_RESUME_TOOL_CALL_ID);
    assertEnabledOutput(enabledColdResumeOutput);
    expect(readRgVersion(enabledColdResumeOutput)).toBe(expectedRgVersion);

    await setNativeSearchEnhancementsEnabled(false, disabledSessionId);
    await restartIntoWorkspace();
    await openNativeSearchSettings();
    expect(await readNativeSearchSwitch()).toBe(false);
    await closeSettings();

    await selectV4TaskById(disabledSessionId);
    await sendV4Prompt(
      "E2E_NSE_DISABLED_COLD_RESUME check the latest disabled setting after cold resume",
    );
    expect(await approveV4Permission()).toBe(true);
    await waitForV4TimelineContaining("E2E_NSE_DISABLED_COLD_RESUME_DONE", 60_000);
    const disabledColdResumeOutput = await waitForBashOutput(DISABLED_COLD_RESUME_TOOL_CALL_ID);
    assertDisabledOutput(disabledColdResumeOutput);
    expect(readRgVersion(disabledColdResumeOutput)).toBe(expectedRgVersion);
  });
});

async function openNativeSearchSettings(): Promise<void> {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
    timeout: 15_000,
    timeoutMsg: "Could not find the settings entry button",
  });
  await browser.waitUntil(
    async () =>
      browser.execute(
        (settingsPageTestId) =>
          Boolean(document.querySelector(`[data-testid="${settingsPageTestId}"]`)),
        TID_SETTINGS_PAGE,
      ),
    { timeout: 15_000, timeoutMsg: "Settings page did not open" },
  );
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "agentBehavior"), {
    timeout: 15_000,
    timeoutMsg: "Settings page has no behavior and tools section entry",
  });
  await browser.waitUntil(async () => (await readNativeSearchSwitch()) !== null, {
    timeout: 15_000,
    timeoutMsg: "Behavior and tools settings has no enhanced Find and Grep toggle",
  });
}

async function closeSettings(expectedSessionId?: string): Promise<void> {
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
    timeout: 15_000,
    timeoutMsg: "Settings page back button did not appear",
  });
  await waitForV4Pane(
    (snapshot) =>
      expectedSessionId ? snapshot.sessionId === expectedSessionId : snapshot.sessionId !== null,
    expectedSessionId
      ? `Session ${expectedSessionId} was not restored after returning to the workspace`
      : "V4 pane was not restored after returning to the workspace",
    30_000,
  );
}

async function setNativeSearchEnhancementsEnabled(
  enabled: boolean,
  expectedSessionId: string,
): Promise<void> {
  await openNativeSearchSettings();
  if ((await readNativeSearchSwitch()) !== enabled) {
    await clickTestIdByDom(TID_SETTINGS_NATIVE_SEARCH_SWITCH, {
      timeout: 15_000,
      timeoutMsg: "Enhanced Find and Grep toggle is not clickable",
    });
  }
  await browser.waitUntil(
    async () => {
      const checked = await readNativeSearchSwitch();
      const persisted = (await readSettings()).nativeSearchEnhancementsEnabled;
      return checked === enabled && persisted === enabled;
    },
    {
      timeout: 15_000,
      timeoutMsg: `Enhanced Find and Grep setting was not persisted as ${String(enabled)}`,
    },
  );
  await closeSettings(expectedSessionId);
}

function readNativeSearchSwitch(): Promise<boolean | null> {
  return browser.execute((switchTestId) => {
    const control = document.querySelector<HTMLElement>(`[data-testid="${switchTestId}"]`);
    if (!control) return null;
    return (
      control.getAttribute("aria-checked") === "true" ||
      control.getAttribute("data-state") === "checked"
    );
  }, TID_SETTINGS_NATIVE_SEARCH_SWITCH);
}

async function requireActiveSessionId(): Promise<string> {
  const sessionId = (await getV4PaneSnapshot()).sessionId;
  if (!sessionId || sessionId === "draft") {
    throw new Error(`V4 pane has no active Session: ${String(sessionId)}`);
  }
  return sessionId;
}

async function waitForBashOutput(toolCallId: string): Promise<string> {
  let latestOutput: string | null = null;
  await browser.waitUntil(
    async () => {
      await expandAssistantHistoriesWithContent();
      await expandVisibleSummaryGroups();
      await browser.execute(
        (id, summaryTriggerPrefix) => {
          const block = document.querySelector<HTMLElement>(`[data-tool-call-id="${id}"]`);
          const trigger = block?.querySelector<HTMLElement>(
            `[data-testid^="${summaryTriggerPrefix}-"][aria-expanded]`,
          );
          if (trigger?.getAttribute("aria-expanded") === "false") {
            trigger.click();
          }
        },
        toolCallId,
        TID_TOOL_SUMMARY_TRIGGER,
      );
      const diagnostics = await getToolCallDiagnostics({
        type: "toolCallId",
        value: toolCallId,
      });
      latestOutput = diagnostics.matchedBlock?.text ?? null;
      return (
        diagnostics.matchedBlock?.status === "completed" &&
        latestOutput?.includes("ripgrep ") === true
      );
    },
    {
      timeout: 60_000,
      timeoutMsg: `Did not read real Bash output: ${toolCallId}`,
    },
  );
  if (!latestOutput) {
    throw new Error(`Bash output is empty: ${toolCallId}`);
  }
  return normalizeOutput(latestOutput);
}

function assertEnabledOutput(output: string): void {
  expect(output).toContain("grep-kind=function");
  expect(output).toContain("ugrep 7.8.4");
  expect(output).toContain("ripgrep ");
  if (process.platform === "win32") {
    expect(output).toContain("find-kind=file");
    expect(output).toContain("GNU findutils");
  } else {
    expect(output).toContain("find-kind=function");
    expect(output).toContain("bfs 4.1.1");
  }
}

function assertDisabledOutput(output: string): void {
  expect(output).toContain("find-kind=file");
  expect(output).toContain("grep-kind=file");
  expect(output).toContain("__E2E_NSE_FIND_RESULT__\n.");
  expect(output).toContain("__E2E_NSE_GREP_RESULT__\nneedle");
  expect(output).toContain("ripgrep ");
  expect(output).not.toContain("bfs 4.1.1");
  expect(output).not.toContain("ugrep 7.8.4");
}

function readRgVersion(output: string): string {
  const version = output.match(/ripgrep [^\n]+/)?.[0]?.trim();
  if (!version) throw new Error(`Bash output is missing the ripgrep version: ${output}`);
  return version;
}

function normalizeOutput(output: string): string {
  return output.replaceAll("\\", "/").replaceAll("\r\n", "\n");
}
