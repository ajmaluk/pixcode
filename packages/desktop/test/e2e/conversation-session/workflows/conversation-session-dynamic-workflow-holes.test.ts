import { TID_CHAT_WORKFLOW_RUN_DIGEST } from "@pixcode/shared";
import { clearAppData, pinE2ELocale } from "#e2e/helpers/desktop-app";
import {
  approveV4Permission,
  prepareV4ConversationE2E,
  waitForV4Pane,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
} from "#e2e/helpers/v4-conversation";
import { getLatestUpstreamToolResultByToolCallId } from "#e2e/helpers/conversation-session-network";
import { isOutsideClosedHistory, openClosedHistoryFolds } from "#e2e/helpers/v4-history-folds";

// Leave blank (docs/dynamic-workflow/presentation.md "Holes on the timeline", docs/dynamic-workflow/launch.md
// "The `FillWorkflowHole` tool", docs/dynamic-workflow/transcript-and-notifications.md "The hole row's live state")
// Three desktop links: the blank station and waiting state on the run card, the three states of the notification line, and the new station growing on the card and side panel after completion.
//
// case-local Replay only determines model calls; true Skill, workflow compilation, approval, blank notification and completion still follow the product link.
// After the first blank waiting state check is completed, the real completion command is sent to avoid the automatic reply from preemptively eliminating the UI state to be verified.
const RUN_DIGEST = `[data-testid^="${TID_CHAT_WORKFLOW_RUN_DIGEST}"]`;
// The blank id is the key of the name (apps/pixcode-cli/packages/dynamic-workflow/docs/analysis.md "Sites"): "Determine grouping" → this id.
const DECIDE_HOLE_ID = "hole#21b40fca";

describe("Dynamic workflow · Blank space", () => {
  before(async () => {
    await prepareV4ConversationE2E();
    // Assert Chinese copy: fixed interface language, does not follow the host system language (default English in the container).
    await pinE2ELocale("zh-CN");
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it('A blank station is drawn on the DWH-01 card. When the run arrives, it becomes a waiting state and grows "1 blank station to be completed".', async function () {
    this.timeout(240000);
    await sendV4Prompt(
      "E2E_DWH_START demonstrate workflow holes: first wait for decision grouping, then wait for evaluation.",
    );
    await approveV4Permission();
    // Reason: The workflow uses a dedicated summary and no longer renders the general ToolCallBlock; the real tool result confirms that the creation is successful.
    await browser.waitUntil(
      async () =>
        (await getLatestUpstreamToolResultByToolCallId("toolu_dwh_create"))?.isError === false,
      { timeout: 60_000, timeoutMsg: "CreateWorkflow did not execute successfully" },
    );
    const digest = await $(RUN_DIGEST);
    await digest.waitForDisplayed({ timeout: 120000 });

    // Blank station: dotted line light + name (the type is not on the interface); the track segment touching it is a dotted line; there is a 40px residual segment after the tail is left blank.
    const holeStation = await digest.$(
      '[data-testid="workflow-timeline-station"][data-station-hole]',
    );
    await holeStation.waitForDisplayed({ timeout: 60000 });
    expect(await holeStation.getText()).toContain("Decide grouping");
    expect(await holeStation.getText()).not.toContain("Plan");
    await expect(
      digest.$('[data-testid="workflow-timeline-rail"][data-rail-dashed="true"]'),
    ).toBeExisting();
    await expect(digest.$('[data-testid="workflow-timeline-tail-stub"]')).toBeExisting();

    // Arrival: The light changes to the warning color stroke, the metadata reads "Waiting for completion", and a pen chip grows on the meter head; the light does not pulse.
    await browser.waitUntil(
      async () => (await holeStation.getAttribute("data-station-hole")) === "waiting",
      { timeout: 120000, timeoutMsg: "the run did not stop at the hole" },
    );
    await expect(holeStation.$('[data-testid="workflow-hole-waiting"]')).toBeDisplayed();
    await expect(holeStation.$(".wf-lamp-hole-waiting")).toBeExisting();
    await expect(holeStation.$(".wf-lamp-running")).not.toBeExisting();
    const chip = await digest.$('[data-testid="workflow-digest-holes"]');
    await chip.waitForDisplayed({ timeout: 30000 });
    expect(await chip.getText()).toContain("1 处留白待补全");
    // The open space is a step in the main agent's lane, not a subagent: the station containing the `hole()` call does not have an "unnamed subagent".
    for (const pill of await digest.$$('[data-testid="workflow-agent-pill"]')) {
      expect(await pill.getText()).not.toContain("未命名子代理");
    }
  });

  it('DWH-02 notification line: pen icon, "workflow blank · waiting for completion", expanded body with prompts, location, draft path and waiting time', async function () {
    this.timeout(120000);
    const row = await $(
      '[data-testid^="chat-workflow-notification-row-"][data-hole-state="waiting"]',
    );
    await row.waitForDisplayed({ timeout: 120000 });
    expect(await row.getText()).toContain("工作流留白 · 等待补全");
    expect(await row.$('[data-testid="workflow-hole-notification-name"]').getText()).toBe(
      "Decide grouping",
    );
    await row.$('[role="button"]').click();
    const body = await row.$('[data-testid="workflow-hole-notification-body"]');
    await body.waitForDisplayed({ timeout: 10000 });
    await expect(body).toHaveText(expect.stringContaining("Completion must return Plan"));
    await expect(body.$('[data-testid="workflow-hole-notification-draft"]')).toBeExisting();
    await expect(body.$('[data-testid="workflow-hole-notification-waited"]')).toBeExisting();
  });

  it('DWH-03 Completion access run: The completion line says "The blank space has been completed", the card manager comes out to contact the new site, and the notification line is translated into "The blank space has been completed"', async function () {
    this.timeout(240000);
    await waitForV4Pane(
      (pane) => !pane.canStop,
      "the hole notification reply did not finish",
      30000,
    );
    // The two-second fresh state is a visual transient; observe the DOM before actual operation, without adding delays or grabbing timing screenshots.
    await browser.execute(() => {
      const probe = window as Window & { __dwhFreshSeen?: boolean };
      probe.__dwhFreshSeen = false;
      const observer = new MutationObserver(() => {
        if (
          document.querySelector(
            '[data-testid="workflow-timeline-fill-frame"][data-fill-fresh="true"]',
          )
        ) {
          probe.__dwhFreshSeen = true;
          observer.disconnect();
        }
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["data-fill-fresh"],
      });
    });
    await sendV4Prompt(
      "E2E_DWH_FILL_NOW fill the decision grouping hole, add collection and grouping phases, and keep waiting for evaluation.",
    );
    await browser.waitUntil(
      async () =>
        (await getLatestUpstreamToolResultByToolCallId("toolu_dwh_fill"))?.isError === false,
      { timeout: 60_000, timeoutMsg: "FillWorkflowHole did not execute successfully" },
    );
    await waitForV4AssistantMessageContaining("E2E_DWH_FILLED", 180000);
    const fillRowSelector =
      '[data-testid="workflow-tool-summary"][data-tool-call-id]:has([data-testid="workflow-summary-hole-name"])';
    const fillRow = await $(fillRowSelector);
    // The round may have ended by the time the reply text appears, and the completion line has been folded into the "processed" fold and is no longer in the DOM: expand it first and wait for it.
    // The lines in the folding animation are still in the DOM (see helpers/v4-history-folds.ts), and the folding lines do not appear.
    await browser.waitUntil(
      async () => {
        await openClosedHistoryFolds();
        if (!(await isOutsideClosedHistory(fillRowSelector))) return false;
        // In the folding and unfolding animation, the lines are already displayed, but the text cannot be read, so the text does not appear until the text appears.
        return (await fillRow.isDisplayed()) && (await fillRow.getText()).includes("Hole filled");
      },
      { timeout: 60000, timeoutMsg: "the fill row did not write the hole-filled copy" },
    );
    expect(await fillRow.$('[data-testid="workflow-summary-hole-phases"]').getText()).toContain(
      "个阶段",
    );

    const digest = await $(RUN_DIGEST);
    const head = await digest.$('[data-testid="workflow-timeline-fill-head"]');
    await head.waitForDisplayed({ timeout: 60000 });
    expect(await head.getText()).toContain("Decide grouping");
    // In the first two seconds after being connected to run, the frame is drawn once (a stroke of warning color); after that, it is only drawn when the pointer falls on the head.
    expect(
      await browser.execute(() => (window as Window & { __dwhFreshSeen?: boolean }).__dwhFreshSeen),
    ).toBe(true);
    await browser.waitUntil(
      async () =>
        !(await digest
          .$('[data-testid="workflow-timeline-fill-frame"][data-fill-fresh="true"]')
          .isExisting()),
      { timeout: 10000, timeoutMsg: "the frame fresh state did not fade after two seconds" },
    );
    // The station does not light up anything: the pointer falls on the station where the completion is written, and the frame is not drawn.
    await (
      await digest.$(`[data-testid="workflow-timeline-station"][data-fill="${DECIDE_HOLE_ID}"]`)
    ).moveTo();
    await expect(
      digest.$('[data-testid="workflow-timeline-fill-frame"][data-fill-on="true"]'),
    ).not.toBeExisting();
    // The head lights its own box, and only this one.
    await head.moveTo();
    await expect(
      digest.$(
        `[data-testid="workflow-timeline-fill-frame"][data-fill-frame="${DECIDE_HOLE_ID}"][data-fill-on="true"]`,
      ),
    ).toBeExisting();
    expect(
      await digest.$$('[data-testid="workflow-timeline-fill-frame"][data-fill-on="true"]'),
    ).toHaveLength(1);
    // The first place has been completed, and the run will immediately reach the second place; there is still one place to be completed, and the global chip cannot be required to disappear.
    await expect(digest.$('[data-testid="workflow-digest-holes"]')).toHaveText(
      expect.stringContaining("1 处留白待补全"),
    );
    await expect(
      digest.$('[data-testid="workflow-timeline-station"][data-station-hole="waiting"]'),
    ).toHaveText(expect.stringContaining("Judge"));

    const row = await $(
      '[data-testid^="chat-workflow-notification-row-"][data-hole-state="filled"]',
    );
    await row.waitForDisplayed({ timeout: 60000 });
    expect(await row.getText()).toContain("Hole filled");
  });

  it('DWH-04 Side panel: Blank section header, waiting body, completed title line (which is the header of the box) and unindented completed section; write "Judgment · Waiting for completion" in the sidebar running line', async function () {
    this.timeout(120000);
    const digest = await $(RUN_DIGEST);
    await (await digest.$('[data-testid="workflow-timeline-fill-head"]')).click();
    const heading = await $('[data-testid="workflow-run-fill-heading"]');
    await heading.waitForDisplayed({ timeout: 60000 });
    expect(await heading.getText()).toContain("Decide grouping");
    await expect(
      $(`[data-testid="workflow-run-phase"][data-phase-fill="${DECIDE_HOLE_ID}"]`),
    ).toBeExisting();
    // The title line is the head of this completion: when the pointer falls on it, the same frame is drawn on the side panel (vertical).
    await heading.moveTo();
    await expect(
      $(
        `[data-testid="workflow-run-fill-frame"][data-fill-frame="${DECIDE_HOLE_ID}"][data-fill-on="true"]`,
      ),
    ).toBeExisting();
    // The tail that is still open is left blank in the side panel and is the dotted light + name; the type is not on the interface.
    const tail = await $('[data-testid="workflow-run-phase"][data-phase-hole="waiting"]');
    await expect(tail).toBeExisting();
    expect(await tail.getText()).toContain("Judge");
    expect(await tail.getText()).not.toContain("Verdict");
    // Sidebar running line: When run stops in the second blank space, write "Judgment·Waiting for completion". The light on the mini track is a dotted line warning color.
    const line = await $('[data-workflow-run-line="true"]');
    await browser.waitUntil(async () => (await line.getText()).includes("等待补全"), {
      timeout: 120000,
      timeoutMsg: "the sidebar run line did not write waiting for fill",
    });
    await expect(line.$('[data-rail-hole="waiting"]')).toBeExisting();
    await expect($('[data-testid="workflow-run-hole-waiting"]')).toBeExisting();
    // Wait for the prompt message received by the body painting master agent (run status holes[].prompt, from hole-reached).
    await expect($('[data-testid="workflow-run-hole-prompt"]')).toBeExisting();
    await expect($('[data-testid="workflow-run-holes"]')).toBeExisting();
  });
});
