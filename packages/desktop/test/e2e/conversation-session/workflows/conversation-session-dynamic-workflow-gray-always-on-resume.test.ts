import { openStatusCapsule } from "#e2e/helpers/status-capsule";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  countUpstreamRequests,
  getLatestUpstreamToolResultByToolCallId,
  waitForUpstreamRequest,
  type UpstreamRequestQuery,
} from "#e2e/helpers/conversation-session-network";
import { reloadElectronSessionSafely } from "#e2e/helpers/e2e-electron-reload";
import { DEFAULT_WORKSPACE, clearAppData, pinE2ELocale } from "#e2e/helpers/desktop-app";
import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import {
  approveV4Permission,
  getV4ComposerBackgroundWorkCounts,
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  scrollV4TimelineToTop,
  selectV4TaskById,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";
import { isOutsideClosedHistory, openClosedHistoryFolds } from "#e2e/helpers/v4-history-folds";

// Resume a stopped run (docs/dynamic-workflow/presentation.md "The run card" "The run pane",
// docs/dynamic-workflow/transcript-and-notifications.md「Reminding an idle main agent」「The time figure」、
// docs/dynamic-workflow/launch.md「The `FillWorkflowHole` tool」、
// apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md「Resume by replay」「Cancel and resume」）
// Three desktop links:
// - Resume from the run card after the user stops: completed ask and world.run are answered by journal, and unfinished ask is re-executed;
// - Completely restart the cut-off run to recover from the side panel: the same run id, the only final state notification;
// - The main agent uses ResumeWorkflowRun to resume: when it is stopped, the completion is rejected and points to resume. After the resume, it is left blank and asked again, and the run is completed after completion.
//
// case-local Playback only determines the answers of the main model and sub-agents; stop, close, replay, blank and notification all go through the product link.
// The running sequence is advanced by controlled playback (subagent) and release file (world.run), not by scheduled waiting.
const COUNT_FILE = join(DEFAULT_WORKSPACE, ".e2e-dwu-a-count");
const RELEASE_FILE = join(DEFAULT_WORKSPACE, ".e2e-dwu-b-release");
const HELD_RETRY_FIXTURE = "dwu-a-agent-held-retry";
const SUBAGENT_LINE = "You are a subagent inside a dynamic workflow run";
const DIGEST = '[data-workflow-run-digest="true"]';
const NOTIFICATION_ROW = '[data-testid^="chat-workflow-notification-row-"]';
const COMPLETION_CARD = '[data-workflow-completion-card="true"]';
// The blank id is the key of the name (apps/pixcode-cli/packages/dynamic-workflow/docs/analysis.md "Sites"): "Determine grouping" → this id.
const HOLE_ID = "hole#21b40fca";
const RESUMED_BY_AGENT_NAME = "E2E resume workflow C";

let resumedByAgentRunId = "";

interface DigestSnapshot {
  runId: string | null;
  status: string | null;
  kind: string;
  stations: { status: string | null; text: string }[];
  pills: { status: string | null; text: string }[];
}

function digestFor(runId: string) {
  return `${DIGEST}[data-workflow-run-id="${runId}"]`;
}

const subagentAsk = (marker: string): UpstreamRequestQuery => ({
  includes: [SUBAGENT_LINE],
  lastUserMessageIncludes: [marker],
});

/** Notification of a run read by the model. `status` defaults to all final status notifications for this run. */
const terminalNotice = (runId: string, status?: string): UpstreamRequestQuery => ({
  lastUserMessageIncludes: [
    "<task-notification>",
    `<task-id>${runId}</task-id>`,
    ...(status === undefined ? [] : [`<status>${status}</status>`]),
  ],
});

/** The same run can have multiple cards (one for the initiating round and one for the ResumeWorkflowRun round): read them all. */
function readDigests(runId: string): Promise<DigestSnapshot[]> {
  return browser.execute((selector) => {
    const text = (element: Element | null) =>
      (element?.textContent ?? "").replace(/\s+/g, " ").trim();
    return Array.from(document.querySelectorAll<HTMLElement>(selector)).map((root) => ({
      runId: root.dataset.workflowRunId ?? null,
      status: root.dataset.workflowRunStatus ?? null,
      kind: text(root.querySelector('[data-testid="workflow-card-kind"]')),
      stations: Array.from(
        root.querySelectorAll<HTMLElement>('[data-testid="workflow-timeline-station"]'),
      ).map((station) => ({ status: station.dataset.stationStatus ?? null, text: text(station) })),
      pills: Array.from(
        root.querySelectorAll<HTMLElement>('[data-testid="workflow-agent-pill"]'),
      ).map((pill) => ({ status: pill.dataset.agentStatus ?? null, text: text(pill) })),
    }));
  }, digestFor(runId));
}

/** Wait for all the cards in this run to meet the conditions; when only waiting for the status, use the `status` field to judge and return the first card. */
async function waitForDigest(
  runId: string,
  accept: (snapshot: DigestSnapshot) => boolean,
  timeoutMsg: string,
  timeout = 120_000,
): Promise<DigestSnapshot> {
  let latest: DigestSnapshot[] = [];
  try {
    await browser.waitUntil(
      async () => {
        latest = await readDigests(runId);
        return latest.length > 0 && latest.every(accept);
      },
      { timeout },
    );
  } catch {
    throw new Error(`${timeoutMsg}; last read ${JSON.stringify(latest)}`);
  }
  return latest[0]!;
}

async function waitForOnlyRunId(): Promise<string> {
  let runId: string | null = null;
  await browser.waitUntil(
    async () => {
      runId = await browser.execute((selector) => {
        const cards = document.querySelectorAll<HTMLElement>(selector);
        return cards.length === 1 ? (cards[0]!.dataset.workflowRunId ?? null) : null;
      }, DIGEST);
      return Boolean(runId);
    },
    { timeout: 120_000, timeoutMsg: "the session did not grow exactly one run card with a run id" },
  );
  return runId!;
}

async function launchWorkflow(tag: "A" | "B" | "C", prompt: string, readyMarker: string) {
  await sendV4Prompt(`E2E_DWU_${tag}_START ${prompt}`);
  await approveV4Permission();
  const toolCallId = `toolu_dwu_${tag.toLowerCase()}_create`;
  await browser.waitUntil(
    async () => (await getLatestUpstreamToolResultByToolCallId(toolCallId))?.isError === false,
    { timeout: 60_000, timeoutMsg: `${tag}: CreateWorkflow did not execute successfully` },
  );
  await waitForV4AssistantMessageContaining(readyMarker, 60_000);
  await waitForV4Pane((pane) => !pane.canStop, `${tag}: the launch turn did not finish`, 60_000);
  const sessionId = (await getV4PaneSnapshot()).sessionId;
  if (!sessionId || sessionId === "draft") throw new Error(`${tag}: no real sessionId`);
  return { sessionId, runId: await waitForOnlyRunId() };
}

/** Complete restart: Electron, Host and CLI are all replaced with new processes, and sessions can only be cold materialized from persistent data. */
async function relaunchApp(sessionId: string) {
  await reloadElectronSessionSafely(browser);
  await pinE2ELocale("zh-CN");
  if ((await getV4PaneSnapshot()).sessionId !== sessionId) {
    await selectV4TaskById(sessionId, 60_000);
  }
  await waitForV4Pane(
    (snapshot) => snapshot.sessionId === sessionId,
    `did not reopen session ${sessionId}`,
    60_000,
  );
}

/** Stop from the card, wait for it to fall to Stopped, and then wait for the stop notification to end the round: recovery does not compete with this round. */
async function stopFromCard(runId: string, notedMarker: string) {
  await $(digestFor(runId)).$('[data-testid="workflow-digest-cancel"]').click();
  await waitForDigest(
    runId,
    (card) => card.status === "stopped",
    "the run card did not land on stopped",
  );
  await waitForV4AssistantMessageContaining(notedMarker, 60_000);
  await waitForV4Pane((pane) => !pane.canStop, "the stop notification turn did not finish", 60_000);
}

/** Read out the number of notification lines for a certain kind word (notification lines are short and are not recycled by the virtual list). */
function countNotificationRows(kindLabel: string): Promise<number> {
  return browser.execute(
    (selector, label) =>
      Array.from(document.querySelectorAll(selector)).filter((row) =>
        (row.textContent ?? "").includes(label),
      ).length,
    NOTIFICATION_ROW,
    kindLabel,
  );
}

/** Complete the final value of the four grids of the card: the numbers will flip when they are first mounted, and will stop when the two consecutive readings are consistent. */
async function readSettledFigures(): Promise<Record<string, string>> {
  await $(COMPLETION_CARD).waitForDisplayed({ timeout: 60_000 });
  let figures: Record<string, string> = {};
  let previous = "";
  await browser.waitUntil(
    async () => {
      figures = await browser.execute((selector) => {
        const root = document.querySelector(selector);
        const values: Record<string, string> = {};
        for (const key of ["subagents", "phases"]) {
          values[key] =
            root
              ?.querySelector<HTMLElement>(`[data-testid="workflow-completion-figure-${key}"]`)
              ?.getAttribute("data-value") ?? "—";
        }
        return values;
      }, COMPLETION_CARD);
      const current = JSON.stringify(figures);
      const settled = current === previous;
      previous = current;
      return settled;
    },
    {
      timeout: 30_000,
      interval: 1_000,
      timeoutMsg: "the four-cell numbers in the completion card did not stop",
    },
  );
  return figures;
}

/** Tool row in a "processed" fold that has ended a round: expand all collapsed folds until it appears. */
async function revealToolRow(selector: string) {
  const row = $(selector);
  await browser.waitUntil(
    async () => {
      if (await isOutsideClosedHistory(selector)) return true;
      await openClosedHistoryFolds();
      return false;
    },
    { timeout: 30_000, timeoutMsg: `tool row did not appear: ${selector}` },
  );
  return row;
}

// Use real projection and DOM to prove that the number of digests is not equal to the number of avatars, and fix the final left-right order.
async function expectActivityAvatarSummary(running: boolean) {
  await browser.waitUntil(
    async () => {
      const snapshot = await browser.execute(() => {
        const capsule = document.querySelector('[data-status-capsule="activity"]');
        return {
          label: capsule?.querySelector("[data-capsule-label]")?.textContent?.trim(),
          count: capsule?.querySelector("[data-status-capsule-secondary]")?.textContent?.trim(),
          faces: Array.from(capsule?.querySelectorAll("[data-subagent-avatar]") ?? []).map(
            (face) => ({
              state: face.getAttribute("data-face-state"),
              result:
                face
                  .querySelector("[data-agent-result-badge]")
                  ?.getAttribute("data-agent-result-badge") ?? null,
            }),
          ),
        };
      });
      return (
        snapshot.label === (running ? "活跃中" : "已完成") &&
        snapshot.count === "1" &&
        snapshot.faces.length === 2 &&
        snapshot.faces[0]?.state === "content" &&
        snapshot.faces[0]?.result === "completed" &&
        snapshot.faces[1]?.state === (running ? "scanning" : "content") &&
        snapshot.faces[1]?.result === (running ? null : "completed")
      );
    },
    {
      timeout: 30_000,
      timeoutMsg: running
        ? "the activity capsule did not show 1 active and the completed/running avatars"
        : "the activity capsule did not show 1 completed and two completed avatars",
    },
  );
}

describe("Dynamic workflow · Resume stopped run", () => {
  before(async () => {
    await Promise.all([rm(COUNT_FILE, { force: true }), rm(RELEASE_FILE, { force: true })]);
    await prepareV4ConversationE2E();
    // Assert Chinese copy: fixed interface language, does not follow the host system language (default English in the container).
    await pinE2ELocale("zh-CN");
  });
  after(async () => {
    await Promise.all([rm(COUNT_FILE, { force: true }), rm(RELEASE_FILE, { force: true })]);
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DWU-01 The user resumes from the run card after stopping: the completed steps are from the cache, the unfinished ask is re-executed, the same run is completed, and there is only one completion notification.", async function () {
    this.timeout(360_000);
    const { runId } = await launchWorkflow(
      "A",
      "using a workflow: the recorder writes a record, then the reviewer checks it.",
      "E2E_DWU_A_STARTED",
    );
    // The checker's request is sent and hung on the latch: it stops, and only the recorder and the world.run are done.
    await waitForUpstreamRequest(
      subagentAsk("E2E_DWU_A_HELD_TASK"),
      "the reviewer request was not sent",
      120_000,
    );
    await waitForDigest(
      runId,
      (card) => card.status === "running" && card.stations[1]?.status === "running",
      "the run did not stop at the Review station",
    );

    await expectActivityAvatarSummary(true);
    await browser.saveScreenshot(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "activity-mixed-avatar-order.png"),
    );

    await stopFromCard(runId, "E2E_DWU_A_STOP_NOTED");
    const digest = $(digestFor(runId));
    await expect(digest.$('[data-testid="workflow-digest-resume"]')).toBeDisplayed();
    expect(await countUpstreamRequests(terminalNotice(runId, "stopped"))).toBe(1);
    expect(await countUpstreamRequests(terminalNotice(runId, "completed"))).toBe(0);

    // Resume is the same run: the stuck place returns to the running, Resume exits, Stop comes back, the composer logo is re-entered,
    // The second card does not grow (Resume of the GUI does not generate the ResumeWorkflowRun tool line, see the entry table of launch.md).
    await digest.$('[data-testid="workflow-digest-resume"]').click();
    const resumed = await waitForDigest(
      runId,
      (card) => card.status === "running" && card.stations[1]?.status === "running",
      "the run card did not return to running after recovery",
    );
    expect(resumed.kind).toContain("工作流运行中");
    await expect($$(DIGEST)).toBeElementsArrayOfSize(1);
    await expect(digest.$('[data-testid="workflow-digest-resume"]')).not.toBeExisting();
    await expect(digest.$('[data-testid="workflow-digest-cancel"]')).toBeDisplayed();
    await browser.waitUntil(
      async () => (await getV4ComposerBackgroundWorkCounts())?.workflowCount === 1,
      { timeout: 30_000, timeoutMsg: "the composer badge did not re-count the recovered workflow" },
    );

    // An unfinished ask is issued a second time (hung on the second latch); a completed ask is not issued again.
    await browser.waitUntil(
      async () => (await countUpstreamRequests(subagentAsk("E2E_DWU_A_HELD_TASK"))) === 2,
      { timeout: 60_000, timeoutMsg: "the unfinished ask was not re-executed after recovery" },
    );
    expect(await countUpstreamRequests(subagentAsk("E2E_DWU_A_DONE_TASK"))).toBe(1);
    await expectActivityAvatarSummary(true);

    // Script steps panel: The world.run cartridge replayed the chip (the command was not run again).
    await digest
      .$('button[data-testid="workflow-agent-pill"][aria-label="打开 Record 处的脚本步骤"]')
      .click();
    await $(
      `[data-testid="workflow-workspace-pane"][data-workflow-run-id="${runId}"] [data-testid="workflow-workspace-replayed"]`,
    ).waitForExist({ timeout: 30_000, timeoutMsg: "the world.run card has no replayed chip" });

    await releaseControlledReplay(HELD_RETRY_FIXTURE);
    await waitForDigest(
      runId,
      (card) => card.status === "completed",
      "the run did not finish after recovery",
    );
    await waitForV4AssistantMessageContaining("E2E_DWU_A_DONE", 120_000);
    await waitForV4Pane(
      (pane) => !pane.canStop,
      "the completion notification turn did not finish",
      60_000,
    );

    await expectActivityAvatarSummary(false);
    await browser.saveScreenshot(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "activity-completed-avatars.png"),
    );

    // The command was only run once: the side effects file had only one line.
    expect((await readFile(COUNT_FILE, "utf8")).trim().split("\n")).toHaveLength(1);
    expect(await countUpstreamRequests(subagentAsk("E2E_DWU_A_DONE_TASK"))).toBe(1);
    expect(await countUpstreamRequests(subagentAsk("E2E_DWU_A_HELD_TASK"))).toBe(2);

    // The result is the cached answer of the first hit and the answer of the rerun; the answer that was stopped did not enter the result.
    await waitForUpstreamRequest(
      {
        lastUserMessageIncludes: [
          `<task-id>${runId}</task-id>`,
          "<status>completed</status>",
          "E2E_DWU_A_DONE_ANSWER",
          "E2E_DWU_A_HELD_ANSWER",
        ],
        lastUserMessageExcludes: ["E2E_DWU_A_LOST_ANSWER"],
      },
      "the completion notification did not carry both answers",
      30_000,
    );
    expect(await countUpstreamRequests(terminalNotice(runId, "completed"))).toBe(1);
    expect(await countUpstreamRequests(terminalNotice(runId))).toBe(2);
    expect(await countNotificationRows("工作流已完成")).toBe(1);
    expect(await countNotificationRows("工作流已停止")).toBe(1);
    expect(await readSettledFigures()).toEqual({ subagents: "2", phases: "2" });
  });

  it("DWU-02 Completely restart the cut-off run and restore it from the side panel: the same run id, the completed ask will not be resent, and the model will only read one final state notification after the run is completed.", async function () {
    this.timeout(420_000);
    await prepareV4ConversationE2E();
    const { sessionId, runId } = await launchWorkflow(
      "B",
      "using a workflow: write the record first, then wrap up after release.",
      "E2E_DWU_B_STARTED",
    );
    await waitForDigest(
      runId,
      (card) => card.status === "running" && card.stations[1]?.status === "running",
      "the run did not stop at the waiting-for-release station",
    );

    await relaunchApp(sessionId);
    await waitForDigest(
      runId,
      (card) => card.status === "stopped",
      "the run was not shown as stopped after restart",
    );
    await $(digestFor(runId)).$('[data-testid="workflow-card-open-details"]').click();
    const paneResume = $('[data-testid="workflow-run-resume"]');
    await paneResume.waitForDisplayed({ timeout: 60_000 });
    await expect($('[data-testid="workflow-run-status-reason"]')).toHaveText(
      expect.stringContaining("进程已退出"),
    );
    await expect($('[data-testid="workflow-run-status-resumable"]')).toBeDisplayed();

    // Side panel: Status words return to "Running", "Resumeable" and Resume to exit, Stop can be pressed. The release file is written at this time, and the running state can be asserted.
    await paneResume.click();
    await browser.waitUntil(
      async () => (await $('[data-testid="workflow-run-status"]').getText()) === "运行中",
      {
        timeout: 60_000,
        timeoutMsg: "the side panel status did not return to running after recovery",
      },
    );
    await expect($('[data-testid="workflow-run-resume"]')).not.toBeExisting();
    await expect($('[data-testid="workflow-run-status-resumable"]')).not.toBeExisting();
    await expect($('[data-testid="workflow-run-cancel"]')).toBeEnabled();
    // Restore is not a new lineage: same run id, no "change from" line in side panel.
    await expect($('[data-testid="workflow-run-amends"]')).not.toBeExisting();
    const running = await waitForDigest(
      runId,
      (card) =>
        card.status === "running" &&
        card.stations[1]?.status === "running" &&
        card.pills.some((pill) => pill.text.includes("Recorder")),
      "the card did not return to the waiting-for-release station after recovery, or the recorder was lost",
    );
    expect(running.stations[0]?.status).toBe("done");
    await expect($$(DIGEST)).toBeElementsArrayOfSize(1);

    await writeFile(RELEASE_FILE, "go\n");
    await waitForDigest(
      runId,
      (card) => card.status === "completed",
      "the run did not finish after release",
    );
    await waitForV4AssistantMessageContaining("E2E_DWU_B_DONE", 120_000);
    await waitForV4Pane(
      (pane) => !pane.canStop,
      "the completion notification turn did not finish",
      60_000,
    );

    expect(await countUpstreamRequests(subagentAsk("E2E_DWU_B_DONE_TASK"))).toBe(1);
    expect(await countUpstreamRequests(subagentAsk("E2E_DWU_B_LAST_TASK"))).toBe(1);
    // The stopped(interrupted) notification on shutdown is discarded when the runtime is shut down: the model only reads this one after recovery.
    expect(await countUpstreamRequests(terminalNotice(runId, "completed"))).toBe(1);
    expect(await countUpstreamRequests(terminalNotice(runId))).toBe(1);
    expect(await countNotificationRows("工作流已完成")).toBe(1);
    expect(await countNotificationRows("工作流已停止")).toBe(0);
    expect(await readSettledFigures()).toEqual({ subagents: "2", phases: "3" });
  });

  it("DWU-03 Master agent recovery: When stopped, the completion is rejected and points to ResumeWorkflowRun; after recovery, it is the same run, leave it blank and ask again, and the run is completed after completion", async function () {
    this.timeout(360_000);
    await prepareV4ConversationE2E();
    const { runId } = await launchWorkflow(
      "C",
      "using a workflow: the grouping is left for you to fill.",
      "E2E_DWU_C_WAITING",
    );
    resumedByAgentRunId = runId;
    const holeNotice: UpstreamRequestQuery = {
      lastUserMessageIncludes: ["<workflow-hole>", `<run-id>${runId}</run-id>`, HOLE_ID],
    };
    expect(await countUpstreamRequests(holeNotice)).toBe(1);

    await stopFromCard(runId, "E2E_DWU_C_STOP_NOTED");

    // The stopped run is no longer flying: completion is rejected (hole_not_waiting), the message points to ResumeWorkflowRun (launch.md rejection table).
    await sendV4Prompt("E2E_DWU_C_EARLY_FILL fill the grouping now.");
    await browser.waitUntil(
      async () => (await getLatestUpstreamToolResultByToolCallId("toolu_dwu_c_early")) != null,
      { timeout: 60_000, timeoutMsg: "FillWorkflowHole while stopped produced no result" },
    );
    const refused = await getLatestUpstreamToolResultByToolCallId("toolu_dwu_c_early");
    expect(refused?.isError).toBe(true);
    expect(refused?.content).toContain("ResumeWorkflowRun");
    await waitForV4AssistantMessageContaining("E2E_DWU_C_EARLY_REFUSED", 60_000);
    await waitForV4Pane((pane) => !pane.canStop, "the denial turn did not finish", 60_000);
    await waitForDigest(
      runId,
      (card) => card.status === "stopped",
      "the run should not change state after denial",
    );

    // Ended details are collapsed after real input is accepted; the same runId recovery cannot inherit the old clearing flag.
    // The old implementation incorrectly marked directory entries as active; it displayed completed 0 when there were no successful entries, and stopping was not considered successful.
    const activityCapsule = $('[data-status-capsule="activity"]');
    await browser.waitUntil(
      async () =>
        (await activityCapsule.isDisplayed()) &&
        (await activityCapsule.$("[data-status-capsule-secondary]").getText()) === "0",
      { timeout: 30_000, timeoutMsg: "the history directory capsule did not show 0 completed" },
    );
    await activityCapsule.click();
    const workflowDirectory = $(
      '[data-status-capsule-content="activity"] [data-testid="activity-workflow-directory"]',
    );
    await workflowDirectory.waitForClickable({
      timeoutMsg: "there is no workflow directory entry to open after collapsing",
    });
    expect(
      await $('[data-status-capsule-content="activity"] [data-activity-result]').isExisting(),
    ).toBe(false);
    await browser.keys("Escape");
    await $('[data-status-capsule-content="activity"]').waitForExist({ reverse: true });

    // Main agent recovery: The tool uses the same port, no confirmation window, and returns the same run id.
    await sendV4Prompt("E2E_DWU_C_RESUME continue this workflow.");
    await browser.waitUntil(
      async () =>
        (await getLatestUpstreamToolResultByToolCallId("toolu_dwu_c_resume"))?.isError === false,
      { timeout: 60_000, timeoutMsg: "ResumeWorkflowRun did not execute successfully" },
    );
    const resumedResult = await getLatestUpstreamToolResultByToolCallId("toolu_dwu_c_resume");
    expect(resumedResult?.content).toContain(runId);

    // Leave blank and ask again: same run, same blank, second notification.
    await browser.waitUntil(async () => (await countUpstreamRequests(holeNotice)) === 2, {
      timeout: 60_000,
      timeoutMsg: "the hole was not asked again after recovery",
    });
    await waitForV4Pane((pane) => !pane.canStop, "the recovery turn did not finish", 60_000);

    // The recovery row is a row of compact cards ("Workflow instance has been restored" + run id + light and word). This round also adds a card for this run,
    // It says the same thing as the card that initiated the run (source table for "The run card" in presentation.md).
    const compact = await revealToolRow(
      `[data-testid="workflow-run-card"][data-workflow-run-id="${runId}"]`,
    );
    await browser.waitUntil(
      async () => String(await compact.getProperty("textContent")).includes("工作流实例已恢复"),
      { timeout: 15_000, timeoutMsg: "the recovery row did not write workflow instance recovered" },
    );
    expect(String(await compact.getProperty("textContent"))).toContain(runId);
    await waitForDigest(
      runId,
      (card) => card.status === "running",
      "the card did not return to running after recovery",
    );
    // The round where the recovery line is located has its own card: it comes after the recovery line on the DOM.
    expect(
      await browser.execute(
        (rowSelector, cardSelector) => {
          const row = document.querySelector(rowSelector);
          return Array.from(document.querySelectorAll(cardSelector)).some(
            (card) =>
              row !== null &&
              (row.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
          );
        },
        `[data-testid="workflow-run-card"][data-workflow-run-id="${runId}"]`,
        digestFor(runId),
      ),
    ).toBe(true);
    // The card that initiated the round is still in the same place (the timeline is a virtual list, it is mounted only after scrolling up), and it is also back to running.
    await scrollV4TimelineToTop();
    await browser.waitUntil(
      async () =>
        (await readDigests(runId)).some(
          (card) => card.status === "running" && card.stations.length > 0,
        ),
      { timeout: 30_000, timeoutMsg: "the launch-turn run card did not return to running" },
    );

    await sendV4Prompt("E2E_DWU_C_FILL_NOW fill the grouping now.");
    await browser.waitUntil(
      async () =>
        (await getLatestUpstreamToolResultByToolCallId("toolu_dwu_c_fill"))?.isError === false,
      {
        timeout: 60_000,
        timeoutMsg: "FillWorkflowHole after recovery did not execute successfully",
      },
    );
    // On Windows, Workflow may end before FillWorkflowHole returns, and the result is absorbed by active-loop.
    // No independent advising bank is generated. This use case verifies that independent notifications must first let the main round end before releasing the real summary subtask.
    await waitForUpstreamRequest(
      subagentAsk("E2E_DWU_C_COMPLETION_GATE"),
      "the summary subtask did not enter controlled waiting",
      60000,
    );
    await waitForV4AssistantMessageContaining("E2E_DWU_C_FILLED", 60000);
    await waitForV4Pane((pane) => !pane.canStop, "the fill turn did not finish", 60000);
    expect(await countUpstreamRequests(terminalNotice(runId, "completed"))).toBe(0);
    await releaseControlledReplay("dwu-c-agent-completion-gate");
    await waitForDigest(
      runId,
      (card) => card.status === "completed",
      "the run did not finish after filling",
    );
    await waitForV4AssistantMessageContaining("E2E_DWU_C_DONE", 120_000);
    await waitForV4Pane(
      (pane) => !pane.canStop,
      "the completion notification turn did not finish",
      60_000,
    );
    expect(await countUpstreamRequests(terminalNotice(runId, "completed"))).toBe(1);
    expect(await countNotificationRows("工作流已完成")).toBe(1);
    await openStatusCapsule("activity");
    await $(
      `[data-status-capsule-content="activity"] [data-activity-id="workflow:${runId}"] [data-activity-result="completed"]`,
    ).waitForDisplayed({ timeout: 30000 });
    await browser.saveScreenshot(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "activity-workflow-resumed-completed.png"),
    );
    await browser.keys("Escape");
  });

  // Document (transcript-and-notifications.md "What the model reads" "The notification row"):
  // `<description>` and the main text of the notification line are both run names, regardless of who restored them.
  it("DWU-04 When the master agent recovers a run, the description and notification line of the completion notification contain the run name, not the run id.", async function () {
    this.timeout(60_000);
    if (!resumedByAgentRunId) throw new Error("DWU-03 did not leave a run");
    const named = await countUpstreamRequests({
      lastUserMessageIncludes: [
        `<task-id>${resumedByAgentRunId}</task-id>`,
        "<status>completed</status>",
        `<description>${RESUMED_BY_AGENT_NAME}</description>`,
      ],
    });
    const rowText = await browser.execute((selector) => {
      const rows = Array.from(document.querySelectorAll(selector));
      const row = rows.find((item) => (item.textContent ?? "").includes("工作流已完成"));
      return row?.textContent ?? "";
    }, NOTIFICATION_ROW);
    expect({ named, rowHasName: rowText.includes(RESUMED_BY_AGENT_NAME) }).toEqual({
      named: 1,
      rowHasName: true,
    });
  });
});
