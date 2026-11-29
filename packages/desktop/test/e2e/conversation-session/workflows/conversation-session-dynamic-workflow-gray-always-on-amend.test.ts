import { clearAppData, pinE2ELocale } from "#e2e/helpers/desktop-app";
import {
  approveV4Permission,
  prepareV4ConversationE2E,
  scrollV4TimelineToTop,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";
import {
  countUpstreamRequests,
  getLatestUpstreamToolResultByToolCallId,
} from "#e2e/helpers/conversation-session-network";
import { isOutsideClosedHistory, openClosedHistoryFolds } from "#e2e/helpers/v4-history-folds";
import {
  beginConversationTelemetryCapture,
  readAllEventReportRequests,
  type ConversationTelemetryCaptureHandle,
  type ConversationTelemetryReport,
} from "#e2e/helpers/conversation-telemetry-parity-capture";

// Amend the running workflow (docs/dynamic-workflow/launch.md "The `AmendWorkflow` tool" "Amending this
// session's runs", docs/dynamic-workflow/presentation.md "The tool row" "The run card",
// Three desktop links for docs/dynamic-workflow/concurrency.md "Retuning a live run"):
// Only changing concurrency = takes effect locally and does not require a new run; changing the script = new run replaces the old run, and the old card retains the completed work;
// Each of the two calls tells the model something.
//
// case-local Playback only determines model calls and subagent replies; true Skill, compile, approve, run, leave blank notice, adjust concurrency in place,
// Both revisions and replacements follow the product link. run stops on the blank space and keeps running (the engine is alive, no timer is needed),
// The run id in the blank notification also allows the playback `{{latestWorkflowRunId}}` to backfill the run_id of AmendWorkflow.
const RUN_DIGEST = '[data-workflow-run-digest="true"]';
const digestOf = (runId: string) => $(`${RUN_DIGEST}[data-workflow-run-id="${runId}"]`);

async function readDigestRunIds(): Promise<string[]> {
  return browser.execute((selector) => {
    const ids = Array.from(document.querySelectorAll<HTMLElement>(selector)).map(
      (element) => element.dataset.workflowRunId ?? "",
    );
    return Array.from(new Set(ids.filter(Boolean)));
  }, RUN_DIGEST);
}

// The timeline is virtualized: after a few rounds, the one that started the round (with the old run's card hanging underneath it) will be unloaded from the DOM.
// When you need to read the old card, make sure it is present. If it is not present, scroll to the top and hang up that round.
async function revealDigest(runId: string) {
  if (!(await digestOf(runId).isExisting())) await scrollV4TimelineToTop();
  await digestOf(runId).waitForExist({ timeout: 30000 });
  await digestOf(runId).scrollIntoView({ block: "center" });
  return digestOf(runId);
}

// The tool lines for the completed round are stored in the "Processed" fold (folded by default), and the round that is still running is drawn directly on the timeline. When reading the toolbar
// Both states must be tolerated: if the row is not in the DOM, expand all collapsed folds until it appears, and then wait until it is visible.
async function revealToolRow(selector: string) {
  const row = $(selector);
  await withTimelineEvidence(() =>
    browser.waitUntil(
      async () => {
        if (await isOutsideClosedHistory(selector)) return true;
        await openClosedHistoryFolds();
        return false;
      },
      { timeout: 30000, timeoutMsg: `tool row did not appear: ${selector}` },
    ),
  );
  await row.waitForDisplayed({ timeout: 30000 });
  return row;
}

// When it fails, the testid and text of the last few lines of the timeline are brought into the error message: there is no screenshot in the container, rely on it to determine what the lines are drawn.
async function describeTimelineTail(): Promise<string> {
  return browser.execute(() => {
    const rows = Array.from(document.querySelectorAll<HTMLElement>("[data-row-id]")).slice(-8);
    return rows
      .map((row) => {
        const ids = Array.from(row.querySelectorAll<HTMLElement>("[data-testid]"))
          .map((element) => element.dataset.testid)
          .slice(0, 12)
          .join(",");
        return `#${row.dataset.rowId} [${ids}] ${row.innerText.replace(/\s+/gu, " ").slice(0, 200)}`;
      })
      .join("\n")
      .concat(
        "\n--- run cards ---\n",
        Array.from(document.querySelectorAll<HTMLElement>('[data-workflow-run-digest="true"]'))
          .map(
            (card) =>
              `${card.dataset.workflowRunId} ${card.dataset.workflowRunStatus} ${card.getAttribute("aria-label")}`,
          )
          .join("\n"),
      );
  });
}

async function withTimelineEvidence<T>(step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (error) {
    throw new Error(`${String(error)}\n--- timeline tail ---\n${await describeTimelineTail()}`, {
      cause: error,
    });
  }
}

// "No pop-up confirmation window" is a denial for a period of time: install a viewer before sending, and record the permission pop-up window as long as it appears for one frame.
// Do not rely on fixed waiting to sample.
async function watchPermissionDialog() {
  await browser.execute(() => {
    const probe = window as Window & { __dwaPermissionSeen?: boolean };
    probe.__dwaPermissionSeen = false;
    const seen = () =>
      Array.from(document.querySelectorAll<HTMLElement>('[role="listbox"]')).some((element) => {
        const label = (element.getAttribute("aria-label") ?? "").trim();
        return label === "Permission required" || label === "需要权限";
      });
    const observer = new MutationObserver(() => {
      if (seen()) {
        probe.__dwaPermissionSeen = true;
        observer.disconnect();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true });
  });
}

async function permissionDialogSeen(): Promise<boolean> {
  return browser.execute(
    () => (window as Window & { __dwaPermissionSeen?: boolean }).__dwaPermissionSeen === true,
  );
}

// workflow_run_result (docs/monitoring/business-monitoring.md "Workflow run result"): only look at this spec after starting to crawl
// /event/report increment, taken according to run id.
let telemetry: ConversationTelemetryCaptureHandle | undefined;
let reportBaseline = 0;

async function reportsSinceBaseline(): Promise<ConversationTelemetryReport[]> {
  if (!telemetry) throw new Error("telemetry capture did not start");
  return (await readAllEventReportRequests(telemetry)).slice(reportBaseline);
}

function detailOf(report: ConversationTelemetryReport): Record<string, string> {
  return (report.event_extra_detail ?? {}) as Record<string, string>;
}

async function runResultsOf(runId: string): Promise<ConversationTelemetryReport[]> {
  return (await reportsSinceBaseline()).filter(
    (r) => r.element_name === "workflow_run_result" && detailOf(r).workflow_run_id === runId,
  );
}

async function waitForRunResult(runId: string): Promise<ConversationTelemetryReport> {
  let results: ConversationTelemetryReport[] = [];
  await browser.waitUntil(
    async () => {
      results = await runResultsOf(runId);
      return results.length > 0;
    },
    { timeout: 30000, timeoutMsg: `run ${runId} did not report workflow_run_result` },
  );
  return results[0]!;
}

describe("Dynamic workflow · Revisions running", () => {
  let firstRunId = "";
  let amendedRunId = "";
  // The send_btn.message_id of the run round is initiated: the workflow_run_result of the two settlements are all hung under it.
  let launchMessageId = "";

  before(async () => {
    await prepareV4ConversationE2E();
    // Assert Chinese copy: fixed interface language, does not follow the host system language (default English in the container).
    await pinE2ELocale("zh-CN");
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DWA-01 only changes the concurrency: no pop-up window, no new run, the card remains unchanged, the tool line is the setting line, and the side panel chip reads out the new world", async function () {
    this.timeout(300000);
    telemetry = await beginConversationTelemetryCapture();
    reportBaseline = (await readAllEventReportRequests(telemetry)).length;
    await sendV4Prompt(
      "E2E_DWA_START use a workflow to organize the items first, then wait for me to decide the next step.",
    );
    await approveV4Permission();
    await browser.waitUntil(
      async () =>
        (await getLatestUpstreamToolResultByToolCallId("toolu_dwa_create"))?.isError === false,
      { timeout: 60_000, timeoutMsg: "CreateWorkflow did not execute successfully" },
    );
    const firstDigest = await $(RUN_DIGEST);
    await firstDigest.waitForDisplayed({ timeout: 120000 });
    firstRunId = (await firstDigest.getAttribute("data-workflow-run-id")) ?? "";
    expect(firstRunId).not.toBe("");
    const launchSend = (await reportsSinceBaseline()).find((r) => r.element_name === "send_btn");
    launchMessageId = String(launchSend?.message_id ?? "");
    expect(launchMessageId).not.toBe("");

    // The sub-agent finishes one step first (the completed work), and then the run stops on the blank space, which notifies the end of the awakening round.
    await browser.waitUntil(
      async () =>
        (await digestOf(firstRunId)
          .$('[data-testid="workflow-agent-pill"][data-agent-status="done"]')
          .isExisting()) &&
        (await digestOf(firstRunId)
          .$('[data-testid="workflow-timeline-station"][data-station-hole="waiting"]')
          .isExisting()),
      { timeout: 120000, timeoutMsg: "the run did not finish the first step and stop at the hole" },
    );
    await waitForV4AssistantMessageContaining("E2E_DWA_WAITING", 120000);
    await waitForV4Pane(
      (pane) => !pane.canStop,
      "the hole notification reply did not finish",
      60000,
    );
    expect(await digestOf(firstRunId).getAttribute("data-workflow-run-status")).toBe("running");

    await watchPermissionDialog();
    await sendV4Prompt("E2E_DWA_RETUNE change this workflow maximum concurrency to 2.");
    await browser.waitUntil(
      async () =>
        (await getLatestUpstreamToolResultByToolCallId("toolu_dwa_retune"))?.isError === false,
      {
        timeout: 60_000,
        timeoutMsg: "AmendWorkflow that only changes concurrency did not execute successfully",
      },
    );
    await waitForV4AssistantMessageContaining("E2E_DWA_RETUNED", 120000);
    await waitForV4Pane(
      (pane) => !pane.canStop,
      "the concurrency-change turn did not finish",
      60000,
    );
    // In-place concurrency adjustment without pop-up window (launch.md "No window, for any owner").
    expect(await permissionDialogSeen()).toBe(false);

    // The tool line is the setting line left by the GUI: "Adjusted settings · Up to 2 simultaneous runs", the same run is named.
    const retuneRow = await revealToolRow(
      `[data-testid="workflow-retune-row"][data-workflow-retune-run-id="${firstRunId}"]`,
    );
    // When the fold is first expanded and is still in animation, innerText may be temporarily empty: read textContent and wait for it to arrive.
    await browser.waitUntil(
      async () => {
        const text = String(await retuneRow.getProperty("textContent"));
        return text.includes("已调整设置") && text.includes("最多 2 个同时运行");
      },
      { timeout: 15000, timeoutMsg: "the settings row did not write the adjusted-settings copy" },
    );
    // Cannot afford a new run: There is no "Workflow adjusted" summary line, and there is no second card; the original card is still running and has not been replaced.
    await expect(
      $('[data-testid="workflow-tool-summary"][data-tool-call-id="toolu_dwa_retune"]'),
    ).not.toBeExisting();
    expect((await readDigestRunIds()).every((runId) => runId === firstRunId)).toBe(true);
    const digest = await revealDigest(firstRunId);
    expect(await digest.getAttribute("data-workflow-run-status")).toBe("running");
    expect(await digest.getAttribute("aria-label")).not.toBe("工作流已被替代");

    // What the user sees is the chip re-reading its boundaries (the last paragraph of "The settings popover" in presentation.md).
    await digest.$('[data-testid="workflow-card-open-details"]').click();
    const chip = await $('[data-testid="workflow-run-concurrency"]');
    await browser.waitUntil(
      async () => (await chip.isExisting()) && /^最大并发数 2\b/u.test(await chip.getText()),
      { timeout: 30000, timeoutMsg: "the run side panel did not show the max concurrency 2 chip" },
    );
  });

  it('DWA-02 Modify the script: the run of this session does not pop up; the old card changes to "Workflow has been replaced" and keeps the completed step, and the new card runs to completion', async function () {
    this.timeout(300000);
    await watchPermissionDialog();
    await sendV4Prompt(
      "E2E_DWA_AMEND no need to wait; change it to wrap up right after organizing.",
    );
    await browser.waitUntil(
      async () =>
        (await getLatestUpstreamToolResultByToolCallId("toolu_dwa_amend"))?.isError === false,
      {
        timeout: 60_000,
        timeoutMsg: "AmendWorkflow that changes the script did not execute successfully",
      },
    );
    // This session is started, not stopped by the user, and does not bring in a new provider's run: the revision starts directly (rule.session.workflowOwner).
    expect(await permissionDialogSeen()).toBe(false);

    // The revision line is connected to the new run: "Workflow has been adjusted" summary, and the new run's card is hung under this round.
    const summary = await revealToolRow(
      '[data-testid="workflow-tool-summary"][data-tool-call-id="toolu_dwa_amend"]',
    );
    await browser.waitUntil(
      async () => String(await summary.getProperty("textContent")).includes("工作流已调整"),
      { timeout: 15000, timeoutMsg: "the revision row did not write the workflow-adjusted copy" },
    );
    amendedRunId = (await summary.getAttribute("data-workflow-run-id")) ?? "";
    expect(amendedRunId).not.toBe("");
    expect(amendedRunId).not.toBe(firstRunId);
    await browser.waitUntil(
      async () =>
        (await digestOf(amendedRunId).isExisting()) &&
        (await digestOf(amendedRunId).getAttribute("data-workflow-run-status")) === "completed",
      { timeout: 120000, timeoutMsg: "the amended new run did not reach completed" },
    );

    // The old card remains in place: replaced (stopped, kind of word "workflow has been replaced"), no Resume / Stop / Configure,
    // The step it takes is still drawn on the card.
    const oldDigest = await withTimelineEvidence(() => revealDigest(firstRunId));
    await withTimelineEvidence(() =>
      browser.waitUntil(
        async () =>
          (await oldDigest.isExisting()) &&
          (await oldDigest.getAttribute("aria-label")) === "工作流已被替代",
        { timeout: 60000, timeoutMsg: "the old run card did not become the superseded copy" },
      ),
    );
    expect(await oldDigest.getAttribute("data-workflow-run-status")).toBe("stopped");
    await expect(oldDigest.$('[data-testid="workflow-digest-resume"]')).not.toBeExisting();
    await expect(oldDigest.$('[data-testid="workflow-digest-cancel"]')).not.toBeExisting();
    await expect(oldDigest.$('[data-testid="workflow-digest-configure"]')).not.toBeExisting();
    await expect(
      oldDigest.$('[data-testid="workflow-agent-pill"][data-agent-status="done"]'),
    ).toBeExisting();

    // The step completed by the old run is imported as a cache: the same sentence of the subagent with the same name will no longer send a second model request.
    expect(await countUpstreamRequests({ lastUserMessageIncludes: ["E2E_DWA_PREP"] })).toBe(1);

    // Buried point: The old run is marked as "replaced", and the new run is marked as completed; both are hung under the initiating wheel (the revision follows the initiating anchor point of the predecessor).
    const superseded = await waitForRunResult(firstRunId);
    expect(superseded).toMatchObject({ talk_id: expect.any(String), message_id: launchMessageId });
    expect(detailOf(superseded)).toEqual({
      workflow_run_id: firstRunId,
      status: "stopped",
      stop_reason: "superseded",
      actor_count: "1",
    });
    const completed = await waitForRunResult(amendedRunId);
    expect(completed.message_id).toBe(launchMessageId);
    expect(completed.talk_id).toBe(superseded.talk_id);
    expect(detailOf(completed)).toMatchObject({
      workflow_run_id: amendedRunId,
      status: "completed",
      stop_reason: "",
    });
    expect(detailOf(completed).actor_count).toMatch(/^\d+$/u);
  });

  it("The DWA-03 model is informed: Only one run is called for in-place concurrency; the revised old run and the new run are called, and the old run is no longer notified separately.", async function () {
    this.timeout(180000);
    // The round of wake-up notification for the completion of the new run is over, and if there was a final notification for the old run, it should have been sent long ago.
    await waitForV4AssistantMessageContaining("E2E_DWA_DONE", 120000);
    await waitForV4Pane(
      (pane) => !pane.canStop,
      "the completion notification reply did not finish",
      60000,
    );

    // The fact that in-place concurrency calls are the only thing this route does beyond v4 is nailed verbatim (launch.md "What comes back").
    const retune = await getLatestUpstreamToolResultByToolCallId("toolu_dwa_retune");
    expect(retune?.content).toContain(
      `Applied to the running run ${firstRunId}; at most 2 subagents run at once. Run ${firstRunId} keeps running under it: nothing was stopped and no new run was started.`,
    );

    // The revised callback calls both ends: the old run is stopped and replaced, the completed work is imported as a cache, and the revised script is started as a new run.
    const amend = await getLatestUpstreamToolResultByToolCallId("toolu_dwa_amend");
    expect(amend?.isError).toBe(false);
    expect(amend?.content).toContain(`Run ${firstRunId} was still running`);
    expect(amend?.content).toContain("stopped and superseded");
    expect(amend?.content).toContain(
      `The revised script started in the background as run ${amendedRunId}`,
    );
    expect(amend?.content).toContain("It will not send a notification of its own.");

    // The completion notification of the new run is sent; the final state notification of the old run is not sent (the revision reply is the model's explanation of that stop).
    expect(
      await countUpstreamRequests({
        lastUserMessageIncludes: [
          "<task-notification>",
          amendedRunId,
          "<status>completed</status>",
        ],
      }),
    ).toBeGreaterThan(0);
    expect(
      await countUpstreamRequests({
        lastUserMessageIncludes: ["<task-notification>", `<task-id>${firstRunId}</task-id>`],
      }),
    ).toBe(0);

    // Each run is only settled once, and the results are only reported once (the completion notification is not repeated after the round is completed).
    expect((await runResultsOf(firstRunId)).length).toBe(1);
    expect((await runResultsOf(amendedRunId)).length).toBe(1);
  });
});
