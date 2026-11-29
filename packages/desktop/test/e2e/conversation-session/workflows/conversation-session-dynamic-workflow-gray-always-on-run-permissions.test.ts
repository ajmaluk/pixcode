import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { TID_CHAT_WORKFLOW_RUN_DIGEST } from "@pixcode/shared";
import { clearAppData, pinE2ELocale } from "#e2e/helpers/desktop-app";
import { resolveE2ERuntimePath } from "#e2e/helpers/e2e-runtime-paths";
import {
  approveV4Permission,
  denyV4PermissionWithFeedback,
  getV4ConfigProjection,
  getV4PaneSnapshot,
  hasV4PermissionDialog,
  prepareV4ConversationE2E,
  sendV4Prompt,
  switchV4Mode,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";
import {
  countUpstreamRequests,
  getLatestUpstreamToolResultByToolCallId,
  getUpstreamRequestEvidence,
} from "#e2e/helpers/conversation-session-network";

// Permissions inside a run (docs/dynamic-workflow/launch.md "Permissions inside a run"): The subagent runs in the session that initiated the run.
// In terms of permission mode, the mode is set when building the run (recorded in the subagentPermissionMode of run-launched), and subsequent session mode changes will not affect it.
// Flying run. The query of the sub-agent is issued with the id of the parent session, and the permission window is drawn in the parent session with "Sub-Agent · <name> (<siteId>@<serial number>)"
// source logo and does not provide "full access".
//
// The file name contains `gray-always-on`: configure the mock gateway to issue alwaysOn according to the file name, and the workflow tool will be in the tool set.
// case-local Playback only determines model calls (main agent vs. subagent); true Skill, compile, confirm window,run Engine, permission determination,
// Bash execution and completion notification go through the product link. The session mode is set by composer's mode selector and takes effect with the next send.
// The mode-fixed run uses `world.run("node", …)` to wait for a gate file; the case writes the gate file only after the session changes mode, without relying on timing.
const RUN_DIGEST = `[data-testid^="${TID_CHAT_WORKFLOW_RUN_DIGEST}"]`;
const DENY_FEEDBACK = "E2E_DWM_DENY_FEEDBACK do not write files this time";
const KEEP_GATE = "dwm-gate-keep";
const OUTPUT_FILES = ["dwm-ask.txt", "dwm-yolo.txt", "dwm-keep.txt", "dwm-keep-main.txt"];

interface SubagentAskSnapshot {
  parentSessionId: string | null;
  badgeText: string;
  badgeTitle: string;
  options: Array<{ kind: string; label: string }>;
  text: string;
}

describe("Dynamic workflow · Permission query in run", () => {
  before(async () => {
    await prepareV4ConversationE2E();
    // Assert Chinese copy: fixed interface language, does not follow the host system language (default English in the container).
    await pinE2ELocale("zh-CN");
    await Promise.all(
      [KEEP_GATE, ...OUTPUT_FILES].map((name) => rm(resolveE2ERuntimePath(name), { force: true })),
    );
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it('Run from DWM-01 Build session: The subagent\'s Bash pops up a permission window in the parent session, with the "Subagent · Writer A (...@...)" logo, and does not provide full access', async function () {
    this.timeout(240000);
    await useSessionMode("build");
    await sendV4Prompt("E2E_DWM_ASK_START use a workflow to make a subagent write a file.");
    await approveWorkflowWindow();
    const runId = await readLaunchedRunId("toolu_dwm_ask_create");

    const ask = await waitForSubagentAsk("E2E_DWM_ASK_OUTPUT");
    // Ask the parent session: The permission window is drawn in the pane of the session that initiated the run.
    expect(ask.parentSessionId).toBe((await getV4PaneSnapshot()).sessionId);
    expect(ask.badgeText).toMatch(/^子智能体 · Writer A \(\S+@\d+\)$/);
    expect(ask.badgeTitle).toContain("Writer A");
    // Same options as normal subagent: allow/deny, never provide full access.
    const kinds = ask.options.map((option) => option.kind);
    expect(kinds).toContain("allowOnce");
    expect(kinds).toContain("rejectOnce");
    for (const option of ask.options) {
      expect(option.label).not.toMatch(/完全访问|Full access/);
    }
    // Not answered yet: The command has not been executed, but run is waiting.
    await expect(readFile(resolveE2ERuntimePath("dwm-ask.txt"), "utf8")).rejects.toMatchObject({
      code: "ENOENT",
    });
    expect(await runDigest(runId).getAttribute("data-workflow-run-status")).toBe("running");
  });

  it("DWM-02 Rejection: The subagent's next request continues with the rejected tool result (including feedback). After the answer, the run is completed and the file is not written.", async function () {
    this.timeout(240000);
    expect(await denyV4PermissionWithFeedback(DENY_FEEDBACK)).toBe(true);

    await browser.waitUntil(
      async () =>
        (await getLatestUpstreamToolResultByToolCallId("toolu_dwm_ask_agent_bash")) !== null,
      {
        timeout: 60000,
        timeoutMsg: "the subagent next request did not carry the Bash tool result",
      },
    );
    const denied = await getLatestUpstreamToolResultByToolCallId("toolu_dwm_ask_agent_bash");
    expect(denied?.isError).toBe(true);
    expect(denied?.content).toContain("E2E_DWM_DENY_FEEDBACK");
    expect(denied?.content).not.toContain("E2E_DWM_ASK_OUTPUT\n");

    // The subagent answers as usual, the run is completed, and the main agent is awakened by the notification; the notification contains the subagent's answer.
    await waitForV4AssistantMessageContaining("E2E_DWM_ASK_DONE", 120000);
    const [notified] = await getUpstreamRequestEvidence({
      lastUserMessageIncludes: ["<task-notification>", "E2E_DWM_ASK_RESULT"],
    });
    expect(JSON.stringify(notified?.requestJson)).toContain("E2E_DWM_ASK_ANSWER");
    await waitForV4Pane((pane) => !pane.canStop, "the notification turn did not finish", 60000);
    expect(await hasV4PermissionDialog()).toBe(false);
    await expect(readFile(resolveE2ERuntimePath("dwm-ask.txt"), "utf8")).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("DWM-03 run from the full access session: the confirmation window still appears; the subagent's Bash is executed directly without popping up the permission window.", async function () {
    this.timeout(240000);
    await useSessionMode("yolo");
    await sendV4Prompt("E2E_DWM_YOLO_START use a workflow to make a subagent write a file.");
    // CreateWorkflow statement alwaysAsk: also ask under full access (launch.md "Why the window always appears").
    await approveWorkflowWindow();
    await readLaunchedRunId("toolu_dwm_yolo_create");

    const result = await waitForToolResultWithoutAsk("toolu_dwm_yolo_agent_bash");
    expect(result.isError).toBe(false);
    expect(result.content).toContain("E2E_DWM_YOLO_OUTPUT");
    expect(await readFile(resolveE2ERuntimePath("dwm-yolo.txt"), "utf8")).toBe(
      "E2E_DWM_YOLO_OUTPUT\n",
    );
    await waitForV4AssistantMessageContaining("E2E_DWM_YOLO_DONE", 120000);
    await waitForV4Pane((pane) => !pane.canStop, "the notification turn did not finish", 60000);
  });

  it("DWM-04 run maintains the mode when the run was built: when the run from Build stops on the gate, the session is changed to full access, and the Bash of the subagent still asks to allow writing once.", async function () {
    this.timeout(300000);
    await useSessionMode("build");
    await sendV4Prompt(
      "E2E_DWM_KEEP_START use a workflow to make a subagent write a file after release.",
    );
    await approveWorkflowWindow();
    const runId = await readLaunchedRunId("toolu_dwm_keep_create");
    await waitForV4AssistantMessageContaining("E2E_DWM_KEEP_STARTED", 60000);
    await waitForV4Pane((pane) => !pane.canStop, "the launch turn did not finish", 30000);
    expect(await runDigest(runId).getAttribute("data-workflow-run-status")).toBe("running");
    // The gate is not open: the sub-agent has not started yet.
    expect(await countUpstreamRequests({ lastUserMessageIncludes: ["E2E_DWM_KEEP_TASK"] })).toBe(0);

    // Change the session to full access and send a sentence: The main agent does not ask for its own Bash this round, proving that the session is in YOLO.
    await useSessionMode("yolo");
    await sendV4Prompt("E2E_DWM_KEEP_SWITCH switch to full access and run a command.");
    const mainResult = await waitForToolResultWithoutAsk("toolu_dwm_keep_main_bash");
    expect(mainResult.isError).toBe(false);
    await waitForV4AssistantMessageContaining("E2E_DWM_KEEP_SWITCHED", 60000);
    await waitForV4Pane((pane) => !pane.canStop, "the mode-switch turn did not finish", 30000);

    await openGate(KEEP_GATE);
    // What run remembers is Build: the subagent still asks.
    const ask = await waitForSubagentAsk("E2E_DWM_KEEP_OUTPUT");
    expect(ask.badgeText).toMatch(/^子智能体 · Writer C \(\S+@\d+\)$/);
    expect(ask.options.map((option) => option.label).join("|")).not.toMatch(/完全访问|Full access/);
    expect(await approveV4Permission()).toBe(true);

    await browser.waitUntil(
      async () =>
        (await getLatestUpstreamToolResultByToolCallId("toolu_dwm_keep_agent_bash")) !== null,
      {
        timeout: 60000,
        timeoutMsg: "the subagent next request did not carry the Bash tool result",
      },
    );
    const allowed = await getLatestUpstreamToolResultByToolCallId("toolu_dwm_keep_agent_bash");
    expect(allowed?.isError).toBe(false);
    expect(allowed?.content).toContain("E2E_DWM_KEEP_OUTPUT");
    expect(await readFile(resolveE2ERuntimePath("dwm-keep.txt"), "utf8")).toBe(
      "E2E_DWM_KEEP_OUTPUT\n",
    );
    await waitForV4AssistantMessageContaining("E2E_DWM_KEEP_DONE", 120000);
    await waitForV4Pane((pane) => !pane.canStop, "the notification turn did not finish", 60000);
  });
});

function runDigest(runId: string) {
  return $(`${RUN_DIGEST}[data-workflow-run-id="${runId}"]`);
}

/** Change the mode in the composer selector; it only changes the draft, and the next send brings the mode to the session. */
async function useSessionMode(mode: "build" | "yolo") {
  await switchV4Mode(mode);
  await browser.waitUntil(async () => (await getV4ConfigProjection()).mode === mode, {
    timeout: 30000,
    timeoutMsg: `composer did not switch to mode=${mode}`,
  });
}

/**
 * Only approve workflow confirmation windows. The general approveV4Permission will click the first item again while the window is still open, and the subagent's query will pop up immediately.
 * It will be mistakenly approved; only the window with the workflow block is recognized here.
 */
async function approveWorkflowWindow() {
  const clickAllow = () =>
    browser.execute(() => {
      const block = document.querySelector('[data-workflow-permission-block="true"]');
      const dock = block?.closest<HTMLElement>('[data-v4-composer-dock="true"]');
      const option = dock?.querySelector<HTMLButtonElement>(
        'button[role="option"][data-permission-option-kind="allowOnce"]',
      );
      option?.click();
      return Boolean(option);
    });
  await browser.waitUntil(clickAllow, {
    timeout: 60000,
    timeoutMsg: "the workflow confirmation window did not appear",
  });
  await browser.waitUntil(
    async () => {
      const open = await browser.execute(() =>
        Boolean(document.querySelector('[data-workflow-permission-block="true"]')),
      );
      if (open) await clickAllow();
      return !open;
    },
    { timeout: 15000, timeoutMsg: "the workflow confirmation window did not close after approval" },
  );
}

/** The tool result of CreateWorkflow writes the id of the new run. */
async function readLaunchedRunId(toolCallId: string) {
  await browser.waitUntil(
    async () => (await getLatestUpstreamToolResultByToolCallId(toolCallId))?.isError === false,
    { timeout: 60000, timeoutMsg: `${toolCallId} did not execute successfully` },
  );
  const result = await getLatestUpstreamToolResultByToolCallId(toolCallId);
  const launched = /started in the background with ID: (\S+?)\./.exec(result?.content ?? "");
  expect(launched).not.toBeNull();
  return launched![1]!;
}

/** Wait for the permission window with the subagent source logo and this command to appear in the parent session. */
async function waitForSubagentAsk(commandMarker: string): Promise<SubagentAskSnapshot> {
  let latest: SubagentAskSnapshot | null = null;
  await browser.waitUntil(
    async () => {
      latest = await readSubagentAsk();
      return Boolean(latest?.badgeText && latest.text.includes(commandMarker));
    },
    {
      timeout: 90000,
      timeoutMsg: `the parent session did not show the subagent permission window; latest=${JSON.stringify(latest)}`,
    },
  );
  return latest!;
}

function readSubagentAsk(): Promise<SubagentAskSnapshot | null> {
  return browser.execute(() => {
    const normalize = (value: string | null | undefined) => (value ?? "").replace(/ /g, " ").trim();
    const listbox = Array.from(document.querySelectorAll<HTMLElement>('[role="listbox"]')).find(
      (element) =>
        ["Permission required", "需要权限"].includes(normalize(element.getAttribute("aria-label"))),
    );
    const dock = listbox?.closest<HTMLElement>('[data-v4-composer-dock="true"]');
    const badge = dock?.querySelector<HTMLElement>('[data-interaction-origin-badge="subagent"]');
    if (!listbox || !dock || !badge) return null;
    return {
      parentSessionId:
        dock
          .closest<HTMLElement>('[data-testid^="v4-session-pane-"]')
          ?.getAttribute("data-session-id") ?? null,
      // The logo is truncated by width and the full text is in the DOM and tooltip.
      badgeText: normalize(badge.textContent),
      badgeTitle: normalize(badge.getAttribute("title")),
      options: Array.from(listbox.querySelectorAll<HTMLElement>('button[role="option"]')).map(
        (option) => ({
          kind: option.getAttribute("data-permission-option-kind") ?? "",
          label: normalize(
            `${option.getAttribute("aria-label") ?? ""} ${option.textContent ?? ""}`,
          ),
        }),
      ),
      text: normalize(dock.textContent),
    };
  });
}

/** Wait for the result of a certain Bash tool to enter the next request; fail once the permission window appears on the way (you should not ask here). */
async function waitForToolResultWithoutAsk(toolCallId: string) {
  let asked = false;
  await browser.waitUntil(
    async () => {
      if (await hasV4PermissionDialog()) {
        asked = true;
        return true;
      }
      return (await getLatestUpstreamToolResultByToolCallId(toolCallId)) !== null;
    },
    { timeout: 90000, timeoutMsg: `the tool result of ${toolCallId} did not appear` },
  );
  if (asked) {
    throw new Error(
      `${toolCallId} popped a permission window: it should not ask under full access; ask=${JSON.stringify(await readSubagentAsk())}`,
    );
  }
  return (await getLatestUpstreamToolResultByToolCallId(toolCallId))!;
}

/** Write the gate file: `world.run("node", …)` in the script will exit when it sees it, and run will go down to the sub-agent. */
async function openGate(name: string) {
  const path = resolveE2ERuntimePath(name);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, "open\n");
}
