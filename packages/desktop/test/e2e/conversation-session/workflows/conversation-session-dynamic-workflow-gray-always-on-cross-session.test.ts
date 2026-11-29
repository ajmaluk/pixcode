import { clearAppData, pinE2ELocale } from "#e2e/helpers/desktop-app";
import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import {
  approveV4Permission,
  getV4PaneSnapshot,
  hasV4PermissionDialog,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
  waitForV4PermissionDialog,
} from "#e2e/helpers/v4-conversation";
import {
  getLatestUpstreamToolResultByToolCallId,
  getUpstreamRequestEvidence,
} from "#e2e/helpers/conversation-session-network";

// run and other sessions (docs/dynamic-workflow/launch.md "Amending this session's runs", `FillWorkflowHole`
// 「Approval」、docs/dynamic-workflow/presentation.md「The sidebar run line」、
// docs/dynamic-workflow/transcript-and-notifications.md):
// run belongs to the session that initiated it; when switching to another session, it proceeds as usual, and the notification only wakes up its own session.
// In other sessions, you have to go through the confirmation window to move it (complete, revise).
//
// The file name contains `gray-always-on`: configure the mock gateway to issue alwaysOn according to the file name, and the workflow tool will be in the tool set.
// case-local Playback only determines model calls; session switching,run The engine, associated session determination, confirmation window and notification delivery follow the product link.
// The answers of the two subagents are suspended using controlled flow, and are released by the use case after switching to another session, without delaying the timing.
const RUN_NAME = "E2E cross-session research";
const HOLE_RUN_NAME = "E2E cross-session hole";
const COMPLETION_CARD = '[data-workflow-completion-card="true"]';
const NOTIFICATION_ROW = '[data-testid^="chat-workflow-notification-row-"]';
const digestOf = (runId: string) =>
  $(`[data-workflow-run-digest="true"][data-workflow-run-id="${runId}"]`);
const runLineOf = (sessionId: string) =>
  $(`[data-testid="task-item-${sessionId}"] [data-workflow-run-line="true"]`);

let sessionA = "";
let sessionB = "";
let sessionHoleOwner = "";
let runId = "";
let holeRunId = "";

// The replayed `{{latestWorkflowRunId}}` reads only the blank notification shape in the current request. Model from `ListWorkflowRuns` or user
// The run id obtained from other sessions is the same: here the real id is brought by the user message, and the determination of the session to which it belongs is still determined by the product reading the run record.
const carryRunId = (id: string) => `<workflow-hole><run-id>${id}</run-id></workflow-hole>`;

async function readSessionId(): Promise<string> {
  const { sessionId } = await getV4PaneSnapshot();
  if (!sessionId) throw new Error("the main pane did not open a session");
  return sessionId;
}

async function startSessionAndWaitForReply(prompt: string, reply: string): Promise<string> {
  await startNewV4Draft();
  await sendV4Prompt(prompt);
  await waitForV4AssistantMessageContaining(reply, 60000);
  await waitForV4Pane(
    (pane) => pane.sessionId !== "draft" && !pane.canStop,
    "the new session did not finish replying",
  );
  return readSessionId();
}

async function readStationStatuses(id: string): Promise<string[]> {
  const stations = await digestOf(id).$$('[data-testid="workflow-timeline-station"]');
  const statuses: string[] = [];
  for (const station of stations) {
    statuses.push((await station.getAttribute("data-station-status")) ?? "");
  }
  return statuses;
}

async function readPillStatuses(id: string): Promise<Record<string, string>> {
  const statuses: Record<string, string> = {};
  for (const pill of await digestOf(id).$$('[data-testid="workflow-agent-pill"]')) {
    // Reason for failure: a6fb6916a8 added sr-only "completed" text to the completed sub-agent pill, and the entire pill
    // The text becomes "name + status". The name only reads `.wf-pill-name`, the status still reads data-agent-status.
    const name = (await pill.$(".wf-pill-name").getText()).trim();
    statuses[name] = (await pill.getAttribute("data-agent-status")) ?? "";
  }
  return statuses;
}

async function waitForRunLineText(sessionId: string, text: string, timeoutMsg: string) {
  await browser.waitUntil(
    async () => {
      const line = runLineOf(sessionId);
      return (await line.isExisting()) && (await line.getText()).includes(text);
    },
    { timeout: 120000, timeoutMsg },
  );
}

const readPermissionWindowText = () =>
  browser.execute(() => {
    const listbox = Array.from(document.querySelectorAll<HTMLElement>('[role="listbox"]')).find(
      (element) =>
        ["Permission required", "需要权限"].includes(element.getAttribute("aria-label") ?? ""),
    );
    return listbox?.closest<HTMLElement>(".bg-popover")?.innerText ?? "";
  });

async function waitForToolResult(toolCallId: string) {
  await browser.waitUntil(
    async () => Boolean(await getLatestUpstreamToolResultByToolCallId(toolCallId)),
    { timeout: 60000, timeoutMsg: `the tool result of ${toolCallId} did not return to the model` },
  );
  return (await getLatestUpstreamToolResultByToolCallId(toolCallId))!;
}

describe("Dynamic workflow · run and other sessions", () => {
  before(async () => {
    await prepareV4ConversationE2E();
    // Assert Chinese copy: fixed interface language, does not follow the host system language (default English in the container).
    await pinE2ELocale("zh-CN");
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DWW-01 When switching to another session, run continues to advance as usual: A's sidebar running lines have caught up with the stage, but B has no running lines; switching back to A, the run card has caught up with the progress.", async function () {
    this.timeout(300000);
    await sendV4Prompt("E2E_DWW_A_START use a workflow to research the material and summarize it.");
    await approveV4Permission();
    await browser.waitUntil(
      async () =>
        (await getLatestUpstreamToolResultByToolCallId("toolu_dww_create"))?.isError === false,
      { timeout: 60000, timeoutMsg: "CreateWorkflow did not execute successfully" },
    );
    const toolResult = await getLatestUpstreamToolResultByToolCallId("toolu_dww_create");
    const launched = /started in the background with ID: (\S+?)\./.exec(toolResult?.content ?? "");
    expect(launched).not.toBeNull();
    runId = launched![1]!;
    await waitForV4AssistantMessageContaining("E2E_DWW_A_STARTED", 60000);
    await waitForV4Pane((pane) => !pane.canStop, "the launch reply of session A did not finish");
    sessionA = await readSessionId();

    // The first-stage subagent is hung: the run stops at "Research".
    await digestOf(runId).waitForDisplayed({ timeout: 120000 });
    await browser.waitUntil(
      async () => (await readPillStatuses(runId))["Researcher"] === "running",
      {
        timeout: 120000,
        timeoutMsg: "the researcher did not enter the running state",
      },
    );
    await waitForRunLineText(
      sessionA,
      "Research",
      "the sidebar run line of A did not write the current phase Research",
    );

    // Cut to B: There is no run here, and the run line of A is still there (live run is always drawn, regardless of whether the session is open).
    sessionB = await startSessionAndWaitForReply(
      "E2E_DWW_B_HELLO this session is unrelated to the workflow.",
      "E2E_DWW_B_REPLY",
    );
    expect(sessionB).not.toBe(sessionA);
    await expect(digestOf(runId)).not.toBeDisplayed();
    await expect(runLineOf(sessionB)).not.toBeExisting();
    await waitForRunLineText(
      sessionA,
      "Research",
      "the run line of A was lost after switching to B",
    );

    // The first stage is released when B is in the foreground: the data in the side column comes from the index, and even if A is not opened, it must keep up with the "summary".
    await releaseControlledReplay("dww-agent-a");
    await waitForRunLineText(
      sessionA,
      "Summarize",
      "the sidebar run line of A did not catch up with Summarize while A was in the background",
    );
    expect(await runLineOf(sessionA).getAttribute("data-run-status")).toBe("running");
    await expect(runLineOf(sessionB)).not.toBeExisting();

    // Switch back to A: The card is directly the latest progress during the period of departure, not what it was like before leaving.
    await selectV4TaskById(sessionA);
    await digestOf(runId).waitForDisplayed({ timeout: 60000 });
    await browser.waitUntil(
      async () => {
        const pills = await readPillStatuses(runId);
        return pills["Researcher"] === "done" && pills["Summarizer"] === "running";
      },
      {
        timeout: 60000,
        timeoutMsg: "the run card of A did not catch up with progress made while away",
      },
    );
    expect(await readStationStatuses(runId)).toEqual(["done", "running"]);
    expect(await digestOf(runId).getAttribute("data-workflow-run-status")).toBe("running");
    await waitForRunLineText(
      sessionA,
      "Summarize",
      "the sidebar run line no longer writes Summarize after switching back to A",
    );
  });

  it("DWW-02 run ends when B is in the foreground: only A's model is woken up, and B's request does not include it; A's run line writes \"Completed\" and is left until A is opened. After opening, it is folded and the notification line and completion card are seen.", async function () {
    this.timeout(300000);
    await selectV4TaskById(sessionB);
    await releaseControlledReplay("dww-agent-c");

    // Ended and unacknowledged: The running line is replaced with a neutral word and remains until the session is opened (presentation.md "Acknowledgement").
    await waitForRunLineText(sessionA, "已完成", "the run line of A did not write Completed");
    expect(await runLineOf(sessionA).getAttribute("data-run-status")).toBe("completed");

    // Only wake up A: The completion notification is a request for A's session, with A's history.
    await browser.waitUntil(
      async () => {
        const [wake] = await getUpstreamRequestEvidence({
          includes: [`<description>${RUN_NAME}</description>`],
          lastUserMessageIncludes: ["<task-notification>"],
        });
        return wake?.statusCode === 200;
      },
      { timeout: 120000, timeoutMsg: "the model of A did not receive the completion notification" },
    );
    const wakes = await getUpstreamRequestEvidence({
      includes: [`<description>${RUN_NAME}</description>`],
      lastUserMessageIncludes: ["<task-notification>"],
    });
    expect(wakes.map((wake) => wake.fixtureId)).toEqual(["dww-notified"]);
    const wakeBody = JSON.stringify(wakes[0]?.requestJson);
    expect(wakeBody).toContain("E2E_DWW_A_START");
    expect(wakeBody).not.toContain("E2E_DWW_B_HELLO");

    // Nothing happens on B's side: no notification lines at the front desk, no completion cards, and no wake-up rounds.
    expect((await getV4PaneSnapshot()).sessionId).toBe(sessionB);
    await expect($(NOTIFICATION_ROW)).not.toBeDisplayed();
    await expect($(COMPLETION_CARD)).not.toBeDisplayed();
    await expect(runLineOf(sessionB)).not.toBeExisting();

    // B's request for the next round is evidence: if the notification is voted to B by mistake, it will appear in the history of this round.
    await sendV4Prompt("E2E_DWW_B_AFTER say something else.");
    await waitForV4AssistantMessageContaining("E2E_DWW_B_AFTER_REPLY", 60000);
    await waitForV4Pane((pane) => !pane.canStop, "the reply of session B did not finish");
    const bRequests = await getUpstreamRequestEvidence({ includes: ["E2E_DWW_B_HELLO"] });
    expect(bRequests.length).toBeGreaterThanOrEqual(2);
    for (const request of bRequests) {
      const body = JSON.stringify(request.requestJson);
      expect(body).not.toContain(runId);
      expect(body).not.toContain(RUN_NAME);
    }

    // Open A: Confirm this run and close the run line; the notification line and completion card are both on this side of A.
    await waitForRunLineText(
      sessionA,
      "已完成",
      "the run line of A should not collapse after B turn",
    );
    await selectV4TaskById(sessionA);
    await browser.waitUntil(async () => !(await runLineOf(sessionA).isExisting()), {
      timeout: 30000,
      timeoutMsg: "the run line of the finished run did not collapse after opening A",
    });
    await waitForV4AssistantMessageContaining("E2E_DWW_A_DONE", 60000);
    const row = await $(NOTIFICATION_ROW);
    await row.waitForDisplayed({ timeout: 60000 });
    expect(await row.getText()).toContain("工作流已完成");
    expect(await row.getText()).toContain(RUN_NAME);
    const card = await $(COMPLETION_CARD);
    await card.waitForDisplayed({ timeout: 60000 });
    expect(await (await card.$('[data-testid="workflow-card-name"]').getText()).trim()).toBe(
      RUN_NAME,
    );
    await browser.waitUntil(
      async () =>
        (await card
          .$('[data-testid="workflow-completion-figure-subagents"]')
          .getAttribute("data-value")) === "2" &&
        (await card
          .$('[data-testid="workflow-completion-figure-phases"]')
          .getAttribute("data-value")) === "2",
      { timeout: 10000, timeoutMsg: "the completion card subagent / phase numbers are not 2 / 2" },
    );
  });

  it("DWW-03 B's model completes the blank space of other sessions: the engine is out of reach in A's process, so it directly rejects and explains the next step without a pop-up window; the naked site id will not appear in the window; run stays on the blank space as it is.", async function () {
    this.timeout(300000);
    await startNewV4Draft();
    await sendV4Prompt("E2E_DWW_H_START demonstrate a workflow hole.");
    await approveV4Permission();
    await browser.waitUntil(
      async () =>
        (await getLatestUpstreamToolResultByToolCallId("toolu_dww_h_create"))?.isError === false,
      {
        timeout: 60000,
        timeoutMsg: "CreateWorkflow for the hole run did not execute successfully",
      },
    );
    const toolResult = await getLatestUpstreamToolResultByToolCallId("toolu_dww_h_create");
    const launched = /started in the background with ID: (\S+?)\./.exec(toolResult?.content ?? "");
    expect(launched).not.toBeNull();
    holeRunId = launched![1]!;
    await waitForV4AssistantMessageContaining("E2E_DWW_H_WAITING", 120000);
    await waitForV4Pane(
      (pane) => !pane.canStop,
      "the reply to the hole notification did not finish",
    );
    sessionHoleOwner = await readSessionId();

    await selectV4TaskById(sessionB);
    await sendV4Prompt(`E2E_DWW_CROSS_FILL fill the hole in this run.${carryRunId(holeRunId)}`);

    // Here, a pop-up window appeared first and was rejected after the user approved it (launch.md "Approval").
    const refused = await waitForToolResult("toolu_dww_cross_fill");
    expect(refused.isError).toBe(true);
    expect(refused.content).toContain("hole_not_waiting");
    expect(refused.content).toContain("the session that started it");
    expect(await hasV4PermissionDialog()).toBe(false);
    await waitForV4Pane((pane) => !pane.canStop, "the turn did not settle after B was denied");
    // The run line remains under run's own session, with the space left open.
    await waitForRunLineText(
      sessionHoleOwner,
      "Decide grouping · 等待补全",
      "the run should not change after denial",
    );
    await expect(runLineOf(sessionB)).not.toBeExisting();
  });

  it("DWW-04 B's model revision is still running in other sessions: this process cannot stop it, it will be rejected directly without a pop-up window, and it cannot afford a new run, and the run will stay on the blank space as it is.", async function () {
    this.timeout(180000);
    await sendV4Prompt(`E2E_DWW_CROSS_AMEND adjust this run.${carryRunId(holeRunId)}`);
    const refused = await waitForToolResult("toolu_dww_cross_amend");
    expect(refused.isError).toBe(true);
    expect(refused.content).toContain("workflow_run_held_elsewhere");
    expect(await hasV4PermissionDialog()).toBe(false);
    await waitForV4Pane((pane) => !pane.canStop, "the turn did not settle after B was denied");
    await waitForRunLineText(
      sessionHoleOwner,
      "Decide grouping · 等待补全",
      "the run should not change after denial",
    );
    expect(await runLineOf(sessionHoleOwner).getAttribute("data-run-id")).toBe(holeRunId);
    await expect(runLineOf(sessionB)).not.toBeExisting();
  });

  it('DWW-05 Return to run\'s own session: the same place is left blank and the same completion is directly connected to run without a pop-up window; the notification line is translated as "Blank has been completed", and only this session is returned after the notification is completed', async function () {
    this.timeout(240000);
    await selectV4TaskById(sessionHoleOwner);
    await sendV4Prompt("E2E_DWW_H_OWN_FILL fill the decision grouping hole.");
    // No one has clicked on the window: the successful return of the tool itself proves that there is no confirmation window for this step (launch.md "Approval").
    await browser.waitUntil(
      async () =>
        (await getLatestUpstreamToolResultByToolCallId("toolu_dww_h_own_fill"))?.isError === false,
      {
        timeout: 60000,
        timeoutMsg:
          "the session-local FillWorkflowHole did not execute successfully (it may be waiting for a confirmation window)",
      },
    );
    expect(await hasV4PermissionDialog()).toBe(false);

    await waitForV4AssistantMessageContaining("E2E_DWW_H_DONE", 120000);
    const notices = await getUpstreamRequestEvidence({
      includes: [`<description>${HOLE_RUN_NAME}</description>`],
      lastUserMessageIncludes: ["<task-notification>"],
    });
    expect(notices.map((notice) => notice.fixtureId)).toEqual(["dww-h-notified"]);
    const noticeBody = JSON.stringify(notices[0]?.requestJson);
    expect(noticeBody).toContain("E2E_DWW_H_START");
    expect(noticeBody).not.toContain("E2E_DWW_CROSS_FILL");

    const filledRow = await $(`${NOTIFICATION_ROW}[data-hole-state="filled"]`);
    await filledRow.waitForExist({ timeout: 60000 });
    await browser.waitUntil(
      async () => String(await filledRow.getProperty("textContent")).includes("Hole filled"),
      { timeout: 15000, timeoutMsg: "the notification row did not change to the hole-filled copy" },
    );
    await digestOf(holeRunId).waitForExist({ timeout: 60000 });
    expect(await digestOf(holeRunId).getAttribute("data-workflow-run-status")).toBe("completed");
    // run ends while the session is open: the run line is collapsed.
    await browser.waitUntil(async () => !(await runLineOf(sessionHoleOwner).isExisting()), {
      timeout: 30000,
      timeoutMsg:
        "a run that finished while the session was in the foreground still leaves a run line in the sidebar",
    });
  });

  it('DWW-06 B\'s model revision for a run that has ended in another session: pop up "Adjust this workflow?", after approval, the new run will be completed under the name of B, the run name will be used, and the notification will be returned to B', async function () {
    this.timeout(240000);
    await selectV4TaskById(sessionB);
    await sendV4Prompt(`E2E_DWW_B_AMEND adjust this run.${carryRunId(holeRunId)}`);
    await waitForV4PermissionDialog();
    await browser.waitUntil(
      async () => (await readPermissionWindowText()).includes("调整此工作流？"),
      {
        timeout: 30000,
        timeoutMsg: "the confirmation window of B is not the adjust-workflow window",
      },
    );
    await approveV4Permission();
    const amended = await waitForToolResult("toolu_dww_b_amend");
    expect(amended.isError).toBe(false);
    expect(amended.content).toContain(holeRunId);

    await waitForV4AssistantMessageContaining("E2E_DWW_B_AMEND_DONE", 120000);
    const notices = await getUpstreamRequestEvidence({
      includes: [`<description>${HOLE_RUN_NAME}</description>`, "E2E_DWW_B_AMEND"],
      lastUserMessageIncludes: ["<task-notification>"],
    });
    expect(notices.map((notice) => notice.fixtureId)).toEqual(["dww-b-amend-notified"]);
  });
});
