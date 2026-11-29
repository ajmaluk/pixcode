import { TID_CHAT_WORKFLOW_RUN_DIGEST } from "@pixcode/shared";
import { clearAppData, pinE2ELocale } from "#e2e/helpers/desktop-app";
import {
  approveV4Permission,
  getV4ComposerBackgroundWorkCounts,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";
import {
  getLatestUpstreamToolResultByToolCallId,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import {
  beginConversationTelemetryCapture,
  readAllEventReportRequests,
  type ConversationTelemetryCaptureHandle,
  type ConversationTelemetryReport,
} from "#e2e/helpers/conversation-telemetry-parity-capture";

// The user stops a running run from the GUI (docs/dynamic-workflow/presentation.md "The run card" "The run pane"
// 「The sidebar run line」、docs/dynamic-workflow/transcript-and-notifications.md「The notification row」
// "What the model reads"): The card, side panel, and side column running lines all fall to "Stopped · You stopped", and the main agent receives
// stop-reason=user notification, the conversation can continue.
//
// case-local Playback only determines the selection of the main model; true Skill, workflow compilation, approval,run Engine, stop and notification take the product link.
// script zero agent,Depend on `world.run("node", ["-e", "setTimeout(…)"])` stop at running(Not in the sandbox setTimeout,
// (in the child process), the wait is much longer than in this use case. No need for the `sleep` command: without it on Windows, run will error directly with spawn ENOENT.
const RUN_DIGEST = `[data-testid^="${TID_CHAT_WORKFLOW_RUN_DIGEST}"]`;
const RUN_NAME = "E2E stop workflow";

let runId = "";
// workflow_run_result (docs/monitoring/business-monitoring.md "Workflow run result"): Only look at the increment after this spec starts fetching.
let telemetry: ConversationTelemetryCaptureHandle | undefined;
let reportBaseline = 0;

describe("Dynamic workflow · Stop running", () => {
  before(async () => {
    await prepareV4ConversationE2E();
    // Assert Chinese copy: fixed interface language, does not follow the host system language (default English in the container).
    await pinE2ELocale("zh-CN");
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it('DWX-01 Stopping from the run card: The running lines of the card, side panel, and side column all fall to "Stopped · You stopped", and none of them still shows running', async function () {
    this.timeout(240000);
    telemetry = await beginConversationTelemetryCapture();
    reportBaseline = (await readAllEventReportRequests(telemetry)).length;
    await sendV4Prompt("E2E_DWX_START use a workflow to run a task that waits for a long time.");
    await approveV4Permission();
    await browser.waitUntil(
      async () =>
        (await getLatestUpstreamToolResultByToolCallId("toolu_dwx_create"))?.isError === false,
      { timeout: 60_000, timeoutMsg: "CreateWorkflow did not execute successfully" },
    );
    // The start wheel ends first, and the stop notification will evoke its own round instead of being merged into the start wheel.
    await waitForV4AssistantMessageContaining("E2E_DWX_STARTED", 60000);
    await waitForV4Pane((pane) => !pane.canStop, "the launch turn did not finish", 30000);

    // Press DOM to read every time: when the tool line changes from streaming state to finalized state, the card will hang and the cached element references will expire.
    let digests: DigestSnapshot[] = [];
    try {
      await browser.waitUntil(
        async () => {
          digests = await readDigests();
          return digests.some((item) => item.status === "running");
        },
        { timeout: 60000 },
      );
    } catch {
      throw new Error(`the run card did not enter running; digests=${JSON.stringify(digests)}`);
    }
    runId = digests.find((item) => item.status === "running")?.runId ?? "";
    expect(runId).not.toBe("");
    const digest = await $(`${RUN_DIGEST}[data-workflow-run-id="${runId}"]`);
    await expect(digest.$('[data-testid="workflow-card-kind"]')).toHaveText(
      expect.stringContaining("工作流运行中"),
    );

    // Three places before the stop say "Running": the sidebar running line, the composer logo, and the side panel.
    const runLine = `[data-workflow-run-line][data-run-id="${runId}"]`;
    await browser.waitUntil(
      async () => (await $(runLine).getAttribute("data-run-status")) === "running",
      { timeout: 60000, timeoutMsg: "the sidebar did not grow a running run line" },
    );
    // Write the current stage name ("The sidebar run line") on the run line. The stage marker may arrive one frame later than run-started, so wait for it;
    // Instead of asserting here, complete the stop link first and then make a judgment at the end of the use case to avoid a copywriting problem blocking the evidence of stop.
    let runLineText = "";
    let cardStationText = "";
    await browser
      .waitUntil(
        async () => {
          runLineText = await $(runLine).getText();
          return runLineText.includes("Wait");
        },
        { timeout: 20000 },
      )
      .catch(() => undefined);
    cardStationText = await browser.execute(
      (selector) =>
        Array.from(document.querySelectorAll(selector))
          .map((station) => station.textContent ?? "")
          .join(" | "),
      `${RUN_DIGEST}[data-workflow-run-id="${runId}"] [data-testid="workflow-timeline-station"]`,
    );
    await browser.waitUntil(
      async () => (await getV4ComposerBackgroundWorkCounts())?.workflowCount === 1,
      { timeout: 30000, timeoutMsg: "the composer badge did not count the running workflow" },
    );
    await digest.$('[data-testid="workflow-card-open-details"]').click();
    const paneCancel = await $('[data-testid="workflow-run-cancel"]');
    await paneCancel.waitForDisplayed({ timeout: 30000 });
    await browser.waitUntil(async () => paneCancel.isEnabled(), {
      timeout: 30000,
      timeoutMsg: "the side panel Stop run is not available while running",
    });
    await expect($('[data-testid="workflow-run-status"]')).toHaveText("运行中");

    // After pressing, the button is disabled and the name is changed to "Stop..." until the status changes and it is resuspended (no confirmation window). This is a transient state:
    // The projection may change the state quickly, so hang the viewer record before clicking, and do not rely on timing to read the DOM.
    await browser.execute(() => {
      const probe = window as Window & { __dwxStoppingSeen?: boolean };
      probe.__dwxStoppingSeen = false;
      const seen = () =>
        Array.from(
          document.querySelectorAll<HTMLButtonElement>('[data-testid="workflow-digest-cancel"]'),
        ).some((button) => button.disabled && button.getAttribute("aria-label") === "正在停止…");
      const observer = new MutationObserver(() => {
        if (seen()) {
          probe.__dwxStoppingSeen = true;
          observer.disconnect();
        }
      });
      observer.observe(document.body, {
        subtree: true,
        attributes: true,
        attributeFilter: ["disabled", "aria-label"],
      });
    });
    const cardCancel = await digest.$('[data-testid="workflow-digest-cancel"]');
    await expect(cardCancel).toHaveAttribute("aria-label", "停止运行");
    await cardCancel.click();

    // Card: The category word is changed to "Workflow has stopped", Stop exits, and the stopped run can be resumed, so Resume enters.
    try {
      await browser.waitUntil(
        async () => {
          digests = await readDigests();
          return digests.some((item) => item.runId === runId && item.status === "stopped");
        },
        { timeout: 60000 },
      );
    } catch {
      throw new Error(`the run card did not land on stopped; digests=${JSON.stringify(digests)}`);
    }
    expect(
      await browser.execute(
        () => (window as Window & { __dwxStoppingSeen?: boolean }).__dwxStoppingSeen,
      ),
    ).toBe(true);
    await expect(digest.$('[data-testid="workflow-card-kind"]')).toHaveText(
      expect.stringContaining("工作流已停止"),
    );
    await expect(digest.$('[data-testid="workflow-digest-cancel"]')).not.toBeExisting();
    await expect(digest.$('[data-testid="workflow-digest-resume"]')).toBeDisplayed();

    // Side panel: The status line "Stopped · You stopped", Stop is still there but unavailable, Resume appears, and the result panel reads "The instance has been stopped · You stopped".
    await expect($('[data-testid="workflow-run-status"]')).toHaveText("已停止");
    await expect($('[data-testid="workflow-run-status-reason"]')).toHaveText(
      expect.stringContaining("你停止的"),
    );
    await expect($('[data-testid="workflow-run-cancel"]')).toBeDisabled();
    await expect($('[data-testid="workflow-run-resume"]')).toBeDisplayed();
    const errorPanel = await $('[data-testid="workflow-run-error"]');
    await errorPanel.waitForDisplayed({ timeout: 30000 });
    expect(await errorPanel.getText()).toContain("实例已停止");
    await expect($('[data-testid="workflow-run-stop-reason"]')).toHaveText(
      expect.stringContaining("你停止的"),
    );

    // Sidebar: The session is open, the run is confirmed as it ends before the reader's eyes, and the run line is collapsed; there is no longer a running line anywhere.
    await browser.waitUntil(async () => !(await $(runLine).isExisting()), {
      timeout: 30000,
      timeoutMsg: "the run line of the run stopped in the current session did not collapse",
    });
    await expect($('[data-workflow-run-line][data-run-status="running"]')).not.toBeExisting();
    // The composer logo no longer counts towards this workflow.
    await browser.waitUntil(
      async () => ((await getV4ComposerBackgroundWorkCounts())?.workflowCount ?? 0) === 0,
      { timeout: 30000, timeoutMsg: "the composer badge still counts the stopped workflow" },
    );
    expect({ runLineText, cardStationText }).toEqual({
      runLineText: expect.stringContaining("Wait"),
      cardStationText: expect.stringContaining("Wait"),
    });

    // Hidden point: The run of Zero sub-agent also reports a result - the user stops and hangs under the initiator wheel.
    const reports = await reportsSinceBaseline();
    const launchMessageId = String(
      reports.find((r) => r.element_name === "send_btn")?.message_id ?? "",
    );
    expect(launchMessageId).not.toBe("");
    let results: ConversationTelemetryReport[] = [];
    await browser.waitUntil(
      async () => {
        results = await runResultsOf(runId);
        return results.length > 0;
      },
      { timeout: 30000, timeoutMsg: "the stopped run did not report workflow_run_result" },
    );
    expect(results[0]?.message_id).toBe(launchMessageId);
    expect(detailOf(results[0]!)).toEqual({
      workflow_run_id: runId,
      status: "stopped",
      stop_reason: "user",
      actor_count: "0",
    });
  });

  it('DWX-02 The master agent reads the notification with stop-reason=user; the notification line reads "Workflow has stopped · You stopped it", and the conversation can continue', async function () {
    this.timeout(180000);
    // The final notification read by the model: status=stopped, stop-reason=user, summary sentence and delivery instructions of "user intends to stop".
    await waitForUpstreamRequest(
      {
        lastUserMessageIncludes: [
          "<task-notification>",
          "<status>stopped</status>",
          "<stop-reason>user</stop-reason>",
          `<description>${RUN_NAME}</description>`,
          // The quotation marks in the summary sentence are escaped into " according to XML, and only match the end of the sentence.
          "was stopped by the user.</summary>",
          "The user stopped this workflow on purpose.",
        ],
      },
      "the main agent did not receive the stop notification with stop-reason=user",
      60000,
    );
    await waitForV4AssistantMessageContaining("E2E_DWX_NOTIFIED", 60000);

    // Notification line: tool line of workflow icon, category word with reason word, main text is run name.
    const row = await $(
      `//*[starts-with(@data-testid, "chat-workflow-notification-row-")][contains(., "工作流已停止 · 你停止的")]`,
    );
    await row.waitForDisplayed({ timeout: 30000 });
    expect(await row.getText()).toContain(RUN_NAME);

    // The conversation continues: the next prompt is answered normally, and the stopped run is still stopped (the master agent did not resume it on its own).
    await waitForV4Pane(
      (pane) => !pane.canStop,
      "the stop notification reply turn did not finish",
      30000,
    );
    await sendV4Prompt("E2E_DWX_AFTER okay, let us do something else next.");
    await waitForV4AssistantMessageContaining("E2E_DWX_AFTER_OK", 60000);
    await expect($(`${RUN_DIGEST}[data-workflow-run-id="${runId}"]`)).toHaveAttribute(
      "data-workflow-run-status",
      "stopped",
    );
    // After the stop notification and subsequent conversations have been run, there is still only one result of this run.
    expect((await runResultsOf(runId)).length).toBe(1);
  });
});

async function reportsSinceBaseline(): Promise<ConversationTelemetryReport[]> {
  if (!telemetry) throw new Error("telemetry capture did not start");
  return (await readAllEventReportRequests(telemetry)).slice(reportBaseline);
}

function detailOf(report: ConversationTelemetryReport): Record<string, string> {
  return (report.event_extra_detail ?? {}) as Record<string, string>;
}

async function runResultsOf(id: string): Promise<ConversationTelemetryReport[]> {
  return (await reportsSinceBaseline()).filter(
    (r) => r.element_name === "workflow_run_result" && detailOf(r).workflow_run_id === id,
  );
}

interface DigestSnapshot {
  runId: string | null;
  status: string | null;
  kind: string | null;
}

/** Read the run id, status and category words of all run cards in the current DOM; if it fails, it will be reported together with the snapshot. */
function readDigests(): Promise<DigestSnapshot[]> {
  return browser.execute((selector) => {
    return Array.from(document.querySelectorAll<HTMLElement>(selector)).map((card) => ({
      runId: card.getAttribute("data-workflow-run-id"),
      status: card.getAttribute("data-workflow-run-status"),
      kind: card.querySelector('[data-testid="workflow-card-kind"]')?.textContent ?? null,
    }));
  }, RUN_DIGEST);
}
